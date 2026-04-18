import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { SessionsService } from '../sessions/sessions.service';

@Injectable()
export class PaymentsService {
  constructor(
    private prisma: PrismaService,
    private realtime: RealtimeGateway,
    private sessionsService: SessionsService,
    private restaurantsService: RestaurantsService,
  ) { }

  // Masaya ait aktif oturumu getirir
  private async getOpenSessionOrThrow(tableId: number) {
    const session = await this.sessionsService.getActiveSessionByTable(tableId);

    if (!session) {
      throw new BadRequestException('Aktif oturum bulunamadı');
    }

    return session;
  }

  // Aktif split planını getirir
  private async getActiveSplitPlan(
    db: Prisma.TransactionClient | PrismaService,
    sessionId: string,
  ) {
    return db.splitPlan.findFirst({
      where: {
        sessionId,
        status: 'ACTIVE',
      },
      orderBy: {
        id: 'desc',
      },
    });
  }

  // Aktif session bazlı toplam, ödenen ve kalan tutar
  private async getSessionBalance(
    db: Prisma.TransactionClient | PrismaService,
    sessionId: string,
  ) {
    const orders = await db.order.findMany({
      where: {
        sessionId,
        status: {
          not: 'CANCELLED',
        },
      },
      include: {
        items: true,
      },
    });

    const payments = await db.payment.findMany({
      where: {
        sessionId,
        status: 'SUCCEEDED',
      },
      include: {
        items: true,
      },
    });

    const totalAmount = orders.reduce((sum, order) => {
      return (
        sum +
        (order.items || []).reduce((itemSum, item) => {
          return itemSum + (item.lineTotalAmount || 0);
        }, 0)
      );
    }, 0);

    const paidItemIds = new Set(
      payments.flatMap((payment) =>
        (payment.items || []).map((item) => item.orderItemId),
      ),
    );

    const itemBasedPaidAmount = orders.reduce((sum, order) => {
      return (
        sum +
        (order.items || [])
          .filter((item) => paidItemIds.has(item.id))
          .reduce((itemSum, item) => itemSum + (item.lineTotalAmount || 0), 0)
      );
    }, 0);

    const nonItemPaymentsAmount = payments
      .filter((payment) => (payment.items || []).length === 0)
      .reduce((sum, payment) => sum + (payment.amount || 0), 0);

    const paidAmount = itemBasedPaidAmount + nonItemPaymentsAmount;
    const remainingAmount = Math.max(totalAmount - paidAmount, 0);

    return {
      totalAmount,
      paidAmount,
      remainingAmount,
    };
  }
  async create(tableId: number, amount: number) {
    if (!amount || amount <= 0) {
      throw new BadRequestException('Geçersiz tutar');
    }

    // 🔥 HER ZAMAN AKTİF SESSION AL / YOKSA AÇ
    const session = await this.sessionsService.getOrCreateActiveSession(tableId);

    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    if (!table.paymentEnabled) {
      throw new BadRequestException('Ödeme kapalı');
    }

    const settings = await this.restaurantsService.getSettingsOrThrow(table.restaurantId);

    const activeSplitPlan = await this.getActiveSplitPlan(this.prisma, session.id);
    const balance = await this.getSessionBalance(this.prisma, session.id);

    if (balance.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    if (!settings.customerCustomAmountEnabled && amount !== balance.remainingAmount) {
      throw new BadRequestException('Müşteri özel tutar ödeyemez');
    }

    if (amount > balance.remainingAmount) {
      throw new BadRequestException('Fazla ödeme yapılamaz');
    }

    if (activeSplitPlan && amount !== balance.remainingAmount) {
      throw new BadRequestException('Bölünmüş hesapta sadece tamamı ödenebilir');
    }

    return this.prisma.payment.create({
      data: {
        restaurantId: table.restaurantId,
        tableId: table.id,
        sessionId: session.id,
        splitPlanId: activeSplitPlan ? activeSplitPlan.id : null,
        provider: 'mock',
        providerPaymentId: null,
        idempotencyKey: randomUUID(),
        method: 'ONLINE_CARD',
        splitType: activeSplitPlan ? 'SETTLEMENT' : 'CUSTOM_AMOUNT',
        amount,
        currency: 'TRY',
        status: 'PENDING',
      },
    });
  }

  // Eşit bölme planı oluşturur
  async createEqualSplit(tableId: number, personCount: number) {

    if (!personCount || personCount <= 1) {
      throw new BadRequestException('Kişi sayısı en az 2 olmalı');
    }

    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }
    if (!table.paymentEnabled) {
      throw new BadRequestException('Ödeme kapalı');
    }

    const settings = await this.restaurantsService.getSettingsOrThrow(table.restaurantId);

    if (!settings.splitEnabled) {
      throw new BadRequestException('Split kapalı');
    }

    const session = await this.getOpenSessionOrThrow(tableId);
    const balance = await this.getSessionBalance(this.prisma, session.id);

    if (balance.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    const existingSplitPlan = await this.getActiveSplitPlan(this.prisma, session.id);

    if (existingSplitPlan) {
      throw new BadRequestException('Zaten split var');
    }

    const baseAmount = Math.floor(balance.remainingAmount / personCount);
    const remainder = balance.remainingAmount % personCount;

    return this.prisma.$transaction(async (tx) => {
      const splitPlan = await tx.splitPlan.create({
        data: {
          restaurantId: table.restaurantId,
          tableId,
          sessionId: session.id,
          type: 'EQUAL',
          status: 'ACTIVE',
          personCount,
          totalAmount: balance.remainingAmount,
          remainingAmount: balance.remainingAmount,
        },
      });

      for (let i = 0; i < personCount; i++) {
        const shareAmount = i === 0 ? baseAmount + remainder : baseAmount;

        await tx.splitShare.create({
          data: {
            splitPlanId: splitPlan.id,
            amount: shareAmount,
            remaining: shareAmount,
            status: 'PENDING',
          },
        });

        await tx.payment.create({
          data: {
            restaurantId: table.restaurantId,
            tableId,
            sessionId: session.id,
            splitPlanId: splitPlan.id,
            provider: 'mock',
            providerPaymentId: null,
            idempotencyKey: randomUUID(),
            method: 'ONLINE_CARD',
            splitType: 'EQUAL_SPLIT',
            amount: shareAmount,
            currency: 'TRY',
            status: 'PENDING',
          },
        });
      }

      await tx.session.update({
        where: { id: session.id },
        data: { billingMode: 'SPLIT_ACTIVE' },
      });

      return splitPlan;
    });
  }

  // Aktif split planına ait bekleyen ödemeleri getirir
  async findPendingSplitPayments(tableId: number) {
    const session = await this.sessionsService.getActiveSessionByTable(tableId);

    if (!session) {
      return [];
    }

    const activeSplitPlan = await this.getActiveSplitPlan(this.prisma, session.id);

    if (!activeSplitPlan) {
      return [];
    }

    return this.prisma.payment.findMany({
      where: {
        tableId,
        sessionId: session.id,
        splitPlanId: activeSplitPlan.id,
        splitType: 'EQUAL_SPLIT',
        status: 'PENDING',
      },
      orderBy: {
        id: 'asc',
      },
    });
  }

  // Ödemeyi başarılı duruma çeker ve bakiyeyi günceller
  async markAsSucceeded(paymentId: number, providerPaymentId?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.status === 'SUCCEEDED') {
      return payment;
    }

    if (payment.status !== 'PENDING') {
      throw new BadRequestException('Bu ödeme işlenemez');
    }

    const session = await this.getOpenSessionOrThrow(payment.tableId);
    if (!payment.sessionId) {
      throw new BadRequestException('Session bulunamadı');
    }
    if (!payment.sessionId) throw new BadRequestException('Session yok');

    const balanceBeforePayment = await this.getSessionBalance(this.prisma, payment.sessionId);

    if (balanceBeforePayment.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    if (payment.amount > balanceBeforePayment.remainingAmount) {
      throw new BadRequestException('Fazla ödeme engellendi');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'SUCCEEDED',
          providerPaymentId: providerPaymentId ?? payment.providerPaymentId,
        },
      });

      if (payment.splitPlanId && payment.splitType === 'EQUAL_SPLIT') {
        const pendingShare = await tx.splitShare.findFirst({
          where: {
            splitPlanId: payment.splitPlanId,
            status: 'PENDING',
          },
          orderBy: { id: 'asc' },
        });

        if (pendingShare) {
          await tx.splitShare.update({
            where: { id: pendingShare.id },
            data: {
              remaining: 0,
              status: 'PAID',
              paidByPaymentId: updatedPayment.id,
            },
          });
        }
      }
      if (!payment.sessionId) throw new BadRequestException('Session yok');

      const balanceAfterPayment = await this.getSessionBalance(tx, payment.sessionId);

      if (balanceAfterPayment.remainingAmount <= 0) {
        const activeSplitPlan = payment.splitPlanId
          ? await tx.splitPlan.findUnique({ where: { id: payment.splitPlanId } })
          : await this.getActiveSplitPlan(tx, session.id);

        if (activeSplitPlan && activeSplitPlan.status === 'ACTIVE') {
          await tx.splitShare.updateMany({
            where: {
              splitPlanId: activeSplitPlan.id,
              status: 'PENDING',
            },
            data: {
              status: 'VOID',
              remaining: 0,
            },
          });

          await tx.payment.updateMany({
            where: {
              splitPlanId: activeSplitPlan.id,
              status: 'PENDING',
            },
            data: {
              status: 'VOID',
            },
          });

          await tx.splitPlan.update({
            where: { id: activeSplitPlan.id },
            data: {
              status: 'COMPLETED',
              remainingAmount: 0,
            },
          });
        }

        await tx.session.update({
          where: { id: session.id },
          data: {
            billingMode: 'CLOSED',
            status: 'CLOSED',
            closedAt: new Date(),
          },
        });

        await tx.table.update({
          where: { id: payment.tableId },
          data: {
            status: 'DIRTY',
            paymentEnabled: false,
            billRequested: false,
          },
        });
      } else {
        const activeSplitPlan = await this.getActiveSplitPlan(tx, session.id);

        if (activeSplitPlan) {
          await tx.splitPlan.update({
            where: { id: activeSplitPlan.id },
            data: {
              remainingAmount: balanceAfterPayment.remainingAmount,
            },
          });
        }
      }

      return updatedPayment;
    });

    this.realtime.sendTableUpdate(payment.tableId, {
      type: 'PAYMENT_UPDATED',
      paymentId: result.id,
    });

    return result;
  }

  // Garson manuel ödeme işaretler
  async markAsManual(paymentId: number, method: PaymentMethod) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    const settings = await this.restaurantsService.getSettingsOrThrow(payment.restaurantId);

    if (method === 'CASH' && !settings.manualCashEnabled) {
      throw new BadRequestException('Nakit kapalı');
    }

    if (method === 'POS' && !settings.manualPosEnabled) {
      throw new BadRequestException('POS kapalı');
    }

    await this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        provider: 'manual',
        method,
      },
    });

    return this.markAsSucceeded(paymentId);
  }

  // Garson manuel özel tutar ödemesi oluşturur
  async createManualCustomPayment(tableId: number, amount: number, method: PaymentMethod) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const settings = await this.restaurantsService.getSettingsOrThrow(table.restaurantId);

    if (!settings.waiterCustomAmountEnabled) {
      throw new BadRequestException('Garson özel tutar alamaz');
    }

    if (method === 'CASH' && !settings.manualCashEnabled) {
      throw new BadRequestException('Nakit kapalı');
    }

    if (method === 'POS' && !settings.manualPosEnabled) {
      throw new BadRequestException('POS kapalı');
    }

    const session = await this.getOpenSessionOrThrow(tableId);
    const balance = await this.getSessionBalance(this.prisma, session.id);

    if (balance.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    if (!amount || amount <= 0) {
      throw new BadRequestException('Geçersiz tutar');
    }

    if (amount > balance.remainingAmount) {
      throw new BadRequestException('Fazla ödeme');
    }

    const payment = await this.prisma.payment.create({
      data: {
        restaurantId: table.restaurantId,
        tableId,
        sessionId: session.id,
        provider: 'manual',
        providerPaymentId: `manual_${Date.now()}`,
        idempotencyKey: randomUUID(),
        method,
        splitType: 'CUSTOM_AMOUNT',
        amount,
        currency: 'TRY',
        status: 'PENDING',
      },
    });

    return this.markAsSucceeded(payment.id);
  }

  // Garson kalan tutarın tamamını tahsil eder
  async settleRemainingManually(tableId: number, method: PaymentMethod) {

    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    // 🔥 KRİTİK FIX
    if (!table.paymentEnabled) {
      throw new BadRequestException('Ödeme şu anda kapalı');
    }

    const settings = await this.restaurantsService.getSettingsOrThrow(table.restaurantId);



    if (method === 'CASH' && !settings.manualCashEnabled) {
      throw new BadRequestException('Nakit kapalı');
    }

    if (method === 'POS' && !settings.manualPosEnabled) {
      throw new BadRequestException('POS kapalı');
    }

    const session = await this.getOpenSessionOrThrow(tableId);
    const balance = await this.getSessionBalance(this.prisma, session.id);

    if (balance.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    const payment = await this.prisma.payment.create({
      data: {
        restaurantId: table.restaurantId,
        tableId,
        sessionId: session.id,
        provider: 'manual',
        providerPaymentId: `manual_${Date.now()}`,
        idempotencyKey: randomUUID(),
        method,
        splitType: 'SETTLEMENT',
        amount: balance.remainingAmount,
        currency: 'TRY',
        status: 'PENDING',
      },
    });

    return this.markAsSucceeded(payment.id);
  }

  // Split planını iptal eder
  async cancelSplit(tableId: number) {
    const session = await this.getOpenSessionOrThrow(tableId);
    const activeSplitPlan = await this.getActiveSplitPlan(this.prisma, session.id);

    if (!activeSplitPlan) {
      throw new BadRequestException('Aktif bölünmüş hesap yok');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.splitShare.updateMany({
        where: {
          splitPlanId: activeSplitPlan.id,
          status: 'PENDING',
        },
        data: {
          status: 'VOID',
          remaining: 0,
        },
      });

      await tx.payment.updateMany({
        where: {
          splitPlanId: activeSplitPlan.id,
          status: 'PENDING',
        },
        data: {
          status: 'VOID',
        },
      });

      await tx.splitPlan.update({
        where: { id: activeSplitPlan.id },
        data: {
          status: 'CANCELLED',
          remainingAmount: 0,
        },
      });

      await tx.session.update({
        where: { id: session.id },
        data: {
          billingMode: 'NORMAL',
        },
      });
    });

    this.realtime.sendTableUpdate(tableId, {
      type: 'SPLIT_CANCELLED',
      tableId,
    });

    return { success: true };
  }

  // Seçilen ürünler için item bazlı ödeme oluşturur
  async payItems(tableId: number, itemIds: number[]) {
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      throw new BadRequestException('Ödenecek ürün seçilmedi');
    }

    const items = await this.prisma.orderItem.findMany({
      where: {
        id: { in: itemIds },
        order: {
          tableId,
          status: {
            not: 'CANCELLED',
          },
        },
      },
      include: {
        order: true,
        payments: true,
      },
    });

    if (!items.length) {
      throw new BadRequestException('Ödenecek ürün bulunamadı');
    }

    const alreadyPaidItems = items.filter((item) => (item.payments || []).length > 0);
    if (alreadyPaidItems.length > 0) {
      throw new BadRequestException('Seçilen ürünlerin bir kısmı daha önce ödenmiş');
    }

    const restaurantId = items[0].order.restaurantId;
    const sessionId = items[0].order.sessionId;
    if (!sessionId) {
      throw new BadRequestException('Session bulunamadı');
    }
    const balance = await this.getSessionBalance(this.prisma, sessionId);

    if (balance.remainingAmount <= 0) {
      throw new BadRequestException('Hesap kapalı');
    }

    const total = items.reduce((sum, item) => sum + item.lineTotalAmount, 0);

    if (total > balance.remainingAmount) {
      throw new BadRequestException('Fazla ödeme yapılamaz');
    }

    const payment = await this.prisma.payment.create({
      data: {
        restaurantId,
        tableId,
        sessionId,
        provider: 'mock',
        providerPaymentId: null,
        idempotencyKey: `item_${Date.now()}`,
        method: 'ONLINE_CARD',
        splitType: 'ITEM_BASED',
        amount: total,
        currency: 'TRY',
        status: 'SUCCEEDED',
      },
    });

    await this.prisma.paymentItem.createMany({
      data: items.map((item) => ({
        paymentId: payment.id,
        orderItemId: item.id,
        amount: item.lineTotalAmount,
      })),
    });
    if (!sessionId) {
      throw new BadRequestException('Session bulunamadı');
    }
    const finalBalance = await this.getSessionBalance(this.prisma, sessionId);

    if (finalBalance.remainingAmount <= 0 && sessionId) {
      await this.prisma.session.update({
        where: { id: sessionId },
        data: {
          billingMode: 'CLOSED',
          status: 'CLOSED',
          closedAt: new Date(),
        },
      });

      await this.prisma.table.update({
        where: { id: tableId },
        data: {
          status: 'DIRTY',
          paymentEnabled: false,
          billRequested: false,
        },
      });
    }

    this.realtime.sendTableUpdate(tableId, {
      type: 'PAYMENT_UPDATED',
      paymentId: payment.id,
    });

    return payment;
  }

  // Webhook ile başarılı ödeme işlenir
  async webhook(body: {
    paymentId?: number;
    providerPaymentId?: string;
    status?: PaymentStatus;
  }) {
    if (!body.paymentId) {
      throw new BadRequestException('paymentId gerekli');
    }

    if (body.status !== 'SUCCEEDED') {
      throw new BadRequestException('Sadece başarılı webhook destekleniyor');
    }

    return this.markAsSucceeded(body.paymentId, body.providerPaymentId);
  }
}
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TablesGateway } from './tables.gateway';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { Cron, CronExpression } from '@nestjs/schedule';
@Injectable()
export class TablesService {
  constructor(
    private prisma: PrismaService,
    private realtime: RealtimeGateway,
    private tablesGateway: TablesGateway,
  ) { }

  async findAll() {
    const tables = await this.prisma.table.findMany({
      orderBy: { number: 'asc' },
      include: {
        sessions: {
          where: { status: 'OPEN' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        splitPlans: {
          where: { status: 'ACTIVE' },
          orderBy: { id: 'desc' },
          take: 1,
        },
      },
    });

    return tables.map((table) => ({
      id: table.id,
      restaurantId: table.restaurantId,
      number: table.number,
      token: table.token,
      status: table.sessions.length > 0 ? 'OCCUPIED' : table.status,
      paymentEnabled: table.paymentEnabled,
      billRequested: table.billRequested,
      activeSessionId: table.sessions[0]?.id ?? null,
      billingMode: table.sessions[0]?.billingMode ?? 'CLOSED',
      splitActive: table.splitPlans.length > 0,
      createdAt: table.createdAt,
      updatedAt: table.updatedAt,
    }));
  }

  async create(number: number, restaurantId: number) {
    if (!number || number <= 0) {
      throw new BadRequestException('Geçersiz masa numarası');
    }

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    const existing = await this.prisma.table.findFirst({
      where: {
        restaurantId,
        number,
      },
    });

    if (existing) {
      throw new BadRequestException('Bu masa numarası zaten var');
    }

    return this.prisma.table.create({
      data: {
        restaurantId,
        number,
        token: randomUUID(),
        status: 'AVAILABLE',
        paymentEnabled: false,
        billRequested: false,
      },
    });
  }
  async delete(id: number) {
    return this.prisma.table.delete({
      where: { id },
    });
  }
  async enablePayment(id: number) {
    const table = await this.prisma.table.findUnique({ where: { id } });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    // 🔥 session yoksa aç
    const existingSession = await this.prisma.session.findFirst({
      where: {
        tableId: id,
        status: 'OPEN',
      },
    });

    if (!existingSession) {
      await this.prisma.session.create({
        data: {
          tableId: id,
          restaurantId: table.restaurantId,
          status: 'OPEN',
          billingMode: 'NORMAL',
        },
      });
    }

    const updated = await this.prisma.table.update({
      where: { id },
      data: {
        paymentEnabled: true,
        billRequested: false,
        billRequestedAt: null,
      },
    });

    this.tablesGateway.server.emit(`table-${id}-updated`, updated);

    return updated;
  }

  async disablePayment(id: number) {
    const table = await this.prisma.table.findUnique({ where: { id } });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const updated = await this.prisma.table.update({
      where: { id },
      data: { paymentEnabled: false },
    });

    this.realtime.sendTableUpdate(id, {
      type: 'PAYMENT_DISABLED',
      tableId: id,
    });

    return updated;
  }

  async requestBill(id: number) {
    const table = await this.prisma.table.findUnique({
      where: { id },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const updated = await this.prisma.table.update({
      where: { id },
      data: {
        billRequested: true,
        billRequestedAt: new Date(),
      },
    });

    this.realtime.sendTableUpdate(id, {
      type: 'BILL_REQUESTED',
      tableId: id,
    });

    return updated;
  }
  async closeBill(tableId: number) {
    const session = await this.prisma.session.findFirst({
      where: {
        tableId,
        status: 'OPEN',
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (session) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: {
          status: 'CLOSED',
          billingMode: 'CLOSED',
          closedAt: new Date(),
        },
      });
    }

    const table = await this.prisma.table.update({
      where: { id: tableId },
      data: {
        paymentEnabled: false,
        billRequested: false,
      },
    });

    this.tablesGateway.server.emit(`table-${tableId}-updated`, {
      billingMode: 'CLOSED',
    });

    return table;
  }

  async cleanTable(id: number) {
    const activeSession = await this.prisma.session.findFirst({
      where: {
        tableId: id,
        status: 'OPEN',
      },
    });

    await this.prisma.$transaction(async (tx) => {
      if (activeSession) {
        await tx.session.update({
          where: { id: activeSession.id },
          data: {
            status: 'CLOSED',
            billingMode: 'CLOSED',
            closedAt: new Date(),
          },
        });
      }

      await tx.table.update({
        where: { id },
        data: {
          status: 'AVAILABLE', // 🔥 EN KRİTİK
          paymentEnabled: false,
          billRequested: false,
          billRequestedAt: null,
        },
      });
    });

    this.realtime.sendTableUpdate(id, {
      type: 'TABLE_CLEANED',
      tableId: id,
    });

    return { success: true };
  }
  @Cron(CronExpression.EVERY_10_SECONDS)
  async autoEnablePaymentForRequestedBills() {
    const now = Date.now();

    const tables = await this.prisma.table.findMany({
      where: {
        billRequested: true,
        paymentEnabled: false,
        billRequestedAt: {
          not: null,
        },
      },
    });

    for (const table of tables) {
      const requestedAt = new Date(table.billRequestedAt!).getTime();
      const diffMs = now - requestedAt;

      if (diffMs >= 30000) {
        await this.prisma.table.update({
          where: { id: table.id },
          data: {
            paymentEnabled: true,
            billRequested: false,
            billRequestedAt: null,
          },
        });

        this.realtime.sendTableUpdate(table.id, {
          type: 'PAYMENT_ENABLED',
          tableId: table.id,
        });
      }
    }
  }
}
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SessionsService } from '../sessions/sessions.service';
import { OrderStatus } from '@prisma/client';
import { PrintService } from '../print/print.service';

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private realtime: RealtimeGateway,
    private sessionsService: SessionsService,
    private printService: PrintService,
  ) { }

  findAll(user: any) {
    return this.prisma.order.findMany({
      where: {
        restaurantId: user.restaurantId,
      },
      include: { items: true },
    });
  }

  async findByTableToken(token: string) {
    const session = await this.prisma.session.findUnique({
      where: { id: token },
    });

    if (!session || session.status !== 'OPEN') {
      return [];
    }

    const orders = await this.prisma.order.findMany({
      where: {
        sessionId: session.id,
      },
      include: {
        items: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    const payments = await this.prisma.payment.findMany({
      where: {
        sessionId: session.id,
        status: 'SUCCEEDED',
      },
      include: {
        items: true,
      },
    });

    const paidItemIds = new Set(
      payments.flatMap((p) => p.items.map((i) => i.orderItemId))
    );

    return orders.map((order) => ({
      ...order,
      items: (order.items || []).filter(
        (item) => !paidItemIds.has(item.id)
      ),
    }));
  }
  async findByTableId(tableId: number, user: any) {
    const activeSession = await this.prisma.session.findFirst({
      where: {
        tableId,
        restaurantId: user.restaurantId,
        status: 'OPEN',
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!activeSession) {
      return [];
    }

    return this.prisma.order.findMany({
      where: {
        tableId,
        restaurantId: user.restaurantId,
        sessionId: activeSession.id,
        status: {
          notIn: ['CANCELLED'],
        },
      },
      include: {
        items: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
  async create(tableId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    // aktif session al veya oluştur
    const session = await this.sessionsService.getOrCreateActiveSession(tableId);

    return this.prisma.order.create({
      data: {
        tableId,
        restaurantId: table.restaurantId,
        sessionId: session.id,
        status: 'OPEN',
      },
    });
  }

  async delete(id: number) {
    return this.prisma.order.delete({
      where: { id },
    });
  }

  async addItem(orderId: number, menuItemId: number, quantity: number, note?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      throw new Error('Order bulunamadı');
    }

    const menuItem = await this.prisma.menuItem.findUnique({
      where: { id: menuItemId },
    });

    if (!menuItem) {
      throw new Error('Ürün bulunamadı');
    }

    const existingItem = await this.prisma.orderItem.findFirst({
      where: {
        orderId,
        menuItemId,
      },
    });

    if (existingItem) {
      await this.prisma.orderItem.update({
        where: { id: existingItem.id },
        data: {
          quantity: existingItem.quantity + quantity,
          note: note || existingItem.note,
          lineTotalAmount:
            (existingItem.quantity + quantity) * menuItem.priceAmount,
        },
      });
    } else {
      await this.prisma.orderItem.create({
        data: {
          orderId,
          menuItemId,
          quantity,
          nameSnapshot: menuItem.name,
          unitPriceAmount: menuItem.priceAmount,
          lineTotalAmount: menuItem.priceAmount * quantity,
          note,
        },
      });
    }

    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        totalAmount: {
          increment: menuItem.priceAmount * quantity,
        },
      },
    });

    return { success: true };
  }

  async printKitchenReceipt(orderId: number) {
    await this.printService.printOrderIfNeeded(orderId);
    return { success: true };
  }

  async updateStatus(id: number, status: string) {
    const allowed: OrderStatus[] = [
      'OPEN',
      'CONFIRMED',
      'PREPARING',
      'READY',
      'DELIVERED',
      'CANCELLED',
    ];

    if (!allowed.includes(status as OrderStatus)) {
      throw new BadRequestException('Geçersiz status');
    }

    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        session: true,
        restaurant: {
          include: {
            settings: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (!order.sessionId || !order.session || order.session.status !== 'OPEN') {
      throw new BadRequestException('Sipariş kapalı oturuma ait');
    }

    const updatedOrder = await this.prisma.order.update({
      where: { id },
      data: {
        status: status as OrderStatus,
      },
    });

    if (
      updatedOrder.status === 'CONFIRMED' &&
      order.restaurant?.settings?.kitchenPrintEnabled &&
      order.restaurant?.settings?.requireWaiterApprovalForKitchenPrint
    ) {
      await this.printService.printOrderIfNeeded(order.id);
    }

    if (updatedOrder.status === 'DELIVERED') {
      await this.prisma.table.update({
        where: { id: order.tableId },
        data: {
          paymentEnabled: true,
          billRequested: false,
        },
      });
    }

    this.realtime.sendTableUpdate(order.tableId, {
      type: 'ORDER_STATUS_UPDATED',
      orderId: order.id,
      status: updatedOrder.status,
    });

    return updatedOrder;
  }

  async createFromCustomer(body: {
    token: string;
    items: { menuItemId: number; quantity: number; note?: string }[];
  }) {
    const table = await this.prisma.table.findUnique({
      where: { token: body.token },
    });

    if (!table) {
      throw new BadRequestException('Masa bulunamadı');
    }

   

    const session = await this.sessionsService.getOrCreateActiveSession(
      table.id,
    );

    const order = await this.prisma.order.create({
      data: {
        tableId: table.id,
        sessionId: session.id,
        restaurantId: table.restaurantId,
        status: 'OPEN',
      },
    });

    for (const item of body.items) {
      const menuItem = await this.prisma.menuItem.findUnique({
        where: { id: item.menuItemId },
      });

      if (!menuItem) {
        throw new BadRequestException('Ürün bulunamadı');
      }

      await this.prisma.orderItem.create({
        data: {
          orderId: order.id,
          menuItemId: menuItem.id,
          quantity: item.quantity,
          note: item.note,

          // 🔥 ZORUNLU ALANLAR
          nameSnapshot: menuItem.name,
          unitPriceAmount: menuItem.priceAmount,

          lineTotalAmount: menuItem.priceAmount * item.quantity,
        },
      });
    }

    return order;
  }

}
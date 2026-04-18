import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BillService {
  constructor(private prisma: PrismaService) {}

  async getTableBill(tableId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const session = await this.prisma.session.findFirst({
      where: {
        tableId,
        status: 'OPEN',
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!session) {
      return {
        tableId,
        paymentEnabled: table.paymentEnabled,
        billRequested: table.billRequested,
        billingMode: 'CLOSED',
        totalOrders: 0,
        paidAmount: 0,
        remaining: 0,
      };
    }

    const [orders, payments, activeSplitPlan] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          sessionId: session.id,
          status: {
            not: 'CANCELLED',
          },
        },
      }),
      this.prisma.payment.findMany({
        where: {
          sessionId: session.id,
          status: 'SUCCEEDED',
        },
      }),
      this.prisma.splitPlan.findFirst({
        where: {
          sessionId: session.id,
          status: 'ACTIVE',
        },
        orderBy: {
          id: 'desc',
        },
      }),
    ]);

    const totalOrders = orders.reduce((sum, order) => sum + order.totalAmount, 0);
    const paidAmount = payments.reduce((sum, payment) => sum + payment.amount, 0);
    const remaining = Math.max(totalOrders - paidAmount, 0);

    return {
      tableId,
      sessionId: session.id,
      paymentEnabled: table.paymentEnabled,
      billRequested: table.billRequested,
      billingMode: session.billingMode,
      splitActive: !!activeSplitPlan,
      totalOrders,
      paidAmount,
      remaining,
    };
  }

  async getByToken(token: string) {
    const table = await this.prisma.table.findUnique({
      where: { token },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    return this.getTableBill(table.id);
  }
}
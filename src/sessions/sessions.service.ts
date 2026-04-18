import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BadRequestException } from '@nestjs/common';
@Injectable()
export class SessionsService {
  constructor(private prisma: PrismaService) { }

  async getActiveSessionByTable(tableId: number) {
    return this.prisma.session.findFirst({
      where: {
        tableId,
        status: 'OPEN',
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
  async getOrCreateActiveSession(tableId: number) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const existing = await this.getActiveSessionByTable(tableId);

    if (existing) {
      return existing;
    }

    // 🔥 HER ZAMAN SESSION AÇ
    return this.prisma.session.create({
      data: {
        tableId,
        restaurantId: table.restaurantId,
        status: 'OPEN',
        billingMode: 'NORMAL',
      },
    });
  }

  async closeActiveSession(tableId: number) {
    const session = await this.getActiveSessionByTable(tableId);

    if (!session) {
      return null;
    }

    return this.prisma.session.update({
      where: { id: session.id },
      data: {
        status: 'CLOSED',
        billingMode: 'CLOSED',
        closedAt: new Date(),
      },
    });
  }

  async create(tableId: number) {
    return this.getOrCreateActiveSession(tableId);
  }
  async createFromTableToken(tableToken: string) {
    const table = await this.prisma.table.findUnique({
      where: { token: tableToken },
    });

    if (!table) {
      throw new Error('Masa bulunamadı');
    }

    let session = await this.prisma.session.findFirst({
      where: {
        tableId: table.id,
        status: 'OPEN',
      },
    });

    if (!session) {
      session = await this.prisma.session.create({
        data: {
          tableId: table.id,
          restaurantId: table.restaurantId,
          status: 'OPEN',
          billingMode: 'NORMAL',
        },
      });
    }

    return {
      token: session.id,
    };
  }


}



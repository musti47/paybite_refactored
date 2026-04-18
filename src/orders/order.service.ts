import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OrderStatus } from '@prisma/client';

interface PlaceOrderDto {
  items: any[];
}

@Injectable()
export class OrderService {
  constructor(private readonly prisma: PrismaService,
              private readonly events: EventEmitter2) {}

  async placeOrder(dto: PlaceOrderDto, session: { id: string; status: string; }) {
    return this.prisma.$transaction(async (tx) => {
      if (session.status !== 'OPEN') throw new BadRequestException('Ordering closed');

      const order = await tx.order.create({
        data: { items: dto.items, sessionId: session.id, status: OrderStatus.PENDING },
      });
      this.events.emit('order.created', order);
      return order;
    });
  }
}

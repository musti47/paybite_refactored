import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaymentMethod, PaymentStatus } from '@prisma/client';

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService,
              private readonly events: EventEmitter2) {}

  // Dummy Stripe charge simulation
  private async chargeProvider(amount: number, provider: PaymentMethod) {
    return { id: 'ch_'+Date.now() };
  }

  async charge(args: { sessionId: string; amount: number; provider: PaymentMethod; idempotencyKey?: string; }) {
    const session = await this.prisma.session.findUnique({ where: { id: args.sessionId }});
    if (!session?.paymentEnabled) throw new ForbiddenException('Payment disabled');

    const charge = await this.chargeProvider(args.amount, args.provider);

    await this.prisma.payment.create({
      data: {
        sessionId: args.sessionId,
        amount: args.amount,
        providerRef: charge.id,
        status: PaymentStatus.SUCCESS,
        method: args.provider,
        idempotencyKey: args.idempotencyKey ?? charge.id,
      }
    });

    await this.prisma.session.update({
      where: { id: args.sessionId },
      data: { remainingAmount: { decrement: args.amount } },
    });

    const updated = await this.prisma.session.findUnique({ where: { id: args.sessionId }});
    if (updated.remainingAmount == 0) {
      await this.prisma.session.update({ where: { id: args.sessionId }, data: { status: 'CLOSED' }});
      this.events.emit('session.closed', args.sessionId);
    }
    return { ok: true };
  }
}

import { Injectable, NestInterceptor, ExecutionContext, CallHandler, ConflictException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = ctx.switchToHttp().getRequest();
    const key = request.headers['idempotency-key'] as string;
    if (!key) return next.handle();

    const exists = await this.prisma.payment.findUnique({ where: { idempotencyKey: key } });
    if (exists) throw new ConflictException('Duplicate request');
    request.idempotencyKey = key;
    return next.handle();
  }
}

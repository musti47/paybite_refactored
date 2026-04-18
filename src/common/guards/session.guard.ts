import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const request = ctx.switchToHttp().getRequest();
    const sid = request.headers['x-session-token'] as string;
    if (!sid) throw new ForbiddenException('Missing session token');

    const session = await this.prisma.session.findUnique({ where: { id: sid } });
    if (!session || session.status === 'CLOSED') {
      throw new ForbiddenException('Session closed');
    }
    if (session.expiresAt < new Date()) {
      throw new ForbiddenException('Session expired');
    }
    request.session = session;
    return true;
  }
}

import { Body, Controller, Post } from '@nestjs/common';
import { SessionsService } from './sessions.service';

@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) { }
  @Post('from-table-token')
  createFromTableToken(@Body() body: { token: string }) {
    return this.sessionsService.createFromTableToken(body.token);
  }
  @Post()
  create(@Body() body: { tableId: number }) {
    return this.sessionsService.create(body.tableId);
  }
}
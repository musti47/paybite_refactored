import {
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage('joinTable')
  handleJoinTable(@MessageBody() body: { tableId: number }) {
    return {
      ok: true,
      tableId: body.tableId,
    };
  }

  sendTableUpdate(tableId: number, payload: unknown) {
    this.server.emit(`table-${tableId}`, payload);
  }
}
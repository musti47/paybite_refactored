import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Delete,
  UseGuards,
  Req,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) { }

  @UseGuards(JwtAuthGuard)
  @Get()
  findAll(@Req() req) {
    return this.ordersService.findAll(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('table/:id')
  findByTable(
    @Param('id', ParseIntPipe) id: number,
    @Req() req,
  ) {
    return this.ordersService.findByTableId(id, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() body: { tableId: number }) {
    return this.ordersService.create(body.tableId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':orderId/items')
  addItem(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() body: { menuItemId: number; quantity: number; note?: string },
  ) {
    return this.ordersService.addItem(
      orderId,
      body.menuItemId,
      body.quantity,
      body.note,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  deleteOrder(@Param('id', ParseIntPipe) id: number) {
    return this.ordersService.delete(id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: string },
  ) {
    return this.ordersService.updateStatus(id, body.status);
  }

  @Get('token/:token')
  findByToken(@Param('token') token: string) {
    return this.ordersService.findByTableToken(token);
  }

  @Post('customer')
  createFromCustomer(
    @Body() body: {
      token: string;
      items: { menuItemId: number; quantity: number; note?: string }[];
    },
  ) {
    this.ordersService.createFromCustomer(body);
  }
}
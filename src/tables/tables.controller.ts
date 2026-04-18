import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
  Delete,
} from '@nestjs/common';
import { TablesService } from './tables.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@Controller('tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) { }

  @Get()
  findAll() {
    return this.tablesService.findAll();
  }

  @Post()
  create(@Body() body: { number: number; restaurantId: number }) {
    return this.tablesService.create(body.number, body.restaurantId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/enable-payment')
  enablePayment(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.enablePayment(id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/disable-payment')
  disablePayment(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.disablePayment(id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/clean')
  cleanTable(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.cleanTable(id);
  }

@Patch(':id/close-bill')
closeBill(@Param('id') id: string) {
  return this.tablesService.closeBill(Number(id));
}
  @Delete(':id')
  delete(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.delete(id);
  }
  @Patch(':id/request-bill')
  requestBill(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.requestBill(id);
  }
}
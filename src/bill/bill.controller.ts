import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { BillService } from './bill.service';

@Controller('bill')
export class BillController {
  constructor(private readonly billService: BillService) {}

  @Get('token/:token')
  getByToken(@Param('token') token: string) {
    return this.billService.getByToken(token);
  }

  @Get(':tableId')
  getTableBill(@Param('tableId', ParseIntPipe) tableId: number) {
    return this.billService.getTableBill(tableId);
  }
}
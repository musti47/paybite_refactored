import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentMethod, PaymentStatus } from '@prisma/client';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}
// Müşteri tarafında seçilen ürünlerin ödemesini alır
@Post('pay-items')
payItems(
  @Body() body: { tableId: number; itemIds: number[] },
) {
  return this.paymentsService.payItems(body.tableId, body.itemIds);
}
@Post()
create(@Body() body: { tableId: number; amount: number }) {
return this.paymentsService.create(body.tableId, body.amount);
}

  @Post(':id/success')
  markAsSucceeded(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { providerPaymentId?: string },
  ) {
    return this.paymentsService.markAsSucceeded(id, body.providerPaymentId);
  }

  @Post('split/equal')
  createEqualSplit(
    @Body() body: { tableId: number; personCount: number },
    
  ) {
    return this.paymentsService.createEqualSplit(body.tableId, body.personCount);
  }

  @Get('table/:tableId/pending-splits')
  findPendingSplits(
    @Param('tableId', ParseIntPipe) tableId: number,
  ) {
    return this.paymentsService.findPendingSplitPayments(tableId);
  }

  @Post(':id/manual')
  manualPay(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { method: PaymentMethod },
  ) {
    return this.paymentsService.markAsManual(id, body.method);
  }

  @Post('table/:tableId/manual-custom')
  manualCustom(
    @Param('tableId', ParseIntPipe) tableId: number,
    @Body() body: { amount: number; method: PaymentMethod },
  ) {
    return this.paymentsService.createManualCustomPayment(
      tableId,
      body.amount,
      body.method,
    );
  }

  @Post('table/:tableId/manual-settlement')
  manualSettlement(
    @Param('tableId', ParseIntPipe) tableId: number,
    @Body() body: { method: PaymentMethod },
  ) {
    return this.paymentsService.settleRemainingManually(
      tableId,
      body.method,
    );
  }

  @Patch('table/:tableId/cancel-split')
  cancelSplit(
    @Param('tableId', ParseIntPipe) tableId: number,
  ) {
    return this.paymentsService.cancelSplit(tableId);
  }

  @Post('webhook')
  webhook(
    @Body()
    body: {
      paymentId?: number;
      providerPaymentId?: string;
      status?: PaymentStatus;
    },
  ) {
    return this.paymentsService.webhook(body);
  }
}
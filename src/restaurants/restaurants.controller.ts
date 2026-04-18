import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { RestaurantsService } from './restaurants.service';

@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly restaurantsService: RestaurantsService) { }

  @Get()
  findAll() {
    return this.restaurantsService.findAll();
  }

  @Get(':id')
  findById(@Param('id', ParseIntPipe) id: number) {
    return this.restaurantsService.findById(id);
  }

  @Get('slug/:slug')
  findBySlug(@Param('slug') slug: string) {
    return this.restaurantsService.findBySlug(slug);
  }
  @Get(':id/settings')
  getSettings(@Param('id', ParseIntPipe) id: number) {
    return this.restaurantsService.getSettings(id);
  }
  @Post()
  create(@Body() body: { name: string; slug: string }) {
    return this.restaurantsService.create(body);
  }

  @Patch(':id/settings')
  updateSettings(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      splitEnabled?: boolean;
      manualCashEnabled?: boolean;
      manualPosEnabled?: boolean;
      customerCustomAmountEnabled?: boolean;
      fullSettlementEnabled?: boolean;
      waiterCustomAmountEnabled?: boolean;
      billRequestEnabled?: boolean;
      kitchenTicketEnabled?: boolean;
      bulkApproveEnabled?: boolean;
      cleaningFlowEnabled?: boolean;
      kitchenPrintEnabled?: boolean;
      requireWaiterApprovalForKitchenPrint?: boolean;
      kitchenPrintDelayMinutes?: number;
    },
  ) {
    return this.restaurantsService.updateSettings(id, body);
  }
}
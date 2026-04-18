import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { MenuService } from './menu.service';

@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get()
  getMenu(@Query('restaurantId', ParseIntPipe) restaurantId: number) {
    return this.menuService.getByRestaurant(restaurantId);
  }

  @Post('categories')
  createCategory(@Body() body: { name: string; restaurantId: number }) {
    return this.menuService.createCategory(body.name, body.restaurantId);
  }

  @Delete('categories/:id')
  deleteCategory(@Param('id', ParseIntPipe) id: number) {
    return this.menuService.deleteCategory(id);
  }

  @Post('items')
  createItem(
    @Body()
    body: {
      name: string;
      priceAmount: number;
      categoryId: number;
      restaurantId: number;
      description?: string;
    },
  ) {
    return this.menuService.createItem(body);
  }

  @Delete('items/:id')
  deleteItem(@Param('id', ParseIntPipe) id: number) {
    return this.menuService.deleteItem(id);
  }
}
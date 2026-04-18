import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MenuService {
  constructor(private prisma: PrismaService) {}

  async getByRestaurant(restaurantId: number) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    const categories = await this.prisma.menuCategory.findMany({
      where: {
        restaurantId,
        isAvailable: true,
      },
      include: {
        items: {
          where: { isAvailable: true },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: { id: 'asc' },
    });

    return {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      categories,
    };
  }

  async createCategory(name: string, restaurantId: number) {
    if (!name || !restaurantId) {
      throw new BadRequestException('name ve restaurantId gerekli');
    }

    return this.prisma.menuCategory.create({
      data: {
        name,
        restaurantId,
      },
    });
  }

  async deleteCategory(id: number) {
    const category = await this.prisma.menuCategory.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException('Kategori bulunamadı');
    }

    await this.prisma.menuItem.updateMany({
      where: { categoryId: id },
      data: { isAvailable: false },
    });

    return this.prisma.menuCategory.update({
      where: { id },
      data: { isAvailable: false },
    });
  }

  async createItem(data: {
    name: string;
    priceAmount: number;
    categoryId: number;
    restaurantId: number;
    description?: string;
  }) {
    if (!data.name || !data.priceAmount || !data.categoryId || !data.restaurantId) {
      throw new BadRequestException('Eksik alan var');
    }

    return this.prisma.menuItem.create({
      data: {
        name: data.name,
        priceAmount: data.priceAmount,
        categoryId: data.categoryId,
        restaurantId: data.restaurantId,
        description: data.description || null,
      },
    });
  }

  async deleteItem(id: number) {
    const item = await this.prisma.menuItem.findUnique({
      where: { id },
    });

    if (!item) {
      throw new NotFoundException('Ürün bulunamadı');
    }

    return this.prisma.menuItem.update({
      where: { id },
      data: {
        isAvailable: false,
      },
    });
  }
}
import { Module } from '@nestjs/common';
import { TablesGateway } from './tables.gateway';
import { TablesController } from './tables.controller';
import { TablesService } from './tables.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
@Module({
  imports: [PrismaModule, RealtimeModule, RestaurantsModule],
  controllers: [TablesController],
  providers: [TablesService,TablesGateway],
  exports: [TablesService],
})
export class TablesModule {}
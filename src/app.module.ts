import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SessionsModule } from './sessions/sessions.module';
import { MenuModule } from './menu/menu.module';
import { BillModule } from './bill/bill.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { TablesModule } from './tables/tables.module';
import { TablesGateway } from './tables/tables.gateway';
import { RestaurantsModule } from './restaurants/restaurants.module';
import { PrintService } from './print/print.service';
import { AuthModule } from './auth/auth.module';
import { ScheduleModule } from '@nestjs/schedule';
@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    RealtimeModule,
    SessionsModule,
    MenuModule,
    BillModule,
    OrdersModule,
    PaymentsModule,
    TablesModule,
    AuthModule,
   
  ],
  controllers: [AppController],
  providers: [AppService,PrintService, TablesGateway],
})
export class AppModule {}
import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { CheckinModule } from '../checkin/checkin.module.js';
import { DemoModule } from '../demo/demo.module.js';
import { MaintenanceMiddleware } from './maintenance.middleware.js';
import { MaintenanceService } from './maintenance.service.js';

@Module({
  imports: [CheckinModule, DemoModule],
  providers: [MaintenanceService],
})
export class MaintenanceModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Every route; the middleware itself decides which paths count
    consumer.apply(MaintenanceMiddleware).forRoutes('{*path}');
  }
}

import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module';
import { InventoryModule } from '../inventory/inventory.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
@Module({
  imports: [AvailabilityModule, InventoryModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}

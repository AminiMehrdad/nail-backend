import { Module } from '@nestjs/common';
import {
  AppointmentMaterialUsageController,
  InventoryAdminController,
} from './inventory.controller';
import { InventoryService } from './inventory.service';
@Module({
  controllers: [InventoryAdminController, AppointmentMaterialUsageController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}

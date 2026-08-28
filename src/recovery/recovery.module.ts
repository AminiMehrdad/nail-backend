import { Module } from '@nestjs/common';
import { PasswordRecoveryService } from './password-recovery.service';
import {
  DevelopmentResetDeliveryProvider,
  RESET_DELIVERY,
} from './reset-delivery.provider';
@Module({
  providers: [
    PasswordRecoveryService,
    { provide: RESET_DELIVERY, useClass: DevelopmentResetDeliveryProvider },
  ],
  exports: [PasswordRecoveryService],
})
export class RecoveryModule {}

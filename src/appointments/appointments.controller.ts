import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AppointmentsService } from './appointments.service';
import {
  AppointmentQueryDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointment.dto';
import { UserRole } from '@prisma/client';
type Actor = { id: string; role: UserRole };
@ApiTags('appointments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}
  @Post() create(
    @Body() dto: CreateAppointmentDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.appointments.create(dto, actor);
  }
  @Get() list(
    @Query() query: AppointmentQueryDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.appointments.list(query, actor);
  }
  @Get(':id') detail(@Param('id') id: string, @CurrentUser() actor: Actor) {
    return this.appointments.detail(id, actor);
  }
  @Patch(':id') update(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.appointments.update(id, dto, actor);
  }
  @Post(':id/cancel') cancel(
    @Param('id') id: string,
    @Body() dto: CancelAppointmentDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.appointments.cancel(id, dto, actor);
  }
}

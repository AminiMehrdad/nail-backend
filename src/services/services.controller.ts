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
import { UserRole } from '../auth/auth.constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/roles.decorator';
import {
  AssignServicesDto,
  CreateServiceDto,
  ServiceQueryDto,
  UpdateServiceDto,
} from './dto/service.dto';
import { ServicesService } from './services.service';

@ApiTags('services')
@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}
  @Get() active() {
    return this.services.active();
  }
}

@ApiTags('admin/services')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('admin')
export class AdminServicesController {
  constructor(private readonly services: ServicesService) {}
  @Get('services') list(@Query() query: ServiceQueryDto) {
    return this.services.list(query);
  }
  @Post('services') create(@Body() dto: CreateServiceDto) {
    return this.services.create(dto);
  }
  @Patch('services/:id') update(
    @Param('id') id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.services.update(id, dto);
  }
  @Get('employees/:id/services') assignments(@Param('id') id: string) {
    return this.services.getAssignments(id);
  }
  @Patch('employees/:id/services') assign(
    @Param('id') id: string,
    @Body() dto: AssignServicesDto,
  ) {
    return this.services.assign(id, dto);
  }
}

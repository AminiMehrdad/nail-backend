import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole, InventoryMovementType } from '@prisma/client';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { RateLimit } from '../common/rate-limit.decorator';
import {
  AdjustmentDto,
  CreateCountDto,
  CreateMaterialDto,
  DateRangeQueryDto,
  MaterialQueryDto,
  MovementQueryDto,
  PurchaseDto,
  RecordActualUsageDto,
  ReplaceRecipeDto,
  ReverseUsageDto,
  UpdateCountItemsDto,
  UpdateMaterialDto,
  UsageReportQueryDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';
import {
  AppointmentUsageResponseDto,
  InventorySummaryResponseDto,
  MaterialPageResponseDto,
  MaterialResponseDto,
  MovementPageResponseDto,
  ServiceMaterialCostResponseDto,
  StockChangeResponseDto,
} from './dto/inventory-response.dto';
type Actor = { id: string; role: UserRole };
@ApiTags('admin/inventory')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('admin')
export class InventoryAdminController {
  constructor(private readonly inventory: InventoryService) {}
  @Get('materials')
  @ApiOkResponse({ type: MaterialPageResponseDto })
  materials(@Query() query: MaterialQueryDto) {
    return this.inventory.listMaterials(query);
  }
  @Post('materials')
  @ApiCreatedResponse({ type: MaterialResponseDto })
  create(
    @Body() dto: CreateMaterialDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.createMaterial(dto, actor);
  }
  @Get('materials/:id')
  @ApiOkResponse({ type: MaterialResponseDto })
  material(@Param('id') id: string) {
    return this.inventory.material(id);
  }
  @Patch('materials/:id')
  @ApiOkResponse({ type: MaterialResponseDto })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMaterialDto,
  ) {
    return this.inventory.updateMaterial(id, dto);
  }
  @Post('materials/:id/purchases')
  @ApiCreatedResponse({ type: StockChangeResponseDto })
  @RateLimit({ limit: 60, ttlSeconds: 60 })
  purchase(
    @Param('id') id: string,
    @Body() dto: PurchaseDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.purchase(id, dto, actor);
  }
  @Post('materials/:id/adjustments')
  @ApiCreatedResponse({ type: StockChangeResponseDto })
  adjustment(
    @Param('id') id: string,
    @Body() dto: AdjustmentDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.adjust(id, dto, actor);
  }
  @Get('materials/:id/movements')
  @ApiOkResponse({ type: MovementPageResponseDto })
  materialMovements(
    @Param('id') id: string,
    @Query() query: MovementQueryDto,
  ) {
    return this.inventory.movements(query, id);
  }
  @Get('inventory/movements')
  @ApiOkResponse({ type: MovementPageResponseDto })
  movements(@Query() query: MovementQueryDto) {
    return this.inventory.movements(query);
  }
  @Post('inventory/movements/:id/reverse') reverse(
    @Param('id') id: string,
    @Body() dto: ReverseUsageDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.reverseMovement(id, dto.reason, actor);
  }
  @Get('services/:serviceId/materials') recipe(@Param('serviceId') id: string) {
    return this.inventory.recipe(id);
  }
  @Put('services/:serviceId/materials') replaceRecipe(
    @Param('serviceId') id: string,
    @Body() dto: ReplaceRecipeDto,
  ) {
    return this.inventory.replaceRecipe(id, dto);
  }
  @Get('services/:serviceId/material-cost')
  @ApiOkResponse({ type: ServiceMaterialCostResponseDto })
  serviceCost(
    @Param('serviceId') id: string,
  ) {
    return this.inventory.serviceCost(id);
  }
  @Post('inventory/counts') createCount(
    @Body() dto: CreateCountDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.createCount(dto, actor);
  }
  @Get('inventory/counts/:id') count(@Param('id') id: string) {
    return this.inventory.count(id);
  }
  @Patch('inventory/counts/:id/items') countItems(
    @Param('id') id: string,
    @Body() dto: UpdateCountItemsDto,
  ) {
    return this.inventory.updateCount(id, dto);
  }
  @Post('inventory/counts/:id/finalize') finalizeCount(
    @Param('id') id: string,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.finalizeCount(id, actor);
  }
  @Get('inventory/summary')
  @ApiOkResponse({ type: InventorySummaryResponseDto })
  summary(@Query() query: DateRangeQueryDto) {
    return this.inventory.summary(query);
  }
  @Get('inventory/reports/usage') usage(@Query() query: UsageReportQueryDto) {
    return this.inventory.usageReport(query);
  }
  @Get('inventory/reports/purchases') purchases(
    @Query() query: DateRangeQueryDto,
  ) {
    return this.inventory.movementReport(query, [
      InventoryMovementType.PURCHASE,
    ]);
  }
  @Get('inventory/reports/waste') waste(@Query() query: DateRangeQueryDto) {
    return this.inventory.movementReport(query, [InventoryMovementType.WASTE]);
  }
}

@ApiTags('appointment-material-usage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.EMPLOYEE, UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('appointments/:appointmentId/material-usage')
export class AppointmentMaterialUsageController {
  constructor(private readonly inventory: InventoryService) {}
  @Get()
  @ApiOkResponse({ type: AppointmentUsageResponseDto })
  get(@Param('appointmentId') id: string, @CurrentUser() actor: Actor) {
    return this.inventory.appointmentUsage(id, actor);
  }
  @Put() put(
    @Param('appointmentId') id: string,
    @Body() dto: RecordActualUsageDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.recordActual(id, dto, actor);
  }
  @Post('reverse') @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN) reverse(
    @Param('appointmentId') id: string,
    @Body() dto: ReverseUsageDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.inventory.reverseAppointmentUsage(id, dto, actor);
  }
}

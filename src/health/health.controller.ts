import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}
  @Get('live') live() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
  @Get('ready') async ready() {
    const checks = { postgres: false, redis: false };
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.postgres = true;
    } catch {
      checks.postgres = false;
    }
    try {
      checks.redis = await this.redis.ping();
    } catch {
      checks.redis = false;
    }
    if (!checks.postgres || !checks.redis)
      throw new ServiceUnavailableException({ status: 'not_ready', checks });
    return { status: 'ready', checks };
  }
}

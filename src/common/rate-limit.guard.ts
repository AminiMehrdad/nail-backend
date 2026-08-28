import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { createHash } from 'crypto';
import { RedisService } from '../redis/redis.service';
import { RATE_LIMIT_KEY, RateLimitOptions } from './rate-limit.decorator';
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const identity = request.ip || request.socket.remoteAddress || 'unknown';
    const key = createHash('sha256')
      .update(`${request.method}:${request.path}:${identity}`)
      .digest('hex');
    if (await this.redis.hitRateLimit(key, options.limit, options.ttlSeconds))
      throw new HttpException('Too many requests', 429);
    return true;
  }
}

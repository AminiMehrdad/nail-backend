import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { createHash } from 'crypto';
import { REDIS_CLIENT } from './redis.constants';

@Injectable()
export class RedisService implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private refreshKey(userId: string, jti: string): string {
    return `refresh:${userId}:${jti}`;
  }

  async storeRefreshToken(
    userId: string,
    jti: string,
    token: string,
    ttlSeconds: number,
  ): Promise<void> {
    await this.client.set(
      this.refreshKey(userId, jti),
      this.hash(token),
      'EX',
      ttlSeconds,
    );
  }

  async isRefreshTokenValid(
    userId: string,
    jti: string,
    token: string,
  ): Promise<boolean> {
    const stored = await this.client.get(this.refreshKey(userId, jti));
    if (!stored) return false;
    return stored === this.hash(token);
  }

  async consumeRefreshToken(
    userId: string,
    jti: string,
    token: string,
  ): Promise<boolean> {
    const result = await this.client.eval(
      `local stored = redis.call('GET', KEYS[1])
       if stored and stored == ARGV[1] then
         redis.call('DEL', KEYS[1])
         return 1
       end
       return 0`,
      1,
      this.refreshKey(userId, jti),
      this.hash(token),
    );
    return result === 1;
  }

  async revokeRefreshToken(userId: string, jti: string): Promise<void> {
    await this.client.del(this.refreshKey(userId, jti));
  }

  async revokeAllRefreshTokens(userId: string): Promise<void> {
    let cursor = '0';
    do {
      const [next, keys] = await this.client.scan(
        cursor,
        'MATCH',
        `refresh:${userId}:*`,
        'COUNT',
        100,
      );
      cursor = next;
      if (keys.length) await this.client.del(...keys);
    } while (cursor !== '0');
  }

  async hitRateLimit(
    key: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const count = await this.client.incr(`rate:${key}`);
    if (count === 1) await this.client.expire(`rate:${key}`, ttlSeconds);
    return count > limit;
  }

  async ping(): Promise<boolean> {
    return (await this.client.ping()) === 'PONG';
  }
  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}

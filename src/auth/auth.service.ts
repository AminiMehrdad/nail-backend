import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { RedisService } from '../redis/redis.service';
import { UsersService } from '../users/users.service';

type RefreshPayload = {
  sub: string;
  jti: string;
  type: 'refresh';
  exp: number;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  async register(dto: { phoneNumber: string; password: string; name: string }) {
    const user = await this.users.createCustomer(dto);
    return this.issue(user);
  }

  async login(phoneNumber: string, password: string) {
    const user = await this.users.findByPhoneNumber(phoneNumber);
    if (
      !user ||
      !user.authCredential ||
      !user.isActive ||
      !(await bcrypt.compare(password, user.authCredential.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid phone number or password');
    }
    return this.issue(user);
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const consumed = await this.redis.consumeRefreshToken(
      payload.sub,
      payload.jti,
      refreshToken,
    );
    if (!consumed) throw new UnauthorizedException('Invalid refresh session');

    const user = await this.users.findById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid refresh session');
    }
    return this.issue(user);
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    try {
      const payload = await this.verifyRefreshToken(refreshToken);
      await this.redis.revokeRefreshToken(payload.sub, payload.jti);
    } catch {
      // Logout is intentionally idempotent; the cookie is cleared by the caller.
    }
  }

  private async verifyRefreshToken(token: string): Promise<RefreshPayload> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshPayload>(token, {
        secret: this.config.getOrThrow<string>('jwt.refreshSecret'),
      });
      if (payload.type !== 'refresh' || !payload.jti) throw new Error();
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid refresh session');
    }
  }

  private async issue(user: {
    id: string;
    phoneNumber: string;
    role: string;
    name?: string | null;
  }) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      phoneNumber: user.phoneNumber,
      role: user.role,
    });
    const jti = randomUUID();
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, jti, type: 'refresh' },
      {
        secret: this.config.getOrThrow<string>('jwt.refreshSecret'),
        expiresIn: (this.config.get<string>('jwt.refreshExpiresIn') ??
          '7d') as JwtSignOptions['expiresIn'],
      },
    );
    const decoded = this.jwt.decode<{ exp: number }>(refreshToken);
    const ttlSeconds = decoded.exp - Math.floor(Date.now() / 1000);
    await this.redis.storeRefreshToken(user.id, jti, refreshToken, ttlSeconds);
    return {
      accessToken,
      refreshToken,
      refreshTokenExpiresAt: new Date(decoded.exp * 1000),
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        role: user.role,
      },
    };
  }
}

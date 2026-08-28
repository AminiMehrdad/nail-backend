import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RedisService } from '../redis/redis.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn().mockResolvedValue(true),
}));

describe('AuthService refresh sessions', () => {
  const user = {
    id: 'user-1',
    phoneNumber: '+989121234567',
    name: 'Test User',
    role: 'CUSTOMER',
    isActive: true,
  };

  it('rotates a refresh token and rejects replay of the consumed token', async () => {
    const users = {
      findByPhoneNumber: jest.fn().mockResolvedValue({
        ...user,
        authCredential: { passwordHash: 'test-hash' },
      }),
      findById: jest.fn().mockResolvedValue(user),
    };
    const sessions = new Map<string, string>();
    const redis = {
      storeRefreshToken: jest.fn(
        (_userId: string, jti: string, token: string) => {
          sessions.set(jti, token);
          return Promise.resolve();
        },
      ),
      consumeRefreshToken: jest.fn(
        (_userId: string, jti: string, token: string) => {
          if (sessions.get(jti) !== token) return Promise.resolve(false);
          sessions.delete(jti);
          return Promise.resolve(true);
        },
      ),
      revokeRefreshToken: jest.fn(),
    };
    const config = new ConfigService({
      jwt: {
        refreshSecret: 'refresh-secret-for-tests',
        refreshExpiresIn: '7d',
      },
    });
    const service = new AuthService(
      users as unknown as UsersService,
      new JwtService({
        secret: 'access-secret-for-tests',
        signOptions: { expiresIn: '15m' },
      }),
      config,
      redis as unknown as RedisService,
    );

    const login = await service.login(user.phoneNumber, 'password123');
    const rotated = await service.refresh(login.refreshToken);

    expect(rotated.refreshToken).not.toBe(login.refreshToken);
    await expect(service.refresh(login.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(redis.consumeRefreshToken).toHaveBeenCalledTimes(2);
  });
});

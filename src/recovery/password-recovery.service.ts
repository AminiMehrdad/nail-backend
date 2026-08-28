import {
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ConfirmResetDto } from './dto/recovery.dto';
import { Inject } from '@nestjs/common';
import { RESET_DELIVERY } from './reset-delivery.provider';
import type { ResetDeliveryProvider } from './reset-delivery.provider';
@Injectable()
export class PasswordRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    @Inject(RESET_DELIVERY) private readonly delivery: ResetDeliveryProvider,
  ) {}
  async request(phoneNumber: string) {
    const key = this.hash(phoneNumber);
    if (
      await this.redis.hitRateLimit(
        `reset-request:${key}`,
        this.config.get<number>('recovery.requestLimit') ?? 3,
        3600,
      )
    )
      throw new HttpException('Too many reset requests', 429);
    const user = await this.prisma.user.findUnique({ where: { phoneNumber } });
    let developmentCode: string | undefined;
    if (user?.isActive) {
      const code = randomInt(0, 1000000).toString().padStart(6, '0');
      const tokenHash = this.hash(`${user.id}:${code}`);
      await this.prisma.passwordResetChallenge.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(
            Date.now() +
              (this.config.get<number>('recovery.ttlMinutes') ?? 10) * 60000,
          ),
        },
      });
      await this.delivery.send(phoneNumber, code);
      if (this.config.get<string>('nodeEnv') !== 'production')
        developmentCode = code;
    }
    return {
      message: 'If the account exists, a reset code has been sent.',
      ...(developmentCode && { developmentCode }),
    };
  }
  async confirm(dto: ConfirmResetDto) {
    const rateKey = this.hash(dto.phoneNumber);
    if (await this.redis.hitRateLimit(`reset-confirm:${rateKey}`, 10, 3600))
      throw new HttpException('Too many reset attempts', 429);
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber: dto.phoneNumber },
    });
    if (!user?.isActive)
      throw new UnauthorizedException('Invalid or expired reset code');
    const challenge = await this.prisma.passwordResetChallenge.findFirst({
      where: { userId: user.id, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (
      !challenge ||
      challenge.expiresAt <= new Date() ||
      challenge.failedAttempts >=
        (this.config.get<number>('recovery.maxAttempts') ?? 5) ||
      challenge.tokenHash !== this.hash(`${user.id}:${dto.code}`)
    ) {
      if (challenge)
        await this.prisma.passwordResetChallenge.update({
          where: { id: challenge.id },
          data: { failedAttempts: { increment: 1 } },
        });
      throw new UnauthorizedException('Invalid or expired reset code');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    await this.prisma.$transaction([
      this.prisma.authCredential.update({
        where: { userId: user.id },
        data: { passwordHash },
      }),
      this.prisma.passwordResetChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      }),
      this.prisma.passwordResetChallenge.updateMany({
        where: { userId: user.id, consumedAt: null, id: { not: challenge.id } },
        data: { consumedAt: new Date() },
      }),
    ]);
    await this.redis.revokeAllRefreshTokens(user.id);
    return { message: 'Password reset successfully' };
  }
  private hash(value: string) {
    return createHash('sha256')
      .update(`${this.config.getOrThrow<string>('recovery.pepper')}:${value}`)
      .digest('hex');
  }
}

import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { REFRESH_TOKEN_COOKIE } from './auth.constants';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { PasswordRecoveryService } from '../recovery/password-recovery.service';
import { ConfirmResetDto, RequestResetDto } from '../recovery/dto/recovery.dto';
import { RateLimit } from '../common/rate-limit.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly recovery: PasswordRecoveryService,
  ) {}

  @Post('register') @RateLimit({ limit: 5, ttlSeconds: 60 }) async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respondWithSession(await this.auth.register(dto), response);
  }

  @Post('password-reset/request')
  @RateLimit({ limit: 5, ttlSeconds: 3600 })
  @HttpCode(HttpStatus.ACCEPTED)
  requestReset(@Body() dto: RequestResetDto) {
    return this.recovery.request(dto.phoneNumber);
  }

  @Post('password-reset/confirm')
  @RateLimit({ limit: 10, ttlSeconds: 3600 })
  @HttpCode(HttpStatus.OK)
  confirmReset(@Body() dto: ConfirmResetDto) {
    return this.recovery.confirm(dto);
  }

  @Post('login') @RateLimit({ limit: 5, ttlSeconds: 60 }) async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respondWithSession(
      await this.auth.login(dto.phoneNumber, dto.password),
      response,
    );
  }

  @Post('refresh')
  @RateLimit({ limit: 10, ttlSeconds: 60 })
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = this.readRefreshCookie(request);
    if (!token) throw new UnauthorizedException('Invalid refresh session');
    return this.respondWithSession(await this.auth.refresh(token), response);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(this.readRefreshCookie(request));
    response.clearCookie(REFRESH_TOKEN_COOKIE, this.cookieOptions());
  }

  private respondWithSession<
    T extends { refreshToken: string; refreshTokenExpiresAt: Date },
  >(
    session: T,
    response: Response,
  ): Omit<T, 'refreshToken' | 'refreshTokenExpiresAt'> {
    response.cookie(REFRESH_TOKEN_COOKIE, session.refreshToken, {
      ...this.cookieOptions(),
      expires: session.refreshTokenExpiresAt,
    });
    const {
      refreshToken: _refreshToken,
      refreshTokenExpiresAt: _refreshTokenExpiresAt,
      ...body
    } = session;
    void _refreshToken;
    void _refreshTokenExpiresAt;
    return body;
  }

  private readRefreshCookie(request: Request): string | undefined {
    const cookie = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim().split('='))
      .find(([name]) => name === REFRESH_TOKEN_COOKIE);
    if (!cookie) return undefined;
    try {
      return decodeURIComponent(cookie.slice(1).join('='));
    } catch {
      return undefined;
    }
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.get<string>('nodeEnv') === 'production',
      sameSite: 'strict' as const,
      path: '/auth',
    };
  }
}

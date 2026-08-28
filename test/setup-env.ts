import 'dotenv/config';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://platform_user:platform_pass@127.0.0.1:5432/platform_db';
process.env.REDIS_HOST ??= '127.0.0.1';
process.env.REDIS_PORT = process.env.REDIS_HOST_PORT ?? '6380';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-long-enough';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-long-enough';
process.env.RESET_TOKEN_PEPPER ??= 'test-reset-pepper-long-enough';

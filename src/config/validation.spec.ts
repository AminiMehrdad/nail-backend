import { validationSchema } from './validation';

const baseEnvironment = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/app',
  REDIS_HOST: 'localhost',
  JWT_ACCESS_SECRET: 'access-secret-long-enough',
  JWT_REFRESH_SECRET: 'refresh-secret-long-enough',
  RESET_TOKEN_PEPPER: 'reset-pepper-long-enough',
};

describe('environment validation', () => {
  it('requires explicit CORS origins in production', () => {
    const result = validationSchema.validate({
      ...baseEnvironment,
      NODE_ENV: 'production',
    });

    expect(result.error?.message).toContain('CORS_ORIGINS');
  });

  it('accepts a comma-separated list of exact production origins', () => {
    const result = validationSchema.validate({
      ...baseEnvironment,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.example.com,https://admin.example.com',
    });

    expect(result.error).toBeUndefined();
  });
});

import * as Joi from 'joi';

const corsOrigins = Joi.string().custom(
  (value: string, helpers: Joi.CustomHelpers) => {
    const origins = value.split(',').map((origin) => origin.trim());
    const valid = origins.every((origin) => {
      try {
        const url = new URL(origin);
        return (
          (url.protocol === 'https:' || url.protocol === 'http:') &&
          url.origin === origin
        );
      } catch {
        return false;
      }
    });
    return valid ? value : helpers.error('string.uri');
  },
  'comma-separated HTTP origins',
);

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().default(3000),
  CORS_ORIGINS: Joi.when('NODE_ENV', {
    is: 'production',
    then: corsOrigins.trim().min(1).required(),
    otherwise: corsOrigins.allow('').optional(),
  }),

  DATABASE_URL: Joi.string().uri().required(),
  POSTGRES_USER: Joi.string().optional(),
  POSTGRES_PASSWORD: Joi.string().allow('').optional(),
  POSTGRES_DB: Joi.string().optional(),

  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  THROTTLE_TTL: Joi.number().default(60),
  THROTTLE_LIMIT: Joi.number().default(5),
  BOOKING_INTERVAL_MINUTES: Joi.number().integer().min(5).max(60).default(15),
  BOOKING_HORIZON_DAYS: Joi.number().integer().min(1).max(365).default(90),
  RESET_TOKEN_PEPPER: Joi.string().min(16).required(),
  RESET_CODE_TTL_MINUTES: Joi.number().integer().min(5).max(60).default(10),
  RESET_CODE_MAX_ATTEMPTS: Joi.number().integer().min(1).max(10).default(5),
  RESET_REQUEST_LIMIT_PER_HOUR: Joi.number()
    .integer()
    .min(1)
    .max(20)
    .default(3),
  INVENTORY_ALLOW_NEGATIVE_STOCK: Joi.boolean().default(false),
});

export default () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  cors: {
    origins: (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },

  database: {
    url: process.env.DATABASE_URL,
  },

  redis: {
    host: process.env.REDIS_HOST,
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN,
  },

  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '5', 10),
  },
  booking: {
    intervalMinutes: parseInt(process.env.BOOKING_INTERVAL_MINUTES ?? '15', 10),
    horizonDays: parseInt(process.env.BOOKING_HORIZON_DAYS ?? '90', 10),
  },
  recovery: {
    pepper: process.env.RESET_TOKEN_PEPPER,
    ttlMinutes: parseInt(process.env.RESET_CODE_TTL_MINUTES ?? '10', 10),
    maxAttempts: parseInt(process.env.RESET_CODE_MAX_ATTEMPTS ?? '5', 10),
    requestLimit: parseInt(process.env.RESET_REQUEST_LIMIT_PER_HOUR ?? '3', 10),
  },
  inventory: {
    allowNegativeStock: process.env.INVENTORY_ALLOW_NEGATIVE_STOCK === 'true',
  },
});

const path = require('path');

const int = (value, fallback) => (Number.isFinite(Number(value)) && value !== '' ? Number(value) : fallback);
const list = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const config = {
    production,
    port: int(env.PORT, 2000),
    databaseUrl: env.DATABASE_CONNECTION,
    sessionSecret: env.SESSION_SECRET,
    otpSecret: env.OTP_SECRET || env.SESSION_SECRET,
    redisUrl: env.REDIS_URL || null,
    trustProxy: int(env.TRUST_PROXY, 0),
    origins: list(env.APP_ORIGINS),
    defaultCountry: env.DEFAULT_COUNTRY || undefined,
    publicDirectory: env.PUBLIC_DIRECTORY === 'true',
    uploadsDir: path.resolve(env.UPLOADS_DIR || 'uploads'),
    storageDir: path.resolve(env.STORAGE_DIR || 'storage'),
    sms: {
      provider: env.SMS_PROVIDER || 'console',
      twilio: { sid: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM },
    },
    limits: {
      discoveryBatch: int(env.DISCOVERY_BATCH_LIMIT, 500),
      discoveryDaily: int(env.DISCOVERY_DAILY_LIMIT, 2000),
      authPer15Min: int(env.AUTH_RATE_LIMIT, 20),
      otpPerHour: int(env.OTP_IP_RATE_LIMIT, 10),
      apiPerMinute: int(env.API_RATE_LIMIT, 600),
    },
  };

  if (!config.databaseUrl) throw new Error('DATABASE_CONNECTION is required');
  if (!config.sessionSecret) throw new Error('SESSION_SECRET is required');
  if (production && config.sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  if (production && config.sms.provider !== 'twilio') throw new Error('SMS_PROVIDER must be a real provider in production');
  return config;
}

module.exports = { loadConfig };

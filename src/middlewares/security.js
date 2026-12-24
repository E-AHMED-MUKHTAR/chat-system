const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { forbidden, tooMany } = require('../exceptions/AppError');

function isAllowedOrigin(origin, host, config) {
  if (!origin) return true; // non-browser clients; browsers are also covered by SameSite cookies
  if (config.origins.includes(origin)) return true;
  try { return new URL(origin).host === host; } catch { return false; }
}

function securityMiddleware(config) {
  return [
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:', 'blob:'],
          'upgrade-insecure-requests': config.production ? [] : null,
        },
      },
      hsts: config.production,
    }),
    cors({ origin: config.origins.length ? config.origins : false, credentials: true }),
    (req, res, next) => {
      const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      next(safe || isAllowedOrigin(req.get('origin'), req.get('host'), config) ? undefined : forbidden('Cross-origin request blocked'));
    },
  ];
}

/** Uses Redis when configured, so limits hold across instances. */
function createLimiterFactory(redisClient) {
  return (name, windowMs, limit, keyGenerator) => {
    const options = {
      windowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res, next) => next(tooMany('Too many requests. Please try again later.')),
    };
    if (keyGenerator) options.keyGenerator = keyGenerator;
    if (redisClient) {
      const { RedisStore } = require('rate-limit-redis');
      options.store = new RedisStore({ prefix: `rl:${name}:`, sendCommand: (...args) => redisClient.sendCommand(args) });
    }
    return rateLimit(options);
  };
}

module.exports = { securityMiddleware, createLimiterFactory, isAllowedOrigin };

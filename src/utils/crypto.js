const crypto = require('crypto');

const randomCode = (length) => String(crypto.randomInt(0, 10 ** length)).padStart(length, '0');
const hmac = (secret, ...parts) => crypto.createHmac('sha256', secret).update(parts.join('|')).digest('hex');
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const randomName = () => crypto.randomBytes(16).toString('hex');

module.exports = { randomCode, hmac, safeEqual, randomName };

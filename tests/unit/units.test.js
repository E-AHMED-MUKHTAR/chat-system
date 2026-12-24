const test = require('node:test');
const assert = require('node:assert/strict');
const { toE164 } = require('../../src/utils/phone');
const { detectType } = require('../../src/infrastructure/storage/fileStorage');
const { loadConfig } = require('../../src/config/env');
const { createOtpService } = require('../../src/modules/auth/otp.service');

test('phone numbers are normalised to E.164', () => {
  assert.equal(toE164('+20 100 123 4567'), '+201001234567');
  assert.equal(toE164('0100 123 4567', 'EG'), '+201001234567');
  assert.equal(toE164('(415) 555-2671', 'US'), '+14155552671');
});

test('invalid phone numbers are rejected', () => {
  for (const input of ['', '12345', 'hello', '01001234567', { $ne: null }]) assert.equal(toE164(input), null);
});

test('file type comes from content, not the filename', () => {
  assert.equal(detectType(Buffer.from('<script>alert(1)</script>'), 'a.png'), null);
  assert.equal(detectType(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'a.exe').mime, 'image/png');
});

test('production refuses weak secrets and the console SMS provider', () => {
  const env = { NODE_ENV: 'production', DATABASE_CONNECTION: 'x', SESSION_SECRET: 's'.repeat(32) };
  assert.throws(() => loadConfig(env), /SMS_PROVIDER/);
  assert.throws(() => loadConfig({ ...env, SESSION_SECRET: 'short' }), /32/);
});

test('the OTP service stores a hash, never the code', async () => {
  let stored; let text;
  const service = createOtpService({
    secret: 'k',
    otps: { reserveSend: async () => true, setCode: async (p, hash) => { stored = hash; } },
    sms: { send: async (to, body) => { text = body; } },
  });
  await service.request('+201001234567', 'login');
  const code = /\d{6}/.exec(text)[0];
  assert.match(stored, /^[a-f0-9]{64}$/);
  assert.ok(!stored.includes(code));
});

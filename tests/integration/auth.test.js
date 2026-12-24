const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startApp, PNG } = require('../helpers');

let ctx;
test.before(async () => { ctx = await startApp(); });
test.after(async () => { await ctx.stop(); });

test('phone registration, sign-out and sign-in', async () => {
  const user = await ctx.phoneUser('+201001234567', 'Ann');
  assert.equal(user.user.phone, '+201001234567');
  await user.get('/logout').expect(302);
  await user.get('/api/me').expect(401);

  await mongoose.model('Otp').deleteMany({}); // skip the resend cooldown
  await user.post('/api/auth/otp/request').send({ phone: '01001234567', country: 'EG' }).expect(200);
  const { body } = await user.post('/api/auth/otp/verify').send({ phone: '+201001234567', code: ctx.lastCode() }).expect(200);
  assert.equal(body.needsProfile, false);
  await user.get('/api/me').expect(200);
});

test('codes are hashed, single use, and limited to five attempts', async () => {
  const client = ctx.agent();
  const phone = '+201101234567';
  await client.post('/api/auth/otp/request').send({ phone }).expect(200);
  const code = ctx.lastCode();
  const record = await mongoose.model('Otp').findOne({ phone }).lean();
  assert.ok(!JSON.stringify(record).includes(code));

  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) await client.post('/api/auth/otp/verify').send({ phone, code: wrong }).expect(400);
  await client.post('/api/auth/otp/verify').send({ phone, code }).expect(400);
});

test('resend cooldown, expiry and single use', async () => {
  const client = ctx.agent();
  const phone = '+201201234567';
  await client.post('/api/auth/otp/request').send({ phone }).expect(200);
  await client.post('/api/auth/otp/request').send({ phone }).expect(429);
  const code = ctx.lastCode();
  await client.post('/api/auth/otp/verify').send({ phone, code }).expect(200);
  await client.post('/api/auth/otp/verify').send({ phone, code }).expect(400);

  await mongoose.model('Otp').deleteMany({});
  await client.post('/api/auth/otp/request').send({ phone }).expect(200);
  await mongoose.model('Otp').updateOne({ phone }, { expiresAt: new Date(Date.now() - 1000) });
  await client.post('/api/auth/otp/verify').send({ phone, code: ctx.lastCode() }).expect(400);
});

test('no more than five codes per number per hour', async () => {
  const phone = '+201501234567';
  const Otp = mongoose.model('Otp');
  for (let i = 0; i < 5; i += 1) {
    await ctx.agent().post('/api/auth/otp/request').send({ phone }).expect(200);
    await Otp.updateOne({ phone }, { lastSentAt: new Date(0) });
  }
  await ctx.agent().post('/api/auth/otp/request').send({ phone }).expect(429);
});

test('registration needs a verified phone, and invalid input is rejected', async () => {
  await ctx.agent().post('/api/auth/register').send({ name: 'Eve' }).expect(400);
  await ctx.agent().post('/api/auth/otp/request').send({ phone: '123' }).expect(400);
  await ctx.agent().post('/api/auth/otp/request').send({ phone: { $ne: null } }).expect(400);
});

test('original email sign-up, sign-in and phone verification still work', async () => {
  const client = ctx.agent();
  const signup = await client.post('/signup').field('name', 'Old').field('email', 'old@x.com')
    .field('password', 'password123').field('phone', '01001112222').attach('image', PNG, 'me.png');
  assert.equal(signup.headers.location, '/login');

  const bad = await client.post('/sign_in').type('form').send({ email: 'old@x.com', password: 'nope' });
  assert.equal(bad.headers.location, '/login');
  const good = await client.post('/sign_in').type('form').send({ email: 'old@x.com', password: 'password123' });
  assert.equal(good.headers.location, '/home');

  const me = (await client.get('/api/me').expect(200)).body.user;
  assert.equal(me.phone, null);
  assert.equal(me.password, undefined);
  await client.get(me.image).expect(200);

  await client.post('/api/me/phone/request').send({ phone: '01001112222', country: 'EG' }).expect(200);
  const linked = await client.post('/api/me/phone/verify').send({ phone: '+201001112222', code: ctx.lastCode() }).expect(200);
  assert.equal(linked.body.user.phone, '+201001112222');
});

test('security: protected pages, cross-origin posts and headers', async () => {
  assert.equal((await ctx.agent().get('/home')).headers.location, '/login');
  await ctx.agent().post('/api/auth/otp/request').set('Origin', 'https://evil.example').send({ phone: '+201001234567' }).expect(403);
  const page = await ctx.agent().get('/login').expect(200);
  assert.ok(page.headers['content-security-policy']);
  await ctx.agent().post('/save-chat').send({ receiver_id: 'a'.repeat(24), message: 'x' }).expect(401);
});

test('the browser assets the client depends on are served', async () => {
  for (const url of ['/vendor/libphonenumber.js', '/css/app.css', '/js/app/main.js']) await ctx.agent().get(url).expect(200);
});

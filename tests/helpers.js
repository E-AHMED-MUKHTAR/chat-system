const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const { loadConfig } = require('../src/config/env');
const { createSmsProvider } = require('../src/infrastructure/sms');
const { start } = require('../src/server');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Uses MONGO_URL_TEST when set, otherwise an in-memory MongoDB. */
async function startApp(env = {}) {
  let memory;
  let url = process.env.MONGO_URL_TEST;
  if (!url) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memory = await MongoMemoryServer.create();
    url = memory.getUri();
  }
  const name = `chat_test_${process.pid}_${Date.now()}`;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'chat-'));
  const config = loadConfig({
    DATABASE_CONNECTION: url.replace(/\/?(\?.*)?$/, `/${name}$1`), SESSION_SECRET: 'test-secret', SMS_PROVIDER: 'memory',
    UPLOADS_DIR: path.join(tmp, 'uploads'), STORAGE_DIR: path.join(tmp, 'storage'), AUTH_RATE_LIMIT: '1000',
    OTP_IP_RATE_LIMIT: '1000', ...env,
  });
  config.port = 0;
  const sms = createSmsProvider(config.sms);
  const app = await start(config, { sms });
  const base = `http://127.0.0.1:${app.port}`;
  const sockets = [];

  const agent = () => request.agent(app.server);
  const lastCode = () => /code is (\d{6})/.exec(sms.outbox.at(-1).text)[1];

  async function phoneUser(phone, userName) {
    const client = agent();
    await client.post('/api/auth/otp/request').send({ phone }).expect(200);
    await client.post('/api/auth/otp/verify').send({ phone, code: lastCode() }).expect(200);
    const { body } = await client.post('/api/auth/register').send({ name: userName }).expect(201);
    client.user = body.user;
    return client;
  }

  async function socketFor(client) {
    const res = await client.get('/api/me').expect(200);
    const cookie = res.headers['set-cookie']?.[0] || client.jar.getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false }).toValueString();
    const socket = connect(`${base}/user-namespace`, { extraHeaders: { cookie: cookie.split(';')[0] }, transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    await new Promise((resolve, reject) => socket.once('connect', resolve).once('connect_error', reject));
    return socket;
  }

  /** Adds each other through contact discovery and opens a conversation. */
  async function befriend(a, b) {
    await a.post('/api/contacts/consent').expect(204);
    await a.post('/api/contacts/discover').send({ phones: [b.user.phone] }).expect(200);
    const { body } = await a.post('/api/conversations').send({ userId: b.user.id }).expect(201);
    return body.conversation.id;
  }

  async function stop() {
    sockets.forEach((s) => s.close());
    await new Promise((r) => setTimeout(r, 150));
    await mongoose.connection.db.dropDatabase();
    await app.stop();
    await memory?.stop();
    await fs.rm(tmp, { recursive: true, force: true });
  }

  return { app, base, config, sms, agent, lastCode, phoneUser, socketFor, befriend, stop };
}

const once = (socket, event, ms = 3000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), ms);
  socket.once(event, (data) => { clearTimeout(timer); resolve(data); });
});

module.exports = { startApp, once, PNG };

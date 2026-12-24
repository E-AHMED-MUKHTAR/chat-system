const http = require('http');
const mongoose = require('mongoose');
const { loadConfig } = require('./config/env');
const { connectDatabase } = require('./config/database');
const { migrateLegacyMessages } = require('./config/migrate');
const { createApp } = require('./app');
const { createSocketGateway } = require('./events/socketGateway');
const users = require('./modules/users/user.repository');

async function connectRedis(url) {
  const { createClient } = require('redis');
  const { createAdapter } = require('@socket.io/redis-adapter');
  const client = createClient({ url });
  const subscriber = client.duplicate();
  for (const c of [client, subscriber]) c.on('error', (error) => console.error('Redis:', error.message));
  await Promise.all([client.connect(), subscriber.connect()]);
  return { client, subscriber, adapter: createAdapter(client, subscriber) };
}

async function start(config, overrides = {}) {
  await connectDatabase(config.databaseUrl);
  await migrateLegacyMessages();
  const redis = config.redisUrl ? await connectRedis(config.redisUrl) : null;
  // With one instance, anyone still marked online is left over from a previous run.
  if (!redis) await users.setAllOffline();

  const { app, socketDeps } = createApp(config, { ...overrides, redisClient: redis?.client });
  const server = http.createServer(app);
  const io = createSocketGateway(server, { ...socketDeps, adapter: redis?.adapter });
  await new Promise((resolve, reject) => server.once('error', reject).listen(config.port, resolve));

  const stop = async () => {
    await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => setTimeout(resolve, 200)); // let disconnect handlers finish
    if (redis) await Promise.all([redis.client.quit(), redis.subscriber.quit()]);
    await mongoose.disconnect();
  };
  return { server, io, stop, port: server.address().port };
}

async function main() {
  try {
    const app = await start(loadConfig());
    console.log(`Listening on http://localhost:${app.port}/login`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.stop().then(() => process.exit(0)));
  } catch (error) {
    console.error('Startup failed:', error.message);
    process.exit(1);
  }
}

module.exports = { start, main };

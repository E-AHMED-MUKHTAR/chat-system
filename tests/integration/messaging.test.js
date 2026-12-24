const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { io: connect } = require('socket.io-client');
const { startApp, once, PNG } = require('../helpers');
const { migrateLegacyMessages } = require('../../src/config/migrate');

let ctx; let ann; let bob; let eve; let chat;
test.before(async () => {
  ctx = await startApp();
  ann = await ctx.phoneUser('+201001234567', 'Ann');
  bob = await ctx.phoneUser('+201001234568', 'Bob');
  eve = await ctx.phoneUser('+201001234569', 'Eve');
});
test.after(async () => { await ctx.stop(); });

test('contact discovery needs consent and returns only registered numbers', async () => {
  const phones = [bob.user.phone, '01001234568', '+201009999999', 'garbage', ann.user.phone];
  await ann.post('/api/contacts/discover').send({ phones }).expect(403);
  await ann.post('/api/contacts/consent').expect(204);
  const { body } = await ann.post('/api/contacts/discover').send({ phones }).expect(200);
  assert.deepEqual(body.matches.map((m) => m.name), ['Bob']);
  assert.ok(!JSON.stringify(body).includes('9999999'));
  assert.equal(body.matches[0].email, undefined);
  assert.equal((await ann.get('/api/contacts')).body.contacts.length, 1);
});

test('users who opt out are not discoverable, and revoking removes contacts', async () => {
  await eve.patch('/api/me').send({ discoverable: false }).expect(200);
  const found = await ann.post('/api/users/search').send({ phone: eve.user.phone }).expect(200);
  assert.equal(found.body.user, null);
  await eve.patch('/api/me').send({ discoverable: true }).expect(200);
  await ann.delete('/api/contacts/consent').expect(204);
  assert.equal((await ann.get('/api/contacts')).body.contacts.length, 0);
});

test('one conversation per pair, even when both create it at once', async () => {
  const [a, b] = await Promise.all([
    ann.post('/api/conversations').send({ phone: bob.user.phone }),
    bob.post('/api/conversations').send({ phone: ann.user.phone }),
  ]);
  assert.equal(a.body.conversation.id, b.body.conversation.id);
  chat = a.body.conversation.id;
  assert.equal(await mongoose.model('Conversation').countDocuments(), 1);
  await ann.post('/api/conversations').send({ userId: ann.user.id }).expect(400);
  await eve.post('/api/conversations').send({ userId: bob.user.id }).expect(403);
});

test('sending, idempotent retry, pagination, search and unread counts', async () => {
  const send = (text, clientId) => ann.post(`/api/conversations/${chat}/messages`).send({ text, clientId }).expect(201);
  const first = await send('message 1', 'c1');
  const retry = await send('message 1', 'c1');
  assert.equal(first.body.message.id, retry.body.message.id);
  for (let i = 2; i <= 5; i += 1) await send(`message ${i}`, `c${i}`);

  const page = (await bob.get(`/api/conversations/${chat}/messages?limit=2`)).body;
  assert.deepEqual(page.messages.map((m) => m.text), ['message 4', 'message 5']);
  assert.ok(page.hasMore);
  const older = (await bob.get(`/api/conversations/${chat}/messages?limit=10&before=${page.messages[0].id}`)).body;
  assert.equal(older.messages.length, 3);
  assert.equal((await bob.get(`/api/conversations/${chat}/messages?q=message 3`)).body.messages.length, 1);
  assert.equal((await bob.get(`/api/conversations/${chat}/messages?q=.*`)).body.messages.length, 0);

  assert.equal((await bob.get('/api/conversations')).body.conversations[0].unread, 5);
  await bob.post(`/api/conversations/${chat}/read`).expect(204);
  assert.equal((await bob.get('/api/conversations')).body.conversations[0].unread, 0);
});

test('outsiders cannot read, write, react to or delete messages', async () => {
  const { body } = await ann.get(`/api/conversations/${chat}/messages?limit=1`);
  const { id } = body.messages[0];
  await eve.get(`/api/conversations/${chat}/messages`).expect(404);
  await eve.post(`/api/conversations/${chat}/messages`).send({ text: 'hi' }).expect(404);
  await eve.put(`/api/messages/${id}/reaction`).send({ emoji: '👍' }).expect(404);
  await eve.delete(`/api/messages/${id}?scope=everyone`).expect(404);
  await bob.delete(`/api/messages/${id}?scope=everyone`).expect(403);
});

test('attachments are private and validated; reactions and deletion work', async () => {
  const url = `/api/conversations/${chat}/messages`;
  await ann.post(url).attach('file', Buffer.from('<html>'), 'x.html').expect(400);
  const { message } = (await ann.post(url).attach('file', PNG, 'photo.png').expect(201)).body;
  await bob.get(message.attachment.url).expect(200).expect('content-type', 'image/png');
  await eve.get(message.attachment.url).expect(404);

  const reacted = await bob.put(`/api/messages/${message.id}/reaction`).send({ emoji: '❤️' }).expect(200);
  assert.equal(reacted.body.message.reactions.length, 1);

  await bob.delete(`/api/messages/${message.id}?scope=me`).expect(204);
  await bob.get(message.attachment.url).expect(404);
  await ann.get(message.attachment.url).expect(200);
  await ann.delete(`/api/messages/${message.id}?scope=everyone`).expect(204);
  await ann.get(message.attachment.url).expect(404);
});

test('socket connections require a session; a user id is not a credential', async () => {
  const socket = connect(`${ctx.base}/user-namespace`, { auth: { token: ann.user.id }, transports: ['websocket'], forceNew: true });
  const error = await once(socket, 'connect_error');
  assert.equal(error.message, 'unauthorized');
  socket.close();
});

test('delivery, typing, read receipts and privacy over sockets', async () => {
  const a = await ctx.socketFor(ann);
  const e = await ctx.socketFor(eve);
  let leaked = false;
  e.onAny(() => { leaked = true; });
  const online = once(a, 'presence');
  const b = await ctx.socketFor(bob);
  assert.equal((await online).online, true);

  const incoming = once(b, 'message:new');
  const legacy = once(b, 'loadNewChat');
  await ann.post(`/api/conversations/${chat}/messages`).send({ text: 'live' }).expect(201);
  const message = await incoming;
  assert.equal((await legacy).message, 'live');

  const delivered = once(a, 'message:status');
  b.emit('message:delivered', { ids: [message.id] });
  assert.equal((await delivered).status, 'delivered');

  const typing = once(b, 'typing');
  a.emit('typing', { conversationId: chat, typing: true });
  assert.equal((await typing).typing, true);

  const read = once(a, 'conversation:read');
  await bob.post(`/api/conversations/${chat}/read`);
  assert.equal((await read).conversationId, chat);
  assert.equal(leaked, false);

  const history = once(a, 'loadChats');
  a.emit('existsChat', { sender_id: ann.user.id, receiver_id: bob.user.id });
  assert.ok((await history).chats.length >= 6);

  const offline = once(a, 'presence');
  b.close();
  assert.equal((await offline).online, false);
});

test('original /save-chat contract works but cannot be spoofed', async () => {
  await ann.post('/save-chat').send({ sender_id: bob.user.id, receiver_id: ann.user.id, message: 'forged' }).expect(403);
  const { body } = await ann.post('/save-chat').type('form')
    .send({ sender_id: ann.user.id, receiver_id: bob.user.id, message: 'legacy' }).expect(200);
  assert.equal(body.success, true);
  assert.equal(body.data.message, 'legacy');
});

test('messages from the previous version appear after migration, once', async () => {
  const [a, b] = [ann, eve].map((c) => new mongoose.Types.ObjectId(c.user.id));
  await mongoose.connection.collection('chat_datas').insertMany([
    { sender_id: a, receiver_id: b, message: 'from v1', createdAt: new Date('2024-01-01'), updatedAt: new Date('2024-01-01') },
    { sender_id: b, receiver_id: a, message: 'reply v1', createdAt: new Date('2024-01-02'), updatedAt: new Date('2024-01-02') },
  ]);
  await migrateLegacyMessages();
  assert.equal(await migrateLegacyMessages(), 0);
  const list = (await eve.get('/api/conversations')).body.conversations;
  assert.equal(list.length, 1);
  assert.equal(list[0].unread, 0);
  assert.equal(list[0].lastMessage.text, 'reply v1');
  const { messages } = (await eve.get(`/api/conversations/${list[0].id}/messages`)).body;
  assert.deepEqual(messages.map((m) => m.text), ['from v1', 'reply v1']);
});

test('discovery is capped per day to resist enumeration', async () => {
  const limited = ctx.config.limits.discoveryDaily;
  ctx.config.limits.discoveryDaily = 3;
  await eve.post('/api/contacts/consent').expect(204);
  await eve.post('/api/contacts/discover').send({ phones: ['+201000000001', '+201000000002', '+201000000003'] }).expect(200);
  await eve.post('/api/contacts/discover').send({ phones: ['+201000000004'] }).expect(429);
  ctx.config.limits.discoveryDaily = limited;
});

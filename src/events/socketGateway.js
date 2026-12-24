const { Server } = require('socket.io');
const { SOCKET_NAMESPACE } = require('../constants');
const { isAllowedOrigin } = require('../middlewares/security');
const { messageView, legacyChat } = require('../modules/messages/message.dto');

const userRoom = (id) => `user:${id}`;
const sessionRoom = (id) => `session:${id}`;
const isId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

/** Translates domain events into socket events, and owns presence and typing. */
function createSocketGateway(server, deps) {
  const { config, sessionMiddleware, users, contacts, conversations, conversationService, messageService, bus, adapter } = deps;
  const io = new Server(server, {
    maxHttpBufferSize: 16 * 1024,
    allowRequest: (req, done) => done(null, isAllowedOrigin(req.headers.origin, req.headers.host, config)),
    ...(config.origins.length && { cors: { origin: config.origins, credentials: true } }),
  });
  if (adapter) io.adapter(adapter);
  io.engine.use(sessionMiddleware);
  const nsp = io.of(SOCKET_NAMESPACE);

  nsp.use(async (socket, next) => {
    try {
      // Identity comes from the signed session cookie, never from the client.
      const session = socket.request.session;
      const id = session?.userId;
      const user = id && (await users.findById(id));
      if (!user) return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.user = user;
      next();
    } catch (error) { next(error); }
  });

  /** Presence is shown only to people who chat with the user or saved them as a contact. */
  async function announce(userId, online, lastSeen) {
    const [partners, savers] = await Promise.all([conversations.partnerIds(userId), contacts.listOwnerIds(userId)]);
    const rooms = [...new Set([...partners, ...savers].map((id) => userRoom(id)))];
    if (!rooms.length) return;
    nsp.to(rooms).emit('presence', { userId, online, lastSeen });
    nsp.to(rooms).emit(online ? 'getOnlineUser' : 'getOfflineUser', { user_id: userId });
  }

  const guard = (handler) => async (payload, ack) => {
    try { await handler(payload || {}); if (typeof ack === 'function') ack({ ok: true }); }
    catch (error) {
      if (!error.status) console.error(error);
      if (typeof ack === 'function') ack({ ok: false, error: error.status ? error.message : 'Something went wrong' });
    }
  };

  nsp.on('connection', (socket) => {
    const { userId, user } = socket.data;
    socket.join([userRoom(userId), sessionRoom(socket.request.sessionID)]);

    // Flood protection: each event can cost a database query.
    let windowStart = 0;
    let count = 0;
    socket.use((packet, next) => {
      if (Date.now() - windowStart > 10000) { windowStart = Date.now(); count = 0; }
      if (++count <= 60) next(); // excess events are dropped
    });

    // Handlers are registered before any await so early client events are not lost.
    socket.on('typing', guard(async ({ conversationId, typing }) => {
      if (!isId(conversationId)) return;
      const conversation = await conversationService.requireMember(conversationId, userId);
      const peer = conversationService.otherOf(conversation, userId);
      nsp.to(userRoom(peer)).emit('typing', { conversationId, userId, typing: Boolean(typing) });
    }));
    socket.on('message:delivered', guard(async ({ ids }) => {
      if (Array.isArray(ids)) await messageService.markDelivered(userId, ids.filter(isId).slice(0, 100));
    }));
    // Original event: history for a pair. The requester must be one side of it.
    socket.on('existsChat', guard(async ({ sender_id, receiver_id }) => {
      const other = sender_id === userId ? receiver_id : sender_id;
      if (![sender_id, receiver_id].includes(userId) || !isId(other)) return;
      socket.emit('loadChats', { chats: (await messageService.legacyHistory(user, other)).map(legacyChat) });
    }));

    socket.on('disconnect', guard(async () => {
      if ((await nsp.in(userRoom(userId)).fetchSockets()).length) return; // other tabs or devices remain
      const lastSeen = new Date();
      await users.update(userId, { is_online: false, lastSeen });
      await announce(userId, false, lastSeen);
    }));

    guard(async () => {
      await users.update(userId, { is_online: true });
      await announce(userId, true, null);
      await messageService.markDelivered(userId); // anything that arrived while offline
    })();
  });

  bus.on('message:created', (m) => {
    const view = messageView(m);
    nsp.to([userRoom(view.senderId), userRoom(view.receiverId)]).emit('message:new', view);
    nsp.to(userRoom(view.receiverId)).emit('loadNewChat', legacyChat(m));
  });
  bus.on('message:updated', (m) => {
    const view = messageView(m);
    nsp.to([userRoom(view.senderId), userRoom(view.receiverId)]).emit('message:updated', view);
  });
  bus.on('message:hidden', ({ userId, ...data }) => nsp.to(userRoom(userId)).emit('message:deleted', data));
  bus.on('conversation:read', (data) => nsp.to([userRoom(data.peerId), userRoom(data.readerId)]).emit('conversation:read', data));
  bus.on('messages:delivered', (rows) => {
    for (const row of rows) {
      nsp.to(userRoom(row.sender_id)).emit('message:status',
        { id: String(row._id), conversationId: String(row.conversation), status: 'delivered' });
    }
  });
  bus.on('session:ended', ({ sessionId }) => nsp.in(sessionRoom(sessionId)).disconnectSockets(true));

  return io;
}

module.exports = { createSocketGateway };

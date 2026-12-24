const { Router } = require('express');
const { z } = require('zod');
const handle = require('express-async-handler');
const { validate } = require('../../middlewares/validate');
const { attachmentUpload } = require('../../middlewares/upload');
const { PAGE_SIZE, MAX_PAGE_SIZE, MAX_MESSAGE_LENGTH, REACTIONS } = require('../../constants');
const { forbidden, notFound } = require('../../exceptions/AppError');
const { messageView, legacyChat } = require('./message.dto');

const id = z.string().regex(/^[a-f\d]{24}$/i, 'is not a valid id');
const limit = z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(PAGE_SIZE);
const text = z.string().trim().max(MAX_MESSAGE_LENGTH).default('');

const schemas = {
  listConversations: z.object({ before: z.coerce.date().optional(), limit }),
  start: z.object({ userId: id.optional(), phone: z.string().max(40).optional() })
    .refine((v) => v.userId || v.phone, 'userId or phone is required'),
  history: z.object({ before: id.optional(), limit, q: z.string().trim().max(100).optional() }),
  send: z.object({ text, clientId: z.string().max(64).optional() }),
  react: z.object({ emoji: z.enum(REACTIONS).nullable() }),
  remove: z.object({ scope: z.enum(['me', 'everyone']).default('me') }),
  legacy: z.object({ sender_id: z.string().optional(), receiver_id: id, message: text }),
};

function messagingRoutes({ auth, conversationService, messageService, limiter, config }) {
  const router = Router();
  const api = auth.requireApi;
  const sendLimit = limiter('send', 60e3, Math.min(120, config.limits.apiPerMinute), (req) => String(req.user._id));
  const checkIds = (req, res, next, value) => next(id.safeParse(value).success ? undefined : notFound());
  router.param('conversationId', checkIds);
  router.param('messageId', checkIds);

  router.get('/api/conversations', api, validate(schemas.listConversations, 'query'), handle(async (req, res) => {
    res.json({ conversations: await conversationService.list(req.user, req.valid.query) });
  }));
  router.post('/api/conversations', api, validate(schemas.start), handle(async (req, res) => {
    res.status(201).json({ conversation: await conversationService.start(req.user, req.valid.body) });
  }));
  router.get('/api/conversations/:conversationId/messages', api, validate(schemas.history, 'query'), handle(async (req, res) => {
    res.json(await messageService.history(req.user, req.params.conversationId, req.valid.query));
  }));
  router.post('/api/conversations/:conversationId/messages', api, sendLimit, attachmentUpload, validate(schemas.send),
    handle(async (req, res) => {
      const message = await messageService.send(req.user, req.params.conversationId, { ...req.valid.body, file: req.file });
      res.status(201).json({ message: messageView(message) });
    }));
  router.post('/api/conversations/:conversationId/read', api, handle(async (req, res) => {
    await messageService.markRead(req.user, req.params.conversationId);
    res.status(204).end();
  }));
  router.put('/api/messages/:messageId/reaction', api, validate(schemas.react), handle(async (req, res) => {
    res.json({ message: messageView(await messageService.react(req.user, req.params.messageId, req.valid.body.emoji)) });
  }));
  router.delete('/api/messages/:messageId', api, validate(schemas.remove, 'query'), handle(async (req, res) => {
    await messageService.remove(req.user, req.params.messageId, req.valid.query.scope);
    res.status(204).end();
  }));
  router.get('/api/messages/:messageId/attachment', api, handle(async (req, res, next) => {
    const file = await messageService.attachment(req.user, req.params.messageId);
    const inline = file.mime.startsWith('image/') ? 'inline' : 'attachment';
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `${inline}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Cache-Control': 'private, max-age=3600',
    });
    res.sendFile(file.path, (error) => error && next(error));
  }));

  // Original endpoint and response shape. The sender now always comes from the session.
  router.post('/save-chat', api, sendLimit, validate(schemas.legacy), handle(async (req, res) => {
    const { sender_id, receiver_id, message } = req.valid.body;
    if (sender_id && sender_id !== String(req.user._id)) throw forbidden('You cannot send as another user.');
    const saved = await messageService.sendToUser(req.user, receiver_id, { text: message });
    res.status(200).json({ success: true, msg: 'chat inserted .', data: legacyChat(saved) });
  }));

  return router;
}

module.exports = { messagingRoutes };

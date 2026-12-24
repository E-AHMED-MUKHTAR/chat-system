const { badRequest, forbidden, notFound } = require('../../exceptions/AppError');
const { messageView } = require('./message.dto');

const preview = (message) => message.message.slice(0, 140) || `📎 ${message.attachment?.name || 'Attachment'}`;

/** Business rules for messages. Delivery to clients is done by whoever listens on `bus`. */
function createMessageService({ messages, conversations, conversationService, fileStorage, bus }) {
  async function requireOwnMessage(id, userId) {
    const message = await messages.findById(id);
    if (!message || message.deletedFor?.some((u) => String(u) === String(userId))) throw notFound('Message not found');
    await conversationService.requireMember(message.conversation, userId);
    return message;
  }

  async function persist(me, conversation, { text, clientId, file }) {
    const receiver = conversationService.otherOf(conversation, me._id);
    if (!text && !file) throw badRequest('Write a message or attach a file.');
    // Retrying after a dropped connection returns the first copy instead of duplicating it.
    const existing = clientId && (await messages.findByClientId(me._id, clientId));
    if (existing) return existing;

    const attachment = file ? await fileStorage.saveAttachment(file) : undefined;
    let message;
    try {
      message = await messages.create({ sender_id: me._id, receiver_id: receiver, conversation: conversation._id,
        message: text, clientId, attachment });
    } catch (error) {
      if (attachment) await fileStorage.removeAttachment(attachment.key);
      if (error.code === 11000) return messages.findByClientId(me._id, clientId);
      throw error;
    }
    await conversations.setLastMessage(conversation._id,
      { text: preview(message), sender: me._id, messageId: message._id }, message.createdAt);
    bus.emit('message:created', message);
    return message;
  }

  return {
    async send(me, conversationId, input) {
      return persist(me, await conversationService.requireMember(conversationId, me._id), input);
    },

    /** Used by the original /save-chat endpoint, which addresses a person rather than a conversation. */
    async sendToUser(me, receiverId, input) {
      await conversationService.assertCanStart(me, receiverId);
      return persist(me, await conversations.findOrCreate(me._id, receiverId), input);
    },

    async history(me, conversationId, page) {
      await conversationService.requireMember(conversationId, me._id);
      const { rows, hasMore } = await messages.page(conversationId, me._id, page);
      return { messages: rows.map(messageView), hasMore };
    },

    async legacyHistory(me, otherId) {
      const conversation = await conversations.findByPair(me._id, otherId);
      return conversation ? (await messages.page(conversation._id, me._id, { limit: 100 })).rows : [];
    },

    async markRead(me, conversationId) {
      const conversation = await conversationService.requireMember(conversationId, me._id);
      const { modifiedCount } = await messages.markRead(conversation._id, me._id, new Date());
      if (modifiedCount) {
        bus.emit('conversation:read', { conversationId: String(conversation._id), readerId: String(me._id),
          peerId: String(conversationService.otherOf(conversation, me._id)) });
      }
    },

    async markDelivered(userId, ids) {
      const rows = await messages.markDelivered(userId, ids, new Date());
      if (rows.length) bus.emit('messages:delivered', rows);
    },

    async react(me, id, emoji) {
      const message = await requireOwnMessage(id, me._id);
      if (message.deletedAt) throw badRequest('This message was deleted.');
      const updated = await messages.setReaction(id, me._id, emoji);
      bus.emit('message:updated', updated);
      return updated;
    },

    async remove(me, id, scope) {
      const message = await requireOwnMessage(id, me._id);
      if (scope === 'me') {
        await messages.hideFor(id, me._id);
        bus.emit('message:hidden', { userId: String(me._id), id, conversationId: String(message.conversation) });
        return;
      }
      if (String(message.sender_id) !== String(me._id)) throw forbidden('You can only delete your own messages for everyone.');
      const erased = await messages.erase(id);
      if (message.attachment?.key) await fileStorage.removeAttachment(message.attachment.key);
      await conversations.redactLastMessage(message.conversation, message._id, 'Message deleted');
      bus.emit('message:updated', erased);
    },

    async attachment(me, id) {
      const message = await requireOwnMessage(id, me._id);
      if (message.deletedAt || !message.attachment?.key) throw notFound('File not found');
      return { ...message.attachment, path: fileStorage.attachmentPath(message.attachment.key) };
    },
  };
}

module.exports = { createMessageService };

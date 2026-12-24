const messageView = (m) => ({
  id: String(m._id),
  conversationId: String(m.conversation),
  senderId: String(m.sender_id),
  receiverId: String(m.receiver_id),
  clientId: m.clientId || null,
  text: m.deletedAt ? '' : m.message,
  attachment: m.attachment?.key && !m.deletedAt
    ? { name: m.attachment.name, mime: m.attachment.mime, size: m.attachment.size, url: `/api/messages/${m._id}/attachment` }
    : null,
  reactions: (m.reactions || []).map((r) => ({ userId: String(r.user), emoji: r.emoji })),
  status: m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent',
  deleted: Boolean(m.deletedAt),
  createdAt: m.createdAt,
});

/** The shape the original /save-chat and socket events returned. */
const legacyChat = (m) => ({
  _id: String(m._id),
  sender_id: String(m.sender_id),
  receiver_id: String(m.receiver_id),
  message: m.message,
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});

module.exports = { messageView, legacyChat };

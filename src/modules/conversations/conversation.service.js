const { publicUser } = require('../users/user.dto');
const { badRequest, forbidden, notFound } = require('../../exceptions/AppError');

function createConversationService({ conversations, messages, users, contacts, contactService, config }) {
  const otherOf = (conversation, userId) => conversation.participants.find((p) => String(p) !== String(userId));

  const view = (conversation, peer, unread = 0) => ({
    id: String(conversation._id),
    peer: publicUser(peer),
    lastMessage: conversation.lastMessage?.messageId
      ? { text: conversation.lastMessage.text, sender: String(conversation.lastMessage.sender) }
      : null,
    lastMessageAt: conversation.lastMessageAt,
    unread,
  });

  /** You can write to saved contacts and people you already have a chat with. */
  async function assertCanStart(me, otherId) {
    if (String(me._id) === String(otherId)) throw badRequest('You cannot message yourself.');
    const other = await users.findPublicById(otherId);
    if (!other) throw notFound('User not found');
    const allowed = config.publicDirectory
      || (await conversations.findByPair(me._id, otherId))
      || (await contacts.has(me._id, otherId));
    if (!allowed) throw forbidden('Add this person by phone number first.');
    return other;
  }

  return {
    otherOf,
    assertCanStart,

    async requireMember(id, userId) {
      const conversation = await conversations.findForUser(id, userId);
      if (!conversation) throw notFound('Conversation not found');
      return conversation;
    },

    async start(me, { userId, phone }) {
      let peer;
      if (phone) {
        peer = await contactService.search(me, phone);
        if (!peer) throw notFound('No one is registered with that number.');
      } else {
        peer = await assertCanStart(me, userId);
      }
      return view(await conversations.findOrCreate(me._id, peer._id), peer);
    },

    /** Three queries regardless of how many conversations there are (no N+1). */
    async list(me, page) {
      const rows = await conversations.listForUser(me._id, page);
      const [peers, unread] = await Promise.all([
        users.findPublicByIds(rows.map((c) => otherOf(c, me._id))),
        messages.unreadCounts(me._id, rows.map((c) => c._id)),
      ]);
      const byId = new Map(peers.map((p) => [String(p._id), p]));
      return rows
        .filter((c) => byId.has(String(otherOf(c, me._id))))
        .map((c) => view(c, byId.get(String(otherOf(c, me._id))), unread.get(String(c._id)) || 0));
    },
  };
}

module.exports = { createConversationService };

const Message = require('../modules/messages/message.model');
const conversations = require('../modules/conversations/conversation.repository');

/**
 * Attaches messages written by the previous version to conversations.
 * Only adds fields, and is safe to run repeatedly.
 */
async function migrateLegacyMessages() {
  const pending = { conversation: { $exists: false }, sender_id: { $ne: null }, receiver_id: { $ne: null } };
  const pairs = await Message.aggregate([
    { $match: pending },
    { $sort: { createdAt: 1 } },
    { $group: { _id: { a: '$sender_id', b: '$receiver_id' }, last: { $last: '$$ROOT' } } },
  ]).allowDiskUse(true);

  for (const { _id: { a, b }, last } of pairs) {
    if (String(a) === String(b)) continue;
    const conversation = await conversations.findOrCreate(a, b, last.createdAt);
    // Old messages count as read, so nobody sees a flood of unread badges.
    await Message.updateMany({ ...pending, sender_id: a, receiver_id: b },
      [{ $set: { conversation: conversation._id, readAt: '$createdAt', deliveredAt: '$createdAt' } }],
      { timestamps: false, updatePipeline: true });
    if (!conversation.lastMessage?.messageId || conversation.lastMessageAt <= last.createdAt) {
      await conversations.setLastMessage(conversation._id,
        { text: String(last.message || '').slice(0, 140), sender: last.sender_id, messageId: last._id }, last.createdAt);
    }
  }
  return pairs.length;
}

module.exports = { migrateLegacyMessages };

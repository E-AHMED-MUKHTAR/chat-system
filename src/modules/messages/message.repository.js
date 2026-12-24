const mongoose = require('mongoose');
const Message = require('./message.model');

const toId = (id) => new mongoose.Types.ObjectId(String(id));
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = {
  create: async (data) => (await Message.create(data)).toObject(),
  findByClientId: (sender_id, clientId) => Message.findOne({ sender_id, clientId }).lean(),
  findById: (id) => Message.findById(id).lean(),
  /** Keyset pagination: cost stays flat however far back the user scrolls. */
  async page(conversation, viewer, { before, limit, q }) {
    const filter = { conversation, deletedFor: { $ne: viewer } };
    if (before) filter._id = { $lt: before };
    if (q) Object.assign(filter, { message: { $regex: escapeRegex(q), $options: 'i' }, deletedAt: null });
    const rows = await Message.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    return { hasMore: rows.length > limit, rows: rows.slice(0, limit).reverse() };
  },
  async unreadCounts(userId, conversationIds) {
    const rows = await Message.aggregate([
      { $match: { receiver_id: toId(userId), readAt: null, conversation: { $in: conversationIds },
        deletedAt: null, deletedFor: { $ne: toId(userId) } } },
      { $group: { _id: '$conversation', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r.count]));
  },
  markRead: (conversation, receiver_id, at) => Message.updateMany(
    { conversation, receiver_id, readAt: null },
    [{ $set: { readAt: at, deliveredAt: { $ifNull: ['$deliveredAt', at] } } }],
    { updatePipeline: true }),
  async markDelivered(receiver_id, ids, at) {
    const filter = { receiver_id, deliveredAt: null };
    if (ids) filter._id = { $in: ids };
    const rows = await Message.find(filter).select('sender_id conversation').limit(1000).lean();
    if (rows.length) await Message.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { deliveredAt: at });
    return rows;
  },
  setReaction: async (id, userId, emoji) => {
    await Message.updateOne({ _id: id }, { $pull: { reactions: { user: userId } } });
    if (emoji) await Message.updateOne({ _id: id, 'reactions.user': { $ne: userId } }, { $push: { reactions: { user: userId, emoji } } });
    return Message.findById(id).lean();
  },
  hideFor: (id, userId) => Message.updateOne({ _id: id }, { $addToSet: { deletedFor: userId } }),
  erase: (id) => Message.findByIdAndUpdate(id,
    { $set: { message: '', reactions: [], deletedAt: new Date() }, $unset: { attachment: 1 } }, { returnDocument: 'after' }).lean(),
};

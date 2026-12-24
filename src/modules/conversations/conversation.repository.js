const Conversation = require('./conversation.model');

const pairKey = (a, b) => [String(a), String(b)].sort().join(':');

module.exports = {
  pairKey,
  /** The unique pairKey makes it impossible to create two conversations for the same two people. */
  async findOrCreate(a, b, lastMessageAt = new Date()) {
    const key = pairKey(a, b);
    const run = () => Conversation.findOneAndUpdate(
      { pairKey: key },
      { $setOnInsert: { pairKey: key, participants: [a, b], lastMessageAt } },
      { upsert: true, returnDocument: 'after' }).lean();
    return run().catch((error) => { if (error.code !== 11000) throw error; return run(); });
  },
  findByPair: (a, b) => Conversation.findOne({ pairKey: pairKey(a, b) }).lean(),
  findForUser: (id, userId) => Conversation.findOne({ _id: id, participants: userId }).lean(),
  listForUser(userId, { before, limit }) {
    const filter = { participants: userId };
    if (before) filter.lastMessageAt = { $lt: before };
    return Conversation.find(filter).sort({ lastMessageAt: -1 }).limit(limit).lean();
  },
  async partnerIds(userId) {
    const rows = await Conversation.find({ participants: userId }).select('participants').lean();
    return rows.flatMap((c) => c.participants).filter((p) => String(p) !== String(userId));
  },
  setLastMessage: (id, lastMessage, lastMessageAt) => Conversation.updateOne({ _id: id }, { lastMessage, lastMessageAt }),
  redactLastMessage: (id, messageId, text) =>
    Conversation.updateOne({ _id: id, 'lastMessage.messageId': messageId }, { 'lastMessage.text': text }),
};

const { Contact, LookupQuota } = require('./contact.model');

module.exports = {
  saveMatches: (owner, userIds) => userIds.length && Contact.bulkWrite(
    userIds.map((user) => ({ updateOne: { filter: { owner, user }, update: { $setOnInsert: { owner, user } }, upsert: true } })),
    { ordered: false }),
  listUserIds: async (owner) => (await Contact.find({ owner }).select('user').lean()).map((c) => c.user),
  listOwnerIds: async (user) => (await Contact.find({ user }).select('owner').lean()).map((c) => c.owner),
  has: async (owner, user) => Boolean(await Contact.exists({ owner, user })),
  removeAll: (owner) => Contact.deleteMany({ owner }),
  async addUsage(owner, amount) {
    const day = new Date().toISOString().slice(0, 10);
    const filter = { owner, day };
    const update = { $inc: { used: amount }, $setOnInsert: { purgeAt: new Date(Date.now() + 48 * 3600e3) } };
    const run = () => LookupQuota.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' }).lean();
    const doc = await run().catch((error) => { if (error.code !== 11000) throw error; return run(); });
    return doc.used;
  },
};

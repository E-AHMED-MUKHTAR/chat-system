const User = require('./user.model');

const PUBLIC = 'name image about is_online lastSeen';

module.exports = {
  findById: (id) => User.findById(id).select('-password').lean(),
  findPublicById: (id) => User.findById(id).select(PUBLIC).lean(),
  findPublicByIds: (ids) => User.find({ _id: { $in: ids } }).select(PUBLIC).lean(),
  findByEmail: (email) => User.findOne({ email }).lean(),
  findByPhone: (phoneE164) => User.findOne({ phoneE164 }).select('-password').lean(),
  /** One indexed query for a whole batch. Only verified, discoverable accounts match. */
  findDiscoverable: (phones, excludeId) =>
    User.find({ phoneE164: { $in: phones }, discoverable: { $ne: false }, _id: { $ne: excludeId } })
      .select(`${PUBLIC} phoneE164`).lean(),
  listDirectory: (excludeId) => User.find({ _id: { $ne: excludeId } }).select(PUBLIC).sort({ name: 1 }).limit(200).lean(),
  create: async (data) => (await User.create(data)).toObject(),
  update: (id, changes) => User.findByIdAndUpdate(id, changes, { returnDocument: 'after' }).select('-password').lean(),
  setAllOffline: () => User.updateMany({ is_online: true }, { is_online: false }),
};

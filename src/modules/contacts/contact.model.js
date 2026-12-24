const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

// Only matches are stored. Uploaded numbers and address-book names are never persisted.
const contactSchema = new mongoose.Schema({
  owner: { type: ObjectId, ref: 'personal_iformation', required: true },
  user: { type: ObjectId, ref: 'personal_iformation', required: true },
}, { timestamps: true });
contactSchema.index({ owner: 1, user: 1 }, { unique: true });
contactSchema.index({ user: 1 });

const quotaSchema = new mongoose.Schema({
  owner: { type: ObjectId, required: true },
  day: { type: String, required: true },
  used: { type: Number, default: 0 },
  purgeAt: { type: Date, expires: 0 },
});
quotaSchema.index({ owner: 1, day: 1 }, { unique: true });

module.exports = {
  Contact: mongoose.models.Contact || mongoose.model('Contact', contactSchema),
  LookupQuota: mongoose.models.LookupQuota || mongoose.model('LookupQuota', quotaSchema),
};

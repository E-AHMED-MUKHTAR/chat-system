const mongoose = require('mongoose');

// Model and collection names are unchanged so existing accounts keep working.
const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String },
  password: { type: String },
  phone: { type: String },
  image: { type: String },
  is_online: { type: Boolean, default: false },
  created: { type: Date, default: Date.now },
  phoneE164: { type: String },
  phoneVerifiedAt: { type: Date },
  about: { type: String, default: '', maxlength: 160 },
  discoverable: { type: Boolean, default: true },
  contactsConsentAt: { type: Date },
  lastSeen: { type: Date },
}, { timestamps: true });

userSchema.index({ phoneE164: 1 }, { unique: true, partialFilterExpression: { phoneE164: { $type: 'string' } } });
userSchema.index({ email: 1 }); // not unique: older data may already contain duplicates

module.exports = mongoose.models.personal_iformation || mongoose.model('personal_iformation', userSchema);

const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  codeHash: String,
  expiresAt: Date,
  attempts: { type: Number, default: 0 },
  sendCount: { type: Number, default: 0 },
  windowStart: Date,
  lastSentAt: Date,
  purgeAt: { type: Date, expires: 0 },
});

module.exports = mongoose.models.Otp || mongoose.model('Otp', otpSchema);

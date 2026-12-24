const Otp = require('./otp.model');
const { OTP } = require('../../constants');

module.exports = {
  /** Atomically claims one SMS send. Returns false when cooldown or hourly limit applies. */
  async reserveSend(phone, now = new Date()) {
    const cooled = new Date(now - OTP.RESEND_COOLDOWN_MS);
    const windowFloor = new Date(now - OTP.WINDOW_MS);
    const base = { phone, lastSentAt: { $lte: cooled } };
    const purgeAt = new Date(now.getTime() + OTP.WINDOW_MS);

    const reset = await Otp.updateOne({ ...base, windowStart: { $lte: windowFloor } },
      { $set: { windowStart: now, lastSentAt: now, sendCount: 1, purgeAt } });
    if (reset.modifiedCount) return true;

    const next = await Otp.updateOne({ ...base, windowStart: { $gt: windowFloor }, sendCount: { $lt: OTP.MAX_SENDS } },
      { $set: { lastSentAt: now, purgeAt }, $inc: { sendCount: 1 } });
    if (next.modifiedCount) return true;

    try {
      await Otp.create({ phone, windowStart: now, lastSentAt: now, sendCount: 1, purgeAt });
      return true;
    } catch (error) {
      if (error.code === 11000) return false; // a record exists and is rate limited
      throw error;
    }
  },
  setCode: (phone, codeHash, expiresAt) => Otp.updateOne({ phone }, { codeHash, expiresAt, attempts: 0 }),
  /** Counts the attempt before the code is compared, so parallel guesses cannot exceed the limit. */
  takeAttempt: (phone) => Otp.findOneAndUpdate(
    { phone, codeHash: { $type: 'string' }, expiresAt: { $gt: new Date() }, attempts: { $lt: OTP.MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean(),
  /** Single use: only one caller can clear a given code. */
  consume: async (phone, codeHash) => (await Otp.updateOne({ phone, codeHash }, { codeHash: null })).modifiedCount === 1,
};

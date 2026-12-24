const { OTP } = require('../../constants');
const { randomCode, hmac, safeEqual } = require('../../utils/crypto');
const { badRequest, tooMany, AppError } = require('../../exceptions/AppError');

/** `context` binds a code to its purpose, so a sign-in code cannot link a phone to another account. */
function createOtpService({ otps, sms, secret }) {
  const hash = (phone, context, code) => hmac(secret, phone, context, code);

  return {
    async request(phone, context) {
      if (!(await otps.reserveSend(phone))) throw tooMany('Please wait before requesting another code.');
      const code = randomCode(OTP.LENGTH);
      await otps.setCode(phone, hash(phone, context, code), new Date(Date.now() + OTP.TTL_MS));
      try {
        await sms.send(phone, `Your verification code is ${code}. It expires in ${OTP.TTL_MS / 60000} minutes.`);
      } catch (error) {
        console.error('SMS delivery failed:', error.message);
        throw new AppError(502, 'sms_failed', 'We could not send the SMS. Try again shortly.');
      }
      return { phone, expiresIn: OTP.TTL_MS / 1000, resendIn: OTP.RESEND_COOLDOWN_MS / 1000 };
    },

    async verify(phone, context, code) {
      const record = await otps.takeAttempt(phone);
      const valid = record && safeEqual(record.codeHash, hash(phone, context, code));
      if (!valid || !(await otps.consume(phone, record.codeHash))) {
        throw badRequest('That code is wrong or has expired.', 'invalid_code');
      }
    },
  };
}

module.exports = { createOtpService };

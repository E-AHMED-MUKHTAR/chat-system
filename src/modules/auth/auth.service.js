const bcrypt = require('bcrypt');
const { PENDING_PHONE_TTL_MS } = require('../../constants');
const { toE164 } = require('../../utils/phone');
const { badRequest, conflict } = require('../../exceptions/AppError');

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function createAuthService({ users, otpService, fileStorage, config }) {
  function parsePhone(input, country) {
    const phone = toE164(input, country || config.defaultCountry);
    if (!phone) throw badRequest('Enter a valid phone number, including the country code.', 'invalid_phone');
    return phone;
  }

  async function createUser(data) {
    try {
      return await users.create(data);
    } catch (error) {
      if (error.code === 11000) throw conflict('That phone number is already registered.');
      throw error;
    }
  }

  return {
    requestLoginCode: ({ phone, country }) => otpService.request(parsePhone(phone, country), 'login'),

    async verifyLoginCode({ phone, country, code }) {
      const e164 = parsePhone(phone, country);
      await otpService.verify(e164, 'login', code);
      return { phone: e164, user: await users.findByPhone(e164) };
    },

    async registerWithPhone(pending, { name }, file) {
      if (!pending || Date.now() - pending.verifiedAt > PENDING_PHONE_TTL_MS) {
        throw badRequest('Verify your phone number again.', 'verification_expired');
      }
      const image = file ? await fileStorage.saveAvatar(file) : undefined;
      return createUser({ name, image, phone: pending.phone, phoneE164: pending.phone, phoneVerifiedAt: new Date() });
    },

    // Email + password accounts (the original sign-up) continue to work.
    async registerWithEmail({ name, email, password, phone }, file) {
      if (await users.findByEmail(email)) throw conflict('An account with that email already exists.');
      if (!file) throw badRequest('Please choose a profile photo.');
      const image = await fileStorage.saveAvatar(file);
      return createUser({ name, email, phone, image, password: await bcrypt.hash(password, 10) });
    },

    async loginWithEmail({ email, password }) {
      const user = await users.findByEmail(email);
      const matches = await bcrypt.compare(password, user?.password || DUMMY_HASH);
      if (!user?.password || !matches) throw badRequest('email or password wrong', 'invalid_credentials');
      return user;
    },

    /** Lets an existing account prove ownership of a number. */
    requestLinkCode: async (userId, { phone, country }) => {
      const e164 = parsePhone(phone, country);
      return otpService.request(e164, `link:${userId}`);
    },

    async verifyLinkCode(userId, { phone, country, code }) {
      const e164 = parsePhone(phone, country);
      await otpService.verify(e164, `link:${userId}`, code);
      const owner = await users.findByPhone(e164);
      if (owner && String(owner._id) !== String(userId)) throw conflict('That phone number is already registered.');
      return users.update(userId, { phoneE164: e164, phone: e164, phoneVerifiedAt: new Date() });
    },
  };
}

module.exports = { createAuthService };

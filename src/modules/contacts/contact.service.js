const { toE164, countryOf } = require('../../utils/phone');
const { publicUser } = require('../users/user.dto');
const { badRequest, forbidden, tooMany } = require('../../exceptions/AppError');

function createContactService({ contacts, users, config }) {
  function requireVerified(me) {
    if (!me.phoneE164) throw forbidden('Verify your phone number first.', 'phone_unverified');
  }

  async function spend(me, amount) {
    if ((await contacts.addUsage(me._id, amount)) > config.limits.discoveryDaily) {
      throw tooMany('You have reached today’s lookup limit.');
    }
  }

  return {
    grantConsent: (me) => users.update(me._id, { contactsConsentAt: new Date() }),

    async revokeConsent(me) {
      await contacts.removeAll(me._id);
      await users.update(me._id, { $unset: { contactsConsentAt: 1 } });
    },

    async discover(me, phones) {
      requireVerified(me);
      if (!me.contactsConsentAt) throw forbidden('Allow contact access first.', 'consent_required');
      if (phones.length > config.limits.discoveryBatch) {
        throw badRequest(`Send at most ${config.limits.discoveryBatch} numbers at a time.`);
      }
      // A Set removes duplicates before the database sees them.
      const region = countryOf(me.phoneE164);
      const unique = [...new Set(phones.map((p) => toE164(p, region)).filter(Boolean))];
      if (!unique.length) return [];
      await spend(me, unique.length);
      const matches = await users.findDiscoverable(unique, me._id);
      await contacts.saveMatches(me._id, matches.map((u) => u._id));
      return matches.map((u) => ({ ...publicUser(u), phone: u.phoneE164 }));
    },

    /** Exact-number search. Partial search is not offered, to prevent enumeration. */
    async search(me, input) {
      requireVerified(me);
      const phone = toE164(input, countryOf(me.phoneE164));
      if (!phone) throw badRequest('Enter a complete phone number.', 'invalid_phone');
      await spend(me, 1);
      return (await users.findDiscoverable([phone], me._id))[0] || null;
    },

    async list(me) {
      const ids = await contacts.listUserIds(me._id);
      return (await users.findPublicByIds(ids)).map(publicUser).sort((a, b) => a.name.localeCompare(b.name));
    },
  };
}

module.exports = { createContactService };

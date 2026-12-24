const { parsePhoneNumberFromString } = require('libphonenumber-js/max');

/** Returns the E.164 form of a valid phone number, or null. */
function toE164(input, country) {
  if (typeof input !== 'string' || input.length > 40) return null;
  const parsed = parsePhoneNumberFromString(input.trim(), country || undefined);
  return parsed && parsed.isValid() ? parsed.number : null;
}

const countryOf = (e164) => (e164 ? parsePhoneNumberFromString(e164)?.country : undefined);

module.exports = { toE164, countryOf };

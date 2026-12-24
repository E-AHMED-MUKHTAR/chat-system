/**
 * An SMS provider is any object with `send(to, text): Promise<void>`.
 * To add one, register a factory here; authentication code does not change.
 */
const providers = {
  console: () => ({
    async send(to, text) {
      console.log(`[sms:console] to ${to}: ${text}`);
    },
  }),

  memory: () => {
    const outbox = [];
    return { outbox, async send(to, text) { outbox.push({ to, text }); } };
  },

  twilio: ({ twilio: { sid, token, from } }) => {
    if (!sid || !token || !from) throw new Error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM are required');
    return {
      async send(to, text) {
        const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
          body: new URLSearchParams({ To: to, From: from, Body: text }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`Twilio responded ${response.status}`);
      },
    };
  },
};

function createSmsProvider(config) {
  const factory = providers[config.provider];
  if (!factory) throw new Error(`Unknown SMS_PROVIDER "${config.provider}"`);
  return factory(config);
}

module.exports = { createSmsProvider };

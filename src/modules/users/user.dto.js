const imageUrl = (image) => (image ? `/${encodeURIComponent(image)}` : null);

/** What other users may see. Never include phone, email or password here. */
const publicUser = (u) => u && ({
  id: String(u._id),
  name: u.name,
  image: imageUrl(u.image),
  about: u.about || '',
  online: Boolean(u.is_online),
  lastSeen: u.lastSeen || null,
});

/** What a user may see about themselves. */
const selfUser = (u) => ({
  ...publicUser(u),
  email: u.email || null,
  phone: u.phoneE164 || null,
  unverifiedPhone: u.phoneE164 ? null : u.phone || null,
  discoverable: u.discoverable !== false,
  contactsAllowed: Boolean(u.contactsConsentAt),
});

module.exports = { publicUser, selfUser };

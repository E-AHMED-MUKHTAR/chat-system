export const state = {
  me: null,
  publicDirectory: false,
  tab: 'chats',
  conversations: [],
  moreConversations: false,
  activeId: null,
};

/** Names from the device address book stay on this device; the server never receives them. */
const key = () => `contactNames:${state.me.id}`;
export const localNames = {
  all() { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } },
  merge(names) { try { localStorage.setItem(key(), JSON.stringify({ ...this.all(), ...names })); } catch { /* full or blocked */ } },
  clear() { try { localStorage.removeItem(key()); } catch { /* blocked */ } },
};
export const displayName = (user) => localNames.all()[user.id] || user.name;

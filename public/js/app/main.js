import { api } from '../api.js';
import { h, avatar, empty, skeleton, errorState, time, day, attempt } from './dom.js';
import { state, displayName } from './state.js';
import { renderContacts, renderSearch } from './contacts.js';
import { renderSettings } from './settings.js';
import * as chat from './conversation.js';

const app = document.querySelector('#app');
const side = document.querySelector('#side-body');
const socket = window.io('/user-namespace', { autoConnect: false });

function renderChats() {
  if (state.tab !== 'chats') return;
  const rows = state.conversations.map((c) => h('button', {
    class: `row ${c.id === state.activeId ? 'active' : ''}`, onclick: () => { location.hash = `c/${c.id}`; } },
  avatar(c.peer),
  h('span', { class: 'row-text' }, h('strong', {}, displayName(c.peer)),
    h('small', { dir: 'auto' }, c.typing ? 'typing…' : c.lastMessage
      ? `${c.lastMessage.sender === state.me.id ? 'You: ' : ''}${c.lastMessage.text}` : 'No messages yet')),
  h('span', { class: 'row-meta' },
    h('time', {}, day(c.lastMessageAt) === 'Today' ? time(c.lastMessageAt) : day(c.lastMessageAt)),
    c.unread > 0 && h('span', { class: 'badge', 'aria-label': `${c.unread} unread` }, String(c.unread)))));
  if (!rows.length) {
    rows.push(empty('No chats yet', 'Find someone you know to start talking.',
      h('button', { class: 'primary', onclick: () => selectTab('contacts') }, 'Find contacts')));
  } else if (state.moreConversations) {
    rows.push(h('button', { class: 'link', onclick: () => attempt(() => loadConversations(true)) }, 'Load older chats'));
  }
  side.replaceChildren(...rows);
  const unread = state.conversations.reduce((sum, c) => sum + c.unread, 0);
  document.title = unread ? `(${unread}) Chat` : 'Chat';
}

async function loadConversations(older = false) {
  const before = older ? `?before=${encodeURIComponent(state.conversations.at(-1).lastMessageAt)}` : '';
  const { conversations } = await api(`/api/conversations${before}`);
  // Refreshing the first page must not drop older chats that were already loaded.
  const merged = new Map([...(older ? [] : conversations), ...state.conversations, ...(older ? conversations : [])].map((c) => [c.id, c]));
  conversations.forEach((c) => merged.set(c.id, c));
  state.conversations = [...merged.values()].sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
  if (older || merged.size === conversations.length) state.moreConversations = conversations.length === 30;
  renderChats();
}

let reloadTimer;
const refreshList = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => attempt(() => loadConversations()), 150); };

async function openChat(target) {
  await attempt(async () => {
    const body = target.phone ? { phone: target.phone } : { userId: target.userId };
    const { conversation } = await api('/api/conversations', { method: 'POST', body });
    await loadConversations();
    if (!state.conversations.some((c) => c.id === conversation.id)) state.conversations.unshift(conversation);
    selectTab('chats');
    location.hash = `c/${conversation.id}`;
  });
}

function selectTab(tab) {
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  document.querySelector('#side-title').textContent = tab[0].toUpperCase() + tab.slice(1);
  ({ chats: renderChats, contacts: () => renderContacts(side, openChat), search: () => renderSearch(side, openChat),
    settings: () => renderSettings(side) })[tab]();
}

/** The hash is the route, so the device's back button works on mobile. */
function route() {
  const id = /^#c\/([a-f\d]{24})$/i.exec(location.hash)?.[1];
  const conversation = state.conversations.find((c) => c.id === id);
  state.activeId = conversation?.id || null;
  app.dataset.view = conversation ? 'chat' : 'list';
  if (conversation) chat.openConversation(conversation, { socket }); else chat.closeConversation();
  renderChats();
}

function connect() {
  let connected = false;
  const banner = document.querySelector('#connection');
  socket.on('connect', () => {
    banner.hidden = true;
    if (connected) { refreshList(); chat.loadLatest(); } // catch up on anything missed
    connected = true;
  });
  socket.on('disconnect', (reason) => {
    banner.hidden = false;
    if (reason === 'io server disconnect') location.assign('/login');
  });
  socket.on('connect_error', (error) => {
    banner.hidden = false;
    if (error.message === 'unauthorized') location.assign('/login');
  });
  socket.on('message:new', (message) => {
    if (message.receiverId === state.me.id) {
      socket.emit('message:delivered', { ids: [message.id] });
      if (document.hidden && window.Notification?.permission === 'granted') {
        const from = state.conversations.find((c) => c.id === message.conversationId);
        try { new Notification(from ? displayName(from.peer) : 'New message', { body: message.text || 'Attachment' }); } catch { /* unsupported */ }
      }
    }
    chat.addMessage(message);
    refreshList();
  });
  socket.on('message:updated', (m) => { chat.updateMessage(m); refreshList(); });
  socket.on('message:deleted', ({ conversationId, id }) => { chat.removeMessage(conversationId, id); refreshList(); });
  socket.on('message:status', (s) => chat.setStatus(s.conversationId, s.status, s.id));
  socket.on('conversation:read', ({ conversationId, readerId }) => {
    if (readerId !== state.me.id) chat.setStatus(conversationId, 'read');
    else refreshList();
  });
  socket.on('typing', ({ conversationId, typing }) => {
    chat.setTyping(conversationId, typing);
    const c = state.conversations.find((x) => x.id === conversationId);
    if (!c) return;
    c.typing = typing;
    clearTimeout(c.typingTimer);
    if (typing) c.typingTimer = setTimeout(() => { c.typing = false; renderChats(); }, 5000);
    renderChats();
  });
  socket.on('presence', ({ userId, online, lastSeen }) => {
    for (const c of state.conversations) if (c.peer.id === userId) Object.assign(c.peer, { online, lastSeen });
    chat.setPresence(userId, online, lastSeen);
    renderChats();
  });
  socket.connect();
}

async function start() {
  side.replaceChildren(skeleton());
  try {
    const data = await api('/api/me');
    state.me = data.user;
    state.publicDirectory = data.publicDirectory;
    await loadConversations();
    connect();
    route();
  } catch (error) {
    side.replaceChildren(errorState(error.message, start));
  }
}

document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => chat.markRead());
chat.closeConversation();
start();

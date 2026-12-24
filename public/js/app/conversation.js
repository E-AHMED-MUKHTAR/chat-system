import { api } from '../api.js';
import { h, avatar, empty, skeleton, errorState, time, day, dialog, attempt } from './dom.js';
import { state, displayName } from './state.js';

const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const TICKS = { pending: '🕓', failed: '⚠', sent: '✓', delivered: '✓✓', read: '✓✓' };
const root = document.querySelector('#chat');
const info = document.querySelector('#info');
let view; // state of the open conversation

export function closeConversation() {
  view = null;
  info.hidden = true;
  root.replaceChildren(empty('Select a chat', 'Or find someone under Contacts or Search.'));
}

export async function openConversation(conversation, { socket }) {
  if (view?.id === conversation.id) return;
  info.hidden = true;
  const current = { id: conversation.id, peer: conversation.peer, messages: new Map(), hasMore: false, socket, lastTyped: 0 };
  view = current;

  current.status = h('small', {});
  current.list = h('div', { class: 'messages scroll', role: 'log', 'aria-live': 'polite', onscroll: () => {
    if (current.list.scrollTop < 80) loadOlder(current);
  } }, skeleton());
  const results = h('div', { class: 'search-results scroll', hidden: true });
  let searchTimer;
  const search = h('input', { type: 'search', placeholder: 'Search in conversation', 'aria-label': 'Search in conversation', hidden: true, oninput: () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => attempt(async () => {
      const q = search.value.trim();
      results.hidden = !q;
      current.list.hidden = Boolean(q);
      if (!q) return;
      const { messages } = await api(`/api/conversations/${current.id}/messages?limit=100&q=${encodeURIComponent(q)}`);
      results.replaceChildren(...(messages.length ? messages.reverse().map((m) => h('p', { class: 'result' },
        h('small', {}, `${day(m.createdAt)} ${time(m.createdAt)}`), m.text)) : [empty('No matches', 'Try a different word.')]));
    }), 250);
  } });

  root.replaceChildren(
    h('header', { class: 'bar' },
      h('button', { class: 'icon back', 'aria-label': 'Back to chats', onclick: () => { location.hash = ''; } }, '←'),
      h('button', { class: 'peer', onclick: () => toggleInfo(current) }, avatar(current.peer),
        h('span', { class: 'row-text' }, h('strong', {}, displayName(current.peer)), current.status)),
      h('button', { class: 'icon', 'aria-label': 'Search in conversation', onclick: () => {
        search.hidden = !search.hidden;
        if (!search.hidden) search.focus(); else { search.value = ''; results.hidden = true; current.list.hidden = false; }
      } }, '🔍')),
    search, results, current.list, composer(current));
  setPresence(current.peer.id, current.peer.online, current.peer.lastSeen);
  await loadLatest(current);
}

function toggleInfo(v) {
  info.hidden = !info.hidden;
  info.replaceChildren(
    h('button', { class: 'icon', 'aria-label': 'Close details', onclick: () => { info.hidden = true; } }, '✕'),
    avatar(v.peer, 'large'), h('h2', {}, displayName(v.peer)), h('p', { class: 'muted' }, v.peer.about || 'No description'));
}

export async function loadLatest(v = view) {
  if (!v) return;
  try {
    const data = await api(`/api/conversations/${v.id}/messages`);
    if (view !== v) return;
    // After a long disconnect the newest page may not touch what we have: start over rather than leave a gap.
    const known = new Set([...v.messages.values()].map((m) => m.id));
    if (v.loaded && data.hasMore && !data.messages.some((m) => known.has(m.id))) {
      for (const [key, m] of v.messages) if (m.id) v.messages.delete(key);
      v.loaded = false;
    }
    const first = !v.loaded;
    data.messages.forEach((m) => merge(v, m));
    if (first) { v.hasMore = data.hasMore; v.loaded = true; }
    render(v, first);
    markRead(v);
  } catch (error) {
    if (view === v) v.list.replaceChildren(errorState(error.message, () => loadLatest(v)));
  }
}

async function loadOlder(v) {
  if (!v.hasMore || v.loadingOlder) return;
  v.loadingOlder = true;
  await attempt(async () => {
    const oldest = sorted(v).find((m) => m.id);
    const data = await api(`/api/conversations/${v.id}/messages?before=${oldest.id}`);
    const fromBottom = v.list.scrollHeight - v.list.scrollTop;
    data.messages.forEach((m) => merge(v, m));
    v.hasMore = data.hasMore;
    render(v);
    v.list.scrollTop = v.list.scrollHeight - fromBottom;
  });
  v.loadingOlder = false;
}

const sorted = (v) => [...v.messages.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
const keyOf = (m) => (m.clientId && m.senderId === state.me.id ? `c:${m.clientId}` : m.id);
const RANK = { pending: 0, failed: 0, sent: 1, delivered: 2, read: 3 };

function merge(v, message) {
  const previous = v.messages.get(keyOf(message));
  // A late response must not move a status backwards.
  const status = previous && RANK[previous.status] > RANK[message.status] ? previous.status : message.status;
  v.messages.set(keyOf(message), { ...message, status, node: undefined });
}

function render(v, toBottom = false) {
  const nearBottom = v.list.scrollHeight - v.list.scrollTop - v.list.clientHeight < 120;
  let lastDay = '';
  const nodes = sorted(v).flatMap((m) => {
    const label = day(m.createdAt);
    const separator = label !== lastDay ? h('div', { class: 'day' }, label) : null;
    lastDay = label;
    m.node ||= bubble(v, m);
    return separator ? [separator, m.node] : [m.node];
  });
  v.list.replaceChildren(...(nodes.length ? nodes : [empty('No messages yet', 'Say hello.')]));
  if (toBottom || nearBottom) v.list.scrollTop = v.list.scrollHeight;
}

function bubble(v, m) {
  const mine = m.senderId === state.me.id;
  const file = m.attachment;
  const counts = Map.groupBy ? Map.groupBy(m.reactions || [], (r) => r.emoji) : new Map((m.reactions || []).map((r) => [r.emoji, [r]]));
  return h('div', { class: `bubble ${mine ? 'mine' : ''}`, oncontextmenu: (e) => { if (m.id && !m.deleted) { e.preventDefault(); actions(v, m); } } },
    file && (file.mime.startsWith('image/')
      ? h('img', { class: 'preview', src: file.url, alt: file.name, onclick: () => dialog(h('img', { class: 'full', src: file.url, alt: file.name })),
        onload: () => { if (v.list.scrollHeight - v.list.scrollTop - v.list.clientHeight < 400) v.list.scrollTop = v.list.scrollHeight; } })
      : h('a', { class: 'file', href: file.url || undefined, download: file.name }, `📎 ${file.name} (${Math.ceil(file.size / 1024)} KB)`)),
    m.deleted ? h('em', {}, 'Message deleted') : m.text && h('p', { dir: 'auto' }, m.text),
    h('span', { class: 'meta' }, time(m.createdAt),
      mine && h('span', { class: `ticks ${m.status}`, title: m.status, 'aria-label': m.status }, TICKS[m.status]),
      m.id && h('button', { class: 'more', 'aria-label': 'Message actions', onclick: () => actions(v, m) }, '⋯')),
    counts.size > 0 && h('span', { class: 'reactions' }, [...counts].map(([emoji, list]) => h('span', {}, `${emoji} ${list.length}`))),
    m.status === 'failed' && h('button', { class: 'link danger', onclick: () => deliver(v, m.draft) }, 'Not sent. Retry'));
}

function actions(v, m) {
  const mine = m.senderId === state.me.id;
  const own = m.reactions.find((r) => r.userId === state.me.id)?.emoji;
  const act = (task) => () => { document.querySelector('#dialog').close(); attempt(task); };
  const remove = (scope) => act(async () => {
    await api(`/api/messages/${m.id}?scope=${scope}`, { method: 'DELETE' });
    if (scope === 'me') removeMessage(v.id, m.id);
  });
  dialog(
    h('div', { class: 'picker' }, REACTIONS.map((emoji) => h('button', { 'aria-pressed': String(own === emoji), onclick: act(async () => {
      const { message } = await api(`/api/messages/${m.id}/reaction`, { method: 'PUT', body: { emoji: own === emoji ? null : emoji } });
      updateMessage(message);
    }) }, emoji))),
    m.text && h('button', { class: 'secondary', onclick: act(() => navigator.clipboard.writeText(m.text)) }, 'Copy text'),
    h('button', { class: 'secondary danger', onclick: remove('me') }, 'Delete for me'),
    mine && h('button', { class: 'secondary danger', onclick: remove('everyone') }, 'Delete for everyone'));
}

function composer(v) {
  let file = null;
  let previewUrl;
  const preview = h('div', { class: 'attachment-preview', hidden: true });
  const setFile = (next) => {
    file = next;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = next?.type.startsWith('image/') ? URL.createObjectURL(next) : null;
    preview.hidden = !next;
    preview.replaceChildren(...(next ? [previewUrl ? h('img', { src: previewUrl, alt: '' }) : h('span', {}, '📎'),
      h('span', {}, next.name), h('button', { class: 'icon', type: 'button', 'aria-label': 'Remove file', onclick: () => setFile(null) }, '✕')] : []));
  };
  const picker = h('input', { type: 'file', hidden: true, onchange: () => {
    const chosen = picker.files[0];
    if (chosen?.size > 10 * 1024 * 1024) attempt(async () => { throw new Error('Files must be 10 MB or smaller.'); });
    else setFile(chosen || null);
    picker.value = '';
  } });
  let idle;
  const typing = (on) => v.socket.connected && v.socket.emit('typing', { conversationId: v.id, typing: on });
  const input = h('textarea', { rows: '1', maxlength: '4000', placeholder: 'Message', 'aria-label': 'Message', dir: 'auto',
    oninput: () => {
      if (Date.now() - v.lastTyped > 2000) { v.lastTyped = Date.now(); typing(true); }
      clearTimeout(idle);
      idle = setTimeout(() => typing(false), 3000);
    },
    onkeydown: (e) => {
      // Enter sends with a keyboard; on touch devices it adds a line.
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); form.requestSubmit(); }
    } });
  const form = h('form', { class: 'composer', onsubmit: (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text && !file) return;
    deliver(v, { clientId: crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`, text, file });
    input.value = '';
    setFile(null);
    v.lastTyped = 0;
    typing(false);
  } },
  h('button', { class: 'icon', type: 'button', 'aria-label': 'Attach a file', onclick: () => picker.click() }, '📎'),
  picker, input, h('button', { class: 'primary' }, 'Send'));
  return h('div', {}, preview, form);
}

async function deliver(v, draft) {
  const optimistic = { clientId: draft.clientId, senderId: state.me.id, text: draft.text, reactions: [], status: 'pending',
    createdAt: new Date().toISOString(), draft,
    attachment: draft.file && { name: draft.file.name, mime: 'application/octet-stream', size: draft.file.size } };
  v.messages.set(keyOf(optimistic), optimistic);
  render(v, true);
  const body = new FormData();
  body.set('text', draft.text);
  body.set('clientId', draft.clientId);
  if (draft.file) body.set('file', draft.file);
  try {
    const { message } = await api(`/api/conversations/${v.id}/messages`, { method: 'POST', body });
    merge(v, message);
  } catch (error) {
    v.messages.set(keyOf(optimistic), { ...optimistic, status: 'failed' });
    attempt(async () => { throw error; });
  }
  if (view === v) render(v, true);
}

export function markRead(v = view) {
  if (!v || document.hidden) return;
  if ([...v.messages.values()].some((m) => m.receiverId === state.me.id && m.status !== 'read')) {
    v.messages.forEach((m) => { if (m.receiverId === state.me.id) m.status = 'read'; });
    attempt(() => api(`/api/conversations/${v.id}/read`, { method: 'POST' }));
  }
}

export function addMessage(message) {
  if (view?.id !== message.conversationId) return;
  merge(view, message);
  render(view);
  markRead();
}

export function updateMessage(message) {
  if (view?.id !== message.conversationId || !view.messages.has(keyOf(message))) return;
  merge(view, message);
  render(view);
}

export function removeMessage(conversationId, id) {
  if (view?.id !== conversationId) return;
  for (const [key, m] of view.messages) if (m.id === id) view.messages.delete(key);
  render(view);
}

export function setStatus(conversationId, status, id) {
  if (view?.id !== conversationId) return;
  view.messages.forEach((m) => {
    if (m.senderId === state.me.id && (!id || m.id === id) && RANK[m.status] >= 1 && RANK[status] > RANK[m.status]) {
      m.status = status;
      m.node = undefined;
    }
  });
  render(view);
}

export function setPresence(userId, online, lastSeen) {
  if (view?.peer.id !== userId) return;
  view.peer = { ...view.peer, online, lastSeen };
  view.presence = online ? 'Online' : lastSeen ? `Last seen ${day(lastSeen)} ${time(lastSeen)}` : 'Offline';
  view.status.textContent = view.presence;
  root.querySelector('.peer .avatar')?.classList.toggle('is-online', online);
}

export function setTyping(conversationId, typing) {
  if (view?.id !== conversationId) return;
  const v = view;
  clearTimeout(v.typingTimer);
  v.status.textContent = typing ? 'typing…' : v.presence;
  if (typing) v.typingTimer = setTimeout(() => { v.status.textContent = v.presence; }, 5000);
}

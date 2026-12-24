/** Builds elements with text nodes only, so user content is never parsed as HTML. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const avatar = (user, extra = '') => h('span', { class: `avatar ${extra} ${user.online ? 'is-online' : ''}` },
  user.image ? h('img', { src: user.image, alt: '' }) : h('span', {}, (user.name || '?').trim().charAt(0).toUpperCase()));

export const empty = (title, hint, action) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, hint), action);
export const skeleton = (rows = 6) => h('div', { class: 'skeletons', 'aria-label': 'Loading' },
  Array.from({ length: rows }, () => h('div', { class: 'skeleton' })));
export const errorState = (message, retry) => h('div', { class: 'empty', role: 'alert' },
  h('p', {}, message), h('button', { class: 'secondary', onclick: retry }, 'Try again'));

export const time = (value) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export function day(value) {
  const date = new Date(value);
  const diff = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(value).setHours(0, 0, 0, 0)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export function toast(message) {
  const box = document.querySelector('#toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('show'), 4000);
}

export function dialog(...content) {
  const box = document.querySelector('#dialog');
  box.replaceChildren(...content, h('button', { class: 'link', onclick: () => box.close() }, 'Close'));
  box.showModal();
  return box;
}

/** Runs an action and reports failure to the user. */
export const attempt = async (task) => {
  try { return await task(); } catch (error) { toast(error.message); return undefined; }
};

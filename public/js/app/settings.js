import { api } from '../api.js';
import { h, avatar, attempt, toast } from './dom.js';
import { state, localNames } from './state.js';

export function verifyPhonePrompt(done) {
  let phone = '';
  const phoneInput = h('input', { type: 'tel', value: state.me.unverifiedPhone || '', placeholder: '+20 100 123 4567', 'aria-label': 'Phone number' });
  const codeInput = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', 'aria-label': 'Verification code', hidden: true });
  const button = h('button', { class: 'primary' }, 'Send code');
  return h('form', { class: 'stack pad', onsubmit: (e) => {
    e.preventDefault();
    attempt(async () => {
      if (codeInput.hidden) {
        ({ phone } = await api('/api/me/phone/request', { method: 'POST', body: { phone: phoneInput.value } }));
        codeInput.hidden = false;
        phoneInput.disabled = true;
        button.textContent = 'Verify number';
        codeInput.focus();
      } else {
        const { user } = await api('/api/me/phone/verify', { method: 'POST', body: { phone, code: codeInput.value } });
        state.me = user;
        toast('Phone number verified.');
        done();
      }
    });
  } }, h('h2', {}, 'Verify your phone number'),
  h('p', { class: 'muted' }, 'Required to find people and to be found by your number.'), phoneInput, codeInput, button);
}

export function renderSettings(container) {
  const me = state.me;
  const name = h('input', { value: me.name, maxlength: '80', required: true });
  const about = h('input', { value: me.about, maxlength: '160' });
  const photo = h('input', { type: 'file', accept: 'image/*' });
  const discoverable = h('input', { type: 'checkbox', checked: me.discoverable });
  const theme = h('select', { onchange: () => window.theme.set(theme.value) },
    ['system', 'light', 'dark'].map((v) => h('option', { value: v, selected: window.theme.get() === v }, v[0].toUpperCase() + v.slice(1))));

  container.replaceChildren(
    h('form', { class: 'stack pad', onsubmit: (e) => {
      e.preventDefault();
      attempt(async () => {
        const body = new FormData();
        body.set('name', name.value);
        body.set('about', about.value);
        body.set('discoverable', String(discoverable.checked));
        if (photo.files[0]) body.set('image', photo.files[0]);
        ({ user: state.me } = await api('/api/me', { method: 'PATCH', body }));
        toast('Profile saved.');
        renderSettings(container);
      });
    } },
    h('div', { class: 'profile' }, avatar(me, 'large'), h('span', {}, me.phone || me.email || '')),
    h('label', {}, 'Name', name), h('label', {}, 'About', about), h('label', {}, 'Profile photo', photo),
    h('label', { class: 'check' }, discoverable, 'Let people find me by my phone number'),
    h('button', { class: 'primary' }, 'Save profile')),
    h('div', { class: 'stack pad' },
      h('label', {}, 'Theme', theme),
      'Notification' in window && h('button', { class: 'secondary', onclick: async () => {
        toast((await Notification.requestPermission()) === 'granted' ? 'Notifications are on.' : 'Notifications are blocked in browser settings.');
      } }, 'Enable notifications'),
      h('a', { href: '/logout', class: 'danger', onclick: () => localNames.clear() }, 'Log out')),
    ...(me.phone ? [] : [verifyPhonePrompt(() => renderSettings(container))]));
}

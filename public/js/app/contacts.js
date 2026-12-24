import { api } from '../api.js';
import { h, avatar, empty, skeleton, errorState, toast, attempt } from './dom.js';
import { state, localNames, displayName } from './state.js';
import { verifyPhonePrompt } from './settings.js';

const BATCH = 500;
const canPick = () => 'contacts' in navigator && 'ContactsManager' in window;

/** vCard lines folded with leading whitespace are joined before reading FN and TEL. */
function parseVCards(text) {
  return text.replace(/\r?\n[ \t]/g, '').split(/END:VCARD/i).map((card) => ({
    name: [/^(?:item\d+\.)?FN[^:\n]*:(.*)$/im.exec(card)?.[1]?.trim()],
    tel: [...card.matchAll(/^(?:item\d+\.)?TEL[^:\n]*:(.*)$/gim)].map((m) => m[1].replace(/^tel:/i, '').trim()),
  }));
}

/** Normalises on the device and keeps a number-to-name map that is never uploaded. */
function normalise(entries) {
  const { parsePhoneNumberFromString } = window.libphonenumber;
  const region = parsePhoneNumberFromString(state.me.phone)?.country;
  const byPhone = new Map();
  for (const entry of entries) {
    for (const raw of entry.tel || []) {
      const parsed = parsePhoneNumberFromString(raw, region);
      if (parsed?.isValid()) byPhone.set(parsed.number, entry.name?.[0] || '');
    }
  }
  return byPhone;
}

async function discover(entries) {
  const byPhone = normalise(entries);
  if (!byPhone.size) return toast('No valid phone numbers found.');
  const phones = [...byPhone.keys()];
  const names = {};
  let found = 0;
  for (let i = 0; i < phones.length; i += BATCH) {
    const { matches } = await api('/api/contacts/discover', { method: 'POST', body: { phones: phones.slice(i, i + BATCH) } });
    for (const match of matches) {
      found += 1;
      if (byPhone.get(match.phone)) names[match.id] = byPhone.get(match.phone);
    }
  }
  localNames.merge(names);
  toast(found ? `${found} of your contacts use Chat.` : 'None of those numbers are on Chat yet.');
}

function importControls(refresh) {
  const file = h('input', { type: 'file', accept: '.vcf,text/vcard', hidden: true, onchange: () => attempt(async () => {
    if (file.files[0]) await discover(parseVCards(await file.files[0].text()));
    refresh();
  }) });
  return h('div', { class: 'stack pad' },
    canPick() && h('button', { class: 'primary', onclick: () => attempt(async () => {
      await discover(await navigator.contacts.select(['name', 'tel'], { multiple: true }));
      refresh();
    }) }, 'Choose from phone contacts'),
    h('button', { class: canPick() ? 'secondary' : 'primary', onclick: () => file.click() }, 'Import a contacts file (.vcf)'),
    file,
    !canPick() && h('p', { class: 'muted' }, 'This browser cannot open your address book. Export a .vcf file from your contacts app, or use Search.'),
    h('button', { class: 'link danger', onclick: () => attempt(async () => {
      await api('/api/contacts/consent', { method: 'DELETE' });
      state.me.contactsAllowed = false;
      localNames.clear();
      refresh();
    }) }, 'Revoke contact access'));
}

function consentScreen(refresh) {
  return empty('Find people you know',
    'Phone numbers from the contacts you choose are sent to our server to find matches. Numbers without an account are not saved, and names stay on this device.',
    h('button', { class: 'primary', onclick: () => attempt(async () => {
      await api('/api/contacts/consent', { method: 'POST' });
      state.me.contactsAllowed = true;
      refresh();
    }) }, 'Allow contact access'));
}

export const personRow = (user, onOpen) => h('button', { class: 'row', onclick: onOpen },
  avatar(user),
  h('span', { class: 'row-text' }, h('strong', {}, displayName(user)), h('small', {}, user.about || (user.online ? 'Online' : ''))));

export async function renderContacts(container, openChat) {
  const refresh = () => renderContacts(container, openChat);
  if (!state.me.phone) return container.replaceChildren(verifyPhonePrompt(refresh));
  container.replaceChildren(skeleton(4));
  try {
    const { contacts } = await api('/api/contacts');
    const extra = state.publicDirectory ? (await api('/api/users/directory')).users : [];
    if (state.tab !== 'contacts') return;
    const people = new Map([...contacts, ...extra].map((u) => [u.id, u]));
    container.replaceChildren(
      state.me.contactsAllowed ? importControls(refresh) : consentScreen(refresh),
      ...[...people.values()].map((u) => personRow(u, () => openChat({ userId: u.id }))));
    if (state.me.contactsAllowed && !people.size) container.append(empty('No contacts yet', 'Import your contacts or search by phone number.'));
  } catch (error) {
    container.replaceChildren(errorState(error.message, refresh));
  }
}

export function renderSearch(container, openChat) {
  if (!state.me.phone) return container.replaceChildren(verifyPhonePrompt(() => renderSearch(container, openChat)));
  const results = h('div', { 'aria-live': 'polite' });
  const input = h('input', { type: 'tel', placeholder: 'Full number, e.g. +201001234567', 'aria-label': 'Phone number', required: true });
  container.replaceChildren(h('form', { class: 'stack pad', onsubmit: (e) => {
    e.preventDefault();
    attempt(async () => {
      results.replaceChildren(skeleton(1));
      try {
        const { user } = await api('/api/users/search', { method: 'POST', body: { phone: input.value } });
        results.replaceChildren(user ? personRow(user, () => openChat({ userId: user.id, phone: input.value }))
          : empty('No one found', 'That number is not registered, or its owner is not discoverable.'));
      } catch (error) { results.replaceChildren(); throw error; }
    });
  } }, input, h('button', { class: 'primary' }, 'Search')), results);
}


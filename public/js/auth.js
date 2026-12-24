import { api } from './api.js';

const $ = (selector) => document.querySelector(selector);
const notice = $('.notice');
const steps = ['#phone-step', '#code-step', '#profile-step'].map($);
let phone = '';
let timer;

const show = (step) => {
  steps.forEach((s) => { s.hidden = s !== step; });
  $('#email-option').hidden = step !== steps[0];
  step.querySelector('input')?.focus();
};
const fail = (message) => { notice.textContent = message; notice.hidden = !message; };

function cooldown(seconds) {
  const button = $('#resend');
  clearInterval(timer);
  let left = seconds;
  const tick = () => {
    button.disabled = left > 0;
    button.textContent = left > 0 ? `Resend code in ${left}s` : 'Resend code';
    if (left-- <= 0) clearInterval(timer);
  };
  tick();
  timer = setInterval(tick, 1000);
}

async function run(button, task) {
  fail('');
  button.disabled = true;
  try { await task(); } catch (error) { fail(error.message); } finally { button.disabled = false; }
}

async function sendCode() {
  const data = await api('/api/auth/otp/request', { method: 'POST', body: { phone } });
  phone = data.phone;
  $('#sent-to').textContent = phone;
  show(steps[1]);
  cooldown(data.resendIn);
}

steps[0].addEventListener('submit', (e) => {
  e.preventDefault();
  phone = steps[0].phone.value;
  run(e.submitter, sendCode);
});
steps[1].addEventListener('submit', (e) => {
  e.preventDefault();
  run(e.submitter, async () => {
    const data = await api('/api/auth/otp/verify', { method: 'POST', body: { phone, code: steps[1].code.value.trim() } });
    if (data.needsProfile) show(steps[2]); else location.assign('/home');
  });
});
steps[2].addEventListener('submit', (e) => {
  e.preventDefault();
  run(e.submitter, async () => {
    const form = new FormData(steps[2]);
    if (!form.get('image').size) form.delete('image');
    await api('/api/auth/register', { method: 'POST', body: form });
    location.assign('/home');
  });
});
$('#resend').addEventListener('click', (e) => run(e.target, sendCode));
$('#change-number').addEventListener('click', () => { fail(''); show(steps[0]); });

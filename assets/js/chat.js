// Booking assistant: guided steps (no AI, no backend). Every answer comes from chat.json, which the build
// writes from content.mjs. The finished request is handed to WhatsApp, a text message or a call; nothing is stored.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheet = matchMedia('(max-width: 860px)');   // phones: full-screen sheet, page scroll paused
const svg = (p, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 3 13.5"/><path d="M8.5 10h.01M12 10h.01M15.5 10h.01"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  redo: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>',
  phone: '<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  sms: '<path d="M4 5h16v11H9l-5 4z"/>',
  wa: '<path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6z"/><path d="M9.2 8.6c.3-.6.6-.6.9-.6h.5c.2 0 .4.1.5.4l.6 1.5c.1.2 0 .5-.1.6l-.5.6c.6 1.2 1.6 2.1 2.8 2.7l.6-.6c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.5v.5c0 .4-.4 1-1.2 1.2-.9.2-2.7-.2-4.4-1.8S8.6 10.5 8.8 9.5c.1-.4.2-.7.4-.9"/>',
};

let data, root, log, chips, form, input, opener, a = {};   // a = answers so far
const $ = (tag, cls, html) => { const el = document.createElement(tag); if (cls) el.className = cls; if (html != null) el.innerHTML = html; return el; };
const scroll = () => log.scrollTo({ top: log.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });

function build() {
  root = $('div', 'chat');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-labelledby', 'chat-title'); root.hidden = true;
  root.innerHTML = `
    <div class="chat-hd">
      <span class="bot av" aria-hidden="true"><span class="bot-ring"></span><span class="bot-face"><i></i><i></i></span></span>
      <div><b id="chat-title">Metropolitan assistant</b><small><span class="dot"></span>${data.hours} · ${data.rating}★ on Google</small></div>
      <button type="button" class="chat-ib" data-restart aria-label="Start over">${svg(I.redo)}</button>
      <button type="button" class="chat-ib" data-close aria-label="Close chat">${svg(I.close)}</button>
    </div>
    <div class="chat-log" role="log" aria-live="polite" data-lenis-prevent></div>
    <div class="chat-chips" data-lenis-prevent></div>
    <form class="chat-in" novalidate><label class="sr" for="chat-input">Your answer</label>
      <input id="chat-input" autocomplete="off" disabled placeholder="Choose an option above">
      <button type="submit" class="chat-ib send" aria-label="Send" disabled>${svg(I.send)}</button></form>
    <p class="chat-note">Nothing you type is stored on this website.</p>`;
  document.body.append(root);
  log = root.querySelector('.chat-log'); chips = root.querySelector('.chat-chips');
  form = root.querySelector('form'); input = form.querySelector('input');
  root.querySelector('[data-close]').addEventListener('click', close);
  root.querySelector('[data-restart]').addEventListener('click', () => { log.innerHTML = ''; start(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

// ---- conversation primitives
const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
async function say(text, { html = false } = {}) {
  const typing = $('div', 'msg ai typing', '<i></i><i></i><i></i>'); log.append(typing); scroll();
  await wait(Math.min(900, 350 + text.length * 6));
  typing.remove();
  const m = $('div', 'msg ai'); html ? (m.innerHTML = text) : (m.textContent = text); log.append(m); scroll();
  return m;
}
function me(text) { const m = $('div', 'msg me'); m.textContent = text; log.append(m); scroll(); }
function noInput() { input.value = ''; input.disabled = true; form.lastElementChild.disabled = true; input.placeholder = 'Choose an option above'; form.onsubmit = (e) => e.preventDefault(); }

// options: [{ label, icon?, href?, primary?, run? }] — buttons run a step, links leave the page
function offer(options) {
  chips.innerHTML = ''; noInput();
  options.forEach((o) => {
    const el = $(o.href ? 'a' : 'button', `chip${o.primary ? ' primary' : ''}`, `${o.icon ? svg(o.icon) : ''}<span></span>`);
    el.lastChild.textContent = o.label;
    if (o.href) { el.href = o.href; if (/^https?:/.test(o.href)) { el.target = '_blank'; el.rel = 'noopener'; } }
    else { el.type = 'button'; el.addEventListener('click', () => { chips.innerHTML = ''; if (!o.silent) me(o.label); o.run(); }); }
    chips.append(el);
  });
  chips.scrollTop = 0; scroll();
  chips.querySelector('.chip')?.focus({ preventScroll: true });
}

// free-text answer with a validator; resolves the trimmed value
function ask({ placeholder, type = 'text', check, error }) {
  chips.innerHTML = '';
  input.disabled = false; form.lastElementChild.disabled = false;
  input.placeholder = placeholder; input.inputMode = type === 'zip' ? 'numeric' : 'text';
  input.maxLength = type === 'zip' ? 5 : type === 'issue' ? 300 : 80;
  input.autocomplete = type === 'zip' ? 'postal-code' : type === 'name' ? 'name' : 'off';
  input.focus({ preventScroll: true });
  return new Promise((resolve) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      me(v); input.value = '';
      if (check && !check(v)) { await say(error); input.focus({ preventScroll: true }); return; }
      noInput(); chips.innerHTML = ''; resolve(v);
    };
  });
}

// ---- steps
const callLink = () => ({ label: `Call ${data.phone.replace('+1 ', '')}`, icon: I.phone, href: data.phoneHref });

async function start() {
  a = {};
  await say('Hi! I can book an appliance repair for you in under a minute, or answer a quick question.');
  menu();
}
function menu() {
  offer([
    { label: 'Book a repair', primary: true, run: pickAppliance },
    ...data.quick.map((x) => ({ label: x.q, run: async () => { await say(x.a); await say('Anything else?'); menu(); } })),
    callLink(),
  ]);
}

async function pickAppliance() {
  await say('Which appliance needs fixing?');
  offer([...data.services.map((s) => ({ label: s.name, icon: s.icon, run: () => { a.service = s; pickProblem(); } })),
    { label: 'Something else', run: async () => { a.service = { name: 'Other' }; await say('Tell me the appliance and what it is doing.'); a.issue = await ask({ placeholder: 'e.g. Wine cooler not cooling', type: 'issue' }); askZip(); } }]);
}

async function pickProblem() {
  await say(`What is your ${a.service.name.toLowerCase()} doing?`);
  offer([...a.service.problems.map((p) => ({ label: p, run: () => { a.issue = p; /gas smell/i.test(p) ? gas() : askZip(); } })),
    { label: 'Something else', run: async () => { await say('Describe it in a few words.'); a.issue = await ask({ placeholder: 'What is it doing?', type: 'issue' }); askZip(); } }]);
}

async function gas() {
  await say(`<b>Safety first.</b> ${data.gas.replace(/&/g, '&amp;').replace(/</g, '&lt;')}`, { html: true });
  offer([{ label: 'Call 911', icon: I.phone, href: 'tel:911', primary: true }, { label: 'I am safe, continue', run: askZip }]);
}

async function askZip() {
  await say('What is the ZIP code where the appliance is?');
  a.zip = await ask({ placeholder: '5-digit ZIP', type: 'zip', check: (v) => /^\d{5}$/.test(v), error: 'Please enter a 5-digit ZIP code.' });
  await say('And your name?');
  a.name = await ask({ placeholder: 'Your name', type: 'name' });
  summary();
}

async function summary() {
  const body = `Service request\nAppliance: ${a.service.name}\nIssue: ${a.issue}\nName: ${a.name}\nZIP: ${a.zip}`;
  const card = await say('', { html: true });
  card.classList.add('summary');
  card.innerHTML = `<b>Thanks, <span data-f="name"></span>. Here is your request:</b><dl>
    <dt>Appliance</dt><dd data-f="service"></dd><dt>Problem</dt><dd data-f="issue"></dd><dt>ZIP</dt><dd data-f="zip"></dd></dl>
    <p>Send it and we will get back to you. Prefer to talk? Call any time, we are ${data.hours.toLowerCase()}.</p>`;
  card.querySelector('[data-f="name"]').textContent = a.name.split(/\s+/)[0];
  card.querySelector('[data-f="service"]').textContent = a.service.name;
  card.querySelector('[data-f="issue"]').textContent = a.issue;
  card.querySelector('[data-f="zip"]').textContent = a.zip;
  scroll();
  const sep = /iPhone|iPad|Mac/.test(navigator.userAgent) ? '&' : '?';
  offer([
    { label: 'Send on WhatsApp', icon: I.wa, primary: true, href: `${data.whatsapp}?text=${encodeURIComponent(body)}` },
    { label: 'Send by text message', icon: I.sms, href: `sms:${data.sms}${sep}body=${encodeURIComponent(body)}` },
    callLink(),
    { label: 'Start over', icon: I.redo, silent: true, run: () => { log.innerHTML = ''; start(); } },
  ]);
}

// ---- open / close
export async function open(from) {
  opener = from;
  if (!data) { data = await (await fetch(new URL('../chat.json', import.meta.url))).json(); build(); start(); }
  root.hidden = false;
  document.documentElement.classList.add('chat-open');
  if (sheet.matches) window.__lenis?.stop();
  requestAnimationFrame(() => root.classList.add('on'));
  (input.disabled ? chips.querySelector('.chip') : input)?.focus({ preventScroll: true });
}
function close() {
  root.classList.remove('on');
  document.documentElement.classList.remove('chat-open');
  window.__lenis?.start();
  setTimeout(() => { if (!root.classList.contains('on')) root.hidden = true; }, reduce ? 0 : 300);
  opener?.focus({ preventScroll: true });
}

import { FLAGS } from './flags.js';
import { t } from './i18n.js';

// Safe DOM builder: h('div', { class: 'x', onclick }, child, 'text', [more])
export function h(tag, props, ...children) {
  const el = tag === 'svg' || props?.svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false || k === 'svg') continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'value' && 'value' in el) el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function svg(markup, cls = '') {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim(); // only static, trusted icon markup
  const el = tpl.content.firstElementChild;
  if (cls) el.setAttribute('class', cls);
  return el;
}

export const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
  ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0-6 6v2a6 6 0 0 0 12 0V9a6 6 0 0 0-6-6Z"/><path d="M9 10h.01M15 10h.01"/><path d="M9.5 14c1.5 1 3.5 1 5 0"/><path d="M5 20c1.6-1.8 4.1-3 7-3s5.4 1.2 7 3"/></svg>',
  match: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3.2"/><circle cx="16" cy="16" r="3.2"/><path d="M11 8h5a3 3 0 0 1 3 3v1"/><path d="M13 16H8a3 3 0 0 1-3-3v-1"/></svg>',
  groups: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/><path d="M7 20c.6-3 2.6-5 5-5s4.4 2 5 5"/><path d="M1.5 18c.4-2 1.7-3.3 3.5-3.3M22.5 18c-.4-2-1.7-3.3-3.5-3.3"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-3.6 4.4-5.5 8-5.5s6.5 1.9 8 5.5"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 20 4l-6 16-3-7-7-1Z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  lessons: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7M9 11.5h5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  exam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l3 3v15H6z"/><path d="M9 9h6M9 13h6M9 17h3"/><path d="m14.5 17.5 1.5 1.5 3-3"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.6 5.3M19 11a7 7 0 0 1-.4 2.3M12 18v3M3 3l18 18"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/></svg>',
  transcript: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16M4 10h16M4 15h10M4 20h7"/></svg>',
  hands: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h2l2-5 4 10 3-7 2 2h3"/></svg>',
  replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6M4 4v4.6h4.6"/></svg>',
  leave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15.5c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2.5a10 10 0 0 0-7 0v2.5l-3 1.5Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/></svg>',
};
export const icon = (name, cls) => svg(icons[name], cls);

export const logoMark = () => svg(`<svg viewBox="0 0 32 32" aria-hidden="true">
  <defs><radialGradient id="pr-sun" cx="34%" cy="30%" r="75%"><stop offset="0" stop-color="#fffbe6"/><stop offset=".45" stop-color="#ffc93c"/><stop offset="1" stop-color="#e29e00"/></radialGradient></defs>
  <circle cx="14" cy="16" r="11" fill="url(#pr-sun)"/>
  <path d="M25 10.5c2 1.4 3.2 3.4 3.2 5.5s-1.2 4.1-3.2 5.5" stroke="#17182b" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <path d="M28.6 7c2.6 2.4 3.4 5.4 3.4 9s-.8 6.6-3.4 9" stroke="#17182b" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".35"/>
</svg>`, 'logo-mark');

// ------------------------------------------------------------------ avatars
function hash(str) {
  let x = 2166136261;
  for (const ch of String(str)) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619); }
  return Math.abs(x);
}

let personaPhotos = new Set();
let defaultFaces = {};
export function setPersonaPhotos(list, defaults) { personaPhotos = new Set(list || []); defaultFaces = defaults || {}; }
export const faceSrcOf = (id) => (window.__FACE_URIS__?.[id]) || `/personas/${id}.jpg`;
const faceSrc = (id) => (window.__FACE_URIS__?.[id]) || `/personas/${id}.jpg`;
export const faceOf = (persona) => persona.face || defaultFaces[persona.presetId] || null;

// AI persona: a real portrait; a calm monogram only if no portrait exists yet.
export function personaAvatar(persona, cls = '') {
  const face = faceOf(persona);
  if (face && personaPhotos.has(face)) {
    return h('span', { class: `avatar ${cls}`, role: 'img', 'aria-label': persona.name || '' }, h('img', { src: faceSrc(face), alt: '' }));
  }
  return userAvatar({ id: persona.presetId || persona.name, name: persona.name }, cls);
}
export function faceImg(id, cls = '') { return h('img', { class: cls, src: faceSrc(id), alt: '' }); }

export function flagImg(code, cls = '') {
  const src = FLAGS[code];
  return src ? h('img', { class: `flag-img ${cls}`, src, alt: '', width: 20, height: 15 }) : null;
}

// People: quiet tonal monograms, no cartoons.
const TONES = [['#e9eaf0', '#17182b'], ['#fff3c4', '#17182b'], ['#17182b', '#ffc93c'], ['#dfe6ff', '#1f2a6b'], ['#ddf5ec', '#0f5c45'], ['#f3e6dc', '#5b3a22'], ['#2a2d4a', '#ffffff']];
export function userAvatar(user, cls = '') {
  const name = user?.name || '?';
  const [bg, fg] = TONES[hash(user?.id ?? name) % TONES.length];
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => [...p][0]).join('').toUpperCase();
  return h('span', { class: `avatar ${cls}`, style: { background: bg, color: fg }, 'aria-hidden': 'true' }, initials);
}

// ------------------------------------------------------------------ feedback
let toastBox;
export function toast(message, kind = '') {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const el = h('div', { class: `toast ${kind}` }, message);
  toastBox.append(el);
  setTimeout(() => el.remove(), 4200);
}

export function errorText(err) {
  const code = err?.code || err?.message || err;
  const key = `err.${code}`;
  const s = t(key);
  return s === key ? t('err.generic') : s;
}

export function modal(build) {
  const prev = document.activeElement;
  const back = h('div', { class: 'modal-back' });
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', onKey);
  box.append(...[build(close)].flat());
  back.append(box);
  document.body.append(back);
  box.querySelector('input, textarea, select, button')?.focus();
  return close;
}

export function confirmBox({ title, text, yes, danger }) {
  return new Promise((resolve) => {
    modal((close) => [
      h('h3', null, title),
      text ? h('p', { class: 'muted' }, text) : null,
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn btn-ghost', onclick: () => { close(); resolve(false); } }, t('common.cancel')),
        h('button', { class: `btn ${danger ? 'btn-danger' : ''}`, onclick: () => { close(); resolve(true); } }, yes || t('common.confirm'))),
    ]);
  });
}

// ------------------------------------------------------------------ helpers
export function chips(options, { selected = [], multi = false, max = 99, onchange } = {}) {
  const set = new Set(selected);
  const box = h('div', { class: 'chips', role: multi ? 'group' : 'radiogroup' });
  const render = () => {
    box.replaceChildren(...options.map((o) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(set.has(o.value)),
      onclick: () => {
        if (multi) {
          if (set.has(o.value)) set.delete(o.value);
          else if (set.size < max) set.add(o.value);
        } else { set.clear(); set.add(o.value); }
        render();
        onchange?.(multi ? [...set] : o.value);
      },
    }, o.label)));
  };
  render();
  box.getValue = () => (multi ? [...set] : [...set][0]);
  return box;
}

export function optionTiles(options, { selected, onchange, cols = 2, dangerValue } = {}) {
  let value = selected;
  const box = h('div', { class: `options ${cols === 2 ? 'cols-2' : ''}`, role: 'radiogroup' });
  const render = () => {
    box.replaceChildren(...options.map((o) => h('button', {
      type: 'button', role: 'radio', class: `option ${o.value === dangerValue ? 'danger' : ''}`,
      'aria-pressed': String(o.value === value), 'aria-checked': String(o.value === value),
      onclick: () => { value = o.value; render(); onchange?.(value); },
    }, h('b', null, o.label), o.hint ? h('small', null, o.hint) : null)));
  };
  render();
  box.getValue = () => value;
  return box;
}

export function timeAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 60e3) return t('common.now');
  if (document.documentElement.lang === 'uz') { // browsers ship no Uzbek relative-time data
    if (diff < 3600e3) return `${Math.round(diff / 60e3)} daqiqa oldin`;
    if (diff < 86400e3) return `${Math.round(diff / 3600e3)} soat oldin`;
    return `${Math.round(diff / 86400e3)} kun oldin`;
  }
  try {
    const rtf = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', { numeric: 'auto' });
    if (diff < 3600e3) return rtf.format(-Math.round(diff / 60e3), 'minute');
    if (diff < 86400e3) return rtf.format(-Math.round(diff / 3600e3), 'hour');
    return rtf.format(-Math.round(diff / 86400e3), 'day');
  } catch { return new Date(ts).toLocaleDateString(); }
}

export const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function spinner() { return h('div', { class: 'loader' }, h('div', { class: 'spinner', role: 'status', 'aria-label': t('common.loading') })); }

export function autoGrow(textarea) {
  const fit = () => { textarea.style.height = 'auto'; textarea.style.height = `${Math.min(160, textarea.scrollHeight)}px`; };
  textarea.addEventListener('input', fit);
  return fit;
}

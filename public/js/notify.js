// The bell: in-site notifications, plus opt-in browser push for daily study reminders.
import { get, post } from './api.js';
import { t } from './i18n.js';
import { h, icon, timeAgo, toast } from './ui.js';

let unread = 0;
const badges = new Set();
let lastFetch = 0;

function paintBadges() {
  for (const b of badges) { if (!b.isConnected) { badges.delete(b); continue; } b.textContent = unread > 9 ? '9+' : String(unread); b.hidden = !unread; }
}

export async function refreshNotifications(force = false) {
  if (!force && Date.now() - lastFetch < 20000) return null;
  lastFetch = Date.now();
  try { const r = await get('/notifications'); unread = r.unread; paintBadges(); return r; } catch { return null; }
}
setInterval(() => { if (!document.hidden && badges.size) refreshNotifications(true); }, 60000);

export function bell() {
  const badge = h('span', { class: 'bell-badge', hidden: !unread }, String(unread));
  badges.add(badge);
  const panel = h('div', { class: 'bell-panel', hidden: true, role: 'dialog', 'aria-label': t('notif.title') });
  const btn = h('button', { class: 'btn btn-quiet bell', 'aria-label': t('notif.title'), title: t('notif.title') }, icon('bell'), badge);
  const wrap = h('div', { class: 'bell-wrap' }, btn, panel);
  const close = (e) => { if (!wrap.contains(e.target)) { panel.hidden = true; document.removeEventListener('click', close); } };
  btn.onclick = async () => {
    if (!panel.hidden) { panel.hidden = true; return; }
    panel.hidden = false;
    panel.replaceChildren(h('p', { class: 'faint' }, '…'));
    setTimeout(() => document.addEventListener('click', close), 0);
    const r = await refreshNotifications(true);
    const items = r?.items || [];
    panel.replaceChildren(
      h('header', null, h('b', null, t('notif.title')), pushSupported() && Notification.permission !== 'granted'
        ? h('button', { class: 'btn btn-sun btn-sm', onclick: () => enablePush() }, t('notif.enable')) : null),
      items.length
        ? h('ul', { class: 'bell-list' }, items.map((n) => h('li', { class: n.read ? '' : 'unread' },
          h('a', { href: n.link || '/home', 'data-link': '', onclick: () => { panel.hidden = true; } }, h('b', null, n.title), n.body ? h('span', null, n.body) : null, h('small', null, timeAgo(n.at))))))
        : h('p', { class: 'faint' }, t('notif.empty')));
    if (r?.unread) { post('/notifications/read').catch(() => {}); unread = 0; paintBadges(); }
  };
  refreshNotifications();
  return wrap;
}

// ---------------------------------------------------------------- browser push
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !window.__DEMO__;

const b64ToBytes = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

export async function enablePush({ quiet = false } = {}) {
  if (!pushSupported()) { if (!quiet) toast(t('notif.unsupported'), 'error'); return false; }
  try {
    const { key } = await get('/push/key');
    if (!key) { if (!quiet) toast(t('notif.unsupported'), 'error'); return false; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { if (!quiet) toast(t('notif.denied'), 'error'); return false; }
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    await post('/push/subscribe', { subscription: sub.toJSON() });
    if (!quiet) toast(t('notif.on'));
    return true;
  } catch (e) {
    console.warn('[push]', e);
    if (!quiet) toast(t('notif.unsupported'), 'error');
    return false;
  }
}

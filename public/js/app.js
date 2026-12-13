import { get, post } from './api.js';
import { setLang, detectLang, t, L } from './i18n.js';
import { h, icon, logoMark, userAvatar, spinner, setPersonaPhotos, flagImg } from './ui.js';
import { bell } from './notify.js';

export const state = { config: null, user: null };
const DEMO = !!window.__DEMO__; // standalone preview: hash routing + in-browser mock server
export const currentPath = () => (DEMO ? (location.hash.slice(1) || '/') : location.pathname);

const routes = [
  { path: '/', view: () => import('./views/landing.js'), public: true, bare: true },
  { path: '/login', view: () => import('./views/auth.js'), public: true, bare: true, props: { mode: 'login' } },
  { path: '/signup', view: () => import('./views/auth.js'), public: true, bare: true, props: { mode: 'signup' } },
  { path: '/onboarding', view: () => import('./views/onboarding.js'), bare: true, allowIncomplete: true },
  { path: '/home', view: () => import('./views/home.js'), nav: 'home' },
  { path: '/ai', view: () => import('./views/ai.js'), nav: 'ai', props: { mode: 'list' } },
  { path: '/ai/new', view: () => import('./views/ai.js'), nav: 'ai', props: { mode: 'new' } },
  { path: '/ai/edit/:id', view: () => import('./views/ai.js'), nav: 'ai', props: { mode: 'edit' } },
  { path: '/ai/chat/:id', view: () => import('./views/aichat.js'), nav: 'ai' },
  { path: '/match', view: () => import('./views/match.js'), nav: 'match' },
  { path: '/groups', view: () => import('./views/groups.js'), nav: 'groups' },
  { path: '/room/:id', view: () => import('./views/room.js'), nav: 'groups' },
  { path: '/exam', view: () => import('./views/exam.js'), nav: 'exam' },
  { path: '/lessons', view: () => import('./views/lessons.js'), nav: 'lessons' },
  { path: '/plan', view: () => import('./views/plan.js'), nav: 'plan' },
  { path: '/stats', view: () => import('./views/stats.js'), nav: 'stats' },
  { path: '/profile', view: () => import('./views/profile.js'), nav: 'profile' },
  { path: '/admin', view: () => import('./views/admin.js'), nav: 'admin', admin: true },
];

function matchRoute(pathname) {
  for (const r of routes) {
    const keys = [];
    const re = new RegExp(`^${r.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
    const m = pathname.match(re);
    if (m) return { route: r, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

let cleanups = [];
let renderSeq = 0;
const root = document.getElementById('app');

export function navigate(path, { replace = false } = {}) {
  if (DEMO) {
    const url = `${location.pathname}${location.search}#${path}`;
    if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
  } else if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  render();
}

export async function refreshUser() {
  const { user } = await get('/me');
  state.user = user;
  if (user?.uiLang) setLang(user.uiLang);
  return user;
}

export async function logout() {
  await post('/auth/logout').catch(() => {});
  (await import('./api.js')).closeSocket();
  state.user = null;
  navigate('/');
}

export function langLabel(code) {
  const l = state.config.languages.find((x) => x.code === code);
  return l ? L(l.name) : code;
}
export function langFlag(code, cls) { return flagImg(code, cls); }

function navItems() {
  const items = [
    ['home', '/home', 'nav.home'], ['plan', '/plan', 'nav.plan'], ['lessons', '/lessons', 'nav.lessons'], ['ai', '/ai', 'nav.ai'], ['match', '/match', 'nav.match'],
    ['groups', '/groups', 'nav.groups'], ['exam', '/exam', 'nav.exam'], ['stats', '/stats', 'nav.stats'], ['profile', '/profile', 'nav.profile'],
  ];
  if (state.user?.isAdmin) items.push(['admin', '/admin', 'nav.admin']);
  return items;
}

function shell(active, content) {
  const u = state.user;
  const link = ([key, href, label]) => h('a', { href, 'data-link': '', 'aria-current': key === active ? 'page' : null }, icon(key), h('span', null, t(label)));
  return h('div', { class: 'shell' },
    h('aside', { class: 'rail' },
      h('div', { class: 'rail-top' }, h('a', { class: 'logo', href: '/home', 'data-link': '' }, logoMark(), state.config.brand), bell()),
      h('nav', { 'aria-label': 'Main' }, navItems().map(link)),
      h('div', { class: 'me' },
        userAvatar(u, 'sm'),
        h('div', null, h('b', null, u.name), h('small', { class: 'faint' }, langFlag(u.learningLang), ' ', langLabel(u.learningLang), ' ', u.level || '')),
        h('button', { class: 'btn btn-quiet', title: t('nav.logout'), 'aria-label': t('nav.logout'), onclick: logout }, icon('logout')))),
    h('main', { class: 'main', id: 'main' }, content),
    h('div', { class: 'bell-fab' }, bell()),
    h('nav', { class: 'mobile-bar', 'aria-label': 'Main' }, navItems().filter(([k]) => !['admin', 'match', 'stats', 'exam', 'groups'].includes(k)).map(link)));
}

async function render() {
  for (const fn of cleanups) { try { fn(); } catch { /* ignore */ } }
  cleanups = [];
  const seq = ++renderSeq;
  const found = matchRoute(currentPath());
  if (!found) { root.replaceChildren(h('div', { class: 'empty', style: { minHeight: '60vh' } }, h('h2', null, '404'), h('p', null, t('err.not_found')), h('a', { class: 'btn', href: '/', 'data-link': '' }, t('nav.home')))); return; }
  const { route, params } = found;
  const u = state.user;

  if (!route.public && !u) return navigate('/login', { replace: true });
  if (u && !u.onboarded && !route.allowIncomplete && !route.public) return navigate('/onboarding', { replace: true });
  if (u && u.onboarded && route.bare && route.public) return navigate('/home', { replace: true });
  if (route.admin && !u?.isAdmin) return navigate('/home', { replace: true });

  root.replaceChildren(route.bare ? spinner() : shell(route.nav, spinner()));
  const mod = await route.view();
  if (seq !== renderSeq) return;
  const ctx = { params, props: route.props || {}, onLeave: (fn) => cleanups.push(fn), rerender: render, alive: () => seq === renderSeq };
  let view;
  try { view = await mod.default(ctx); } catch (err) {
    console.error(err);
    view = h('div', { class: 'empty', style: { minHeight: '50vh' } }, h('p', null, t('err.generic')));
  }
  if (seq !== renderSeq) return; // a newer navigation happened while loading
  if (route.bare) root.replaceChildren(view);
  else root.replaceChildren(shell(route.nav, view));
  document.title = `${state.config.brand}`;
  window.scrollTo(0, 0);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
  e.preventDefault();
  navigate(a.getAttribute('href'));
});
window.addEventListener('popstate', render);

(async function boot() {
  setLang(detectLang());
  root.replaceChildren(spinner());
  try {
    state.config = await get('/config');
    setPersonaPhotos(state.config.personaPhotos, state.config.defaultFaces);
    await refreshUser();
  } catch {
    root.replaceChildren(h('div', { class: 'empty', style: { minHeight: '60vh' } }, h('p', null, t('err.network'))));
    return;
  }
  render();
})();

import { langLabel } from '../app.js';
import { t } from '../i18n.js';
import { get, post } from '../api.js';
import { h, toast, errorText, timeAgo } from '../ui.js';

export default async function admin() {
  const body = h('div');
  const tabsEl = h('div', { class: 'tabs', role: 'tablist' });
  let tab = 'overview';

  const setTab = (name) => { tab = name; drawTabs(); load(); };
  function drawTabs() {
    tabsEl.replaceChildren(...[['overview', 'admin.overview'], ['users', 'admin.users'], ['reports', 'admin.reports']].map(([k, label]) =>
      h('button', { role: 'tab', 'aria-selected': String(tab === k), onclick: () => setTab(k) }, t(label))));
  }

  async function ban(u, banned) {
    try { await post(`/admin/users/${u.id}/ban`, { banned }); toast(banned ? t('admin.ban') : t('admin.unban')); load(); } catch (ex) { toast(errorText(ex), 'error'); }
  }

  async function load() {
    body.replaceChildren(h('p', { class: 'faint' }, t('common.loading')));
    if (tab === 'overview') {
      const o = await get('/admin/overview');
      const k = (v, label) => h('div', { class: 'kpi' }, h('b', null, v), h('span', null, label));
      body.replaceChildren(h('div', { style: { display: 'grid', gap: '1rem' } },
        h('div', { class: 'kpis' }, k(o.users, t('admin.k.users')), k(o.newToday, t('admin.k.new')), k(o.activeToday, t('admin.k.active')), k(o.openReports, t('admin.k.reports'))),
        h('div', { class: 'kpis' }, k(o.messagesToday, t('admin.k.msgs')), k(o.aiCallsToday, t('admin.k.ai')), k(o.openGroups, t('nav.groups'))),
        h('section', { class: 'panel' }, h('table', { class: 'table' }, h('tbody', null, o.byLang.map((r) => h('tr', null, h('td', null, langLabel(r.lang)), h('td', null, r.n))))))));
    } else if (tab === 'users') {
      const q = h('input', { class: 'input', placeholder: t('admin.search'), style: { maxWidth: '360px' } });
      const table = h('div');
      const search = async () => {
        const { users } = await get(`/admin/users?q=${encodeURIComponent(q.value)}`);
        table.replaceChildren(h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['#', t('auth.name'), t('auth.email'), t('prof.learn'), t('admin.reports'), t('admin.joined'), ''].map((c) => h('th', null, c)))),
          h('tbody', null, users.map((u) => h('tr', null,
            h('td', null, u.id), h('td', null, u.name, u.isAdmin ? ' ★' : ''), h('td', null, u.email),
            h('td', null, u.learningLang ? `${langLabel(u.learningLang)} ${u.level || ''}` : '—'),
            h('td', null, u.reports), h('td', null, timeAgo(u.createdAt)),
            h('td', null, u.isAdmin ? null : h('button', { class: `btn btn-sm ${u.banned ? 'btn-ghost' : 'btn-danger'}`, onclick: () => ban(u, !u.banned) }, u.banned ? t('admin.unban') : t('admin.ban'))))))));
      };
      let timer;
      q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 300); });
      body.replaceChildren(h('div', { style: { display: 'grid', gap: '1rem' } }, q, h('section', { class: 'panel', style: { overflowX: 'auto' } }, table)));
      await search();
    } else {
      const { reports } = await get('/admin/reports');
      if (!reports.length) { body.replaceChildren(h('div', { class: 'panel empty' }, t('admin.noreports'))); return; }
      body.replaceChildren(h('div', { style: { display: 'grid', gap: '1rem' } }, reports.map((r) => h('section', { class: 'panel', style: { display: 'grid', gap: '.6rem' } },
        h('div', { class: 'panel-title', style: { marginBottom: 0 } }, h('h4', null, `${r.reporter} → ${r.target.name} (${r.target.email})`), h('span', { class: 'faint' }, timeAgo(r.at))),
        h('p', null, r.reason),
        r.context.length ? h('div', { class: 'word-list' }, r.context.map((c) => h('div', null, h('span', null, c.content), h('span', { class: 'faint' }, timeAgo(c.at))))) : null,
        h('div', { style: { display: 'flex', gap: '.5rem', flexWrap: 'wrap' } },
          r.target.banned ? null : h('button', { class: 'btn btn-danger btn-sm', onclick: async () => { await ban({ id: r.target.id }, true); await post(`/admin/reports/${r.id}`, { status: 'resolved' }); load(); } }, t('admin.ban')),
          h('button', { class: 'btn btn-sm', onclick: async () => { await post(`/admin/reports/${r.id}`, { status: 'resolved' }); load(); } }, t('admin.resolve')),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: async () => { await post(`/admin/reports/${r.id}`, { status: 'dismissed' }); load(); } }, t('admin.dismiss')))))));
    }
  }

  drawTabs();
  load();
  return h('div', { class: 'page' }, h('div', { class: 'page-head' }, h('h1', null, t('admin.title'))), tabsEl, body);
}

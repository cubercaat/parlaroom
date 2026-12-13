import { state, langLabel } from '../app.js';
import { t } from '../i18n.js';
import { get } from '../api.js';
import { h, icon, personaAvatar, userAvatar, timeAgo } from '../ui.js';

export default async function home() {
  const u = state.user;
  const lang = langLabel(u.learningLang);
  const [stats, sessions, dms] = await Promise.all([
    get(`/stats?lang=${u.learningLang}`).catch(() => null),
    get('/ai/sessions').catch(() => ({ sessions: [] })),
    get('/dm').catch(() => ({ chats: [] })),
  ]);

  const start = (cls, href, iconName, title, text) => h('a', { class: `start ${cls}`, href, 'data-link': '' },
    iconName === 'ai' ? h('div', { class: 'face-stack' }, ['emma', 'jake', 'lin'].map((f) => personaAvatar({ face: f, name: f }, 'lg'))) : icon(iconName), h('h3', null, title), h('p', null, text), h('span', { class: 'go' }, icon('mic'), t('home.start')));

  const kpi = (value, label, cls = '') => h('div', { class: `kpi ${cls}` }, h('b', null, typeof value === 'number' ? value.toLocaleString() : value), h('span', null, label));

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, t('home.hello', { name: u.name })), h('p', null, t('home.sub', { lang, level: u.level }))),
      h('a', { class: 'btn btn-ghost btn-sm', href: '/profile', 'data-link': '' }, t('home.switch'))),

    state.config.demo ? h('div', { class: 'banner warn' }, t(window.__DEMO__ ? 'home.preview' : 'home.demo')) : null,

    h('div', { class: 'start-grid' },
      start('ai', '/ai', 'ai', t('home.ai.title'), t('home.ai.text')),
      start('', '/match', 'match', t('home.dm.title'), t('home.dm.text', { lang })),
      start('', '/groups', 'groups', t('home.group.title'), t('home.group.text'))),

    stats ? h('div', { class: 'kpis' },
      kpi(stats.totals.speakMinutes, t('kpi.speak'), 'hot'),
      kpi(stats.streak, t('kpi.streak')),
      kpi(stats.totals.wpm ?? '—', t('kpi.wpm')),
      kpi(stats.totals.spokenWords + stats.totals.words, t('kpi.words'))) : null,

    h('div', { class: 'stats-grid' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-title' }, h('h3', null, t('home.recent'))),
        sessions.sessions.length
          ? h('div', { class: 'list' }, sessions.sessions.slice(0, 6).map((s) => h('a', { class: 'list-row', href: `/ai/chat/${s.id}`, 'data-link': '' },
            personaAvatar({ presetId: s.personaPreset, face: s.personaFace, gender: s.personaGender, name: s.personaName }, 'sm'),
            h('div', { class: 'grow' }, h('b', null, s.personaName), h('small', null, `${langLabel(s.lang)} · ${s.currentLevel} · ${timeAgo(s.startedAt)}`)),
            s.report && !s.report.empty ? h('span', { class: 'tag level' }, `${s.report.score}`) : null)))
          : h('div', { class: 'empty' }, h('p', null, t('home.recent.empty')), h('a', { class: 'btn btn-sm', href: '/ai', 'data-link': '' }, t('home.start')))),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-title' }, h('h3', null, t('home.chats'))),
        dms.chats.length
          ? h('div', { class: 'list' }, dms.chats.slice(0, 6).map((c) => h('a', { class: 'list-row', href: `/room/${c.id}`, 'data-link': '' },
            userAvatar(c.other, 'sm'),
            h('div', { class: 'grow' }, h('b', null, c.other.name), h('small', null, c.lastText || `${langLabel(c.lang)} · ${timeAgo(c.at)}`)))))
          : h('div', { class: 'empty' }, h('p', null, t('home.chats.empty'))))));
}

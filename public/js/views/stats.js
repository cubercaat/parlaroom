import { state, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get } from '../api.js';
import { h, userAvatar } from '../ui.js';
import { fixCards } from './chatkit.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

// 30-day bar chart of minutes spoken; today in red.
function dailyChart(daily, metric = 'speakMinutes') {
  const days = [];
  const map = new Map(daily.map((d) => [d.day, d]));
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    days.push({ day: d, v: map.get(d)?.[metric] || 0 });
  }
  const W = 720; const H = 220; const pad = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(5, ...days.map((d) => d.v));
  const step = max <= 4 ? Math.ceil((max / 4) * 2) / 2 || 0.5 : Math.ceil(max / 4);
  const top = step * 4;
  const bw = (W - pad.l - pad.r) / days.length;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': t('stats.daily') });
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (H - pad.t - pad.b) * (1 - i / 4);
    svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid' }));
    svg.append(s('text', { x: pad.l - 8, y: y + 4, 'text-anchor': 'end' }, step * i));
  }
  days.forEach((d, i) => {
    const hgt = ((H - pad.t - pad.b) * d.v) / top;
    const x = pad.l + i * bw + bw * 0.18;
    const rect = s('rect', { x, y: H - pad.b - hgt, width: bw * 0.64, height: Math.max(hgt, d.v ? 2 : 0), rx: 3, class: `bar speak ${i === 29 ? 'today' : ''}` });
    rect.append(s('title', null, `${d.day}: ${d.v} ${t('common.min')}`));
    svg.append(rect);
    if (i % 7 === 1 || i === 29) {
      const dt = new Date(d.day);
      svg.append(s('text', { x: x + bw * 0.32, y: H - 8, 'text-anchor': 'middle' }, `${dt.getUTCDate()}.${String(dt.getUTCMonth() + 1).padStart(2, '0')}`));
    }
  });
  return svg;
}

function scoreLine(scores) {
  if (scores.length < 2) return null;
  const W = 340; const H = 120; const pad = 12;
  const pts = scores.map((x, i) => [pad + (i * (W - 2 * pad)) / (scores.length - 1), H - pad - ((H - 2 * pad) * x.score) / 100]);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', style: 'height:120px', role: 'img', 'aria-label': t('stats.scores') });
  svg.append(s('line', { x1: pad, x2: W - pad, y1: H / 2, y2: H / 2, class: 'grid' }));
  svg.append(s('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: '#14213d', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  pts.forEach((p, i) => { const c = s('circle', { cx: p[0], cy: p[1], r: i === pts.length - 1 ? 5 : 3, fill: i === pts.length - 1 ? '#e63946' : '#14213d' }); c.append(s('title', null, scores[i].score)); svg.append(c); });
  return svg;
}

export default async function stats() {
  const cfg = state.config;
  let lang = state.user.learningLang;
  const body = h('div', { style: { display: 'grid', gap: '1rem' } });

  async function load() {
    const d = await get(`/stats${lang ? `?lang=${lang}` : ''}`);
    const kpi = (v, label, cls = '') => h('div', { class: `kpi ${cls}` }, h('b', null, typeof v === 'number' ? v.toLocaleString() : (v ?? '—')), h('span', null, label));
    const totalMistakes = d.mistakeTypes.reduce((a, b) => a + b.n, 0);
    const hasData = d.totals.messages > 0;
    body.replaceChildren(...[
      h('div', { class: 'kpis' },
        kpi(d.totals.speakMinutes, t('kpi.speak'), 'hot'), kpi(d.totals.wpm, t('kpi.wpm')),
        kpi(d.streak, t('kpi.streak')), kpi(d.totals.spokenWords + d.totals.words, t('kpi.words'))),
      !hasData ? h('div', { class: 'panel empty' }, h('p', null, t('stats.nodata')), h('a', { class: 'btn', href: '/ai', 'data-link': '' }, t('home.start'))) : null,
      h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, h('h3', null, t('stats.speak')), h('span', { class: 'faint' }, t('stats.last30'))), dailyChart(d.daily)),
      h('div', { class: 'stats-grid' },
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '1rem' } }, t('stats.mistakes')),
          d.mistakeTypes.length
            ? h('div', { style: { display: 'grid', gap: '.7rem' } }, d.mistakeTypes.map((m) => h('div', { class: 'hbar' },
              h('span', null, t(`type.${m.type}`)), h('span', { class: 'track' }, h('i', { style: { width: `${(m.n / totalMistakes) * 100}%` } })), h('b', null, m.n))))
            : h('p', { class: 'muted' }, t('report.none'))),
        h('section', { class: 'panel' },
          h('div', { class: 'panel-title' }, h('h3', null, t('stats.scores')), h('span', { class: 'faint' }, d.totals.avgScore != null ? `${d.totals.avgScore} ${t('stats.avg')}` : '')),
          scoreLine(d.scores) || h('p', { class: 'muted' }, `${d.totals.aiSessions} ${t('stats.sessions')}`))),
      h('div', { class: 'stats-grid' },
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '1rem' } }, t('stats.recent')),
          d.recentMistakes.length ? h('div', { class: 'fix-grid' }, fixCards(d.recentMistakes.slice(0, 6), { start: true, lang: lang || state.user.learningLang })) : h('p', { class: 'muted' }, t('report.none'))),
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '.6rem' } }, t('stats.leader', { lang: langLabel(d.leaderboardLang) })),
          d.leaderboard.length
            ? h('div', null, d.leaderboard.map((p, i) => h('div', { class: `leader ${p.id === state.user.id ? 'me' : ''}` },
              h('span', { class: 'rank' }, i + 1), userAvatar(p, 'sm'),
              h('div', { style: { flex: 1, minWidth: 0 } }, h('b', null, p.name), p.country ? h('small', { class: 'faint' }, ` ${p.country}`) : null),
              h('span', { class: 'faint' }, `${p.speakMinutes} ${t('common.min')} · ${p.words} ${t('kpi.words')}`))))
            : h('p', { class: 'muted' }, t('stats.nodata'))))].filter(Boolean));
  }

  const sel = h('select', { class: 'select', style: { width: 'auto' }, onchange: (e) => { lang = e.target.value || null; load(); } },
    h('option', { value: '' }, t('stats.all')),
    cfg.languages.filter((l) => l.learnable).map((l) => h('option', { value: l.code, selected: l.code === lang }, L(l.name))));

  await load();
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('stats.title')), h('p', null, t('stats.sub'))), sel),
    body);
}

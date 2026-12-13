// Personal study plan: pick a target (IELTS band or CEFR level) and a deadline; get a roadmap and daily tasks.
import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post, put, del } from '../api.js';
import { h, icon, toast, errorText } from '../ui.js';
import { startLesson } from './lessons.js';
import { enablePush, pushSupported } from '../notify.js';

const BANDS = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const KIND_ICON = { lesson: 'lessons', talk: 'mic', notebook: 'keyboard', rule: 'spark', exam: 'exam', focus: 'plan', review: 'replay' };

// shrink a notebook photo before upload
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function phaseBar(p) {
  const total = p.phases.foundation + p.phases.skills + p.phases.exam;
  const seg = (k, n) => (n ? h('span', { class: `ph ph-${k}`, style: { flexGrow: String(n) }, title: `${t(`plan.phase.${k}`)}: ${n}` }, h('small', null, `${t(`plan.phase.${k}`)} · ${t('plan.weeks', { n })}`)) : null);
  return h('div', { class: 'phase-bar', 'aria-label': `${total}` }, seg('foundation', p.phases.foundation), seg('skills', p.phases.skills), seg('exam', p.phases.exam));
}

function setupView(rerender) {
  const u = state.user;
  const lang = u.learningLang;
  const isEn = lang === 'en';
  const data = { target: isEn ? 7 : 'B2', months: 12, remindAt: '19:00' };
  const preview = h('div', { class: 'plan-preview', 'aria-live': 'polite' });
  let timer = 0;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const { preview: p } = await post('/plan/preview', { lang, target: data.target, months: data.months });
        const hrs = Math.floor(p.daily / 60); const mins = p.daily % 60;
        preview.replaceChildren(
          h('div', { class: 'pp-head' },
            h('div', null, h('small', null, t('plan.daily')), h('b', { class: 'pp-big' }, hrs ? t('plan.hm', { h: hrs, m: mins }) : t('plan.m', { m: mins }))),
            h('div', null, h('small', null, t('plan.path')), h('b', null, `${p.from} → ${p.goal}`)),
            h('div', null, h('small', null, t('plan.hours')), h('b', null, t('plan.h', { n: p.hours })))),
          h('p', { class: `pp-note ${p.realistic}` }, t(`plan.real.${p.realistic}`, { months: p.monthsNeeded })),
          phaseBar(p));
      } catch (ex) { preview.replaceChildren(h('p', null, errorText(ex))); }
    }, 150);
  };
  const chips = h('div', { class: 'band-picker', role: 'radiogroup', 'aria-label': t('plan.target') }, (isEn ? BANDS : CEFR).map((b) => {
    const c = h('button', { type: 'button', role: 'radio', 'aria-checked': String(b === data.target), class: 'band-opt' }, String(b));
    c.onclick = () => { data.target = b; chips.querySelectorAll('.band-opt').forEach((x) => x.setAttribute('aria-checked', String(x === c))); refresh(); };
    return c;
  }));
  const monthsOut = h('b', { class: 'months-out' }, t('plan.months', { n: data.months }));
  const range = h('input', { type: 'range', min: 1, max: 24, value: data.months, class: 'range', 'aria-label': t('plan.time') });
  range.oninput = () => { data.months = +range.value; monthsOut.textContent = t('plan.months', { n: data.months }); refresh(); };
  const time = h('input', { type: 'time', class: 'input', value: data.remindAt, onchange: (e) => { data.remindAt = e.target.value; } });
  const go = h('button', { class: 'btn btn-sun btn-lg' }, t('plan.create'));
  go.onclick = async () => {
    go.disabled = true;
    try {
      await post('/plan', { lang, target: data.target, months: data.months, remindAt: data.remindAt, tzOffset: new Date().getTimezoneOffset() });
      if (pushSupported()) enablePush({ quiet: true });
      rerender();
    } catch (ex) { toast(errorText(ex), 'error'); go.disabled = false; }
  };
  refresh();
  return h('div', { class: 'page' },
    h('div', { class: 'plan-hero' },
      h('p', { class: 'lessons-lang' }, langFlag(lang), ' ', langLabel(lang)),
      h('h1', null, t('plan.title')),
      h('p', null, t(isEn ? 'plan.sub.ielts' : 'plan.sub.cefr'))),
    h('section', { class: 'panel plan-setup' },
      h('div', { class: 'field' }, h('span', null, t(isEn ? 'plan.target.ielts' : 'plan.target')), chips),
      h('div', { class: 'field' }, h('span', null, t('plan.time')), h('div', { class: 'months' }, range, monthsOut)),
      h('label', { class: 'field reminder' }, h('span', null, t('plan.remind')), time),
      preview,
      h('div', null, go)));
}

function taskCard(task, plan, rerender) {
  const done = task.status === 'done';
  const body = h('div', { class: 'task-body' });
  const actions = h('div', { class: 'task-actions' });
  const markDone = async (btn) => { btn.disabled = true; try { await post(`/plan/tasks/${task.idx}/done`); rerender(); } catch (ex) { toast(errorText(ex), 'error'); btn.disabled = false; } };
  if (task.kind === 'lesson') actions.append(h('button', { class: 'btn btn-sm btn-sun', onclick: (e) => startLesson(task.lesson, e.currentTarget) }, done ? t('lessons.repeat') : t('lessons.start')));
  if (task.kind === 'talk') actions.append(h('a', { class: 'btn btn-sm btn-sun', href: '/ai', 'data-link': '' }, t('plan.talk')));
  if (task.kind === 'exam') actions.append(h('a', { class: 'btn btn-sm btn-sun', href: '/exam', 'data-link': '' }, t('plan.exam')));
  if (['focus', 'review'].includes(task.kind) && !done) actions.append(h('button', { class: 'btn btn-sm btn-ghost', onclick: (e) => markDone(e.currentTarget) }, t('plan.markdone')));
  if (['notebook', 'rule'].includes(task.kind)) {
    const ta = h('textarea', { class: 'textarea', rows: 5, lang: plan.lang, placeholder: t(task.kind === 'rule' ? 'plan.rule.ph' : 'plan.note.ph') }, task.answer && task.answer !== '[photo]' ? task.answer : '');
    let photo = null;
    const photoName = h('small', { class: 'faint' });
    const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    file.onchange = async () => { if (!file.files[0]) return; try { photo = await readPhoto(file.files[0]); photoName.textContent = `✓ ${file.files[0].name}`; } catch { toast(t('err.generic'), 'error'); } };
    const check = h('button', { class: 'btn btn-sm btn-sun' }, t('plan.check'));
    const out = h('div', { class: 'task-result' });
    const showResult = (r) => out.replaceChildren(...[
      h('div', { class: 'tr-score' }, h('b', null, `${r.score}/10`), r.band ? h('span', null, `IELTS ≈ ${r.band}`) : null),
      h('p', null, r.feedback),
      r.corrections?.length ? h('ul', { class: 'tr-fixes' }, r.corrections.map((c) => h('li', null, h('del', null, c.wrong), ' → ', h('ins', null, c.right), c.note ? h('small', null, c.note) : null))) : null].filter(Boolean));
    if (task.result) showResult(task.result);
    check.onclick = async () => {
      if (!ta.value.trim() && !photo) { ta.focus(); return; }
      check.disabled = true; check.textContent = t('plan.checking');
      try {
        const r = await post(`/plan/tasks/${task.idx}/check`, { text: ta.value.trim(), image: photo });
        showResult(r.result);
        if (r.status === 'done') setTimeout(rerender, 1800);
      } catch (ex) { toast(errorText(ex), 'error'); }
      check.disabled = false; check.textContent = t('plan.check');
    };
    body.append(ta, h('div', { class: 'task-row' }, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => file.click() }, icon('camera'), t('plan.photo')), photoName, file, check), out);
    body.hidden = done && !task.result;
  }
  return h('li', { class: `task ${done ? 'done' : ''} ${task.status === 'tried' ? 'tried' : ''}` },
    h('div', { class: 'task-head' },
      h('span', { class: 'task-ico', 'aria-hidden': 'true' }, done ? icon('check') : icon(KIND_ICON[task.kind] || 'spark')),
      h('div', { class: 'task-copy' }, h('b', null, L(task.title)), h('small', null, `${t(`plan.kind.${task.kind}`)} · ${t('plan.m', { m: task.minutes })}`)),
      actions),
    body);
}

function dashboard(p, rerender) {
  const isEn = p.lang === 'en';
  const goal = isEn ? `IELTS ${p.target}` : p.plan.goal;
  const doneN = p.tasks.filter((x) => x.status === 'done').length;
  const pct = Math.min(100, Math.round(((p.dayIndex + 1) / p.totalDays) * 100));
  const w = p.week;
  const remind = h('input', { type: 'time', class: 'input', value: p.remindAt });
  remind.onchange = async () => { try { await put('/plan', { remindAt: remind.value, tzOffset: new Date().getTimezoneOffset() }); toast(t('plan.saved')); } catch (ex) { toast(errorText(ex), 'error'); } };
  return h('div', { class: 'page' },
    h('div', { class: 'plan-dash' },
      h('div', { class: 'pd-goal' },
        h('p', { class: 'lessons-lang' }, langFlag(p.lang), ' ', langLabel(p.lang)),
        h('h1', null, goal),
        h('p', null, t('plan.dayof', { d: p.dayIndex + 1, total: p.totalDays }), ' · ', t('plan.months', { n: p.months })),
        h('div', { class: 'pd-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: `${pct}%` } }))),
      h('div', { class: 'pd-stats' },
        h('div', null, h('b', null, String(p.streak)), h('small', null, t('plan.streak'))),
        h('div', null, h('b', null, `${doneN}/${p.tasks.length}`), h('small', null, t('plan.today'))),
        h('div', null, h('b', null, t('plan.m', { m: p.plan.daily })), h('small', null, t('plan.daily'))))),
    h('section', { class: 'plan-today' },
      h('header', null, h('h2', null, t('plan.todayTitle')), h('span', { class: 'chip' }, `${t(`plan.phase.${w.phase}`)} · ${t('plan.weekn', { n: w.n })}`)),
      h('ol', { class: 'task-list' }, p.tasks.map((x) => taskCard(x, p, rerender)))),
    h('section', { class: 'panel' },
      h('h3', { style: { marginBottom: '.7rem' } }, t('plan.road')),
      phaseBar(p.plan),
      h('p', { class: 'muted', style: { marginTop: '.6rem' } }, t(`plan.phase.${w.phase}.about`))),
    h('section', { class: 'panel plan-settings' },
      h('label', { class: 'field reminder' }, h('span', null, t('plan.remind')), remind),
      pushSupported() ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => enablePush() }, icon('bell'), t('notif.enable')) : h('small', { class: 'faint' }, t('notif.sitehint')),
      h('button', { class: 'btn btn-quiet btn-sm', onclick: async () => { if (!confirm(t('plan.reset.confirm'))) return; await del('/plan'); rerender(); } }, t('plan.reset'))));
}

export default async function planView({ rerender }) {
  const { plan } = await get('/plan');
  return plan ? dashboard(plan, rerender) : setupView(rerender);
}

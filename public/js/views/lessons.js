// Lessons: grammar and everyday topics, each taught by the AI tutor in the learner's own language.
import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post } from '../api.js';
import { h, icon, toast, errorText } from '../ui.js';

const ORDER = ['A0', 'A1', 'A2'];

export async function startLesson(code, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await post('/ai/sessions', { lessonCode: code });
    navigate(`/ai/chat/${r.session.id}`);
  } catch (ex) {
    toast(errorText(ex), 'error');
    if (btn) btn.disabled = false;
  }
}

export default async function lessonsView() {
  const u = state.user;
  const { lessons, lang } = await get('/lessons');
  const levels = state.config.levels;
  const userIdx = Math.max(0, ORDER.indexOf(u.level));
  // next lesson: the first unfinished one at or above the learner's level, else the first unfinished at all
  const next = lessons.find((l) => !l.done && ORDER.indexOf(l.level) >= userIdx) || lessons.find((l) => !l.done);
  const doneCount = lessons.filter((l) => l.done).length;

  const row = (l, i) => h('li', { class: `lesson ${l.done ? 'done' : ''} ${next && l.code === next.code ? 'next' : ''}` },
    h('span', { class: 'lesson-num', 'aria-hidden': 'true' }, l.done ? icon('check') : String(i + 1)),
    h('div', { class: 'lesson-copy' }, h('b', null, L(l.title)), h('small', null, l.done ? t('lessons.done') : t('lessons.minutes'))),
    h('button', { class: `btn btn-sm ${l.done ? 'btn-ghost' : 'btn-sun'}`, onclick: (e) => startLesson(l.code, e.currentTarget) }, l.done ? t('lessons.repeat') : t('lessons.start')));

  let n = 0;
  const groups = ORDER.map((code) => {
    const list = lessons.filter((l) => l.level === code);
    const lv = levels.find((x) => x.code === code);
    const done = list.filter((l) => l.done).length;
    return h('section', { class: 'lesson-group' },
      h('header', null,
        h('span', { class: 'level-pill light' }, code),
        h('div', null, h('h2', null, L(lv?.name)), h('small', null, t('lessons.progress', { done, total: list.length }))),
        h('span', { class: 'lesson-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${(done / Math.max(1, list.length)) * 100}%` } }))),
      h('ol', { class: 'lesson-list' }, list.map((l) => row(l, n++))));
  });

  return h('div', { class: 'page lessons-page' },
    h('div', { class: 'lessons-hero' },
      h('div', null,
        h('p', { class: 'lessons-lang' }, langFlag(lang), ' ', langLabel(lang)),
        h('h1', null, t('lessons.title')),
        h('p', null, t('lessons.sub', { native: langLabel(u.nativeLang || 'en') })),
        h('small', { class: 'faint' }, t('lessons.count', { done: doneCount, total: lessons.length }))),
      next ? h('div', { class: 'lessons-next' },
        h('small', null, t('lessons.next')),
        h('b', null, L(next.title)),
        h('button', { class: 'btn btn-sun', onclick: (e) => startLesson(next.code, e.currentTarget) }, icon('play'), t('lessons.start'))) : h('div', { class: 'lessons-next' }, h('b', null, t('lessons.alldone')))),
    ...groups);
}

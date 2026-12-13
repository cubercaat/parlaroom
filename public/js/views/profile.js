import { state, navigate, langLabel, logout } from '../app.js';
import { t, L, setLang, UI_LANG_NAMES } from '../i18n.js';
import { get, put, del } from '../api.js';
import { h, chips, userAvatar, toast, errorText } from '../ui.js';

export default async function profile() {
  const cfg = state.config;
  const u = state.user;
  const [{ words }, { friends }] = await Promise.all([get('/words'), get('/friends')]);
  const data = { ...u };
  const err = h('p', { class: 'form-error', role: 'alert' });

  const select = (value, options, onchange) => h('select', { class: 'select', onchange: (e) => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  const langOpts = cfg.languages.map((l) => [l.code, L(l.name)]);

  const save = h('button', { class: 'btn btn-sun', type: 'submit' }, t('prof.save'));
  const form = h('form', {
    class: 'panel', style: { display: 'grid', gap: '1.1rem' },
    onsubmit: async (e) => {
      e.preventDefault();
      save.disabled = true; err.textContent = '';
      try {
        const { user } = await put('/me', {
          name: data.name, country: data.country, bio: data.bio, uiLang: data.uiLang, nativeLang: data.nativeLang,
          learningLang: data.learningLang, level: data.level, interests: data.interests,
        });
        const langChanged = user.uiLang !== u.uiLang;
        state.user = user;
        setLang(user.uiLang);
        toast(t('prof.saved'));
        if (langChanged) navigate('/profile', { replace: true });
      } catch (ex) { err.textContent = errorText(ex); }
      save.disabled = false;
    },
  },
  h('div', { style: { display: 'flex', gap: '1rem', alignItems: 'center' } }, userAvatar(u, 'lg'), h('div', null, h('h3', null, u.name), h('p', { class: 'faint' }, u.email))),
  h('div', { class: 'row-2' },
    h('label', { class: 'field' }, h('span', null, t('auth.name')), h('input', { class: 'input', value: data.name, maxlength: 40, oninput: (e) => { data.name = e.target.value; } })),
    h('label', { class: 'field' }, h('span', null, t('ob.country')), h('input', { class: 'input', value: data.country, maxlength: 60, oninput: (e) => { data.country = e.target.value; } }))),
  h('label', { class: 'field' }, h('span', null, t('ob.bio')), h('textarea', { class: 'textarea', maxlength: 280, oninput: (e) => { data.bio = e.target.value; } }, data.bio || '')),
  h('div', { class: 'row-2' },
    h('label', { class: 'field' }, h('span', null, t('prof.learn')), select(data.learningLang, langOpts, (v) => { data.learningLang = v; })),
    h('label', { class: 'field' }, h('span', null, t('prof.level')), select(data.level, cfg.levels.map((l) => [l.code, `${l.code} · ${L(l.name)}`]), (v) => { data.level = v; }))),
  h('div', { class: 'row-2' },
    h('label', { class: 'field' }, h('span', null, t('prof.native')), select(data.nativeLang, langOpts, (v) => { data.nativeLang = v; })),
    h('label', { class: 'field' }, h('span', null, t('prof.uilang')), select(data.uiLang, cfg.uiLangs.map((c) => [c, UI_LANG_NAMES[c]]), (v) => { data.uiLang = v; }))),
  h('div', { class: 'field' }, h('span', null, t('ob.interests')),
    chips(cfg.interests.map((i) => ({ value: i.code, label: L(i.name) })), { selected: data.interests, multi: true, max: 8, onchange: (v) => { data.interests = v; } })),
  err, h('div', null, save));

  const wordList = h('div', { class: 'word-list' });
  const drawWords = (list) => wordList.replaceChildren(...(list.length ? list.map((w) => h('div', null,
    h('span', null, h('b', { lang: w.lang }, w.word), h('span', { class: 'faint' }, `  ${langLabel(w.lang)}`)),
    h('span', { style: { display: 'flex', gap: '.5rem', alignItems: 'center' } }, h('span', { class: 'muted' }, w.translation),
      h('button', { class: 'btn btn-quiet btn-sm', 'aria-label': t('ai.delete'), onclick: async () => { await del(`/words/${w.id}`); drawWords(list.filter((x) => x.id !== w.id)); } }, '×'))))
    : [h('p', { class: 'muted' }, t('prof.words.empty'))]));
  drawWords(words);

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h1', null, t('prof.title')),
      h('div', { style: { display: 'flex', gap: '.5rem', flexWrap: 'wrap' } },
        h('a', { class: 'btn btn-ghost btn-sm', href: '/match', 'data-link': '' }, t('nav.match')),
        h('a', { class: 'btn btn-ghost btn-sm', href: '/stats', 'data-link': '' }, t('nav.stats')),
        h('a', { class: 'btn btn-ghost btn-sm', href: '/exam', 'data-link': '' }, t('nav.exam')),
        state.user.isAdmin ? h('a', { class: 'btn btn-ghost btn-sm', href: '/admin', 'data-link': '' }, t('nav.admin')) : null,
        h('button', { class: 'btn btn-sm', onclick: logout }, t('nav.logout')))),
    h('div', { class: 'stats-grid' },
      form,
      h('div', { style: { display: 'grid', gap: '1rem', alignContent: 'start' } },
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '.8rem' } }, t('prof.friends')),
          friends.length ? h('div', { class: 'list' }, friends.map((f) => h('div', { class: 'list-row' }, userAvatar(f, 'sm'),
            h('div', { class: 'grow' }, h('b', null, f.name), h('small', null, [f.country, f.learningLang ? `${langLabel(f.learningLang)} ${f.level || ''}` : null].filter(Boolean).join(' · '))))))
            : h('p', { class: 'muted' }, t('prof.friends.empty'))),
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '.8rem' } }, t('prof.words')), wordList))));
}

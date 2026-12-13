import { state, navigate, langLabel } from '../app.js';
import { t, L, setLang } from '../i18n.js';
import { put } from '../api.js';
import { h, logoMark, chips, optionTiles, errorText, toast, flagImg } from '../ui.js';

export default function onboarding() {
  const u = state.user;
  const cfg = state.config;
  const data = {
    nativeLang: u.nativeLang || 'en',
    learningLang: u.learningLang || null,
    level: u.level || null,
    country: u.country || '',
    bio: u.bio || '',
    interests: u.interests || [],
  };
  const TOTAL = 4;
  let step = 1;
  const body = h('div', { class: 'step' });
  const bar = h('i', { style: { width: '25%' } });
  const counter = h('p', { class: 'faint' });

  const langTiles = (selected, onPick, { exclude, includeOther } = {}) => {
    const box = h('div', { class: 'lang-grid' });
    const list = cfg.languages.filter((l) => l.code !== exclude);
    const render = (sel) => box.replaceChildren(...list.map((l) => h('button', {
      type: 'button', class: 'lang-tile', 'aria-pressed': String(sel === l.code),
      onclick: () => { onPick(l.code); render(l.code); },
    }, flagImg(l.code, 'lg'), h('b', null, l.native), h('small', null, L(l.name)))),
    includeOther ? h('button', { type: 'button', class: 'lang-tile', 'aria-pressed': String(sel === 'other'), onclick: () => { onPick('other'); render('other'); } },
      h('span', { class: 'flag-img lg other', 'aria-hidden': 'true' }, '+'), h('b', null, t('ob.other')), h('small', null, '')) : null);
    render(selected);
    return box;
  };

  const actions = (canNext, nextLabel = t('ob.next')) => {
    const next = h('button', { class: 'btn btn-lg', disabled: !canNext(), onclick: () => go(1) }, nextLabel);
    const back = step > 1 ? h('button', { class: 'btn btn-ghost btn-lg', onclick: () => go(-1) }, t('ob.back')) : h('span');
    return { el: h('div', { class: 'step-actions' }, back, next), refresh: () => { next.disabled = !canNext(); } };
  };

  function draw() {
    bar.style.width = `${(step / TOTAL) * 100}%`;
    counter.textContent = t('ob.step', { n: step, total: TOTAL });
    if (step === 1) {
      const a = actions(() => !!data.nativeLang);
      body.replaceChildren(h('div', null, h('h2', null, t('ob.native.title')), h('p', { class: 'muted' }, t('ob.native.sub'))),
        langTiles(data.nativeLang, (c) => {
          data.nativeLang = c;
          if (['en', 'uz', 'ru'].includes(c)) { setLang(c); draw(); return; }
          a.refresh();
        }, { includeOther: true }), a.el);
    } else if (step === 2) {
      const a = actions(() => !!data.learningLang);
      body.replaceChildren(h('div', null, h('h2', null, t('ob.learn.title')), h('p', { class: 'muted' }, t('ob.learn.sub'))),
        langTiles(data.learningLang, (c) => { data.learningLang = c; a.refresh(); }, { exclude: data.nativeLang }), a.el);
    } else if (step === 3) {
      const a = actions(() => !!data.level);
      body.replaceChildren(h('div', null, h('h2', null, t('ob.level.title', { lang: langLabel(data.learningLang) })), h('p', { class: 'muted' }, t('ob.level.sub'))),
        optionTiles(cfg.levels.map((l) => ({ value: l.code, label: `${l.code} · ${L(l.name)}`, hint: L(l.hint) })), { selected: data.level, onchange: (v) => { data.level = v; a.refresh(); } }), a.el);
    } else {
      const err = h('p', { class: 'form-error', role: 'alert' });
      const finish = h('button', { class: 'btn btn-sun btn-lg', onclick: save }, t('ob.finish'));
      const country = h('input', { class: 'input', value: data.country, maxlength: 60, placeholder: t('ob.country.ph'), oninput: (e) => { data.country = e.target.value; } });
      const bio = h('textarea', { class: 'textarea', maxlength: 280, placeholder: t('ob.bio.ph'), oninput: (e) => { data.bio = e.target.value; } }, data.bio);
      async function save() {
        finish.disabled = true;
        try {
          const { user } = await put('/me', { ...data, nativeLang: data.nativeLang === 'other' ? 'en' : data.nativeLang, uiLang: document.documentElement.lang });
          state.user = user;
          toast(t('ob.welcome'));
          navigate('/home', { replace: true });
        } catch (ex) { err.textContent = errorText(ex); finish.disabled = false; }
      }
      body.replaceChildren(h('div', null, h('h2', null, t('ob.about.title')), h('p', { class: 'muted' }, t('ob.about.sub'))),
        h('label', { class: 'field' }, h('span', null, t('ob.country')), country),
        h('label', { class: 'field' }, h('span', null, t('ob.bio')), bio),
        h('div', { class: 'field' }, h('span', null, t('ob.interests')),
          chips(cfg.interests.map((i) => ({ value: i.code, label: L(i.name) })), { selected: data.interests, multi: true, max: 8, onchange: (v) => { data.interests = v; } })),
        err,
        h('div', { class: 'step-actions' }, h('button', { class: 'btn btn-ghost btn-lg', onclick: () => go(-1) }, t('ob.back')), finish));
    }
  }

  function go(d) { step = Math.max(1, Math.min(TOTAL, step + d)); draw(); body.querySelector('h2')?.focus?.(); }
  draw();

  return h('div', null,
    h('header', { class: 'site-header' }, h('a', { class: 'logo', href: '/', 'data-link': '' }, logoMark(), cfg.brand)),
    h('div', { class: 'onboard' }, h('div', { style: { display: 'grid', gap: '.5rem' } }, counter, h('div', { class: 'progress' }, bar)), body));
}

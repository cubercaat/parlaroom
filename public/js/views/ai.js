// AI partner: list of saved partners + the persona builder with a live preview card.
import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post, put, del } from '../api.js';
import { h, personaAvatar, chips, optionTiles, errorText, toast, confirmBox, faceImg } from '../ui.js';
import { voicePicker } from './voiceclone.js';

const label = (list, code) => L(list.find((x) => x.code === code)?.name);

async function startChat(personaId, btn) {
  if (btn) btn.disabled = true;
  try {
    const { session } = await post('/ai/sessions', { personaId });
    navigate(`/ai/chat/${session.id}`, { replace: location.hash.includes('/ai/new') || location.pathname.endsWith('/ai/new') });
  } catch (ex) {
    toast(errorText(ex), 'error');
    if (btn) btn.disabled = false;
  }
}

function listView(personas) {
  const cfg = state.config;
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, t('ai.saved')), h('p', null, t('ai.sub'))),
      h('a', { class: 'btn btn-sun', href: '/ai/new', 'data-link': '' }, t('ai.new'))),
    h('div', { class: 'groups-grid' }, personas.map((p) => {
      const go = h('button', { class: 'btn btn-sm', onclick: (e) => startChat(p.id, e.currentTarget) }, t('ai.chat'));
      return h('article', { class: 'group' },
        h('div', { class: 'top' },
          h('div', { style: { display: 'flex', gap: '.8rem', alignItems: 'center' } },
            personaAvatar(p, 'lg'),
            h('div', null, h('h3', null, p.name), h('p', { class: 'faint' }, `${p.age} · ${p.city}`))),
          h('span', { class: 'tag' }, langFlag(p.lang), langLabel(p.lang))),
        h('div', { class: 'meta' },
          h('span', { class: `tag ${p.temperament === 'angry' ? 'full' : ''}` }, label(cfg.temperaments, p.temperament)),
          h('span', { class: 'tag' }, label(cfg.styles, p.style)),
          h('span', { class: 'tag' }, label(cfg.corrections, p.correctionTiming))),
        h('div', { style: { display: 'flex', gap: '.5rem', flexWrap: 'wrap' } },
          go,
          h('a', { class: 'btn btn-ghost btn-sm', href: `/ai/edit/${p.id}`, 'data-link': '' }, t('ai.edit')),
          h('button', {
            class: 'btn btn-quiet btn-sm',
            onclick: async () => {
              if (!await confirmBox({ title: `${t('ai.delete')}: ${p.name}?`, yes: t('ai.delete'), danger: true })) return;
              await del(`/personas/${p.id}`);
              navigate('/ai', { replace: true });
            },
          }, t('ai.delete'))));
    }), h('a', { class: 'group ghost', href: '/ai/new', 'data-link': '' }, h('span', { class: 'plus' }, '+'), h('b', null, t('ai.new')), h('small', { class: 'muted' }, t('ai.sub')))));
}

function builder(existing) {
  const cfg = state.config;
  const u = state.user;
  const lang0 = existing?.lang || u.learningLang;
  const presetFor = (lang, gender) => (cfg.presets[lang] || []).find((p) => p.gender === gender) || cfg.presets[lang]?.[0];
  const p0 = presetFor(lang0, existing?.gender || 'female');
  const data = existing ? { ...existing } : {
    lang: lang0, gender: 'female', presetId: p0.id, face: cfg.defaultFaces[p0.id], name: p0.name, age: p0.age, city: p0.city, interests: u.interests.slice(0, 3),
    style: 'acquaint', topic: null, temperament: 'normal', correctionTiming: 'instant',
  };
  let touched = { name: !!existing, city: !!existing, age: !!existing };

  // --- preview card
  const pvAvatar = h('div');
  const pvName = h('h3');
  const pvMeta = h('p', { class: 'faint' });
  const pvDl = h('dl');
  const pvSample = h('div', { class: 'sample' });
  const preview = h('aside', { class: 'persona-card', 'aria-live': 'polite' }, h('div', null, pvAvatar, h('div', null, pvName, pvMeta), pvDl, pvSample));

  function refreshPreview() {
    pvAvatar.replaceChildren(personaAvatar(data, 'xl'));
    pvName.textContent = data.name || '—';
    pvMeta.replaceChildren(`${data.age} · ${data.city} · `, langFlag(data.lang), ' ', langLabel(data.lang));
    const topicList = data.style === 'roleplay' ? cfg.roleplays : cfg.topics;
    pvDl.replaceChildren(
      h('dt', null, t('ai.temper')), h('dd', null, label(cfg.temperaments, data.temperament)),
      h('dt', null, t('ai.how')), h('dd', null, label(cfg.styles, data.style) + (data.topic ? `: ${label(topicList, data.topic)}` : '')),
      h('dt', null, t('ai.fixes')), h('dd', null, label(cfg.corrections, data.correctionTiming)));
    const temper = cfg.temperaments.find((x) => x.code === data.temperament);
    pvSample.replaceChildren(...(data.lang === 'en'
      ? [h('p', { class: 'faint' }, t('ai.preview')), h('div', { class: 'msg' }, h('div', { class: 'bubble' }, t(`ai.sample.${data.temperament}`)))]
      : [h('p', { class: 'faint' }, L(temper?.hint))]));
  }

  // --- form controls
  const nameIn = h('input', { class: 'input', value: data.name, maxlength: 30, oninput: (e) => { data.name = e.target.value; touched.name = true; refreshPreview(); } });
  const ageIn = h('input', { class: 'input', type: 'number', min: 18, max: 70, value: data.age, oninput: (e) => { data.age = Math.max(18, Math.min(70, +e.target.value || 18)); touched.age = true; refreshPreview(); } });
  const cityIn = h('input', { class: 'input', value: data.city, maxlength: 40, oninput: (e) => { data.city = e.target.value; touched.city = true; refreshPreview(); } });

  const faceBox = h('div', { class: 'face-pick', role: 'radiogroup', 'aria-label': t('ai.face') });
  function drawFaces() {
    const list = cfg.faces.filter((f) => f.gender === data.gender && cfg.personaPhotos.includes(f.id));
    faceBox.replaceChildren(...list.map((f) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(data.face === f.id), class: 'face-opt',
      onclick: () => { data.face = f.id; drawFaces(); refreshPreview(); },
      title: f.model ? t('ai.face3d') : '',
    }, faceImg(f.id), f.model ? h('span', { class: 'face-3d' }, '3D') : null)));
  }

  function applyPreset() {
    const p = presetFor(data.lang, data.gender);
    data.presetId = p.id;
    data.face = cfg.defaultFaces[p.id];
    drawFaces();
    if (!touched.name) { data.name = p.name; nameIn.value = p.name; }
    if (!touched.city) { data.city = p.city; cityIn.value = p.city; }
    if (!touched.age) { data.age = p.age; ageIn.value = p.age; }
    refreshPreview();
  }

  const langSel = h('select', { class: 'select', onchange: (e) => { data.lang = e.target.value; touched = { name: false, city: false, age: false }; applyPreset(); } },
    cfg.languages.filter((l) => l.learnable).map((l) => h('option', { value: l.code, selected: l.code === data.lang }, L(l.name))));

  const topicBox = h('div');
  function drawTopic() {
    if (data.style === 'acquaint') { data.topic = null; topicBox.replaceChildren(); refreshPreview(); return; }
    const list = data.style === 'roleplay' ? cfg.roleplays : cfg.topics;
    if (!list.some((x) => x.code === data.topic)) data.topic = list[data.style === 'topic' ? 1 : 0].code;
    topicBox.replaceChildren(h('div', { class: 'field' }, h('span', null, t(data.style === 'roleplay' ? 'ai.scene' : 'ai.topic')),
      chips(list.map((x) => ({ value: x.code, label: L(x.name) })), { selected: [data.topic], onchange: (v) => { data.topic = v; refreshPreview(); } })));
    refreshPreview();
  }

  const angryNote = h('p', { class: 'banner warn', hidden: data.temperament !== 'angry' }, t('ai.angry.note'));
  const err = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-sun btn-lg', type: 'submit' }, t(existing ? 'ai.save' : 'ai.start'));

  const form = h('form', {
    class: 'builder-form',
    onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      err.textContent = '';
      try {
        if (existing) {
          await put(`/personas/${existing.id}`, data);
          toast(t('prof.saved'));
          navigate('/ai');
        } else {
          const { persona } = await post('/personas', data);
          await startChat(persona.id);
        }
      } catch (ex) { err.textContent = errorText(ex); submit.disabled = false; }
    },
  },
  h('fieldset', null, h('legend', null, t('ai.who')),
    h('div', { class: 'row-2' },
      h('label', { class: 'field' }, h('span', null, t('ai.lang')), langSel),
      h('div', { class: 'field' }, h('span', null, t('ai.gender')),
        chips([{ value: 'female', label: t('ai.female') }, { value: 'male', label: t('ai.male') }], { selected: [data.gender], onchange: (v) => { data.gender = v; applyPreset(); } }))),
    h('div', { class: 'field' }, h('span', null, t('ai.face')), faceBox),
    h('div', { class: 'field' }, h('span', null, t('voice.label')), voicePicker(data)),
    h('div', { class: 'row-3' },
      h('label', { class: 'field' }, h('span', null, t('ai.name')), nameIn),
      h('label', { class: 'field' }, h('span', null, t('ai.age')), ageIn),
      h('label', { class: 'field' }, h('span', null, t('ai.city')), cityIn)),
    h('div', { class: 'field' }, h('span', null, t('ai.interests')),
      chips(cfg.interests.map((i) => ({ value: i.code, label: L(i.name) })), { selected: data.interests, multi: true, max: 6, onchange: (v) => { data.interests = v; } }))),
  h('fieldset', null, h('legend', null, t('ai.how')),
    optionTiles(cfg.styles.map((s) => ({ value: s.code, label: L(s.name), hint: L(s.hint) })), { selected: data.style, cols: 2, onchange: (v) => { data.style = v; drawTopic(); } }),
    topicBox),
  h('fieldset', null, h('legend', null, t('ai.temper')),
    optionTiles(cfg.temperaments.map((s) => ({ value: s.code, label: L(s.name), hint: L(s.hint) })), {
      selected: data.temperament, cols: 2, dangerValue: 'angry',
      onchange: (v) => { data.temperament = v; angryNote.hidden = v !== 'angry'; refreshPreview(); },
    }),
    angryNote),
  h('fieldset', null, h('legend', null, t('ai.fixes')),
    optionTiles(cfg.corrections.map((s) => ({ value: s.code, label: L(s.name), hint: L(s.hint) })), { selected: data.correctionTiming, cols: 2, onchange: (v) => { data.correctionTiming = v; refreshPreview(); } })),
  err,
  h('div', null, submit));

  drawTopic();
  drawFaces();
  refreshPreview();

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, existing ? existing.name : t('ai.title')), h('p', null, t('ai.sub')))),
    h('div', { class: 'builder' }, form, preview));
}

export default async function aiView({ props, params }) {
  const { personas } = await get('/personas');
  if (props.mode === 'edit') {
    const p = personas.find((x) => String(x.id) === params.id);
    if (!p) { navigate('/ai', { replace: true }); return h('div'); }
    return builder(p);
  }
  if (props.mode === 'list' && personas.length) return listView(personas);
  return builder(null);
}

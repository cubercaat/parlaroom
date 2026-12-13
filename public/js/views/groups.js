import { state, navigate, langLabel } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post, getSocket } from '../api.js';
import { h, userAvatar, modal, chips, errorText, timeAgo } from '../ui.js';

export default async function groups({ onLeave }) {
  const cfg = state.config;
  let lang = state.user.learningLang;
  const grid = h('div', { class: 'groups-grid' });
  const topicName = (c) => L(cfg.topics.find((x) => x.code === c)?.name);

  async function load() {
    try {
      const { rooms } = await get(`/rooms?lang=${lang}`);
      if (!rooms.length) {
        grid.replaceChildren(h('div', { class: 'panel empty', style: { gridColumn: '1 / -1' } },
          h('p', null, t('groups.empty', { lang: langLabel(lang) })),
          h('button', { class: 'btn btn-sun', onclick: create }, t('groups.new'))));
        return;
      }
      grid.replaceChildren(...rooms.map((r) => {
        const full = r.members >= r.max;
        const seats = Array.from({ length: r.max }, (_, i) => {
          const p = r.people[i];
          return h('span', { class: `seat ${p ? 'filled' : ''}`, title: p ? p.name : '' }, p ? userAvatar(p, 'sm') : null);
        });
        return h('article', { class: 'group' },
          h('div', { class: 'top' },
            h('div', null, h('h3', null, r.title || topicName(r.topic) || t('groups.anytopic')),
              h('p', { class: 'faint' }, r.lastAt ? timeAgo(r.lastAt) : t('groups.waiting'))),
            h('span', { class: `tag ${full ? 'full' : ''}` }, full ? t('groups.full') : t('groups.seats', { n: r.members, max: r.max }))),
          h('div', { class: 'seats', 'aria-label': t('chat.members', { n: r.members, max: r.max }) }, seats),
          h('div', { class: 'meta' },
            r.level ? h('span', { class: 'tag level' }, r.level) : null,
            r.topic && r.title ? h('span', { class: 'tag' }, topicName(r.topic)) : null,
            r.people.map((p) => p.country).filter(Boolean).slice(0, 3).map((c) => h('span', { class: 'tag' }, c))),
          h('button', { class: 'btn', disabled: full, onclick: () => navigate(`/room/${r.id}`) }, full ? t('groups.full') : t('groups.join')));
      }), h('button', { class: 'group ghost', onclick: create }, h('span', { class: 'plus' }, '+'), h('b', null, t('groups.new')), h('small', { class: 'muted' }, t('groups.sub'))));
    } catch (ex) {
      grid.replaceChildren(h('p', { class: 'form-error' }, errorText(ex)));
    }
  }

  function create() {
    modal((close) => {
      const data = { lang, level: state.user.level, topic: null, title: '' };
      const err = h('p', { class: 'form-error', role: 'alert' });
      const go = h('button', { class: 'btn btn-sun', type: 'submit' }, t('groups.create'));
      return h('form', {
        style: { display: 'grid', gap: '1rem' },
        onsubmit: async (e) => {
          e.preventDefault();
          go.disabled = true;
          try {
            const { room } = await post('/rooms', data);
            close();
            navigate(`/room/${room.id}`);
          } catch (ex) { err.textContent = errorText(ex); go.disabled = false; }
        },
      },
      h('h3', null, t('groups.newtitle')),
      h('label', { class: 'field' }, h('span', null, t('groups.roomname')),
        h('input', { class: 'input', maxlength: 60, placeholder: t('groups.roomname.ph'), oninput: (e) => { data.title = e.target.value; } })),
      h('div', { class: 'field' }, h('span', null, t('groups.topic')),
        chips([{ value: null, label: t('groups.anytopic') }, ...cfg.topics.map((x) => ({ value: x.code, label: L(x.name) }))], { selected: [null], onchange: (v) => { data.topic = v; } })),
      h('div', { class: 'field' }, h('span', null, t('groups.level')),
        chips(cfg.levels.map((x) => ({ value: x.code, label: x.code })), { selected: [data.level], onchange: (v) => { data.level = v; } })),
      err,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: close }, t('groups.cancel')), go));
    });
  }

  const sel = h('select', { class: 'select', style: { width: 'auto' }, 'aria-label': t('match.lang'), onchange: (e) => { lang = e.target.value; load(); } },
    cfg.languages.filter((l) => l.learnable).map((l) => h('option', { value: l.code, selected: l.code === lang }, L(l.name))));

  // live refresh when rooms change
  const socket = getSocket();
  let pending = null;
  const onChanged = () => { clearTimeout(pending); pending = setTimeout(load, 400); };
  socket.on('rooms:changed', onChanged);
  onLeave(() => { socket.off('rooms:changed', onChanged); clearTimeout(pending); });

  await load();
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, t('groups.title')), h('p', null, t('groups.sub'))),
      h('div', { style: { display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' } }, sel, h('button', { class: 'btn btn-sun', onclick: create }, t('groups.new')))),
    grid);
}


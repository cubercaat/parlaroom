import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { getSocket } from '../api.js';
import { h, toast, errorText } from '../ui.js';

export default function match({ onLeave }) {
  const u = state.user;
  let lang = u.learningLang;
  const socket = getSocket();
  const body = h('div');

  const onFound = ({ roomId }) => { toast(t('match.found')); navigate(`/room/${roomId}`); };
  const onError = ({ error }) => { toast(errorText(error), 'error'); idle(); };
  socket.on('match:found', onFound);
  socket.on('match:error', onError);
  let searching = false;
  onLeave(() => {
    if (searching) socket.emit('match:cancel');
    socket.off('match:found', onFound);
    socket.off('match:error', onError);
  });

  function idle() {
    searching = false;
    const sel = h('select', { class: 'select', style: { maxWidth: '280px' }, onchange: (e) => { lang = e.target.value; } },
      state.config.languages.filter((l) => l.learnable).map((l) => h('option', { value: l.code, selected: l.code === lang }, L(l.name))));
    body.replaceChildren(h('div', { class: 'matching' },
      h('div', { class: 'sphere' }, h('div', { class: 'core' }), h('div', { class: 'ring' }), h('div', { class: 'ring' })),
      h('h1', null, t('match.title')),
      h('p', { class: 'muted', style: { maxWidth: '44ch' } }, t('match.sub', { lang: langLabel(lang) })),
      h('label', { class: 'field', style: { justifyItems: 'center' } }, h('span', null, t('match.lang')), sel),
      h('button', { class: 'btn btn-sun btn-lg', onclick: search }, t('match.go'))));
  }

  function search() {
    searching = true;
    socket.emit('match:start', { lang });
    body.replaceChildren(h('div', { class: 'matching', 'aria-live': 'polite' },
      h('div', { class: 'sphere listening' }, h('div', { class: 'core' }), h('div', { class: 'ring' }), h('div', { class: 'ring' })),
      h('h2', null, t('match.searching', { lang: langLabel(lang) })),
      h('p', { class: 'muted' }, t('match.wait')),
      h('div', { style: { display: 'flex', gap: '.6rem', flexWrap: 'wrap', justifyContent: 'center' } },
        h('button', { class: 'btn btn-ghost', onclick: () => { socket.emit('match:cancel'); idle(); } }, t('match.cancel')),
        h('a', { class: 'btn', href: '/ai', 'data-link': '' }, t('match.tryai')))));
  }

  idle();
  return h('div', { class: 'page' }, body);
}

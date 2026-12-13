// Shared chat pieces: tappable words with translation popover, red-pen corrections, composer.
import { t } from '../i18n.js';
import { post } from '../api.js';
import { h, icon, errorText, autoGrow } from '../ui.js';
import { canListen, canSpeak, listen, speak, matchScore } from '../voice.js';

const SEGMENTER = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;

// Render text where every word is a button-like span that opens a translation.
export function tappableText(text, lang) {
  const frag = document.createDocumentFragment();
  const parts = SEGMENTER
    ? [...SEGMENTER.segment(text)].map((s) => ({ text: s.segment, word: s.isWordLike }))
    : text.split(/(\s+)/).map((p) => ({ text: p, word: /\S/.test(p) }));
  for (const p of parts) {
    if (!p.word) { frag.append(p.text); continue; }
    const span = h('span', { class: 'w', tabindex: '0', role: 'button', 'data-word': p.text });
    span.textContent = p.text;
    const open = () => openTranslation(span, p.text, text, lang);
    span.addEventListener('click', open);
    span.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    frag.append(span);
  }
  return frag;
}

let openPop = null;
function closePop() { openPop?.remove(); openPop = null; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
document.addEventListener('click', (e) => { if (openPop && !openPop.contains(e.target) && !e.target.closest('.w')) closePop(); });

async function openTranslation(anchor, word, context, lang) {
  closePop();
  const tr = h('p', { class: 'tr' }, t('chat.translating'));
  const meaning = h('p', { class: 'muted' });
  const pron = h('p', { class: 'faint' });
  const save = h('button', { class: 'btn btn-sm btn-ghost', disabled: true }, t('chat.save.word'));
  const pop = h('div', { class: 'popover', role: 'dialog', 'aria-label': word }, h('p', { class: 'word', lang }, word), pron, tr, meaning, h('div', null, save));
  document.body.append(pop);
  openPop = pop;
  const r = anchor.getBoundingClientRect();
  const top = r.bottom + 8 + 200 > innerHeight ? Math.max(8, r.top - 8 - pop.offsetHeight) : r.bottom + 8;
  pop.style.top = `${top}px`;
  pop.style.left = `${Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, r.left))}px`;
  try {
    const res = await post('/translate', { word, context, lang });
    if (openPop !== pop) return;
    tr.textContent = res.translation;
    meaning.textContent = res.meaning;
    pron.textContent = res.pronunciation || '';
    save.disabled = false;
    save.onclick = async () => {
      save.disabled = true;
      await post('/words', { word, translation: res.translation, lang }).catch(() => {});
      save.textContent = t('chat.saved.word');
    };
    const r2 = anchor.getBoundingClientRect();
    if (r2.bottom + 8 + pop.offsetHeight > innerHeight) pop.style.top = `${Math.max(8, r2.top - 8 - pop.offsetHeight)}px`;
  } catch (ex) {
    tr.textContent = errorText(ex);
  }
}

// Red-pen corrections. With `lang`, each card gets "Listen" and "Say it right" (pronunciation drill).
export function fixCards(corrections, { start = false, lang, gender, onDrill } = {}) {
  if (!corrections?.length) return null;
  return h('div', { class: `fixes ${start ? 'left' : ''}` }, corrections.map((c) => {
    const tools = lang ? drillTools(c.right, lang, gender, onDrill) : null;
    return h('div', { class: 'fix' },
      h('span', { class: 'tag' }, t(`type.${c.type}`)),
      h('div', { class: 'pen' }, h('del', null, c.wrong), h('ins', null, c.right)),
      c.note ? h('small', null, c.note) : null,
      tools);
  }));
}

function drillTools(phrase, lang, gender, onDrill) {
  if (!canListen() && !canSpeak()) return null;
  const box = h('div', { style: { display: 'flex', gap: '.4rem', flexWrap: 'wrap' } });
  if (canSpeak()) {
    box.append(h('button', { type: 'button', class: 'say', onclick: () => speak(phrase, { lang, gender }) }, icon('hands'), t('drill.listen')));
  }
  if (canListen()) {
    const btn = h('button', { type: 'button', class: 'say' }, icon('mic'), t('drill.say'));
    let rec = null;
    btn.onclick = () => {
      if (rec) { rec.stop(); return; }
      btn.classList.add('listening');
      btn.lastChild.textContent = t('drill.listening');
      let heard = '';
      rec = listen(lang, {
        onInterim: (x) => { heard = x; },
        onFinal: (x) => { heard = x; },
        onError: () => {},
        onEnd: () => {
          rec = null;
          btn.classList.remove('listening');
          const score = heard ? matchScore(phrase, heard) : 0;
          const ok = score >= 80;
          btn.classList.toggle('ok', ok);
          btn.lastChild.textContent = heard ? `${ok ? t('drill.ok') : t('drill.again')} · ${score}%` : t('drill.nothing');
          onDrill?.({ phrase, heard, score });
        },
      });
    };
    box.append(btn);
  }
  return box;
}

// Composer: Enter sends, Shift+Enter new line. onSend(text) returns a promise.
export function composer({ placeholder, onSend, onTyping, hint }) {
  const ta = h('textarea', { rows: 1, placeholder, 'aria-label': placeholder, maxlength: 1000 });
  const fit = autoGrow(ta);
  const send = h('button', { class: 'btn send', type: 'submit', 'aria-label': t('chat.send') }, icon('send'));
  let busy = false;
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text || busy) return;
      busy = true; send.disabled = true;
      const prev = ta.value;
      ta.value = ''; fit();
      try { await onSend(text); } catch { ta.value = prev; fit(); }
      busy = false; send.disabled = false; ta.focus();
    },
  }, ta, send);
  let lastTyping = 0;
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  ta.addEventListener('input', () => {
    if (onTyping && Date.now() - lastTyping > 2000) { lastTyping = Date.now(); onTyping(); }
  });
  const el = h('div', { class: 'composer' }, form, hint ? h('p', { class: 'hint' }, hint) : null);
  el.focus = () => ta.focus();
  el.setDisabled = (v) => { ta.disabled = v; send.disabled = v; };
  return el;
}

export function typingDots(text) {
  return h('span', null, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), ' ', text);
}

export function scrollToEnd(el) {
  requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
}

// Mock exam: IELTS-style for English, CEFR-style for other languages.
// Listening (played aloud), Reading, Writing (timed), Speaking (examiner asks aloud, you answer by voice).
import { state, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post } from '../api.js';
import { h, icon, toast, errorText, timeAgo, spinner, faceSrcOf } from '../ui.js';
import { canListen, canSpeak, listen, speak, stopSpeaking } from '../voice.js';

const SECTIONS = ['listening', 'reading', 'writing', 'speaking'];
const MINUTES = { listening: 10, reading: 15, writing: 40, speaking: 12 };
const countWords = (s) => (s.match(/[\p{L}\p{N}']+/gu) || []).length;

function speakAsync(text, opts) {
  return new Promise((resolve) => { const s = speak(text, { ...opts, onEnd: resolve }); opts?.onHandle?.(s); });
}

function bandBar(label, v) {
  return h('div', { class: 'hbar exam-crit' }, h('span', null, label), h('span', { class: 'track' }, h('i', { style: { width: `${(Number(v) || 0) / 9 * 100}%` } })), h('b', null, v ?? '—'));
}

function resultView(result, lang, onAgain) {
  const ielts = result.format === 'ielts';
  const sec = result.sections;
  const card = (name, body) => h('section', { class: 'panel exam-sec' }, h('div', { class: 'panel-title' }, h('h3', null, t(`exam.${name}`)), h('span', { class: 'band-chip' }, sec[name].band)), body);
  return h('div', { class: 'page' },
    h('div', { class: 'exam-result-hero' },
      h('div', { class: 'big-band' }, h('small', null, ielts ? t('exam.overall.ielts') : t('exam.overall')), h('b', null, result.overall), h('span', null, `CEFR ${result.cefr}`)),
      h('div', { class: 'erh-copy' }, h('h1', null, t('exam.result.title')), h('p', null, langFlag(lang), ' ', `${langLabel(lang)} · ${ielts ? 'IELTS-style' : 'CEFR-style'}`), result.summary ? h('p', { class: 'muted' }, result.summary) : null,
        h('div', { style: { display: 'flex', gap: '.6rem', flexWrap: 'wrap' } }, h('button', { class: 'btn btn-sun', onclick: onAgain }, t('exam.again')), h('a', { class: 'btn btn-ghost', href: '/stats', 'data-link': '' }, t('nav.stats'))))),
    h('div', { class: 'exam-grid' },
      sec.listening ? card('listening', h('p', { class: 'muted' }, t('exam.raw', { raw: sec.listening.raw }))) : null,
      sec.reading ? card('reading', h('p', { class: 'muted' }, t('exam.raw', { raw: sec.reading.raw }))) : null,
      sec.writing ? card('writing', h('div', { style: { display: 'grid', gap: '.6rem' } },
        bandBar(t('exam.c.task'), sec.writing.criteria?.task), bandBar(t('exam.c.coherence'), sec.writing.criteria?.coherence),
        bandBar(t('exam.c.lexical'), sec.writing.criteria?.lexical), bandBar(t('exam.c.grammar'), sec.writing.criteria?.grammar),
        sec.writing.feedback ? h('p', null, sec.writing.feedback) : null,
        sec.writing.improved ? h('div', { class: 'improved' }, h('small', { class: 'faint' }, t('exam.improved')), h('p', { lang }, sec.writing.improved)) : null)) : null,
      sec.speaking ? card('speaking', h('div', { style: { display: 'grid', gap: '.6rem' } },
        bandBar(t('exam.c.fluency'), sec.speaking.criteria?.fluency), bandBar(t('exam.c.lexical'), sec.speaking.criteria?.lexical),
        bandBar(t('exam.c.grammar'), sec.speaking.criteria?.grammar), bandBar(t('exam.c.pron'), sec.speaking.criteria?.pronunciation),
        sec.speaking.feedback ? h('p', null, sec.speaking.feedback) : null,
        sec.speaking.tips?.length ? h('ul', null, sec.speaking.tips.map((x) => h('li', null, x))) : null)) : null));
}

export default async function examView({ onLeave }) {
  const cfg = state.config;
  const u = state.user;
  const page = h('div');
  let alive = true;
  const handles = new Set();
  onLeave(() => { alive = false; stopSpeaking(); handles.forEach((x) => x?.stop?.() || x?.abort?.() || x?.cancel?.()); clearInterval(timerId); face?.destroy(); });
  let timerId = 0; let face = null;

  // ---------------------------------------------------------------- start screen
  async function start() {
    const { exams } = await get('/exams').catch(() => ({ exams: [] }));
    if (!alive) return;
    const data = { lang: u.learningLang, level: !u.level || u.level === 'A0' ? 'A1' : u.level, sections: [...SECTIONS] };
    const langSel = h('select', { class: 'select', onchange: (e) => { data.lang = e.target.value; drawFormat(); } },
      cfg.languages.filter((l) => l.learnable).map((l) => h('option', { value: l.code, selected: l.code === data.lang }, L(l.name))));
    const levelSel = h('select', { class: 'select', onchange: (e) => { data.level = e.target.value; } },
      cfg.levels.filter((l) => l.code !== 'A0').map((l) => h('option', { value: l.code, selected: l.code === data.level }, `${l.code} · ${L(l.name)}`)));
    const format = h('p', { class: 'muted' });
    const time = h('b');
    const drawFormat = () => {
      format.textContent = data.lang === 'en' ? t('exam.format.ielts') : t('exam.format.cefr', { lang: langLabel(data.lang) });
      time.textContent = t('exam.minutes', { n: data.sections.reduce((a, s) => a + MINUTES[s], 0) });
    };
    const secPick = h('div', { class: 'exam-pick' }, SECTIONS.map((s) => {
      const b = h('button', { type: 'button', class: 'exam-sec-pick', 'aria-pressed': 'true' }, h('b', null, t(`exam.${s}`)), h('small', null, t(`exam.${s}.hint`)), h('span', { class: 'faint' }, t('exam.minutes', { n: MINUTES[s] })));
      b.onclick = () => {
        const on = data.sections.includes(s);
        if (on && data.sections.length === 1) return;
        data.sections = on ? data.sections.filter((x) => x !== s) : SECTIONS.filter((x) => x === s || data.sections.includes(x));
        b.setAttribute('aria-pressed', String(!on));
        drawFormat();
      };
      return b;
    }));
    drawFormat();
    page.replaceChildren(h('div', { class: 'page' },
      h('div', { class: 'exam-hero' },
        h('div', null, h('h1', null, t('exam.title')), h('p', null, t('exam.sub'))),
        h('div', { class: 'exam-form' },
          h('div', { class: 'row-2' }, h('label', { class: 'field' }, h('span', null, t('ai.lang')), langSel), h('label', { class: 'field' }, h('span', null, t('exam.target')), levelSel)),
          format, secPick,
          h('div', { class: 'exam-go' }, time, h('button', { class: 'btn btn-sun btn-lg', onclick: () => run(data) }, t('exam.start'))))),
      exams.length ? h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '.6rem' } }, t('exam.history')),
        h('div', { class: 'list' }, exams.map((e) => h('div', { class: 'list-row' },
          h('span', { class: 'band-chip' }, e.result.overall),
          h('div', { class: 'grow' }, h('b', null, `${langLabel(e.lang)} · CEFR ${e.result.cefr}`), h('small', null, `${Object.keys(e.result.sections).map((k) => t(`exam.${k}`)).join(', ')} · ${timeAgo(e.at)}`)))))) : null));
  }

  // ---------------------------------------------------------------- running an exam
  async function run(cfgExam) {
    const answers = { lang: cfgExam.lang, level: cfgExam.level, speakSeconds: 0 };
    const bar = h('div', { class: 'exam-steps' });
    const clock = h('span', { class: 'exam-clock' });
    const body = h('div', { class: 'exam-body' });
    page.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'exam-top' }, bar, clock), body));

    for (let i = 0; i < cfgExam.sections.length; i++) {
      const sec = cfgExam.sections[i];
      if (!alive) return;
      bar.replaceChildren(...cfgExam.sections.map((s, j) => h('span', { class: `exam-step ${j < i ? 'done' : j === i ? 'now' : ''}` }, t(`exam.${s}`))));
      body.replaceChildren(h('div', { class: 'panel empty' }, spinner(), h('p', null, t('exam.preparing'))));
      let content;
      try {
        ({ content } = await post('/exam/generate', { lang: cfgExam.lang, level: cfgExam.level, section: sec }));
      } catch (ex) { toast(errorText(ex), 'error'); start(); return; }
      if (!alive) return;
      startTimer(clock, MINUTES[sec] * 60);
      // eslint-disable-next-line no-await-in-loop
      await SECTION_RUNNERS[sec](body, content, answers, cfgExam);
      clearInterval(timerId);
    }
    if (!alive) return;
    bar.replaceChildren(...cfgExam.sections.map((s) => h('span', { class: 'exam-step done' }, t(`exam.${s}`))));
    clock.textContent = '';
    body.replaceChildren(h('div', { class: 'panel empty' }, spinner(), h('p', null, t('exam.grading'))));
    try {
      const { result } = await post('/exam/grade', answers);
      if (!alive) return;
      page.replaceChildren(resultView(result, cfgExam.lang, start));
    } catch (ex) { toast(errorText(ex), 'error'); start(); }
  }

  function startTimer(el, seconds) {
    clearInterval(timerId);
    const end = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      el.classList.toggle('low', left < 60);
    };
    tick();
    timerId = setInterval(tick, 1000);
  }

  // multiple-choice block; resolves the score when "Next" is pressed
  function mcq(questions, onSubmit) {
    const picks = new Array(questions.length).fill(-1);
    const list = h('ol', { class: 'exam-q' }, questions.map((q, qi) => h('li', null,
      h('p', null, q.q),
      h('div', { class: 'exam-opts', role: 'radiogroup' }, q.options.map((o, oi) => {
        const b = h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', class: 'exam-opt' }, h('span', { class: 'letter' }, 'ABCDEFG'[oi]), o);
        b.onclick = () => { picks[qi] = oi; b.parentElement.querySelectorAll('.exam-opt').forEach((x) => x.setAttribute('aria-checked', String(x === b))); };
        return b;
      })))));
    const next = h('button', { class: 'btn btn-sun btn-lg', onclick: () => onSubmit(picks.filter((p, i) => p === questions[i].answer).length) }, t('exam.next'));
    return h('div', { style: { display: 'grid', gap: '1.2rem' } }, list, h('div', null, next));
  }

  const SECTION_RUNNERS = {
    listening: (body, c, answers) => new Promise((resolve) => {
      let plays = 0;
      const playBtn = h('button', { class: 'btn btn-sun btn-lg' }, icon('hands'), t('exam.play'));
      const note = h('p', { class: 'faint' }, t('exam.plays', { n: 2 }));
      const line = h('p', { class: 'exam-now' });
      playBtn.onclick = async () => {
        if (plays >= 2 || !canSpeak()) return;
        plays++;
        playBtn.disabled = true;
        note.textContent = t('exam.plays', { n: 2 - plays });
        for (const ln of c.script) {
          if (!alive) return;
          line.textContent = `${ln.speaker}: …`;
          // eslint-disable-next-line no-await-in-loop
          await speakAsync(ln.text, { lang: answers.lang, gender: ln.gender, voiceKey: ln.speaker === 'A' ? 'a' : 'bb', level: 'B2' });
        }
        line.textContent = '';
        playBtn.disabled = plays >= 2;
      };
      body.replaceChildren(h('section', { class: 'panel exam-panel' },
        h('h2', null, t('exam.listening')), h('p', { class: 'muted' }, c.context || ''),
        h('div', { class: 'exam-player' }, playBtn, note, line),
        canSpeak() ? null : h('details', null, h('summary', null, t('exam.noaudio')), h('div', null, c.script.map((x) => h('p', null, `${x.speaker}: ${x.text}`)))),
        mcq(c.questions, (correct) => { stopSpeaking(); answers.listening = { correct, total: c.questions.length }; resolve(); })));
    }),

    reading: (body, c, answers) => new Promise((resolve) => {
      body.replaceChildren(h('div', { class: 'exam-read' },
        h('article', { class: 'panel exam-passage', lang: answers.lang }, h('h2', null, c.title), String(c.passage).split(/\n+/).map((p) => h('p', null, p))),
        h('section', { class: 'panel' }, h('h3', { style: { marginBottom: '.8rem' } }, t('exam.reading')),
          mcq(c.questions, (correct) => { answers.reading = { correct, total: c.questions.length }; resolve(); }))));
    }),

    writing: (body, c, answers) => new Promise((resolve) => {
      const counter = h('span', { class: 'faint' });
      const ta = h('textarea', { class: 'textarea exam-write', lang: answers.lang, spellcheck: 'false', placeholder: t('exam.write.ph') });
      const upd = () => { const n = countWords(ta.value); counter.textContent = t('exam.words', { n, min: c.minWords }); counter.classList.toggle('ok', n >= c.minWords); };
      ta.addEventListener('input', upd); upd();
      body.replaceChildren(h('section', { class: 'panel exam-panel' },
        h('h2', null, t('exam.writing')), h('div', { class: 'exam-task', lang: answers.lang }, c.task),
        ta, h('div', { class: 'exam-go' }, counter,
          h('button', { class: 'btn btn-sun btn-lg', onclick: () => { answers.writing = { task: c.task, text: ta.value }; resolve(); } }, t('exam.next')))));
      ta.focus();
    }),

    speaking: (body, c, answers) => new Promise((resolve) => {
      const qs = [...(c.part1 || []).map((q) => ({ part: 1, q })), { part: 2, q: `${c.part2.topic} ${t('exam.cue')}: ${c.part2.points.join('; ')}`, cue: c.part2 }, ...(c.part3 || []).map((q) => ({ part: 3, q }))];
      answers.speaking = [];
      let idx = 0;
      face = { el: h('img', { src: faceSrcOf('adam'), alt: '' }), setTalking() {}, setLevel() {}, setEmotion() {}, word() {}, destroy() {} };
      const qText = h('p', { class: 'exam-question', lang: answers.lang });
      const partLbl = h('small', { class: 'faint' });
      const said = h('p', { class: 'caption me exam-said', lang: answers.lang });
      const ta = h('textarea', { class: 'textarea', rows: 3, placeholder: t('exam.speak.type'), hidden: canListen() });
      const mic = h('button', { class: 'mic', hidden: !canListen(), 'aria-label': t('voice.tap') }, icon('mic'));
      const nextBtn = h('button', { class: 'btn btn-ghost' }, t('exam.nextq'));
      const status = h('p', { class: 'vstatus' });
      let rec = null; let answerText = ''; let secs = 0;
      const cue = h('div');

      async function ask() {
        const item = qs[idx];
        partLbl.textContent = t('exam.part', { n: item.part, i: idx + 1, total: qs.length });
        qText.textContent = item.cue ? item.cue.topic : item.q;
        cue.replaceChildren(item.cue ? h('ul', { class: 'exam-cue' }, item.cue.points.map((p) => h('li', null, p))) : '');
        said.textContent = ''; answerText = ''; secs = 0; ta.value = '';
        status.textContent = t('exam.examiner');
        face.setTalking(true); face.setEmotion('happy');
        let lv = 0; const pulse = setInterval(() => { lv = Math.random() * 0.9; face.setLevel(lv); }, 90);
        const line = item.cue ? `${item.cue.topic} ${item.cue.points.join('. ')}` : item.q;
        const ws = line.split(/\s+/).filter(Boolean);
        await speakAsync(line, { lang: answers.lang, gender: 'male', voiceKey: 'examiner', level: 'B2', onWord: (i) => face?.word(ws[i]) });
        clearInterval(pulse); face?.setTalking(false); face?.setEmotion('neutral');
        if (!alive) return;
        status.textContent = canListen() ? t('exam.yourturn') : t('exam.speak.type');
        if (canListen()) mic.focus();
      }
      mic.onclick = () => {
        if (rec) { rec.stop(); return; }
        stopSpeaking();
        mic.classList.add('on'); mic.replaceChildren(icon('stop'));
        status.textContent = t('voice.listening.call');
        rec = listen(answers.lang, {
          silenceMs: qs[idx].part === 2 ? 4000 : 2600,
          onInterim: (x) => { said.textContent = answerText ? `${answerText} ${x}` : x; },
          onFinal: (x, s) => { answerText = answerText ? `${answerText} ${x}` : x; secs += s; said.textContent = answerText; },
          onError: () => {},
          onEnd: () => { rec = null; mic.classList.remove('on'); mic.replaceChildren(icon('mic')); status.textContent = answerText ? t('exam.answered') : t('voice.didnt'); },
        });
        handles.add(rec);
      };
      nextBtn.onclick = () => {
        rec?.stop(); stopSpeaking();
        const a = (answerText || ta.value).trim();
        answers.speaking.push({ q: qs[idx].q, a });
        answers.speakSeconds += secs;
        idx++;
        if (idx >= qs.length) { face.destroy(); face = null; resolve(); return; }
        ask();
      };
      body.replaceChildren(h('section', { class: 'panel exam-panel exam-speak' },
        h('div', { class: 'examiner' }, h('div', { class: 'ex-face' }, face.el), h('div', null, h('b', null, t('exam.examiner.name')), partLbl)),
        qText, cue, status,
        h('div', { class: 'exam-mic' }, mic, said), ta,
        h('div', { class: 'exam-go' }, h('span'), nextBtn)));
      ask();
    }),
  };

  await start();
  return page;
}

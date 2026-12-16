// Voice-first conversation with the AI partner. Typing is a secondary path.
import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { get, post } from '../api.js';
import { h, icon, personaAvatar, toast, errorText, clock, faceOf, faceSrcOf } from '../ui.js';
import { tappableText, fixCards, scrollToEnd } from './chatkit.js';
import { canListen, canSpeak, canSpeakLang, listen, speak, stopSpeaking, micMeter, usesHostDictation, CallMic, configureVoice, unlockAudio } from '../voice.js';
import { startLesson } from './lessons.js';

const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function reportView(report, session) {
  const persona = session.persona;
  if (report.empty) {
    return h('div', { class: 'panel report' }, h('h2', null, t('report.title')), h('p', null, t('report.empty')),
      h('div', null, h('a', { class: 'btn', href: '/ai', 'data-link': '' }, t('report.again'))));
  }
  const saveAll = report.newWords?.length ? h('button', {
    class: 'btn btn-ghost btn-sm',
    onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      await Promise.all(report.newWords.map((w) => post('/words', { word: w.word, translation: w.translation, lang: session.lang }).catch(() => {})));
      b.textContent = t('chat.saved.word');
    },
  }, t('report.saveall')) : null;

  return h('div', { class: 'panel report' },
    h('div', { class: 'report-top' },
      h('div', { class: 'score-ring', style: { '--p': report.score } }, h('div', null, h('div', null, h('b', null, report.score), h('p', { class: 'faint' }, t('report.score'))))),
      h('div', { style: { display: 'grid', gap: '.45rem', flex: 1, minWidth: '240px' } },
        h('h2', null, t('report.title')),
        h('p', { class: 'faint' }, t('report.meta', { min: report.minutes, msgs: report.messages, from: report.levelStart, to: report.levelEnd })),
        report.summary ? h('p', null, report.summary) : null)),
    h('div', { class: 'report-cols' },
      report.strengths?.length ? h('div', null, h('h4', null, t('report.strengths')), h('ul', null, report.strengths.map((s) => h('li', null, s)))) : null,
      report.focus?.length ? h('div', null, h('h4', null, t('report.focus')), h('ul', null, report.focus.map((s) => h('li', null, s)))) : null),
    h('div', { class: 'report-cols' },
      h('div', null, h('h4', null, t('report.mistakes')),
        report.mistakes?.length ? h('div', { style: { marginTop: '.5rem' } }, fixCards(report.mistakes, { start: true, lang: session.lang, gender: persona.gender })) : h('p', { class: 'muted' }, t('report.none'))),
      report.newWords?.length ? h('div', null, h('div', { class: 'panel-title', style: { marginBottom: '.5rem' } }, h('h4', null, t('report.words')), saveAll),
        h('div', { class: 'word-list' }, report.newWords.map((w) => h('div', null, h('b', { lang: session.lang }, w.word), h('span', { class: 'muted' }, w.translation))))) : null),
    h('div', { style: { display: 'flex', gap: '.6rem', flexWrap: 'wrap' } },
      h('button', {
        class: 'btn btn-sun', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { const r = await post('/ai/sessions', { personaId: persona.id }); navigate(`/ai/chat/${r.session.id}`); } catch (ex) { toast(errorText(ex), 'error'); }
        },
      }, t('report.again')),
      h('a', { class: 'btn btn-ghost', href: '/home', 'data-link': '' }, t('report.home'))));
}

export default async function aiChat({ params, onLeave }) {
  const { session, messages } = await get(`/ai/sessions/${params.id}`);
  const persona = session.persona;
  const lang = session.lang;
  let level = session.currentLevel;
  const page = h('div');

  if (session.endedAt && session.report) {
    page.append(h('div', { class: 'page' }, reportView(session.report, session)));
    return page;
  }

  configureVoice(state.config);
  // Phone-call mode: the mic opens once and the server transcribes each utterance. Works the same on
  // phones and desktops; without a server STT key the browser's own recognition is used instead.
  const serverStt = !!state.config.stt && !window.__DEMO__ && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);
  const voiceOK = serverStt || canListen();
  let callMic = null;
  let inCall = false;      // one tap starts a phone-call style conversation; it keeps going until hang-up
  let needTap = false;     // host dictation can only start from a tap: then we ask for one tap per turn
  let silentTurns = 0;
  let mode = 'idle'; // idle | listening | thinking | speaking
  let rec = null; let meter = null; let speech = null; let alive = true; let pendingFixes = null; let emoTimer = 0;

  const native = state.user.nativeLang || 'en';
  // ---------------------------------------------------------------- transcript (side)
  const thread = h('div', { class: 'thread', role: 'log' });
  const addToTranscript = (m) => {
    if (m.role === 'assistant') {
      const body = m.parts
        ? m.parts.map((p) => (p.l === 't'
          ? h('span', { class: 'bp-t', lang }, tappableText(p.text, lang), p.say ? h('small', null, p.say) : null)
          : h('span', { class: 'bp-n', lang: native }, p.text)))
        : [tappableText(m.content, lang), m.help ? h('span', { class: 'bubble-help', lang: native }, m.help) : null];
      thread.append(h('div', { class: 'msg' }, personaAvatar(persona, 'sm'),
        h('div', { class: 'stack' }, h('div', { class: `bubble ${m.parts ? 'parts' : ''}` }, ...body), h('span', { class: 'time' }, clock(m.at)))));
    } else if (m.mode === 'event') {
      const song = m.content.match(/"(.+?)" by (.+?) (?:was|finished)/);
      thread.append(h('p', { class: 'sys-line' }, '♪ ', song ? `${song[1]} · ${song[2]}` : t('music.event')));
    } else {
      thread.append(h('div', { class: 'msg me' }, h('div', { class: 'stack' },
        h('div', { class: `bubble ${m.mode === 'voice' ? 'spoken' : ''}`, lang }, m.content),
        persona.correctionTiming !== 'end' ? fixCards(m.corrections, { lang, gender: persona.gender }) : null,
        h('span', { class: 'time' }, clock(m.at)))));
    }
    scrollToEnd(thread);
  };
  messages.forEach(addToTranscript);

  // ---------------------------------------------------------------- stage: a living face
  const faceId = faceOf(persona);
  // A calm still portrait: the voice and the words carry the conversation.
  const face = null;
  const sphere = h('div', { class: 'sphere face is3d' }, h('div', { class: 'ring' }), h('div', { class: 'ring' }), h('div', { class: 'core' }, face ? face.el : personaAvatar(persona)));
  const status = h('p', { class: 'vstatus', 'aria-live': 'polite' });
  const aiCaption = h('p', { class: 'caption', lang });
  const helpBox = h('p', { class: 'helper', lang: native, hidden: true });
  const vcenter = h('div', { class: 'vcenter' });
  let pendingDone = false;
  const meCaption = h('p', { class: 'caption me', lang });
  const fixesBox = h('div');
  const nowPlaying = h('div', { class: 'now-playing', hidden: true });
  let music = null;
  const levelPill = h('span', { class: 'level-pill', title: 'CEFR' }, level);
  const micBtn = h('button', { class: 'mic', 'aria-label': t('voice.call.start') }, icon('mic'));
  const hangBtn = h('button', { class: 'btn side hang', 'aria-label': t('voice.call.end'), title: t('voice.call.end'), hidden: true }, icon('leave'));
  const keysBox = h('div', { class: 'vkeys', hidden: voiceOK });
  const keysBtn = h('button', { class: 'btn side', 'aria-label': t('voice.keyboard'), 'aria-pressed': String(!voiceOK), title: t('voice.keyboard') }, icon('keyboard'));
  // Beginners may answer in their own language: the mic can listen in either.
  let micLang = lang;
  const langBtn = h('button', { class: 'mic-lang', title: t('voice.miclang'), 'aria-label': t('voice.miclang') }, icon('mic'), (lang || '').toUpperCase());
  langBtn.onclick = () => {
    micLang = micLang === lang ? native : lang;
    langBtn.replaceChildren(icon('mic'), micLang.toUpperCase());
    langBtn.classList.toggle('on', micLang !== lang);
    toast(t('voice.miclang.now', { lang: langLabel(micLang) }));
  };
  const endBtn = h('button', { class: 'btn btn-ghost btn-sm' }, t('chat.end'));
  const sideBtn = h('button', { class: 'btn btn-ghost btn-sm', 'aria-label': t('voice.transcript') }, icon('transcript'));

  function setEmotion(e, holdMs = 0) {
    clearTimeout(emoTimer);
    face?.setEmotion(e);
    if (holdMs) emoTimer = setTimeout(() => face?.setEmotion(['crying', 'sad'].includes(e) ? 'sad' : 'neutral'), holdMs);
  }

  function setMode(m, text) {
    mode = m;
    sphere.className = `sphere face is3d ${m}`;
    talkPulse(m === 'speaking');
    face?.setTalking(m === 'speaking');
    if (m === 'thinking') setEmotion('thinking');
    micBtn.classList.toggle('on', m === 'listening');
    micBtn.classList.toggle('incall', inCall);
    micBtn.replaceChildren(icon(m === 'listening' ? 'stop' : 'mic'));
    micBtn.setAttribute('aria-label', t(inCall ? (m === 'listening' ? 'voice.done' : 'voice.tapturn') : 'voice.call.start'));
    micBtn.disabled = m === 'thinking';
    if (m === 'music') { micBtn.replaceChildren(icon('stop')); micBtn.setAttribute('aria-label', t('music.stop')); }
    hangBtn.hidden = !inCall;
    status.textContent = text ?? {
      idle: !voiceOK ? '' : inCall ? t('voice.tapturn') : t('voice.call.hint'),
      listening: t('voice.listening.call'),
      thinking: t('voice.thinking', { name: persona.name }),
      speaking: t('voice.speaking', { name: persona.name }),
      music: t('music.playing'),
    }[m];
  }

  // The voice gives no amplitude, so the jaw follows a natural speaking rhythm.
  let pulseRaf = 0;
  function talkPulse(on) {
    cancelAnimationFrame(pulseRaf);
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) { if (mode !== 'listening') sphere.style.setProperty('--level', 0); face?.setLevel(0); return; }
    const t0 = performance.now();
    let gap = 0;
    const tick = (now) => {
      const x = (now - t0) / 1000;
      if (Math.random() < 0.015) gap = now + 120 + Math.random() * 160; // short pauses between phrases
      const lv = now < gap ? 0 : Math.max(0, Math.sin(x * 11) * 0.5 + Math.sin(x * 4.1 + 1) * 0.3 + 0.35) * 0.85;
      sphere.style.setProperty('--level', (lv * 0.5).toFixed(3));
      face?.setLevel(lv);
      pulseRaf = requestAnimationFrame(tick);
    };
    pulseRaf = requestAnimationFrame(tick);
  }

  function showAiLine(text, { animate = true } = {}) {
    const words = text.split(/(\s+)/);
    let wi = 0;
    aiCaption.replaceChildren(...words.map((w) => (/\s+/.test(w) ? w : h('span', { class: `wd ${animate ? '' : 'on'}`, 'data-i': wi++ }, w))));
    return (idx) => aiCaption.querySelectorAll('.wd').forEach((el) => { if (+el.dataset.i <= idx) el.classList.add('on'); });
  }

  // ---------------------------------------------------------------- teaching turns: spoken one after another, shown as a single live subtitle
  function showPart(p) {
    if (p.l === 'n') aiCaption.replaceChildren(h('span', { class: 'nat', lang: native }, p.text));
    else aiCaption.replaceChildren(...[h('span', { class: 'tgt', lang }, tappableText(p.text, lang)), p.say ? h('small', { class: 'say' }, p.say) : null].filter(Boolean));
  }

  function sayParts(parts, emotion, my) {
    helpBox.hidden = true;
    setEmotion(emotion);
    const finish = () => {
      if (my !== turnNo) return;
      speech = null;
      if (!alive) return;
      const lastT = [...parts].reverse().find((p) => p.l === 't'); // leave the phrase to repeat on screen
      if (lastT) showPart(lastT);
      afterSpeech(emotion);
    };
    if (!canSpeak() && !persona.voiceId) {
      aiCaption.replaceChildren(...parts.map((p) => h('span', { class: p.l === 't' ? 'tgt block' : 'nat block', lang: p.l === 't' ? lang : native }, p.l === 't' ? tappableText(p.text, lang) : p.text)));
      setMode('idle'); setEmotion(emotion, 4000); return;
    }
    const nativeVoice = !!persona.voiceId || canSpeakLang(native);
    let i = -1; let cur = null; let stopped = false;
    setMode('speaking');
    const next = () => {
      if (stopped || my !== turnNo) return;
      i++;
      if (i >= parts.length) { finish(); return; }
      const p = parts[i];
      showPart(p);
      if (p.l === 'n' && !nativeVoice) { cur = { cancel() {} }; setTimeout(next, Math.min(3200, 600 + p.text.length * 45)); return; }
      cur = speak(p.text, { lang: p.l === 't' ? lang : native, gender: persona.gender, level: p.l === 't' ? 'A0' : 'B1', voiceKey: persona.name, emotion, cloneVoiceId: persona.voiceId, onEnd: () => setTimeout(next, p.l === 't' ? 350 : 150) });
    };
    speech = { cancel() { stopped = true; cur?.cancel(); speech = null; } };
    next();
  }

  // ---------------------------------------------------------------- music the partner plays
  function stopMusic() { music?.stop(); music = null; nowPlaying.hidden = true; nowPlaying.replaceChildren(); }

  async function playMusic(query) {
    stopMusic();
    rec?.abort();
    setMode('thinking', t('music.finding'));
    let track = null;
    try { ({ track } = await get(`/music/search?q=${encodeURIComponent(query)}`)); } catch { /* reported below */ }
    if (!alive) return;
    if (!track) { send(`[Event: the song "${query}" could not be found or played in the app.]`, 'event'); return; }
    let ended = false;
    const finished = (early) => {
      if (ended) return;
      ended = true;
      stopMusic();
      if (!alive) return;
      send(`[Event: the song "${track.title}" by ${track.artist} ${early ? 'was stopped by the learner' : 'finished playing'}${track.source === 'preview' ? ' (a 30-second preview)' : ''}.]`, 'event');
    };
    let media = null; let bar = null; let playBtn = null;
    if (track.source === 'youtube') {
      media = h('iframe', { class: 'np-video', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.videoId)}?autoplay=1&enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`, allow: 'autoplay; encrypted-media', title: track.title });
      const onMsg = (e) => {
        if (!/youtube/.test(e.origin)) return;
        try {
          const d = JSON.parse(e.data);
          if ((d.event === 'onStateChange' && d.info === 0) || (d.event === 'infoDelivery' && d.info?.playerState === 0)) finished(false);
        } catch { /* not ours */ }
      };
      window.addEventListener('message', onMsg);
      media.onload = () => media.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
      const frame = media;
      music = { stop() { window.removeEventListener('message', onMsg); frame.remove(); } };
    } else {
      const audio = new Audio(track.previewUrl);
      bar = h('i');
      audio.ontimeupdate = () => { bar.style.width = `${(audio.currentTime / (audio.duration || 30)) * 100}%`; };
      audio.onended = () => finished(false);
      audio.onerror = () => finished(false);
      playBtn = h('button', { class: 'np-btn', 'aria-label': t('music.play'), hidden: true, onclick: () => { audio.play(); playBtn.hidden = true; setMode('music'); } }, icon('play'));
      audio.play().catch(() => { playBtn.hidden = false; setMode('music', t('music.tap')); });
      music = { stop() { audio.pause(); audio.removeAttribute('src'); } };
    }
    const stopBtn = h('button', { class: 'np-btn np-stop', 'aria-label': t('music.stop'), title: t('music.stop'), onclick: () => finished(true) }, icon('stop'));
    nowPlaying.replaceChildren(...[
      media,
      h('div', { class: 'np-row' },
        track.artwork ? h('img', { class: 'np-art', src: track.artwork, alt: '' }) : h('span', { class: 'np-art' }, '♪'),
        h('div', { class: 'np-meta' }, h('b', null, track.title), h('small', null, track.artist), bar ? h('span', { class: 'np-bar' }, bar) : null),
        playBtn, stopBtn)].filter(Boolean));
    nowPlaying.hidden = false;
    setMode('music');
  }

  // what happens once the partner has finished a turn
  function afterSpeech(emotion) {
    setEmotion(emotion, 3500);
    if (pendingFixes) {
      fixesBox.replaceChildren(h('button', { class: 'fix-chip', onclick: () => room.classList.add('show-side') }, '✎ ', t('voice.fixes', { n: pendingFixes.length })));
      pendingFixes = null;
    }
    if (pendingMusic) { const q = pendingMusic; pendingMusic = null; playMusic(q); return; }
    if (pendingDone) { pendingDone = false; showLessonDone(); setMode('idle', t('lessons.finished')); inCall = false; return; }
    setMode('idle');
    if (inCall && voiceOK && keysBox.hidden) startListening({ auto: true });
  }

  async function showLessonDone() {
    let nextLesson = null;
    try {
      const { lessons } = await get('/lessons');
      const i = lessons.findIndex((l) => l.code === session.lesson.code);
      nextLesson = lessons.slice(i + 1).find((l) => !l.done) || null;
    } catch { /* the card still works without a next lesson */ }
    fixesBox.replaceChildren(h('div', { class: 'lesson-done' },
      h('span', { class: 'ld-icon' }, icon('check')),
      h('div', null, h('b', null, t('lessons.finished')), h('small', null, L(session.lesson.title))),
      h('div', { class: 'ld-actions' },
        nextLesson ? h('button', { class: 'btn btn-sun btn-sm', onclick: (e) => startLesson(nextLesson.code, e.currentTarget) }, t('lessons.nextone', { title: L(nextLesson.title) })) : null,
        h('a', { class: 'btn btn-ghost btn-sm', href: '/lessons', 'data-link': '' }, t('lessons.all')))));
  }

  let lastLine = null; let pendingMusic = null; let turnNo = 0;
  function say(text, emotion = 'neutral', help = '', parts = null) {
    const my = ++turnNo; // a new line replaces the one still being spoken; the old one's end is ignored
    if (speech) { const old = speech; speech = null; old.cancel(); }
    stopSpeaking();
    lastLine = { content: text, help, parts };
    if (parts && parts.length) { sayParts(parts, emotion, my); return; }
    helpBox.textContent = help || ''; helpBox.hidden = !help;
    const mark = showAiLine(text, { animate: canSpeak() });
    const spoken = text.split(/\s+/).filter(Boolean);
    const msPerChar = Math.round(68 / ({ A1: 0.82, A2: 0.88, B1: 0.94 }[level] || 1));
    setEmotion(emotion);
    if (!canSpeak() && !persona.voiceId) { aiCaption.replaceChildren(tappableText(text, lang)); setMode('idle'); setEmotion(emotion, 4000); return; }
    setMode('speaking');
    speech = speak(text, {
      lang, gender: persona.gender, level, voiceKey: persona.name, emotion, cloneVoiceId: persona.voiceId,
      onWord: (i) => { mark(i); face?.word?.(spoken[i], msPerChar); },
      onEnd: () => {
        if (my !== turnNo) return;
        mark(9999);
        aiCaption.replaceChildren(tappableText(text, lang)); // words become tappable for translation
        speech = null;
        if (!alive) return;
        afterSpeech(emotion);
      },
    });
  }

  async function startCallMic() {
    if (!callMic) {
      callMic = new CallMic({
        onLevel: (lv) => { if (mode === 'listening') { sphere.style.setProperty('--level', lv * 0.6); micBtn.style.setProperty('--level', lv); } },
        onSpeechStart: () => { if (mode === 'listening') status.textContent = t('voice.hearing'); },
        onUtterance: (wav, secs) => transcribeAndSend(wav, secs),
      });
      try { await callMic.open(); } catch { callMic = null; inCall = false; setMode('idle', t('voice.nomic')); return; }
    }
    if (!alive || !inCall) return;
    callMic.silenceMs = level === 'A0' || session.lesson ? 2000 : ['A1', 'A2'].includes(level) ? 1500 : 1050;
    setMode('listening');
    callMic.resume();
  }

  async function transcribeAndSend(wav, secs) {
    sphere.style.setProperty('--level', 0); micBtn.style.setProperty('--level', 0);
    setMode('thinking', t('voice.understanding'));
    let text = '';
    try {
      const mixed = level === 'A0' || session.lesson || micLang !== lang;
      const q = new URLSearchParams({ lang, mixed: mixed ? '1' : '0', context: (lastLine?.content || '').slice(0, 200) });
      const r = await fetch(`/api/stt?${q}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, credentials: 'same-origin', body: wav });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || 'stt'), { code: j.error });
      text = (j.text || '').trim();
    } catch (ex) {
      if (!alive) return;
      if (ex.code === 'daily_limit') { inCall = false; callMic?.close(); callMic = null; setMode('idle', errorText(ex)); return; }
      toast(t('voice.retry'), 'error');
    }
    if (!alive) return;
    if (!text) { mode = 'idle'; if (inCall) startCallMic(); else setMode('idle'); return; }
    send(text, 'voice', secs);
  }

  async function startListening({ auto = false } = {}) {
    if (mode === 'listening' || !voiceOK) return;
    speech?.cancel(); stopSpeaking();
    meCaption.textContent = '';
    if (serverStt) { inCall = true; startCallMic(); return; }
    needTap = false;
    setMode('listening');
    let finalText = ''; let seconds = 0;
    const handlers = {
      onInterim: (x) => { meCaption.textContent = finalText ? `${finalText} ${x}` : x; },
      onFinal: (x, s) => { finalText = finalText ? `${finalText} ${x}` : x; seconds += s; meCaption.textContent = finalText; },
      onError: (code) => {
        if (['not-allowed', 'service-not-allowed', 'not_granted'].includes(code)) { inCall = false; status.textContent = t('voice.nomic'); }
        else if (auto) needTap = true; // this browser view needs a tap to open the mic each turn
      },
      onEnd: () => {
        rec = null;
        meter?.stop(); meter = null;
        sphere.style.setProperty('--level', 0); micBtn.style.setProperty('--level', 0);
        if (!alive) return;
        if (finalText.trim()) { silentTurns = 0; send(finalText.trim(), 'voice', seconds); return; }
        if (mode !== 'listening') return;
        if (needTap) { setMode('idle', t('voice.tapturn')); return; }
        if (inCall && silentTurns < 2) { silentTurns++; mode = 'idle'; startListening({ auto: true }); return; }
        silentTurns = 0;
        setMode('idle', inCall ? t('voice.still') : t('voice.didnt'));
      },
    };
    handlers.silenceMs = level === 'A0' ? 2600 : ['A1', 'A2'].includes(level) ? 2000 : 1300;
    if (usesHostDictation()) { rec = listen(micLang, handlers); return; } // must start straight from the click
    try {
      meter = await micMeter((lv) => { sphere.style.setProperty('--level', lv * 0.6); micBtn.style.setProperty('--level', lv); });
    } catch {
      inCall = false;
      setMode('idle', t('voice.nomic'));
      return;
    }
    rec = listen(micLang, handlers);
  }

  async function send(text, msgMode = 'text', seconds = 0) {
    meCaption.textContent = msgMode === 'event' ? '' : text;
    fixesBox.replaceChildren();
    setMode('thinking');
    const pending = { role: 'user', content: text, mode: msgMode, corrections: [], at: Date.now() };
    addToTranscript(pending);
    const pendingEl = thread.lastElementChild;
    try {
      const res = await post(`/ai/sessions/${session.id}/messages`, { text, mode: msgMode, speakSeconds: seconds });
      if (!alive) return;
      pendingEl.remove();
      addToTranscript(res.user);
      addToTranscript(res.assistant);
      // show correction cards quietly once the partner has finished talking
      pendingFixes = persona.correctionTiming !== 'end' && res.user.corrections.length ? res.user.corrections.slice(0, 2) : null;
      if (res.levelChanged) {
        const up = LEVELS.indexOf(res.currentLevel) > LEVELS.indexOf(level);
        level = res.currentLevel;
        levelPill.textContent = level;
        levelPill.classList.toggle('up', up);
        toast(t(up ? 'chat.level.up' : 'chat.level.down', { level }));
      }
      if (res.lessonDone) pendingDone = true;
      if (res.action?.type === 'play_music') pendingMusic = res.action.query;
      say(res.assistant.content, res.emotion, res.assistant.help, res.assistant.parts);
    } catch (ex) {
      // keep what they said; offer a one-tap retry
      pendingEl.remove();
      toast(errorText(ex), 'error');
      setMode('idle', t('err.ai_unavailable'));
      fixesBox.replaceChildren(h('button', { class: 'btn btn-sun btn-sm', onclick: () => { fixesBox.replaceChildren(); send(text, msgMode, seconds); } }, t('voice.retry')));
    }
  }

  micBtn.onclick = () => {
    unlockAudio(); // the first tap lets the phone play the partner's voice for the rest of the call
    if (mode === 'listening') { if (serverStt) callMic?.finish(); else rec?.stop(); return; } // "I'm done" for this turn
    if (mode === 'music') { nowPlaying.querySelector('.np-stop')?.click(); return; } // stop the song and talk about it
    if (mode === 'speaking') speech?.cancel();          // interrupt the partner
    inCall = true;
    startListening();
  };
  hangBtn.onclick = () => {
    inCall = false; needTap = false;
    callMic?.close(); callMic = null;
    rec?.abort(); speech?.cancel(); stopSpeaking(); stopMusic();
    setMode('idle', t('voice.call.ended'));
  };
  keysBtn.onclick = () => {
    keysBox.hidden = !keysBox.hidden;
    keysBtn.setAttribute('aria-pressed', String(!keysBox.hidden));
    if (!keysBox.hidden) keysBox.querySelector('input').focus();
  };

  const keyInput = h('input', { placeholder: level === 'A0' || session.lesson ? t('chat.placeholder.mixed', { lang: langLabel(lang), native: langLabel(native) }) : t('chat.placeholder', { lang: langLabel(lang) }), 'aria-label': t('chat.placeholder', { lang: langLabel(lang) }), maxlength: 1000 });
  keysBox.append(h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const v = keyInput.value.trim();
      if (!v || mode === 'thinking') return;
      keyInput.value = '';
      rec?.abort();
      send(v, 'text');
    },
  }, keyInput, h('button', { class: 'btn btn-sun btn-round', 'aria-label': t('chat.send') }, icon('send'))));

  async function endSession() {
    alive = false; inCall = false;
    rec?.abort(); meter?.stop(); speech?.cancel(); stopSpeaking(); stopMusic(); callMic?.close(); callMic = null;
    endBtn.disabled = true;
    setMode('thinking', t('chat.ending'));
    try {
      const { report } = await post(`/ai/sessions/${session.id}/end`);
      page.replaceChildren(h('div', { class: 'page' }, reportView(report, session)));
    } catch (ex) {
      alive = true;
      toast(errorText(ex), 'error');
      endBtn.disabled = false; setMode('idle');
    }
  }
  endBtn.onclick = endSession;

  const room = h('section', { class: 'vroom' },
    h('div', { class: 'vstage' },
      h('header', { class: 'vstage-head' },
        personaAvatar(persona),
        h('div', { class: 'who' }, h('b', null, session.lesson ? L(session.lesson.title) : persona.name), h('small', null, langFlag(lang), ' ', session.lesson ? `${t('lessons.tutor', { name: persona.name })} · ${langLabel(lang)}` : `${langLabel(lang)} · ${persona.city} · ${L(state.config.temperaments.find((x) => x.code === persona.temperament)?.name)}`)),
        levelPill, sideBtn, endBtn),
      vcenter,
      h('div', null,
        keysBox,
        h('div', { class: 'vcontrols' }, keysBtn, voiceOK ? micBtn : null, hangBtn))),
    h('aside', { class: 'transcript' },
      h('header', null, h('h4', null, t('voice.transcript')), h('button', { class: 'btn btn-quiet btn-sm', onclick: () => room.classList.remove('show-side') }, '×')),
      thread));
  const showLang = voiceOK && !serverStt && native !== lang && (session.lesson || ['A0', 'A1', 'A2'].includes(level));
  vcenter.append(...[sphere, h('div', { class: 'vstatus-row' }, status, showLang ? langBtn : null),
    voiceOK ? null : h('p', { class: 'unsupported' }, t(window.__DEMO__ ? 'voice.preview' : 'voice.unsupported')),
    nowPlaying,
    h('div', { class: 'vtext' }, aiCaption, helpBox, meCaption, fixesBox)].filter(Boolean));
  sideBtn.onclick = () => room.classList.toggle('show-side');
  page.append(room);

  onLeave(() => { callMic?.close(); callMic = null; alive = false; inCall = false; clearTimeout(emoTimer); cancelAnimationFrame(pulseRaf); face?.destroy(); rec?.abort(); meter?.stop(); speech?.cancel(); stopSpeaking(); stopMusic(); });

  // Opening line: show and speak the partner's last message
  const lastAi = [...messages].reverse().find((m) => m.role === 'assistant');
  setMode('idle');
  if (lastAi) {
    aiCaption.replaceChildren();
    setTimeout(() => { if (alive) say(lastAi.content, 'happy', lastAi.help, lastAi.parts); }, 350);
  }
  return page;
}

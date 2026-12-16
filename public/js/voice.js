// Browser speech layer: recognition (speech → text), synthesis (text → speech),
// a microphone level meter and a pronunciation match score for "say it right" drills.

export const SPEECH_TAGS = {
  en: 'en-US', ru: 'ru-RU', zh: 'zh-CN', ko: 'ko-KR', de: 'de-DE', tr: 'tr-TR',
  ja: 'ja-JP', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', uz: 'uz-UZ',
};

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
// In the hosted preview, Claude's own dictation and voice replace the browser's (set by demo/mock.js).
const host = () => window.__claudeVoice || {};
export const usesHostDictation = () => !!host().dictation;
export const canListen = () => (window.__DEMO__ ? !!host().dictation : !!Recognition);
export const canSpeak = () => !!host().tts || 'speechSynthesis' in window;

let dictWired = false;
let dictCurrent = null;
function hostListen(cbs) {
  const d = host().dictation;
  if (!dictWired) {
    dictWired = true;
    d.onPartial(({ text }) => dictCurrent?.onInterim?.(text.trim()));
    d.onFinal(({ text }) => {
      if (!dictCurrent) return;
      const secs = (performance.now() - dictCurrent.t0) / 1000;
      dictCurrent.t0 = performance.now();
      dictCurrent.onFinal?.(text.trim(), Math.min(60, secs));
    });
    d.onState(({ state }) => { if (state === 'idle' && dictCurrent) { const c = dictCurrent; dictCurrent = null; c.onEnd?.(); } });
  }
  dictCurrent = { ...cbs, t0: performance.now() };
  d.start().catch((e) => { const c = dictCurrent; dictCurrent = null; c?.onError?.(e?.code || 'not-allowed'); c?.onEnd?.(); });
  return { stop() { d.stop().catch(() => {}); }, abort() { d.stop().catch(() => {}); } };
}

// One utterance (stops on a pause) or continuous captions.
// Callbacks: onInterim(text), onFinal(text, seconds), onEnd(), onError(code)
export function listen(lang, { continuous = false, silenceMs = 0, onInterim, onFinal, onEnd, onError } = {}) {
  if (host().dictation) return hostListen({ onInterim, onFinal, onEnd, onError });
  if (!Recognition) { onError?.('not_supported'); return { stop() {}, abort() {} }; }
  const rec = new Recognition();
  rec.lang = SPEECH_TAGS[lang] || lang;
  rec.interimResults = true;
  // silenceMs: one conversational turn that waits through thinking pauses and ends after real silence
  rec.continuous = continuous || silenceMs > 0;
  let silenceTimer = 0; let lastText = '';
  const armSilence = () => {
    if (!silenceMs) return;
    clearTimeout(silenceTimer);
    const extra = /\b(and|but|the|a|to|because|so|und|aber|и|но)\s*$/i.test(lastText) ? 700 : 0;
    silenceTimer = setTimeout(() => { stopped = true; try { rec.stop(); } catch { /* ignore */ } }, silenceMs + extra);
  };
  rec.maxAlternatives = 1;
  let speechStart = 0;
  let stopped = false;

  rec.onspeechstart = () => { speechStart = performance.now(); };
  rec.onresult = (e) => {
    lastText = e.results[e.results.length - 1][0].transcript;
    armSilence();
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        const seconds = speechStart ? (performance.now() - speechStart) / 1000 : r[0].transcript.split(/\s+/).length * 0.45;
        speechStart = performance.now();
        onFinal?.(r[0].transcript.trim(), Math.min(60, seconds), r[0].confidence);
      } else interim += r[0].transcript;
    }
    if (interim) onInterim?.(interim.trim());
  };
  rec.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') onError?.(e.error); };
  rec.onend = () => {
    clearTimeout(silenceTimer);
    // Chrome ends continuous sessions after silence; keep captions running until stopped.
    if ((continuous || silenceMs) && !stopped) { try { rec.start(); return; } catch { /* fall through */ } }
    onEnd?.();
  };
  try { rec.start(); } catch { onError?.('start_failed'); }
  if (silenceMs) silenceTimer = setTimeout(() => { stopped = true; try { rec.stop(); } catch { /* ignore */ } }, 8000);
  return {
    stop() { stopped = true; clearTimeout(silenceTimer); try { rec.stop(); } catch { /* ignore */ } },
    abort() { stopped = true; clearTimeout(silenceTimer); try { rec.abort(); } catch { /* ignore */ } },
  };
}

// ---------------------------------------------------------------- speaking (TTS)
let voicesCache = [];
function loadVoices() { voicesCache = canSpeak() ? speechSynthesis.getVoices() : []; return voicesCache; }
if (canSpeak()) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }

const FEMALE = /female|woman|zira|samantha|victoria|karen|moira|tessa|fiona|serena|susan|hazel|libby|sonia|aria|jenny|emma|amelie|anna|helena|katja|hedda|milena|irina|svetlana|alena|yuna|sora|kyoko|haruka|nanami|ting-?ting|xiaoxiao|mei-?jia|sin-?ji|yelda|filiz|zeynep|amira|salma|lucia|monica|paulina|elvira|denise|claire|julie|madina/i;
const MALE = /\bmale\b|\bman\b|david|mark|daniel|alex|fred|thomas|oliver|ryan|guy|george|james|conrad|stefan|markus|yuri|pavel|dmitry|ichiro|keita|kangkang|yunxi|injoon|tolga|ahmet|hamed|naayf|jorge|alvaro|pablo|henri|paul|jahongir/i;

export function pickVoice(lang, gender) {
  const tag = (SPEECH_TAGS[lang] || lang).toLowerCase();
  const list = (voicesCache.length ? voicesCache : loadVoices()).filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(tag.slice(0, 2)));
  if (!list.length) return null;
  const exact = list.filter((v) => v.lang.toLowerCase().replace('_', '-') === tag);
  const pool = exact.length ? exact : list;
  const want = gender === 'male' ? MALE : FEMALE;
  const avoid = gender === 'male' ? FEMALE : MALE;
  const natural = (v) => /natural|neural|online|premium|enhanced/i.test(v.name) || /google/i.test(v.name);
  return pool.find((v) => want.test(v.name) && !avoid.test(v.name) && natural(v))
    || pool.find((v) => want.test(v.name) && !avoid.test(v.name))
    || pool.find((v) => natural(v) && !avoid.test(v.name))
    || pool.find((v) => !avoid.test(v.name))
    || pool[0];
}

// Speak text. onWord(index) fires as each word starts (for karaoke captions where supported).
const hostVoice = (gender, key = '') => { const set = gender === 'male' ? ['rounded', 'buttery'] : ['airy', 'glassy']; let n = 0; for (const c of String(key)) n += c.charCodeAt(0); return set[n % 2]; };

// A cloned voice (server TTS, MP3). Falls back to the normal voice if the server can't speak it.
// Server voices: a cloned voice (/api/tts) or the natural, emotional voice (/api/tts/say).
let serverVoice = false;
export function configureVoice(cfg) { serverVoice = !!cfg?.tts && !window.__DEMO__; }
export const hasServerVoice = () => serverVoice;

// One shared audio element: unlocked by the tap that starts a call, so phones let it play later replies too.
const player = typeof Audio !== 'undefined' ? new Audio() : null;
let clonedAudio = null;
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
export function unlockAudio() { if (!player) return; try { player.src = SILENCE; player.play().catch(() => {}); } catch { /* fine */ } }
function speakCloned(text, opts) {
  const { lang, cloneVoiceId, onStart, onWord, onEnd } = opts;
  const url = cloneVoiceId ? '/api/tts' : '/api/tts/say';
  const payload = cloneVoiceId ? { text, voiceId: cloneVoiceId, lang }
    : { text, lang, gender: opts.gender, emotion: opts.emotion, voiceKey: opts.voiceKey, slow: ['A0', 'A1'].includes(opts.level) };
  let done = false; let timer = 0; let cancelled = false; let fallback = null;
  const finish = () => { if (!done) { done = true; clearInterval(timer); onWord?.(9999); onEnd?.(); } };
  const total = text.split(/\s+/).length;
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload) })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
    .then((blob) => {
      if (cancelled) return;
      const a = player || new Audio();
      clonedAudio = a;
      a.onloadedmetadata = () => { let i = 0; const step = Math.max(150, (a.duration * 1000) / total); timer = setInterval(() => { onWord?.(i++); if (i > total) clearInterval(timer); }, step); };
      a.onplay = () => onStart?.();
      a.onended = finish; a.onerror = finish;
      a.src = URL.createObjectURL(blob);
      a.play().catch(() => { if (!cancelled && !done) { done = true; clearInterval(timer); fallback = speak(text, { ...opts, cloneVoiceId: null, noServer: true }); } });
    })
    .catch(() => { if (!cancelled) { done = true; fallback = speak(text, { ...opts, cloneVoiceId: null, noServer: true }); } });
  return { cancel() { cancelled = true; clonedAudio?.pause(); fallback?.cancel(); finish(); } };
}

export function speak(text, { lang, gender, level, emotion = 'neutral', onStart, onWord, onEnd, cloneVoiceId = null, noServer = false } = {}) {
  if ((cloneVoiceId || (serverVoice && !noServer)) && text) return speakCloned(text, arguments[1]);
  // delivery follows the feeling: slower and lower when sad, quicker and brighter when excited
  const feel = { sad: [0.86, 0.92], crying: [0.82, 0.9], happy: [1.04, 1.06], excited: [1.1, 1.1], laughing: [1.06, 1.08], surprised: [1.05, 1.12], angry: [1.08, 0.96], annoyed: [1.02, 0.97], thinking: [0.94, 1] }[emotion] || [1, 1];
  if (!text) { onEnd?.(); return { cancel() {} }; }
  const tts = host().tts;
  if (tts) {
    // Claude voice: no word events, so captions advance at a natural speaking pace.
    let done = false; let timer = 0; let i = 0;
    const total = text.split(/\s+/).length;
    const finish = () => { if (!done) { done = true; clearInterval(timer); onWord?.(total); onEnd?.(); } };
    onStart?.();
    timer = setInterval(() => { onWord?.(i++); if (i > total) clearInterval(timer); }, level === 'A0' ? 520 : level === 'A1' || level === 'A2' ? 430 : 360);
    tts.speak(text, { voice: hostVoice(gender, arguments[1]?.voiceKey), language: lang, rate: Math.max(0.7, Math.min(1.5, (level === 'A0' ? 0.75 : level === 'A1' ? 0.85 : level === 'A2' ? 0.92 : 1) * feel[0])) }).then(finish, finish);
    return { cancel() { try { tts.stop(); } catch { /* ignore */ } finish(); } };
  }
  if (!('speechSynthesis' in window)) { onEnd?.(); return { cancel() {} }; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = SPEECH_TAGS[lang] || lang;
  const v = pickVoice(lang, gender);
  if (v) u.voice = v;
  u.rate = (level === 'A0' ? 0.72 : level === 'A1' ? 0.82 : level === 'A2' ? 0.9 : level === 'B1' ? 0.97 : 1) * feel[0];
  u.pitch = feel[1];
  // map character offsets to word indexes
  const starts = [];
  text.replace(/\S+/g, (m, i) => { starts.push(i); return m; });
  u.onstart = () => onStart?.();
  u.onboundary = (e) => {
    if (e.name && e.name !== 'word') return;
    let idx = 0;
    while (idx + 1 < starts.length && starts[idx + 1] <= e.charIndex) idx++;
    onWord?.(idx);
  };
  let done = false;
  const finish = () => { if (!done) { done = true; onEnd?.(); } };
  u.onend = finish;
  u.onerror = finish;
  speechSynthesis.speak(u);
  // Safety net: some browsers never fire onend
  const guard = setTimeout(finish, 2500 + text.length * 120);
  return { cancel() { clearTimeout(guard); speechSynthesis.cancel(); finish(); } };
}

// Can we read text in this language aloud? (native-language explanations need a voice for that language)
export function canSpeakLang(lang) {
  if (host().tts) return true;
  if (!canSpeak()) return false;
  return !!pickVoice(lang, 'female');
}

export function stopSpeaking() { try { clonedAudio?.pause(); } catch { /* ignore */ } try { host().tts?.stop(); } catch { /* ignore */ } if ('speechSynthesis' in window) speechSynthesis.cancel(); }

// ---------------------------------------------------------------- mic level meter
export async function micMeter(onLevel, stream) {
  const own = !stream;
  const s = stream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(s);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  let raf = 0;
  const tick = () => {
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
    onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    raf = requestAnimationFrame(tick);
  };
  tick();
  return { stream: s, stop() { cancelAnimationFrame(raf); ctx.close(); if (own) s.getTracks().forEach((t) => t.stop()); } };
}

// ---------------------------------------------------------------- pronunciation match
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);

// 0..100, word-level edit distance (character-level for CJK where words are not spaced)
export function matchScore(expected, said) {
  let a = norm(expected);
  let b = norm(said);
  if (a.length <= 1 && [...expected].length > 3) { a = [...expected.replace(/\s/g, '')]; b = [...said.replace(/\s/g, '')]; }
  if (!a.length) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return Math.max(0, Math.round(100 * (1 - d[a.length][b.length] / Math.max(a.length, b.length))));
}


// ---------------------------------------------------------------- live call microphone
// The microphone opens once per call (one tap, one permission) and stays open, like a phone call.
// A simple voice-activity detector cuts the stream into utterances; each one is handed over as a
// 16 kHz WAV for server transcription. While the partner talks, the mic is paused (no echo).
export class CallMic {
  constructor({ onSpeechStart, onUtterance, onLevel, silenceMs = 1200 } = {}) {
    Object.assign(this, { onSpeechStart, onUtterance, onLevel, silenceMs });
    this.paused = true; this.speaking = false; this.chunks = []; this.pre = []; this.noise = 0.008; this.above = 0; this.quietMs = 0; this.spokenMs = 0;
  }

  async open() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.rate = this.ctx.sampleRate;
    const src = this.ctx.createMediaStreamSource(this.stream);
    const size = 2048;
    this.frameMs = (size / this.rate) * 1000;
    this.proc = this.ctx.createScriptProcessor(size, 1, 1);
    this.proc.onaudioprocess = (e) => this.frame(e.inputBuffer.getChannelData(0));
    const mute = this.ctx.createGain(); mute.gain.value = 0; // processing needs a path to the output; keep it silent
    src.connect(this.proc); this.proc.connect(mute); mute.connect(this.ctx.destination);
  }

  frame(data) {
    let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    this.onLevel?.(this.paused ? 0 : Math.min(1, rms * 9));
    if (this.paused) { this.noise = this.noise * 0.97 + Math.min(rms, 0.05) * 0.03; return; }
    const threshold = Math.max(0.012, this.noise * 3.2);
    const copy = new Float32Array(data);
    if (!this.speaking) {
      this.pre.push(copy); if (this.pre.length > Math.ceil(400 / this.frameMs)) this.pre.shift(); // 0.4 s before the first word
      if (rms > threshold) { this.above++; } else { this.above = 0; this.noise = this.noise * 0.95 + rms * 0.05; }
      if (this.above >= 2) { // ~80 ms of voice: an utterance starts
        this.speaking = true; this.chunks = [...this.pre]; this.pre = []; this.quietMs = 0; this.spokenMs = 0;
        this.onSpeechStart?.();
      }
      return;
    }
    this.chunks.push(copy);
    this.spokenMs += this.frameMs;
    this.quietMs = rms > threshold * 0.8 ? 0 : this.quietMs + this.frameMs;
    if (this.quietMs >= this.silenceMs || this.spokenMs > 30000) this.finish();
  }

  // end the current utterance now (the learner tapped "done")
  finish() {
    if (!this.speaking) return;
    this.speaking = false; this.above = 0;
    const chunks = this.chunks; this.chunks = [];
    const voicedMs = this.spokenMs - this.quietMs;
    if (voicedMs < 250) return; // a cough or a click
    this.paused = true;
    this.onUtterance?.(encodeWav(chunks, this.rate, 16000), Math.round(voicedMs / 100) / 10);
  }

  resume() { this.paused = false; this.speaking = false; this.pre = []; this.above = 0; }
  pause() { this.paused = true; this.speaking = false; this.chunks = []; }
  close() {
    this.pause();
    try { this.proc?.disconnect(); } catch { /* already closed */ }
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.ctx?.close?.();
  }
}

function encodeWav(chunks, from, to) {
  const len = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(len); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = from / to; const n = Math.floor(len / ratio);
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, to, true);
  view.setUint32(28, to * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); w(36, 'data'); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { // average the samples that fall into each output sample (cheap low-pass)
    const a = Math.floor(i * ratio); const b = Math.min(len, Math.floor((i + 1) * ratio));
    let sum = 0; for (let j = a; j < b; j++) sum += all[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    view.setInt16(44 + i * 2, v * 0x7fff, true);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

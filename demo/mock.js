// In-browser stand-in for the Parlaroom server, used only by the standalone preview build.
// It answers /api/* fetches and fakes the socket so every page can be clicked through
// without a backend. Group rooms are populated by scripted learners who "talk".
import catalog from '../server/catalog.js';
import ai from '../server/ai.js';
import exam from '../server/exam.js';
import planLib from '../server/plan.js';

window.__DEMO__ = true;

// Claude capabilities of the hosted page: real AI replies (sample), speech to text (dictation), voice (tts).
// Each resolves to null where it isn't offered; the preview then falls back to scripted replies and typing.
let sampleFn = null;
if (window.claude?.use) {
  window.claude.use('sample').then((s) => { sampleFn = s; }).catch(() => {});
  window.claude.use('dictation').then((d) => { if (d) window.__claudeVoice = { ...(window.__claudeVoice || {}), dictation: d }; }).catch(() => {});
  window.claude.use('tts').then((t) => { if (t) window.__claudeVoice = { ...(window.__claudeVoice || {}), tts: t }; }).catch(() => {});
}

async function askClaude(system, history) {
  if (!sampleFn) return null;
  const msgs = history.map((m) => ({ role: m.role, content: m.content }));
  if (!msgs.length || msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: '(The learner has just opened the chat. Start the conversation.)' });
  msgs[0] = { role: 'user', content: `${system}\n\n---\nConversation starts now. Learner says:\n${msgs[0].content}` };
  try {
    const res = await sampleFn(msgs, { cache: false, modelTier: 'default' });
    return res.text;
  } catch (e) {
    console.warn('[preview ai]', e?.code || e);
    return null;
  }
}

async function chatTurn({ persona, user, level, history, voice, lesson = null }) {
  const hist = history.length ? history.slice(-30) : [{ role: 'user', content: lesson ? '(The learner has opened the lesson. Start it.)' : '(The learner has just opened the chat. Start the conversation.)' }];
  const raw = await askClaude(ai.buildSystemPrompt({ persona, user, level, voice, lesson }), hist);
  if (raw) {
    try { return ai.sanitizeTurn(ai.parseJson(raw), { voice }); } catch { return { reply: ai.extractReply(raw), corrections: [], levelSignal: 'same' }; }
  }
  return ai.chatTurn({ persona, user, level, history, voice, lesson });
}

const now = () => Date.now();
const today = () => new Date().toISOString().slice(0, 10);
const J = (v) => JSON.stringify(v);
const words = (s) => (String(s).trim().match(/[\p{L}\p{N}']+/gu) || []).length || Math.ceil([...String(s)].length / 2);

// ---------------------------------------------------------------- data
let seq = 100;
const id = () => ++seq;
const db = { users: [], sessions: null, personas: [], aiSessions: [], aiMessages: [], rooms: [], members: [], messages: [], words: [], friends: [], blocks: [], reports: [], activity: [], mistakes: [] };

const BOTS = [
  { id: 1, name: 'Lena', country: 'Germany', native_lang: 'de', learning_lang: 'en', level: 'B1', bio: 'Designer from Hamburg. I want to work in London one day.', interests: ['travel', 'photo', 'music'] },
  { id: 2, name: 'Kenji', country: 'Japan', native_lang: 'ja', learning_lang: 'en', level: 'B2', bio: 'Software engineer, big fan of football and ramen.', interests: ['tech', 'football', 'food'] },
  { id: 3, name: 'Sofía', country: 'Spain', native_lang: 'es', learning_lang: 'en', level: 'B1', bio: 'Medical student. I talk too fast, sorry!', interests: ['science', 'movies', 'travel'] },
  { id: 4, name: 'Aziz', country: 'Uzbekistan', native_lang: 'uz', learning_lang: 'en', level: 'A2', bio: 'Preparing for IELTS. Let\'s practise together.', interests: ['football', 'business'] },
  { id: 5, name: 'Omar', country: 'Egypt', native_lang: 'ar', learning_lang: 'en', level: 'A2', bio: 'I love movies and old cars.', interests: ['cars', 'movies'] },
  { id: 6, name: 'Mei', country: 'China', native_lang: 'zh', learning_lang: 'en', level: 'B1', bio: 'Marketing in Shanghai. Coffee addict.', interests: ['business', 'food', 'fashion'] },
  { id: 7, name: 'Lucas', country: 'Brazil', native_lang: 'es', learning_lang: 'en', level: 'B2', bio: 'Guitarist and gamer.', interests: ['music', 'games'] },
  { id: 8, name: 'Anna', country: 'Russia', native_lang: 'ru', learning_lang: 'de', level: 'A2', bio: 'Learning German for university.', interests: ['books', 'travel'] },
  { id: 9, name: 'Jamshid', country: 'Uzbekistan', native_lang: 'uz', learning_lang: 'ko', level: 'A2', bio: 'K-drama made me learn Korean.', interests: ['movies', 'music'] },
].map((b) => ({ ...b, email: `${b.name.toLowerCase()}@demo`, pass: '', ui_lang: 'en', interests: J(b.interests), onboarded: 1, is_admin: 0, banned: 0, created_at: now() - 86400e3 * 20, bot: true }));
db.users.push(...BOTS);

function seedRoom(r, memberIds, lines = []) {
  const room = { id: id(), kind: 'group', lang: r.lang, level: r.level, topic: r.topic, title: r.title, max_members: 5, created_at: now() - 3600e3, closed: 0 };
  db.rooms.push(room);
  memberIds.forEach((u) => db.members.push({ room_id: room.id, user_id: u, joined_at: now() - 1800e3, left_at: null }));
  memberIds.forEach((u) => db.messages.push({ id: id(), room_id: room.id, user_id: u, kind: 'intro', content: J(publicCard(user(u))), created_at: now() - 1700e3 }));
  lines.forEach(([u, text], i) => db.messages.push({ id: id(), room_id: room.id, user_id: u, kind: 'voice', content: text, created_at: now() - 900e3 + i * 40e3 }));
  return room;
}

const user = (uid) => db.users.find((u) => u.id === uid);
const me = () => (db.sessions ? user(db.sessions) : null);

function publicCard(u) {
  return { id: u.id, name: u.name, country: u.country, bio: u.bio, learningLang: u.learning_lang, level: u.level, interests: JSON.parse(u.interests || '[]'), nativeLang: u.native_lang };
}
function selfUser(u) {
  return { ...publicCard(u), email: u.email, uiLang: u.ui_lang, nativeLang: u.native_lang, onboarded: !!u.onboarded, isAdmin: !!u.is_admin };
}

const SCRIPTS = {
  travel: [[1, 'Last summer I went to Lisbon. The food was amazing.'], [2, 'I have never been to Portugal. Is it expensive?'], [3, 'Not really, cheaper than Madrid I think.'],
    [1, 'Where would you like to travel next year?'], [2, 'Maybe Iceland. I want to see the northern lights.'], [3, 'Oh, that is on my list too!']],
  sport: [[4, 'Did you watch the match yesterday?'], [5, 'Yes! The second goal was incredible.'], [4, 'I think our team can win the league this year.'], [5, 'I hope so. Who is your favourite player?']],
  movies: [[6, 'I watched a Korean series this weekend.'], [7, 'Which one? I need something new to watch.'], [5, 'I prefer old movies, honestly.'], [6, 'You should try it, the story is really good.']],
  de: [[8, 'Ich lerne Deutsch seit einem Jahr.'], [1, 'Super! Dein Deutsch ist schon sehr gut.'], [8, 'Danke! Aber die Artikel sind schwer.']],
  ko: [[9, '안녕하세요! 저는 우즈베키스탄에서 왔어요.'], [9, '요즘 한국 드라마를 많이 봐요.']],
};
seedRoom({ lang: 'en', level: 'B1', topic: 'travel', title: 'Travel stories' }, [1, 2, 3], SCRIPTS.travel.slice(0, 2));
seedRoom({ lang: 'en', level: 'A2', topic: 'sport', title: 'Football talk' }, [4, 5], SCRIPTS.sport.slice(0, 1));
seedRoom({ lang: 'en', level: 'B1', topic: 'movies', title: 'Movies and series' }, [6, 7, 5, 2, 3], SCRIPTS.movies.slice(0, 2));
seedRoom({ lang: 'en', level: 'B2', topic: 'work', title: 'Job interview practice' }, [], []);
seedRoom({ lang: 'de', level: 'A2', topic: 'daily', title: 'Alltag auf Deutsch' }, [8, 1], SCRIPTS.de.slice(0, 1));
seedRoom({ lang: 'ko', level: 'A2', topic: 'intro', title: '한국어로 이야기해요' }, [9], SCRIPTS.ko.slice(0, 1));

function logActivity(uid, lang, { seconds = 0, messages = 0, text = '', speakSeconds = 0, spokenText = '' }, day = today()) {
  let a = db.activity.find((x) => x.user_id === uid && x.day === day && x.lang === lang);
  if (!a) { a = { user_id: uid, day, lang, seconds: 0, messages: 0, words: 0, speak_seconds: 0, spoken_words: 0 }; db.activity.push(a); }
  a.seconds += seconds; a.messages += messages; a.words += text ? words(text) : 0;
  a.speak_seconds += Math.round(speakSeconds); a.spoken_words += spokenText ? words(spokenText) : 0;
}
// bots have a history so the leaderboard looks alive
for (const b of BOTS) for (let d = 0; d < 7; d++) {
  const day = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
  logActivity(b.id, b.learning_lang, { seconds: 600, messages: 20, text: 'x '.repeat(40), speakSeconds: 200 + ((b.id * 37 + d * 53) % 600), spokenText: 'w '.repeat(200 + ((b.id * 11 + d * 7) % 300)) }, day);
}

// a fresh demo account gets a realistic month of practice
// Make sure every practice language has people and rooms in the preview.
const COUNTRY = { en: ['United Kingdom', 'USA'], ru: ['Russia', 'Russia'], zh: ['China', 'China'], ko: ['South Korea', 'South Korea'], de: ['Germany', 'Germany'], tr: ['Türkiye', 'Türkiye'], ja: ['Japan', 'Japan'], ar: ['UAE', 'Egypt'], fr: ['France', 'France'], es: ['Spain', 'Mexico'], uz: ['Uzbekistan', 'Uzbekistan'] };
const LEARNERS = [['Sara', 'Brazil', 'es'], ['Tom', 'Canada', 'en'], ['Nodir', 'Uzbekistan', 'uz'], ['Ana', 'Portugal', 'es'], ['Ivan', 'Bulgaria', 'ru']];
function ensureLang(lang) {
  if (db.rooms.some((r) => r.kind === 'group' && r.lang === lang && activeMembers(r.id).length)) return;
  const made = LEARNERS.slice(0, 3).map(([name, country, nat], i) => {
    const b = { id: id(), name, country, native_lang: nat, learning_lang: lang, level: ['A2', 'B1', 'B2'][i], bio: '', interests: J(['travel', 'music']), email: `${name.toLowerCase()}.${lang}@demo`, pass: '', ui_lang: 'en', onboarded: 1, is_admin: 0, banned: 0, created_at: now(), bot: true };
    db.users.push(b);
    return b;
  });
  const lines = (ai.DEMO_LINES[lang] || ai.DEMO_LINES.en).lines;
  seedRoom({ lang, level: 'A2', topic: 'intro', title: null }, [made[0].id, made[1].id], lines.slice(0, 1).map((x) => [made[0].id, x]));
  seedRoom({ lang, level: 'B1', topic: 'travel', title: null }, [made[2].id], []);
  SCRIPTS[`lang_${lang}`] = lines.map((x, i) => [made[i % 2].id, x]);
}

function seedHistory(u) {
  const lang = u.learning_lang;
  ensureLang(lang);
  for (let d = 29; d >= 1; d--) {
    if ((d * 7) % 5 === 0) continue;
    const day = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
    const speak = 180 + ((d * 97) % 900);
    logActivity(u.id, lang, { seconds: speak + 120, messages: 8 + (d % 9), text: 'w '.repeat(30), speakSeconds: speak, spokenText: 'w '.repeat(Math.round(speak * (1.3 + (29 - d) / 60))) }, day);
  }
  if (lang !== 'en') return; // sample corrections and words below are English
  const types = ['grammar', 'grammar', 'tense', 'tense', 'tense', 'article', 'word_order', 'preposition', 'vocabulary', 'grammar'];
  const samples = [['I am agree', 'I agree'], ['he go to work', 'he goes to work'], ['I have seen him yesterday', 'I saw him yesterday'], ['in the weekend', 'at the weekend'], ['how old you are', 'how old are you'], ['I am living here since 2020', 'I have lived here since 2020']];
  types.forEach((tp, i) => db.mistakes.push({ id: id(), user_id: u.id, lang, type: tp, wrong: samples[i % samples.length][0], right_text: samples[i % samples.length][1], created_at: now() - (i + 1) * 86400e3 }));
  [['journey', 'sayohat'], ['to be honest', 'rostini aytsam'], ['although', 'garchi'], ['to look forward to', 'intiqlik bilan kutmoq']].forEach(([w, tr]) => db.words.push({ id: id(), user_id: u.id, lang, word: w, translation: tr, created_at: now() }));
  [62, 68, 71, 74, 79].forEach((score, i) => {
    const p = db.personas[0];
    if (!p) return;
    db.aiSessions.push({ id: id(), user_id: u.id, persona_id: p.id, lang, level: u.level, current_level: u.level, started_at: now() - (6 - i) * 86400e3, ended_at: now() - (6 - i) * 86400e3 + 600e3, report: J({ score, summary: '', strengths: [], focus: [], newWords: [], mistakes: [], messages: 12, minutes: 9 }) });
  });
}

// ---------------------------------------------------------------- HTTP
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });
class HttpError extends Error { constructor(code, status = 400) { super(code); this.status = status; } }
const need = () => { const u = me(); if (!u) throw new HttpError('auth_required', 401); return u; };

route('GET', '/config', () => ({
  brand: 'Parlaroom', demo: true, voiceClone: false, push: false, dailyAiLimit: 150, groupMax: 5, personaPhotos: Object.keys(window.__FACE_URIS__ || {}), faces: catalog.FACES, defaultFaces: catalog.DEFAULT_FACES, iceServers: [],
  languages: catalog.LANGUAGES, uiLangs: catalog.UI_LANGS, levels: catalog.LEVELS, interests: catalog.INTERESTS, topics: catalog.TOPICS,
  roleplays: catalog.ROLEPLAYS, temperaments: catalog.TEMPERAMENTS, corrections: catalog.CORRECTION_TIMINGS, styles: catalog.CHAT_STYLES, presets: catalog.PERSONA_PRESETS,
}));
route('GET', '/me', () => ({ user: me() ? selfUser(me()) : null }));
route('POST', '/auth/register', (b) => {
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError('invalid_email');
  if (String(b.password || '').length < 8) throw new HttpError('weak_password');
  if (String(b.name || '').trim().length < 2) throw new HttpError('invalid_name');
  if (db.users.some((u) => u.email === email)) throw new HttpError('email_taken', 409);
  const u = { id: id(), email, pass: b.password, name: b.name.trim(), country: '', bio: '', ui_lang: b.uiLang || 'en', native_lang: b.uiLang || 'en', learning_lang: null, level: null, interests: '[]', onboarded: 0, is_admin: 1, banned: 0, created_at: now() };
  db.users.push(u); db.sessions = u.id;
  return { user: selfUser(u) };
});
route('POST', '/auth/login', (b) => {
  const u = db.users.find((x) => x.email === String(b.email || '').toLowerCase() && !x.bot);
  if (!u || u.pass !== b.password) throw new HttpError('wrong_credentials', 401);
  db.sessions = u.id; return { user: selfUser(u) };
});
route('POST', '/auth/logout', () => { db.sessions = null; return { ok: true }; });
route('PUT', '/me', (b) => {
  const u = need();
  const first = !u.onboarded;
  if (b.name !== undefined) u.name = String(b.name).slice(0, 40);
  if (b.country !== undefined) u.country = String(b.country).slice(0, 60);
  if (b.bio !== undefined) u.bio = String(b.bio).slice(0, 280);
  if (catalog.UI_LANGS.includes(b.uiLang)) u.ui_lang = b.uiLang;
  if (b.nativeLang) u.native_lang = b.nativeLang;
  if (catalog.isLearnable(b.learningLang)) u.learning_lang = b.learningLang;
  if (catalog.LEVEL_CODES.includes(b.level)) u.level = b.level;
  if (Array.isArray(b.interests)) u.interests = J(b.interests.slice(0, 8));
  u.onboarded = u.learning_lang && u.level ? 1 : 0;
  if (first && u.onboarded) {
    const preset = catalog.PERSONA_PRESETS[u.learning_lang][0];
    db.personas.push({ id: id(), user_id: u.id, lang: u.learning_lang, preset_id: preset.id, name: preset.name, gender: preset.gender, age: preset.age, city: preset.city, interests: u.interests, style: 'acquaint', topic: null, temperament: 'normal', correction_timing: 'instant', created_at: now() });
    seedHistory(u);
  }
  return { user: selfUser(u) };
});

const personaOut = (p) => ({ id: p.id, lang: p.lang, presetId: p.preset_id, face: p.face || catalog.DEFAULT_FACES[p.preset_id], name: p.name, gender: p.gender, age: p.age, city: p.city, interests: JSON.parse(p.interests || '[]'), style: p.style, topic: p.topic, temperament: p.temperament, correctionTiming: p.correction_timing, voiceId: p.voice_id || null });
function readPersona(b, u) {
  const lang = catalog.isLearnable(b.lang) ? b.lang : u.learning_lang;
  const presets = catalog.PERSONA_PRESETS[lang];
  const gender = b.gender === 'male' ? 'male' : 'female';
  const preset = presets.find((p) => p.gender === gender) || presets[0];
  return { lang, preset_id: preset.id, face: catalog.FACES.some((f) => f.id === b.face && f.gender === gender) ? b.face : null, name: String(b.name || preset.name).slice(0, 30), gender, age: Math.max(18, Math.min(70, +b.age || preset.age)), city: String(b.city || preset.city).slice(0, 40), interests: J(b.interests || []), style: b.style || 'acquaint', topic: b.style === 'acquaint' ? null : b.topic, temperament: b.temperament || 'normal', correction_timing: b.correctionTiming || 'instant' };
}
route('GET', '/personas', () => { const u = need(); return { personas: db.personas.filter((p) => p.user_id === u.id).reverse().map(personaOut) }; });
route('POST', '/personas', (b) => { const u = need(); const p = { id: id(), user_id: u.id, created_at: now(), ...readPersona(b, u) }; db.personas.push(p); return { persona: personaOut(p) }; });
route('PUT', '/personas/:id', (b, { id: pid }) => { const u = need(); const p = db.personas.find((x) => x.id === +pid && x.user_id === u.id); if (!p) throw new HttpError('not_found', 404); Object.assign(p, readPersona({ ...personaOut(p), ...b }, u)); return { persona: personaOut(p) }; });
route('DELETE', '/personas/:id', (_b, { id: pid }) => { db.personas = db.personas.filter((p) => p.id !== +pid); return { ok: true }; });

const msgOut = (m) => ({ id: m.id, role: m.role, content: m.content, help: m.help || '', parts: m.parts || null, mode: m.mode, corrections: JSON.parse(m.corrections || '[]'), at: m.created_at });
const lessonOut = (code) => { const l = catalog.LESSONS.find((x) => x.code === code); return l ? { code: l.code, level: l.level, title: l.title } : null; };
const lessonFor = (code) => { const l = catalog.LESSONS.find((x) => x.code === code); return l ? { title: l.title.en, goal: l.goal } : null; };
const sessOut = (s, p) => ({ id: s.id, lang: s.lang, level: s.level, currentLevel: s.current_level, lesson: s.lesson ? lessonOut(s.lesson) : null, startedAt: s.started_at, endedAt: s.ended_at, report: s.report ? JSON.parse(s.report) : null, persona: p ? personaOut(p) : undefined });
const sessionPersona = (s) => db.personas.find((p) => p.id === s.persona_id);

route('GET', '/ai/sessions', () => {
  const u = need();
  return { sessions: db.aiSessions.filter((s) => s.user_id === u.id).reverse().slice(0, 20).map((s) => { const p = sessionPersona(s); return { ...sessOut(s), personaName: p?.name, personaPreset: p?.preset_id, personaFace: p?.face || catalog.DEFAULT_FACES[p?.preset_id], personaGender: p?.gender, userMessages: 0 }; }) };
});
db.lessonProgress = db.lessonProgress || [];
route('GET', '/lessons', (_b, _p, q) => {
  const u = need();
  const lang = (q && q.get && q.get('lang')) || u.learning_lang;
  const done = new Set(db.lessonProgress.filter((x) => x.user_id === u.id && x.lang === lang).map((x) => x.code));
  return { lang, lessons: catalog.LESSONS.map((l) => ({ code: l.code, level: l.level, title: l.title, done: done.has(l.code) })) };
});
route('POST', '/ai/sessions', async (b) => {
  const u = need();
  const lessonCode = catalog.LESSONS.some((l) => l.code === b.lessonCode) ? b.lessonCode : null;
  let persona = db.personas.find((p) => p.id === +b.personaId && p.user_id === u.id);
  if (!persona && lessonCode) {
    persona = [...db.personas].reverse().find((p) => p.user_id === u.id && p.lang === u.learning_lang);
    if (!persona) { persona = { id: id(), user_id: u.id, created_at: now(), ...readPersona({ lang: u.learning_lang, gender: 'female' }, u), temperament: 'soft' }; db.personas.push(persona); }
  }
  if (!persona) throw new HttpError('persona_not_found', 404);
  const level = u.learning_lang === persona.lang ? u.level : 'A2';
  const s = { id: id(), user_id: u.id, persona_id: persona.id, lang: persona.lang, level, current_level: level, lesson: lessonCode, started_at: now(), ended_at: null, report: null };
  db.aiSessions.push(s);
  const turn = await chatTurn({ persona, user: u, level, history: [], voice: true, lesson: lessonFor(lessonCode) });
  db.aiMessages.push({ id: id(), session_id: s.id, role: 'assistant', content: turn.reply, help: turn.help, parts: turn.parts, mode: 'voice', corrections: '[]', created_at: now() });
  return { session: sessOut(s, persona), messages: db.aiMessages.filter((m) => m.session_id === s.id).map(msgOut) };
});
route('GET', '/ai/sessions/:id', (_b, { id: sid }) => {
  const u = need();
  const s = db.aiSessions.find((x) => x.id === +sid && x.user_id === u.id);
  if (!s) throw new HttpError('not_found', 404);
  return { session: sessOut(s, sessionPersona(s)), messages: db.aiMessages.filter((m) => m.session_id === s.id).map(msgOut) };
});
const levelSig = new Map();
route('POST', '/ai/sessions/:id/messages', async (b, { id: sid }) => {
  const u = need();
  const s = db.aiSessions.find((x) => x.id === +sid && x.user_id === u.id);
  const text = String(b.text || '').trim().slice(0, 1000);
  if (!text) throw new HttpError('empty_message');
  const voice = b.mode === 'voice';
  const persona = sessionPersona(s);
  const isEvent = b.mode === 'event' && /^\[Event: /.test(text);
  const um = { id: id(), session_id: s.id, role: 'user', content: text, mode: isEvent ? 'event' : voice ? 'voice' : 'text', corrections: '[]', created_at: now() };
  db.aiMessages.push(um);
  const history = db.aiMessages.filter((m) => m.session_id === s.id).map((m) => ({ role: m.role, content: m.role === 'assistant' && m.parts ? JSON.stringify({ parts: m.parts }) : m.content }));
  const turn = await chatTurn({ persona, user: u, level: s.current_level, history, voice, lesson: lessonFor(s.lesson) });
  if (s.lesson && turn.lessonDone && !db.lessonProgress.some((x) => x.user_id === u.id && x.code === s.lesson && x.lang === s.lang)) db.lessonProgress.push({ user_id: u.id, lang: s.lang, code: s.lesson });
  if (isEvent) { turn.corrections = []; turn.levelSignal = 'same'; }
  um.corrections = J(turn.corrections);
  const am = { id: id(), session_id: s.id, role: 'assistant', content: turn.reply, help: turn.help, parts: turn.parts, mode: um.mode, corrections: '[]', created_at: now() };
  db.aiMessages.push(am);
  turn.corrections.forEach((c) => db.mistakes.push({ id: id(), user_id: u.id, lang: s.lang, type: c.type, wrong: c.wrong, right_text: c.right, created_at: now() }));
  const prevLevel = s.current_level;
  const sig = (levelSig.get(s.id) || []).concat(turn.levelSignal).slice(-4);
  levelSig.set(s.id, sig);
  if (sig.filter((x) => x === 'up').length >= 3) { const i = catalog.LEVEL_CODES.indexOf(s.current_level); s.current_level = catalog.LEVEL_CODES[Math.min(catalog.LEVEL_CODES.length - 1, i + 1)]; levelSig.set(s.id, []); }
  if (!isEvent) logActivity(u.id, s.lang, voice ? { seconds: 30, messages: 1, speakSeconds: +b.speakSeconds || 4, spokenText: text } : { seconds: 30, messages: 1, text });
  return { user: msgOut(um), assistant: msgOut(am), currentLevel: s.current_level, levelChanged: s.current_level !== prevLevel, emotion: turn.emotion || 'neutral', lessonDone: !!(s.lesson && turn.lessonDone), action: turn.action || null };
});
route('POST', '/ai/sessions/:id/end', async (_b, { id: sid }) => {
  const u = need();
  const s = db.aiSessions.find((x) => x.id === +sid && x.user_id === u.id);
  const transcript = db.aiMessages.filter((m) => m.session_id === s.id);
  const mistakes = db.mistakes.filter((m) => m.user_id === u.id && m.created_at >= s.started_at);
  const userTurns = transcript.filter((m) => m.role === 'user').length;
  let report;
  if (!userTurns) report = { empty: true, score: 0 };
  else {
    const native = catalog.langByCode(u.native_lang)?.name.en || 'English';
    const raw = await askClaude(`You are a language coach. Review this practice conversation in ${catalog.langByCode(s.lang).name.en}. Write explanations in ${native}. Respond with ONLY JSON: {"summary": string (2 sentences), "strengths": [string] (max 3), "focus": [string] (max 3), "new_words": [{"word": string, "translation": string}] (max 6, translation into ${native}), "score": integer 0-100, "remember": [string] (max 5 short facts in English the partner learned about the learner's life, plans and likes; nothing sensitive)}`,
      [{ role: 'user', content: transcript.map((m) => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`).join('\n') }]);
    let obj = null;
    try { obj = raw && ai.parseJson(raw); } catch { obj = null; }
    report = obj ? { summary: String(obj.summary || ''), strengths: (obj.strengths || []).slice(0, 3), focus: (obj.focus || []).slice(0, 3), newWords: (obj.new_words || []).slice(0, 6), score: Math.max(0, Math.min(100, +obj.score || 0)), remember: (obj.remember || []).slice(0, 5).map(String) }
      : await ai.sessionReport({ persona: sessionPersona(s), user: u, transcript, mistakes });
  }
  report.mistakes = mistakes.map((m) => ({ type: m.type, wrong: m.wrong, right: m.right_text }));
  Object.assign(report, { messages: userTurns, minutes: Math.max(1, Math.round((now() - s.started_at) / 60000)), levelStart: s.level, levelEnd: s.current_level });
  s.ended_at = now(); s.report = J(report);
  const sp = sessionPersona(s);
  if (sp && report.remember?.length) sp.memory = ai.mergeMemory(sp.memory, report.remember);
  return { report };
});

const DEMO_DICT = { weekend: ['dam olish kunlari', 'выходные'], usually: ['odatda', 'обычно'], football: ['futbol', 'футбол'], favourite: ['eng sevimli', 'любимый'], travel: ['sayohat qilmoq', 'путешествовать'], name: ['ism', 'имя'], meet: ['tanishmoq', 'познакомиться'], live: ['yashamoq', 'жить'], why: ['nega', 'почему'], like: ['yoqtirmoq', 'нравиться'], free: ['bo\'sh', 'свободный'], time: ['vaqt', 'время'], really: ['rostdanmi', 'правда'], nice: ['yoqimli', 'приятно'], what: ['nima', 'что'], where: ['qayerda', 'где'] };
route('POST', '/translate', async (b) => {
  const u = need();
  const to = catalog.langByCode(u.native_lang)?.name.en || 'English';
  if (sampleFn) {
    try {
      const r = await sampleFn(`Translate the ${catalog.langByCode(b.lang)?.name.en || ''} word or phrase "${String(b.word).slice(0, 60)}" (context: "${String(b.context || '').slice(0, 200)}") into ${to}. Respond with ONLY JSON: {"translation": string, "meaning": string (one short sentence in ${to}), "pronunciation": string}`, { modelTier: 'quick' });
      const o = ai.parseJson(r.text);
      return { word: b.word, lang: b.lang, translation: String(o.translation || ''), meaning: String(o.meaning || ''), pronunciation: String(o.pronunciation || '') };
    } catch { /* fall back */ }
  }
  const w = String(b.word || '').toLowerCase();
  const pair = DEMO_DICT[w];
  const toIdx = u.native_lang === 'ru' ? 1 : 0;
  return { word: b.word, lang: b.lang, translation: pair ? pair[toIdx] : `«${b.word}»`, meaning: pair ? '' : 'Preview: real translations appear on the live site.', pronunciation: '' };
});
route('GET', '/words', () => { const u = need(); return { words: db.words.filter((w) => w.user_id === u.id).reverse().map((w) => ({ id: w.id, lang: w.lang, word: w.word, translation: w.translation, at: w.created_at })) }; });
route('POST', '/words', (b) => { const u = need(); if (!db.words.some((w) => w.user_id === u.id && w.word === b.word)) db.words.push({ id: id(), user_id: u.id, lang: b.lang || u.learning_lang, word: b.word, translation: b.translation, created_at: now() }); return { ok: true }; });
route('DELETE', '/words/:id', (_b, { id: wid }) => { db.words = db.words.filter((w) => w.id !== +wid); return { ok: true }; });

const activeMembers = (rid) => db.members.filter((m) => m.room_id === rid && !m.left_at).map((m) => user(m.user_id));
route('GET', '/rooms', (_b, _p, q) => {
  const u = need();
  const lang = q.get('lang') || u.learning_lang;
  ensureLang(lang);
  return {
    rooms: db.rooms.filter((r) => r.kind === 'group' && r.lang === lang).map((r) => {
      const people = activeMembers(r.id);
      const last = db.messages.filter((m) => m.room_id === r.id).at(-1);
      return { id: r.id, lang: r.lang, level: r.level, topic: r.topic, title: r.title, max: r.max_members, members: people.length, lastAt: last?.created_at, people: people.map((p) => ({ id: p.id, name: p.name, country: p.country })) };
    }).sort((a, b) => b.members - a.members),
  };
});
route('POST', '/rooms', (b) => {
  const u = need();
  const r = { id: id(), kind: 'group', lang: b.lang || u.learning_lang, level: b.level || u.level, topic: b.topic || null, title: b.title || null, max_members: 5, created_by: u.id, created_at: now(), closed: 0 };
  db.rooms.push(r); return { room: { id: r.id } };
});
route('GET', '/dm', () => {
  const u = need();
  const mine = db.rooms.filter((r) => r.kind === 'dm' && db.members.some((m) => m.room_id === r.id && m.user_id === u.id));
  return { chats: mine.reverse().map((r) => { const o = user(db.members.find((m) => m.room_id === r.id && m.user_id !== u.id).user_id); const last = db.messages.filter((m) => m.room_id === r.id && ['text', 'voice'].includes(m.kind)).at(-1); return { id: r.id, lang: r.lang, at: r.created_at, other: { id: o.id, name: o.name, country: o.country }, lastText: last?.content }; }) };
});
route('GET', '/friends', () => { const u = need(); return { friends: db.friends.filter((f) => f.user_id === u.id).map((f) => publicCard(user(f.friend_id))) }; });
route('POST', '/friends/:id', (_b, { id: fid }) => { const u = need(); db.friends.push({ user_id: u.id, friend_id: +fid }); return { ok: true }; });
route('POST', '/blocks/:id', (_b, { id: bid }) => { const u = need(); db.blocks.push({ user_id: u.id, blocked_id: +bid }); return { ok: true }; });
route('POST', '/reports', (b) => { const u = need(); db.reports.push({ id: id(), reporter_id: u.id, target_id: +b.targetId, room_id: b.roomId, reason: b.reason, status: 'open', created_at: now() }); return { ok: true }; });

function streakOf(uid) {
  const set = new Set(db.activity.filter((a) => a.user_id === uid && a.messages > 0).map((a) => a.day));
  let n = 0; const d = new Date();
  if (!set.has(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
  return n;
}
route('GET', '/stats', (_b, _p, q) => {
  const u = need();
  const lang = q.get('lang');
  const act = db.activity.filter((a) => a.user_id === u.id && (!lang || a.lang === lang));
  const sum = (k) => act.reduce((x, a) => x + a[k], 0);
  const byDay = new Map();
  act.forEach((a) => { const d = byDay.get(a.day) || { day: a.day, seconds: 0, speak: 0, spoken: 0, messages: 0, words: 0 }; d.seconds += a.seconds; d.speak += a.speak_seconds; d.spoken += a.spoken_words; d.messages += a.messages; d.words += a.words; byDay.set(a.day, d); });
  const mistakes = db.mistakes.filter((m) => m.user_id === u.id && (!lang || m.lang === lang));
  const types = {};
  mistakes.forEach((m) => { types[m.type] = (types[m.type] || 0) + 1; });
  const sessions = db.aiSessions.filter((s) => s.user_id === u.id && s.report && !JSON.parse(s.report).empty);
  const lb = lang || u.learning_lang;
  const weekAgo = new Date(Date.now() - 6 * 86400e3).toISOString().slice(0, 10);
  const lbMap = new Map();
  db.activity.filter((a) => a.lang === lb && a.day >= weekAgo).forEach((a) => { const x = lbMap.get(a.user_id) || { speak: 0, words: 0 }; x.speak += a.speak_seconds; x.words += a.words + a.spoken_words; lbMap.set(a.user_id, x); });
  const speak = sum('speak_seconds');
  return {
    totals: { minutes: Math.round(sum('seconds') / 60), messages: sum('messages'), words: sum('words'), savedWords: db.words.filter((w) => w.user_id === u.id).length, speakMinutes: Math.round(speak / 60), spokenWords: sum('spoken_words'), wpm: speak >= 30 ? Math.round(sum('spoken_words') / (speak / 60)) : null, aiSessions: sessions.length, avgScore: sessions.length ? Math.round(sessions.reduce((x, s) => x + JSON.parse(s.report).score, 0) / sessions.length) : null },
    streak: streakOf(u.id),
    daily: [...byDay.values()].map((d) => ({ day: d.day, minutes: Math.round(d.seconds / 60), speakMinutes: Math.round(d.speak / 6) / 10, messages: d.messages, words: d.words })),
    mistakeTypes: Object.entries(types).map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n),
    recentMistakes: mistakes.slice(-12).reverse().map((m) => ({ lang: m.lang, type: m.type, wrong: m.wrong, right: m.right_text, at: m.created_at })),
    levels: [], scores: sessions.slice(-20).map((s) => ({ at: s.ended_at, score: JSON.parse(s.report).score })),
    leaderboard: [...lbMap.entries()].map(([uid, x]) => ({ id: uid, name: user(uid).name, country: user(uid).country, words: x.words, speakMinutes: Math.round(x.speak / 60), speak: x.speak })).sort((a, b) => b.speak - a.speak).slice(0, 10),
    leaderboardLang: lb,
  };
});

// mock exams: real generation and grading through Claude when available
route('POST', '/exam/generate', async (b) => {
  const u = need();
  const lang = b.lang || u.learning_lang;
  const level = b.level || u.level || 'B1';
  if (sampleFn) {
    try {
      const r = await sampleFn(exam.generatePrompt(b.section, lang, level), { modelTier: 'default' });
      return { content: ai.parseJson(r.text) };
    } catch (e) { console.warn('[exam gen]', e?.code || e); }
  }
  return { content: exam.DEMO[b.section], demo: true };
});
route('POST', '/exam/grade', async (b) => {
  const u = need();
  const lang = b.lang || u.learning_lang;
  const level = b.level || u.level || 'B1';
  const writing = b.writing ? { ...b.writing, words: (String(b.writing.text).match(/[\p{L}\p{N}']+/gu) || []).length } : null;
  const speaking = b.speaking || null;
  let graded = null;
  if (sampleFn && (writing || speaking)) {
    try {
      const r = await sampleFn(exam.gradePrompt({ lang, level, native: u.native_lang, writing, speaking, listening: b.listening, reading: b.reading }), { modelTier: 'default' });
      graded = ai.parseJson(r.text);
    } catch (e) { console.warn('[exam grade]', e?.code || e); }
  }
  if (!graded) graded = exam.demoGrade({ writing, speaking });
  const result = exam.finalize({ lang, listening: b.listening, reading: b.reading, graded });
  const rec = { id: id(), user_id: u.id, lang, level, result, created_at: now() };
  (db.exams = db.exams || []).push(rec);
  if (speaking) logActivity(u.id, lang, { messages: speaking.length, speakSeconds: +b.speakSeconds || 0, spokenText: speaking.map((x) => x.a).join(' ') });
  return { id: rec.id, result };
});
// ---- study plan, notifications, voices (preview: in memory)
db.plans = []; db.planTasks = []; db.notifs = [];
const localDayP = (tz) => new Date(Date.now() - (tz || 0) * 60000).toISOString().slice(0, 10);
const dayIdx = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86400000));
const pushNotif = (uid, n) => db.notifs.push({ id: id(), user_id: uid, read: 0, created_at: now(), body: '', link: '', ...n });
const activePlanP = (uid) => [...db.plans].reverse().find((p) => p.user_id === uid && p.active);
function planOutP(p, u) {
  const day = localDayP(p.tz_offset); const di = dayIdx(p.start_day, day);
  const { week, tasks } = planLib.tasksForDay(p.data, di);
  const lessonsDone = new Set(db.lessonProgress.filter((x) => x.user_id === u.id && x.lang === p.lang).map((x) => x.code));
  const secs = db.activity.filter((a) => a.user_id === u.id && a.day === today() && a.lang === p.lang).reduce((n, a) => n + a.seconds, 0);
  const examsToday = (db.exams || []).filter((e) => e.user_id === u.id && e.created_at > Date.now() - 86400e3).flatMap((e) => Object.keys(e.result.sections || {}));
  const out = tasks.map((tk, idx) => {
    const r = db.planTasks.find((x) => x.plan_id === p.id && x.day === day && x.idx === idx);
    let status = r?.status || 'todo';
    if (status !== 'done') {
      if (tk.kind === 'lesson' && lessonsDone.has(tk.lesson)) status = 'done';
      if (tk.kind === 'talk' && secs >= tk.minutes * 60 * 0.8) status = 'done';
      if (tk.kind === 'exam' && examsToday.includes(tk.section)) status = 'done';
    }
    return { idx, ...tk, status, result: r?.result || null, answer: r?.answer || '' };
  });
  const doneDays = new Set(db.planTasks.filter((x) => x.plan_id === p.id && x.status === 'done').map((x) => x.day));
  if (out.some((x) => x.status === 'done')) doneDays.add(day);
  return { id: p.id, lang: p.lang, target: p.target, months: p.months, startDay: p.start_day, remindAt: p.remind_at, day, dayIndex: di, totalDays: p.data.roadmap.length * 7, plan: p.data, week, tasks: out, streak: doneDays.has(day) ? 1 : 0, activeDays: doneDays.size };
}
const planTarget = (b, lang) => (lang === 'en' ? Math.max(3, Math.min(9, Math.round((Number(b.target) || 6.5) * 2) / 2)) : (catalog.LEVEL_CODES.includes(b.target) ? b.target : 'B2'));
route('GET', '/plan', () => { const u = need(); const p = activePlanP(u.id); return { plan: p ? planOutP(p, u) : null }; });
route('POST', '/plan/preview', (b) => { const u = need(); const lang = b.lang || u.learning_lang; return { preview: planLib.makePlan({ lang, level: u.level || 'A0', target: planTarget(b, lang), months: Math.max(1, Math.min(36, +b.months || 6)) }) }; });
route('POST', '/plan', (b) => {
  const u = need(); const lang = b.lang || u.learning_lang; const target = planTarget(b, lang); const months = Math.max(1, Math.min(36, +b.months || 6));
  db.plans.forEach((p) => { if (p.user_id === u.id) p.active = 0; });
  const p = { id: id(), user_id: u.id, lang, target, months, start_day: localDayP(+b.tzOffset || 0), data: planLib.makePlan({ lang, level: u.level || 'A0', target, months }), remind_at: b.remindAt || '19:00', tz_offset: +b.tzOffset || 0, active: 1 };
  db.plans.push(p);
  pushNotif(u.id, { kind: 'plan', title: lang === 'en' ? `IELTS ${target}` : String(target), body: `${months} · ${p.data.daily} min`, link: '/plan' });
  return { plan: planOutP(p, u) };
});
route('PUT', '/plan', (b) => { const u = need(); const p = activePlanP(u.id); if (!p) throw new HttpError('not_found', 404); if (b.remindAt) p.remind_at = b.remindAt; return { plan: planOutP(p, u) }; });
route('DELETE', '/plan', () => { const u = need(); db.plans.forEach((p) => { if (p.user_id === u.id) p.active = 0; }); return { ok: true }; });
const setTask = (p, idx, patch) => {
  const day = localDayP(p.tz_offset);
  let r = db.planTasks.find((x) => x.plan_id === p.id && x.day === day && x.idx === idx);
  if (!r) { r = { plan_id: p.id, day, idx }; db.planTasks.push(r); }
  Object.assign(r, patch);
};
route('POST', '/plan/tasks/:idx/check', async (b, { idx }) => {
  const u = need(); const p = activePlanP(u.id); if (!p) throw new HttpError('not_found', 404);
  const task = planLib.tasksForDay(p.data, dayIdx(p.start_day, localDayP(p.tz_offset))).tasks[+idx];
  if (!task) throw new HttpError('invalid_task');
  let result = null;
  if (sampleFn && b.text) {
    try {
      const r = await sampleFn(`${planLib.gradePrompt({ task, lang: p.lang, native: u.native_lang, level: u.level || 'A1', hasImage: false })}\n\nLEARNER'S ANSWER:\n${b.text}`, { modelTier: 'default' });
      const j = ai.parseJson(r.text);
      result = { score: Math.max(0, Math.min(10, +j.score || 0)), feedback: String(j.feedback || ''), corrections: (j.corrections || []).slice(0, 6), band: +j.band || null };
    } catch (e) { console.warn('[plan check]', e?.code || e); }
  }
  if (!result) result = planLib.demoGrade({ text: b.text || 'photo '.repeat(20) });
  const status = result.score >= 5 ? 'done' : 'tried';
  setTask(p, +idx, { status, answer: b.text || '[photo]', result });
  pushNotif(u.id, { kind: 'check', title: `${result.score}/10`, body: result.feedback.slice(0, 120), link: '/plan' });
  return { result, status, plan: planOutP(p, u) };
});
route('POST', '/plan/tasks/:idx/done', (_b, { idx }) => { const u = need(); const p = activePlanP(u.id); setTask(p, +idx, { status: 'done' }); return { plan: planOutP(p, u) }; });
route('GET', '/notifications', () => { const u = need(); const items = db.notifs.filter((n) => n.user_id === u.id).reverse().slice(0, 30).map((n) => ({ ...n, at: n.created_at })); return { items, unread: items.filter((n) => !n.read).length }; });
route('POST', '/notifications/read', () => { const u = need(); db.notifs.forEach((n) => { if (n.user_id === u.id) n.read = 1; }); return { ok: true }; });
// music: Apple's public iTunes search for 30-second previews (works only where the page may reach it)
route('GET', '/music/search', async (_b, _p, q) => {
  need();
  const term = q && q.get ? q.get('q') : '';
  try {
    const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=1&term=${encodeURIComponent(term)}`);
    const it = (await r.json()).results?.[0];
    if (it?.previewUrl) return { track: { source: 'preview', previewUrl: it.previewUrl, title: it.trackName, artist: it.artistName, artwork: (it.artworkUrl100 || '').replace('100x100', '300x300') } };
  } catch { /* blocked in this preview */ }
  return { track: null };
});
route('GET', '/push/key', () => ({ key: null }));
route('GET', '/voices', () => ({ enabled: false, voices: [] }));
route('GET', '/voices/consent', () => ({ text: '', lang: 'uz' }));

route('GET', '/exams', () => { const u = need(); return { exams: (db.exams || []).filter((e) => e.user_id === u.id).reverse().map((e) => ({ id: e.id, lang: e.lang, level: e.level, result: e.result, at: e.created_at })) }; });

route('GET', '/admin/overview', () => ({ users: db.users.length, newToday: 1, activeToday: new Set(db.activity.filter((a) => a.day === today()).map((a) => a.user_id)).size, messagesToday: db.activity.filter((a) => a.day === today()).reduce((x, a) => x + a.messages, 0), aiCallsToday: db.aiMessages.length, openReports: db.reports.filter((r) => r.status === 'open').length, byLang: [{ lang: 'en', n: 7 }, { lang: 'de', n: 1 }, { lang: 'ko', n: 1 }], openGroups: db.rooms.filter((r) => r.kind === 'group').length }));
route('GET', '/admin/users', (_b, _p, q) => { const s = (q.get('q') || '').toLowerCase(); return { users: db.users.filter((u) => !s || u.name.toLowerCase().includes(s) || u.email.includes(s)).map((u) => ({ id: u.id, email: u.email, name: u.name, country: u.country, learningLang: u.learning_lang, level: u.level, isAdmin: !!u.is_admin, banned: !!u.banned, reports: db.reports.filter((r) => r.target_id === u.id).length, createdAt: u.created_at })) }; });
route('POST', '/admin/users/:id/ban', (b, { id: uid }) => { user(+uid).banned = b.banned ? 1 : 0; return { ok: true }; });
route('GET', '/admin/reports', () => ({ reports: db.reports.filter((r) => r.status === 'open').map((r) => ({ id: r.id, reason: r.reason, status: r.status, at: r.created_at, reporter: user(r.reporter_id).name, target: { id: r.target_id, name: user(r.target_id).name, email: user(r.target_id).email, banned: !!user(r.target_id).banned }, context: [] })) }));
route('POST', '/admin/reports/:id', (b, { id: rid }) => { db.reports.find((r) => r.id === +rid).status = b.status; return { ok: true }; });

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (!url.pathname.startsWith('/api/') && !url.pathname.includes('/api/')) return realFetch(input, init);
  const path = url.pathname.slice(url.pathname.indexOf('/api/') + 4);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : {};
  for (const r of routes) {
    const m = r.method === method && path.match(r.re);
    if (!m) continue;
    try {
      const data = await r.fn(body, m.groups || {}, url.searchParams);
      return new Response(J(data), { status: 200, headers: { 'content-type': 'application/json' } });
    } catch (e) {
      return new Response(J({ error: e.message }), { status: e.status || 500, headers: { 'content-type': 'application/json' } });
    }
  }
  return new Response(J({ error: 'not_found' }), { status: 404 });
};

// ---------------------------------------------------------------- fake socket + scripted people
const listeners = new Map();
const fire = (ev, payload) => (listeners.get(ev) || []).slice().forEach((fn) => fn(payload));
const ioListeners = new Map();
let activeRoom = null;
let lastUserTurn = 0;
let roomTimers = [];

function post(roomId, userId, kind, content) {
  const m = { id: id(), room_id: roomId, user_id: userId, kind, content, created_at: now() };
  db.messages.push(m);
  fire('room:message', { id: m.id, roomId, userId, name: userId ? user(userId).name : null, kind, content, at: m.created_at });
  return m;
}
const membersOut = (rid) => activeMembers(rid).map((u) => ({ ...publicCard(u), online: true }));

// a scripted person "speaks" out loud (Claude voice when offered), with live captions and a pulsing tile
function botSpeak(roomId, uid, text, done) {
  const ws = text.split(' ');
  let i = 0;
  const tts = window.__claudeVoice?.tts;
  const lang = db.rooms.find((r) => r.id === roomId)?.lang;
  if (tts) {
    const female = /a$|Lena|Mei|Sofía|Sara|Ana|Anna/.test(user(uid).name);
    tts.speak(text, { voice: female ? (uid % 2 ? 'airy' : 'glassy') : (uid % 2 ? 'rounded' : 'buttery'), language: lang }).catch(() => {});
  }
  const step = () => {
    if (activeRoom !== roomId) return;
    i++;
    fire('demo:level', { userId: uid, level: 0.25 + Math.random() * 0.6 });
    fire('room:caption', { roomId, userId: uid, text: ws.slice(0, i).join(' ') });
    if (i < ws.length) roomTimers.push(setTimeout(step, 260));
    else roomTimers.push(setTimeout(() => { fire('demo:level', { userId: uid, level: 0 }); post(roomId, uid, 'voice', text); done?.(); }, 300));
  };
  step();
}

function runScript(room) {
  const people = activeMembers(room.id).filter((u) => u.bot);
  if (!people.length) return;
  const script = SCRIPTS[`lang_${room.lang}`] && room.lang !== 'en' ? SCRIPTS[`lang_${room.lang}`] : room.lang === 'de' ? SCRIPTS.de : room.lang === 'ko' ? SCRIPTS.ko : (SCRIPTS[room.topic] || SCRIPTS.travel);
  const lines = script.map(([u, text]) => [people.find((p) => p.id === u) ? u : people[u % people.length].id, text]);
  let k = 0;
  const next = () => {
    if (activeRoom !== room.id) return;
    if (now() - lastUserTurn < 15000) { roomTimers.push(setTimeout(next, 4000)); return; } // let the user talk
    const [u, text] = lines[k % lines.length]; k++;
    botSpeak(room.id, u, text, () => roomTimers.push(setTimeout(next, 7000 + Math.random() * 5000)));
  };
  roomTimers.push(setTimeout(next, 2000));
}

const REPLIES = ['That\'s interesting! Tell me more.', 'Oh really? I didn\'t know that.', 'Haha, same here!', 'Good point. What do you think about it?', 'Nice! How long have you been learning English?'];
// Someone in the room answers what the user said: a real AI reply in character when Claude is available.
async function replyTo(roomId, said = '') {
  const room = db.rooms.find((r) => r.id === roomId);
  const rl = room?.lang;
  const pool = rl && rl !== 'en' ? (ai.DEMO_LINES[rl] || ai.DEMO_LINES.en).lines : REPLIES;
  const people = activeMembers(roomId).filter((u) => u.bot);
  if (!people.length) return;
  const p = people[Math.floor(Math.random() * people.length)];
  let line = pool[Math.floor(Math.random() * pool.length)];
  if (sampleFn && said) {
    const recent = db.messages.filter((m) => m.room_id === roomId && ['text', 'voice'].includes(m.kind)).slice(-8).map((m) => `${user(m.user_id)?.name}: ${m.content}`).join('\n');
    const langName = catalog.langByCode(rl)?.name.en || 'English';
    try {
      const r = await sampleFn(`You are ${p.name} from ${p.country}, a friendly ${p.level} learner of ${langName} in a voice chat room${room.kind === 'dm' ? ' with one other learner' : ' with a few learners'} on Parlaroom. Reply to the latest message like a real person on a call: react with feeling, answer what they said, maybe ask one short question back. 1-2 short sentences, only in ${langName}, at a ${p.level} level (small natural learner mistakes are fine). Reply with only your words.\n\nChat so far:\n${recent}`, { cache: false, modelTier: 'quick' });
      if (r?.text) line = r.text.trim().replace(/^"|"$/g, '').slice(0, 300);
    } catch { /* keep the scripted line */ }
  }
  roomTimers.push(setTimeout(() => botSpeak(roomId, p.id, line), 600));
}

function serverEmit(ev, payload = {}, ack = () => {}) {
  const u = me();
  if (ev === 'room:join') {
    const room = db.rooms.find((r) => r.id === +payload.roomId);
    if (!room) return ack({ error: 'not_found' });
    const mem = db.members.find((m) => m.room_id === room.id && m.user_id === u.id);
    if (!mem || mem.left_at) {
      if (room.kind === 'group' && activeMembers(room.id).length >= room.max_members) return ack({ error: 'room_full' });
      if (mem) mem.left_at = null; else db.members.push({ room_id: room.id, user_id: u.id, joined_at: now(), left_at: null });
      post(room.id, u.id, 'intro', J(publicCard(u)));
    }
    roomTimers.forEach(clearTimeout); roomTimers = [];
    activeRoom = room.id;
    ack({ room: { id: room.id, kind: room.kind, lang: room.lang, level: room.level, topic: room.topic, title: room.title, max: room.max_members, closed: false }, members: membersOut(room.id), messages: db.messages.filter((m) => m.room_id === room.id).map((m) => ({ id: m.id, roomId: m.room_id, userId: m.user_id, name: m.user_id ? user(m.user_id).name : null, kind: m.kind, content: m.content, at: m.created_at })), blocked: [] });
    setTimeout(() => fire('room:members', { roomId: room.id, members: membersOut(room.id) }), 50);
    runScript(room);
  } else if (ev === 'room:leave') {
    const room = db.rooms.find((r) => r.id === +payload.roomId);
    if (activeRoom === room?.id) { activeRoom = null; roomTimers.forEach(clearTimeout); roomTimers = []; }
    if (room?.kind === 'group') { const mem = db.members.find((m) => m.room_id === room.id && m.user_id === u.id && !m.left_at); if (mem) mem.left_at = now(); }
  } else if (ev === 'room:message') {
    const text = String(payload.text || '').replace(/(?:\+?\d[\d ()-]{8,}\d)/g, '[hidden]');
    lastUserTurn = now();
    post(+payload.roomId, u.id, 'text', text);
    logActivity(u.id, db.rooms.find((r) => r.id === +payload.roomId).lang, { messages: 1, text });
    ack({ ok: true, hidContact: text !== payload.text });
    replyTo(+payload.roomId, text);
  } else if (ev === 'room:caption' && payload.final) {
    lastUserTurn = now();
    post(+payload.roomId, u.id, 'voice', payload.text);
    logActivity(u.id, db.rooms.find((r) => r.id === +payload.roomId).lang, { messages: 1, speakSeconds: +payload.seconds || 3, spokenText: payload.text });
    replyTo(+payload.roomId, payload.text);
  } else if (ev === 'match:start') {
    roomTimers.push(setTimeout(() => {
      const lang = payload.lang || u.learning_lang;
      ensureLang(lang);
      const partner = db.users.find((b) => b.bot && b.learning_lang === lang) || BOTS[0];
      const room = { id: id(), kind: 'dm', lang, level: u.level, max_members: 2, created_at: now(), closed: 0 };
      db.rooms.push(room);
      [u.id, partner.id].forEach((x) => db.members.push({ room_id: room.id, user_id: x, joined_at: now(), left_at: null }));
      [partner.id, u.id].forEach((x) => db.messages.push({ id: id(), room_id: room.id, user_id: x, kind: 'intro', content: J(publicCard(user(x))), created_at: now() }));
      fire('match:found', { roomId: room.id });
      const hello = lang === 'en' ? `Hi! I'm ${partner.name} from ${partner.country}. Nice to meet you! Where are you from?` : (ai.DEMO_LINES[lang] || ai.DEMO_LINES.en).open({ name: partner.name, city: partner.country });
      setTimeout(() => botSpeak(room.id, partner.id, hello), 1500);
    }, 2600));
  } else if (ev === 'match:cancel') {
    roomTimers.forEach(clearTimeout); roomTimers = [];
  }
}

const socket = {
  connected: true,
  on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); return socket; },
  off(ev, fn) { listeners.set(ev, (listeners.get(ev) || []).filter((x) => x !== fn)); return socket; },
  emit(ev, payload, ack) { setTimeout(() => serverEmit(ev, payload, ack), 30); return socket; },
  timeout() { return { emit: (ev, payload, cb) => setTimeout(() => serverEmit(ev, payload, (res) => cb(null, res)), 30) }; },
  disconnect() {},
  io: { on(ev, fn) { ioListeners.set(ev, fn); }, off() {} },
};
window.io = () => socket;

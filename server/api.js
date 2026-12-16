const express = require('express');
const { one, all, run, tx, now, today, logActivity } = require('./db');
const auth = require('./auth');
const ai = require('./ai');
const catalog = require('./catalog');
const planLib = require('./plan');
const notifier = require('./notify');
const voices = require('./voiceclone');
const speech = require('./speech');

const router = express.Router();
const BRAND = process.env.BRAND_NAME || 'Parlaroom';
const DAILY_AI_LIMIT = parseInt(process.env.DAILY_AI_LIMIT || '150', 10);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, error, status = 400) => res.status(status).json({ error });
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------- config
const PERSONA_DIR = require('node:path').join(__dirname, '..', 'public', 'personas');
function personaPhotos() {
  try {
    return require('node:fs').readdirSync(PERSONA_DIR).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4));
  } catch { return []; }
}

// STUN is enough on most home networks; add a TURN server in production for mobile/corporate networks.
function iceServers() {
  const list = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302').split(',') }];
  if (process.env.TURN_URL) list.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER || '', credential: process.env.TURN_PASS || '' });
  return list;
}

router.get('/config', (_req, res) => {
  res.json({
    personaPhotos: personaPhotos(),
    faces: catalog.FACES,
    defaultFaces: catalog.DEFAULT_FACES,
    iceServers: iceServers(),
    brand: BRAND,
    demo: ai.DEMO,
    dailyAiLimit: DAILY_AI_LIMIT,
    groupMax: catalog.GROUP_MAX,
    languages: catalog.LANGUAGES,
    uiLangs: catalog.UI_LANGS,
    levels: catalog.LEVELS,
    interests: catalog.INTERESTS,
    topics: catalog.TOPICS,
    roleplays: catalog.ROLEPLAYS,
    temperaments: catalog.TEMPERAMENTS,
    corrections: catalog.CORRECTION_TIMINGS,
    styles: catalog.CHAT_STYLES,
    presets: catalog.PERSONA_PRESETS,
    voiceClone: voices.enabled(),
    stt: speech.sttEnabled(),
    tts: speech.ttsEnabled(),
    push: !!notifier.publicKey(),
  });
});

// ---------------------------------------------------------------- auth
router.post('/auth/register', auth.authRateLimit, (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const password = String(req.body.password || '');
  const name = str(req.body.name, 40);
  const uiLang = catalog.UI_LANGS.includes(req.body.uiLang) ? req.body.uiLang : 'en';
  if (!EMAIL_RE.test(email)) return bad(res, 'invalid_email');
  if (password.length < 8) return bad(res, 'weak_password');
  if (name.length < 2) return bad(res, 'invalid_name');
  if (one('SELECT id FROM users WHERE email = ?', email)) return bad(res, 'email_taken', 409);
  const isFirst = !one('SELECT id FROM users LIMIT 1');
  const adminEmail = (process.env.ADMIN_EMAIL || '').toLowerCase();
  const info = run(`INSERT INTO users (email, pass_hash, name, ui_lang, native_lang, is_admin, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)`,
  email, auth.hashPassword(password), name, uiLang, uiLang, (isFirst || email === adminEmail) ? 1 : 0, now());
  const token = auth.createSession(Number(info.lastInsertRowid));
  auth.setSessionCookie(res, token);
  res.json({ user: auth.selfUser(one('SELECT * FROM users WHERE id = ?', info.lastInsertRowid)) });
});

router.post('/auth/login', auth.authRateLimit, (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const user = one('SELECT * FROM users WHERE email = ?', email);
  if (!user || !auth.verifyPassword(String(req.body.password || ''), user.pass_hash)) return bad(res, 'wrong_credentials', 401);
  if (user.banned) return bad(res, 'banned', 403);
  auth.setSessionCookie(res, auth.createSession(user.id));
  res.json({ user: auth.selfUser(user) });
});

router.post('/auth/logout', (req, res) => {
  auth.destroySession(req.cookies?.[auth.COOKIE]);
  res.clearCookie(auth.COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => res.json({ user: req.user ? auth.selfUser(req.user) : null }));

router.put('/me', auth.requireUser, (req, res) => {
  const u = req.user;
  const b = req.body;
  const name = b.name !== undefined ? str(b.name, 40) : u.name;
  const country = b.country !== undefined ? str(b.country, 60) : u.country;
  const bio = b.bio !== undefined ? str(b.bio, 280) : u.bio;
  const uiLang = catalog.UI_LANGS.includes(b.uiLang) ? b.uiLang : u.ui_lang;
  const nativeLang = b.nativeLang && catalog.langByCode(b.nativeLang) ? b.nativeLang : (b.nativeLang ? str(b.nativeLang, 10) : u.native_lang);
  const learningLang = b.learningLang && catalog.isLearnable(b.learningLang) ? b.learningLang : u.learning_lang;
  const level = catalog.LEVEL_CODES.includes(b.level) ? b.level : u.level;
  const interestCodes = catalog.INTERESTS.map((i) => i.code);
  const interests = Array.isArray(b.interests) ? b.interests.filter((i) => interestCodes.includes(i)).slice(0, 8) : JSON.parse(u.interests || '[]');
  if (name.length < 2) return bad(res, 'invalid_name');
  const onboarded = learningLang && level ? 1 : 0;
  run(`UPDATE users SET name=?, country=?, bio=?, ui_lang=?, native_lang=?, learning_lang=?, level=?, interests=?, onboarded=? WHERE id=?`,
    name, country, bio, uiLang, nativeLang, learningLang, level, JSON.stringify(interests), onboarded, u.id);
  if (level && (level !== u.level || learningLang !== u.learning_lang)) {
    run('INSERT INTO level_history (user_id, lang, level, at) VALUES (?, ?, ?, ?)', u.id, learningLang, level, now());
  }
  res.json({ user: auth.selfUser(one('SELECT * FROM users WHERE id = ?', u.id)) });
});

// ---------------------------------------------------------------- personas
function personaOut(p) {
  return {
    id: p.id, lang: p.lang, presetId: p.preset_id, face: p.face || catalog.DEFAULT_FACES[p.preset_id] || null, name: p.name, gender: p.gender, age: p.age, city: p.city,
    interests: JSON.parse(p.interests || '[]'), style: p.style, topic: p.topic,
    temperament: p.temperament, correctionTiming: p.correction_timing, voiceId: p.voice_id || null,
  };
}

function readPersona(body, user) {
  const lang = catalog.isLearnable(body.lang) ? body.lang : user.learning_lang;
  const presets = catalog.PERSONA_PRESETS[lang] || [];
  const preset = presets.find((p) => p.id === body.presetId) || presets.find((p) => p.gender === body.gender) || presets[0];
  const gender = ['female', 'male'].includes(body.gender) ? body.gender : preset.gender;
  const style = catalog.CHAT_STYLES.some((s) => s.code === body.style) ? body.style : 'acquaint';
  const topicPool = style === 'roleplay' ? catalog.ROLEPLAYS : catalog.TOPICS;
  return {
    lang,
    presetId: preset.gender === gender ? preset.id : (presets.find((p) => p.gender === gender) || preset).id,
    face: catalog.FACES.some((f) => f.id === body.face && f.gender === gender) ? body.face : null,
    name: str(body.name, 30) || preset.name,
    gender,
    age: Math.max(18, Math.min(70, parseInt(body.age, 10) || preset.age)),
    city: str(body.city, 40) || preset.city,
    interests: JSON.stringify((Array.isArray(body.interests) ? body.interests : []).filter((c) => catalog.INTERESTS.some((i) => i.code === c)).slice(0, 6)),
    style,
    topic: style === 'acquaint' ? null : (topicPool.some((t) => t.code === body.topic) ? body.topic : topicPool[style === 'topic' ? 1 : 0].code),
    temperament: catalog.TEMPERAMENTS.some((t) => t.code === body.temperament) ? body.temperament : 'normal',
    correctionTiming: catalog.CORRECTION_TIMINGS.some((t) => t.code === body.correctionTiming) ? body.correctionTiming : 'instant',
    voiceId: body.voiceId && one('SELECT id FROM voices WHERE id = ? AND user_id = ?', Number(body.voiceId) || 0, user.id) ? Number(body.voiceId) : null,
  };
}

router.get('/personas', auth.requireUser, (req, res) => {
  res.json({ personas: all('SELECT * FROM personas WHERE user_id = ? ORDER BY id DESC', req.user.id).map(personaOut) });
});

router.post('/personas', auth.requireUser, (req, res) => {
  if (!req.user.learning_lang && !req.body.lang) return bad(res, 'onboarding_required');
  const p = readPersona(req.body, req.user);
  const info = run(`INSERT INTO personas (user_id, lang, preset_id, face, name, gender, age, city, interests, style, topic, temperament, correction_timing, voice_id, created_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  req.user.id, p.lang, p.presetId, p.face, p.name, p.gender, p.age, p.city, p.interests, p.style, p.topic, p.temperament, p.correctionTiming, p.voiceId, now());
  res.json({ persona: personaOut(one('SELECT * FROM personas WHERE id = ?', info.lastInsertRowid)) });
});

router.put('/personas/:id', auth.requireUser, (req, res) => {
  const existing = one('SELECT * FROM personas WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!existing) return bad(res, 'not_found', 404);
  const p = readPersona({ ...personaOut(existing), ...req.body }, req.user);
  run(`UPDATE personas SET lang=?, preset_id=?, face=?, name=?, gender=?, age=?, city=?, interests=?, style=?, topic=?, temperament=?, correction_timing=?, voice_id=? WHERE id=?`,
    p.lang, p.presetId, p.face, p.name, p.gender, p.age, p.city, p.interests, p.style, p.topic, p.temperament, p.correctionTiming, p.voiceId, existing.id);
  res.json({ persona: personaOut(one('SELECT * FROM personas WHERE id = ?', existing.id)) });
});

router.delete('/personas/:id', auth.requireUser, (req, res) => {
  run('DELETE FROM personas WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- AI sessions
const levelSignals = new Map(); // sessionKey -> recent difficulty signals
const busySessions = new Set(); // one AI turn at a time per session
function useAiQuota(user) {
  const day = today();
  const fresh = one('SELECT ai_day, ai_count FROM users WHERE id = ?', user.id);
  const count = fresh.ai_day === day ? fresh.ai_count : 0;
  if (!user.is_admin && count >= DAILY_AI_LIMIT) return false;
  run('UPDATE users SET ai_day = ?, ai_count = ? WHERE id = ?', day, count + 1, user.id);
  return true;
}

function aiMessageOut(m) {
  return { id: m.id, role: m.role, content: m.content, help: m.help || '', parts: m.parts ? JSON.parse(m.parts) : null, mode: m.mode || 'text', corrections: JSON.parse(m.corrections || '[]'), at: m.created_at };
}

function sessionOut(s, persona) {
  return {
    id: s.id, lang: s.lang, level: s.level, currentLevel: s.current_level, lesson: s.lesson ? lessonOut(s.lesson) : null,
    startedAt: s.started_at, endedAt: s.ended_at, report: s.report ? JSON.parse(s.report) : null,
    persona: persona ? personaOut(persona) : undefined,
  };
}

const lessonOut = (code) => { const l = catalog.LESSONS.find((x) => x.code === code); return l ? { code: l.code, level: l.level, title: l.title } : null; };
const lessonFor = (code) => { const l = catalog.LESSONS.find((x) => x.code === code); return l ? { title: l.title.en, goal: l.goal } : null; };
// the model sees its own teaching turns in the same JSON shape it writes them
const historyOf = (sessionId) => all('SELECT role, content, parts FROM ai_messages WHERE session_id = ? ORDER BY id', sessionId)
  .map((m) => ({ role: m.role, content: m.role === 'assistant' && m.parts ? JSON.stringify({ parts: JSON.parse(m.parts) }) : m.content }));

router.get('/lessons', auth.requireUser, (req, res) => {
  const lang = catalog.isLearnable(req.query.lang) ? req.query.lang : req.user.learning_lang;
  const done = new Set(all('SELECT code FROM lesson_progress WHERE user_id = ? AND lang = ?', req.user.id, lang).map((r) => r.code));
  res.json({ lang, lessons: catalog.LESSONS.map((l) => ({ code: l.code, level: l.level, title: l.title, done: done.has(l.code) })) });
});

function shiftLevel(level, dir) {
  const i = catalog.LEVEL_CODES.indexOf(level);
  return catalog.LEVEL_CODES[Math.max(0, Math.min(catalog.LEVEL_CODES.length - 1, i + dir))];
}

router.get('/ai/sessions', auth.requireUser, (req, res) => {
  const rows = all(`SELECT s.*, p.name AS p_name, p.preset_id AS p_preset, p.gender AS p_gender, p.face AS p_face,
                      (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id AND m.role = 'user') AS user_msgs
                    FROM ai_sessions s JOIN personas p ON p.id = s.persona_id
                    WHERE s.user_id = ? ORDER BY s.id DESC LIMIT 20`, req.user.id);
  res.json({
    sessions: rows.map((s) => ({
      ...sessionOut(s), personaName: s.p_name, personaPreset: s.p_preset, personaGender: s.p_gender, personaFace: s.p_face || catalog.DEFAULT_FACES[s.p_preset], userMessages: s.user_msgs,
    })),
  });
});

router.post('/ai/sessions', auth.requireUser, wrap(async (req, res) => {
  const lessonCode = catalog.LESSONS.some((l) => l.code === req.body.lessonCode) ? req.body.lessonCode : null;
  let persona = one('SELECT * FROM personas WHERE id = ? AND user_id = ?', Number(req.body.personaId) || 0, req.user.id);
  if (!persona && lessonCode) {
    // lessons need no setup: the learner's latest partner for this language teaches, or a ready-made one
    persona = one('SELECT * FROM personas WHERE user_id = ? AND lang = ? ORDER BY id DESC LIMIT 1', req.user.id, req.user.learning_lang);
    if (!persona && req.user.learning_lang) {
      const p = readPersona({ lang: req.user.learning_lang, gender: 'female' }, req.user);
      const ins = run(`INSERT INTO personas (user_id, lang, preset_id, face, name, gender, age, city, interests, style, topic, temperament, correction_timing, created_at)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, req.user.id, p.lang, p.presetId, p.face, p.name, p.gender, p.age, p.city, p.interests, p.style, p.topic, 'soft', p.correctionTiming, now());
      persona = one('SELECT * FROM personas WHERE id = ?', ins.lastInsertRowid);
    }
  }
  if (!persona) return bad(res, 'persona_not_found', 404);
  if (!useAiQuota(req.user)) return bad(res, 'daily_limit', 429);
  const level = req.user.learning_lang === persona.lang && req.user.level ? req.user.level : 'A2';
  const info = run('INSERT INTO ai_sessions (user_id, persona_id, lang, level, current_level, lesson, started_at) VALUES (?,?,?,?,?,?,?)',
    req.user.id, persona.id, persona.lang, level, level, lessonCode, now());
  const sessionId = Number(info.lastInsertRowid);
  let turn;
  try {
    turn = await ai.chatTurn({ persona, user: req.user, level, history: [], voice: req.body.mode !== 'text', lesson: lessonFor(lessonCode) });
  } catch (err) {
    run('DELETE FROM ai_sessions WHERE id = ?', sessionId);
    run('UPDATE users SET ai_count = ai_count - 1 WHERE id = ? AND ai_count > 0', req.user.id);
    console.error('[ai]', err.message);
    return bad(res, 'ai_unavailable', 502);
  }
  run('INSERT INTO ai_messages (session_id, role, content, help, parts, created_at) VALUES (?,?,?,?,?,?)', sessionId, 'assistant', turn.reply, turn.help || null, turn.parts ? JSON.stringify(turn.parts) : null, now());
  const s = one('SELECT * FROM ai_sessions WHERE id = ?', sessionId);
  res.json({
    session: sessionOut(s, persona),
    messages: all('SELECT * FROM ai_messages WHERE session_id = ? ORDER BY id', sessionId).map(aiMessageOut),
  });
}));

router.get('/ai/sessions/:id', auth.requireUser, (req, res) => {
  const s = one('SELECT * FROM ai_sessions WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!s) return bad(res, 'not_found', 404);
  const persona = one('SELECT * FROM personas WHERE id = ?', s.persona_id);
  res.json({
    session: sessionOut(s, persona),
    messages: all('SELECT * FROM ai_messages WHERE session_id = ? ORDER BY id', s.id).map(aiMessageOut),
  });
});

router.post('/ai/sessions/:id/messages', auth.requireUser, wrap(async (req, res) => {
  const s = one('SELECT * FROM ai_sessions WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!s) return bad(res, 'not_found', 404);
  if (s.ended_at) return bad(res, 'session_ended');
  const text = str(req.body.text, 1000);
  if (!text) return bad(res, 'empty_message');
  if (busySessions.has(s.id)) return bad(res, 'busy', 409);
  const voice = req.body.mode === 'voice';
  // app events (a song finished, ...) are not the learner's words: no corrections, no level signals, no stats
  const isEvent = req.body.mode === 'event' && /^\[Event: /.test(text);
  // seconds the learner actually spoke (measured by the browser), capped to stop abuse
  const speakSeconds = voice ? Math.max(0, Math.min(90, Number(req.body.speakSeconds) || 0)) : 0;
  if (!useAiQuota(req.user)) return bad(res, 'daily_limit', 429);
  busySessions.add(s.id);
  try {
  const persona = one('SELECT * FROM personas WHERE id = ?', s.persona_id);

  const prev = one('SELECT created_at FROM ai_messages WHERE session_id = ? ORDER BY id DESC LIMIT 1', s.id);
  const t = now();
  const userMsg = run('INSERT INTO ai_messages (session_id, role, content, mode, created_at) VALUES (?,?,?,?,?)', s.id, 'user', text, isEvent ? 'event' : voice ? 'voice' : 'text', t);
  const history = historyOf(s.id);

  let turn;
  try {
    turn = await ai.chatTurn({ persona, user: req.user, level: s.current_level, history, voice, lesson: lessonFor(s.lesson) });
  } catch (err) {
    run('DELETE FROM ai_messages WHERE id = ?', userMsg.lastInsertRowid);
    run('UPDATE users SET ai_count = ai_count - 1 WHERE id = ? AND ai_count > 0', req.user.id); // failed call is not charged
    console.error('[ai]', err.message);
    return bad(res, 'ai_unavailable', 502);
  }

  if (isEvent) { turn.corrections = []; turn.levelSignal = 'same'; }
  let level = s.current_level;
  let assistantId = 0;
  tx(() => {
    run('UPDATE ai_messages SET corrections = ? WHERE id = ?', JSON.stringify(turn.corrections), userMsg.lastInsertRowid);
    assistantId = Number(run('INSERT INTO ai_messages (session_id, role, content, help, parts, mode, created_at) VALUES (?,?,?,?,?,?,?)', s.id, 'assistant', turn.reply, turn.help || null, turn.parts ? JSON.stringify(turn.parts) : null, voice ? 'voice' : 'text', now()).lastInsertRowid);
    if (s.lesson && turn.lessonDone) run('INSERT OR IGNORE INTO lesson_progress (user_id, lang, code, done_at) VALUES (?,?,?,?)', req.user.id, s.lang, s.lesson, now());
    for (const c of turn.corrections) {
      run('INSERT INTO mistakes (user_id, lang, type, wrong, right_text, created_at, session_id) VALUES (?,?,?,?,?,?,?)', req.user.id, s.lang, c.type, c.wrong, c.right, t, s.id);
    }
    // Gradual difficulty: 3 "up" signals in the last 4 learner turns raises the level, 2 "down" lowers it.
    if (turn.levelSignal !== 'same') {
      const key = `sig_${s.id}`;
      const list = (levelSignals.get(key) || []).concat(turn.levelSignal).slice(-4);
      levelSignals.set(key, list);
      if (list.filter((x) => x === 'up').length >= 3) { level = shiftLevel(level, 1); levelSignals.set(key, []); }
      else if (list.filter((x) => x === 'down').length >= 2) { level = shiftLevel(level, -1); levelSignals.set(key, []); }
      if (level !== s.current_level) run('UPDATE ai_sessions SET current_level = ? WHERE id = ?', level, s.id);
    }
    const seconds = prev ? Math.max(15, Math.min(120, Math.round((t - prev.created_at) / 1000))) : 20;
    if (!isEvent) logActivity(req.user.id, s.lang, voice ? { seconds, messages: 1, speakSeconds, spokenText: text } : { seconds, messages: 1, text });
  });

  res.json({
    user: aiMessageOut(one('SELECT * FROM ai_messages WHERE id = ?', userMsg.lastInsertRowid)),
    assistant: aiMessageOut(one('SELECT * FROM ai_messages WHERE id = ?', assistantId)),
    currentLevel: level, levelChanged: level !== s.current_level, emotion: turn.emotion || 'neutral', lessonDone: !!(s.lesson && turn.lessonDone), action: turn.action || null,
  });
  } finally { busySessions.delete(s.id); }
}));

router.post('/ai/sessions/:id/end', auth.requireUser, wrap(async (req, res) => {
  const s = one('SELECT * FROM ai_sessions WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!s) return bad(res, 'not_found', 404);
  if (s.ended_at && s.report) return res.json({ report: JSON.parse(s.report) });
  const persona = one('SELECT * FROM personas WHERE id = ?', s.persona_id);
  const transcript = all('SELECT role, content FROM ai_messages WHERE session_id = ? ORDER BY id', s.id);
  const mistakes = all('SELECT type, wrong, right_text FROM mistakes WHERE session_id = ?', s.id);
  levelSignals.delete(`sig_${s.id}`);
  const userTurns = transcript.filter((m) => m.role === 'user').length;
  let report;
  if (userTurns === 0) {
    report = { summary: '', strengths: [], focus: [], newWords: [], score: 0, levelEstimate: null, empty: true };
  } else {
    try {
      report = await ai.sessionReport({ persona, user: req.user, transcript, mistakes });
    } catch (err) {
      console.error('[ai report]', err.message);
      return bad(res, 'ai_unavailable', 502);
    }
  }
  report.mistakes = mistakes.map((m) => ({ type: m.type, wrong: m.wrong, right: m.right_text }));
  report.messages = userTurns;
  report.minutes = Math.max(1, Math.round((now() - s.started_at) / 60000));
  report.levelStart = s.level;
  report.levelEnd = s.current_level;
  run('UPDATE ai_sessions SET ended_at = ?, report = ? WHERE id = ?', now(), JSON.stringify(report), s.id);
  if (report.remember?.length) run('UPDATE personas SET memory = ? WHERE id = ?', ai.mergeMemory(persona.memory, report.remember), persona.id);
  // a level reached during a real conversation becomes the learner's level, so the next session starts there
  if (userTurns >= 4 && s.current_level !== s.level && req.user.learning_lang === s.lang && req.user.level === s.level) {
    run('UPDATE users SET level = ? WHERE id = ?', s.current_level, req.user.id);
    run('INSERT INTO level_history (user_id, lang, level, at) VALUES (?, ?, ?, ?)', req.user.id, s.lang, s.current_level, now());
    report.newLevel = s.current_level;
  }
  res.json({ report });
}));

// ---------------------------------------------------------------- words
router.post('/translate', auth.requireUser, wrap(async (req, res) => {
  const word = str(req.body.word, 80);
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  if (!word) return bad(res, 'empty');
  if (!useAiQuota(req.user)) return bad(res, 'daily_limit', 429);
  const toLang = req.user.native_lang && req.user.native_lang !== lang ? req.user.native_lang : (lang === 'en' ? 'uz' : 'en');
  try {
    const out = await ai.translateWord({ word, context: str(req.body.context, 400), fromLang: lang, toLang });
    res.json({ word, lang, ...out });
  } catch (err) {
    console.error('[ai translate]', err.message);
    bad(res, 'ai_unavailable', 502);
  }
}));

router.get('/words', auth.requireUser, (req, res) => {
  res.json({ words: all('SELECT id, lang, word, translation, created_at AS at FROM saved_words WHERE user_id = ? ORDER BY id DESC LIMIT 500', req.user.id) });
});

router.post('/words', auth.requireUser, (req, res) => {
  const word = str(req.body.word, 80);
  const translation = str(req.body.translation, 200);
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  if (!word || !translation) return bad(res, 'empty');
  run(`INSERT INTO saved_words (user_id, lang, word, translation, created_at) VALUES (?,?,?,?,?)
       ON CONFLICT(user_id, lang, word) DO UPDATE SET translation = excluded.translation`, req.user.id, lang, word, translation, now());
  res.json({ ok: true });
});

router.delete('/words/:id', auth.requireUser, (req, res) => {
  run('DELETE FROM saved_words WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- rooms (lists; live chat is in realtime.js)
router.get('/rooms', auth.requireUser, (req, res) => {
  const lang = catalog.isLearnable(req.query.lang) ? req.query.lang : req.user.learning_lang;
  const rows = all(`SELECT r.*, (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.left_at IS NULL) AS members,
                      (SELECT MAX(created_at) FROM room_messages x WHERE x.room_id = r.id) AS last_at
                    FROM rooms r WHERE r.kind = 'group' AND r.closed = 0 AND r.lang = ?
                    ORDER BY members DESC, r.id DESC LIMIT 60`, lang);
  const ids = rows.map((r) => r.id);
  const memberRows = ids.length ? all(`SELECT m.room_id, u.id, u.name, u.country FROM room_members m JOIN users u ON u.id = m.user_id
                                       WHERE m.left_at IS NULL AND m.room_id IN (${ids.map(() => '?').join(',')})`, ...ids) : [];
  res.json({
    rooms: rows.map((r) => ({
      id: r.id, lang: r.lang, level: r.level, topic: r.topic, title: r.title, max: r.max_members, members: r.members, lastAt: r.last_at,
      people: memberRows.filter((m) => m.room_id === r.id).map((m) => ({ id: m.id, name: m.name, country: m.country })),
    })),
  });
});

router.post('/rooms', auth.requireUser, (req, res) => {
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  if (!lang) return bad(res, 'onboarding_required');
  const level = catalog.LEVEL_CODES.includes(req.body.level) ? req.body.level : req.user.level;
  const topic = catalog.TOPICS.some((t) => t.code === req.body.topic) ? req.body.topic : null;
  const title = str(req.body.title, 60) || null;
  const info = run('INSERT INTO rooms (kind, lang, level, topic, title, max_members, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
    'group', lang, level, topic, title, catalog.GROUP_MAX, req.user.id, now());
  res.json({ room: { id: Number(info.lastInsertRowid) } });
});

router.get('/dm', auth.requireUser, (req, res) => {
  const rows = all(`SELECT r.id, r.lang, r.created_at, u.id AS other_id, u.name AS other_name, u.country AS other_country,
                      (SELECT content FROM room_messages x WHERE x.room_id = r.id AND x.kind IN ('text','voice') ORDER BY x.id DESC LIMIT 1) AS last_text
                    FROM rooms r
                    JOIN room_members me ON me.room_id = r.id AND me.user_id = ?
                    JOIN room_members o ON o.room_id = r.id AND o.user_id != ?
                    JOIN users u ON u.id = o.user_id
                    WHERE r.kind = 'dm' ORDER BY r.id DESC LIMIT 30`, req.user.id, req.user.id);
  res.json({ chats: rows.map((r) => ({ id: r.id, lang: r.lang, at: r.created_at, other: { id: r.other_id, name: r.other_name, country: r.other_country }, lastText: r.last_text })) });
});

// ---------------------------------------------------------------- people
router.get('/users/:id', auth.requireUser, (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ? AND banned = 0', req.params.id);
  if (!u) return bad(res, 'not_found', 404);
  const isFriend = !!one('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?', req.user.id, u.id);
  const blocked = !!one('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', req.user.id, u.id);
  res.json({ user: { ...auth.publicUser(u), nativeLang: u.native_lang }, isFriend, blocked });
});

router.get('/friends', auth.requireUser, (req, res) => {
  const rows = all(`SELECT u.* FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND u.banned = 0 ORDER BY f.created_at DESC`, req.user.id);
  res.json({ friends: rows.map((u) => ({ ...auth.publicUser(u), lastSeen: u.last_seen })) });
});

router.post('/friends/:id', auth.requireUser, (req, res) => {
  if (Number(req.params.id) === req.user.id) return bad(res, 'self');
  if (!one('SELECT id FROM users WHERE id = ?', req.params.id)) return bad(res, 'not_found', 404);
  run('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?,?,?)', req.user.id, req.params.id, now());
  res.json({ ok: true });
});

router.delete('/friends/:id', auth.requireUser, (req, res) => {
  run('DELETE FROM friends WHERE user_id = ? AND friend_id = ?', req.user.id, req.params.id);
  res.json({ ok: true });
});

router.post('/blocks/:id', auth.requireUser, (req, res) => {
  if (Number(req.params.id) === req.user.id) return bad(res, 'self');
  run('INSERT OR IGNORE INTO blocks (user_id, blocked_id, created_at) VALUES (?,?,?)', req.user.id, req.params.id, now());
  run('DELETE FROM friends WHERE user_id = ? AND friend_id = ?', req.user.id, req.params.id);
  res.json({ ok: true });
});

router.delete('/blocks/:id', auth.requireUser, (req, res) => {
  run('DELETE FROM blocks WHERE user_id = ? AND blocked_id = ?', req.user.id, req.params.id);
  res.json({ ok: true });
});

router.post('/reports', auth.requireUser, (req, res) => {
  const target = Number(req.body.targetId);
  const reason = str(req.body.reason, 500);
  if (!target || target === req.user.id || !reason) return bad(res, 'invalid_report');
  run('INSERT INTO reports (reporter_id, target_id, room_id, reason, created_at) VALUES (?,?,?,?,?)', req.user.id, target, req.body.roomId || null, reason, now());
  res.json({ ok: true });
});

// ---------------------------------------------------------------- stats
function streak(days) {
  const set = new Set(days);
  let count = 0;
  const d = new Date();
  if (!set.has(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1); // today not practised yet still keeps yesterday's streak
  while (set.has(d.toISOString().slice(0, 10))) { count++; d.setUTCDate(d.getUTCDate() - 1); }
  return count;
}

router.get('/stats', auth.requireUser, (req, res) => {
  const uid = req.user.id;
  const lang = catalog.isLearnable(req.query.lang) ? req.query.lang : null;
  const langSql = lang ? ' AND lang = ?' : '';
  const p = lang ? [uid, lang] : [uid];
  const since = new Date(Date.now() - 29 * 86400e3).toISOString().slice(0, 10);

  const totals = one(`SELECT COALESCE(SUM(seconds),0) AS seconds, COALESCE(SUM(messages),0) AS messages, COALESCE(SUM(words),0) AS words,
                        COALESCE(SUM(speak_seconds),0) AS speak, COALESCE(SUM(spoken_words),0) AS spoken FROM activity WHERE user_id = ?${langSql}`, ...p);
  const daily = all(`SELECT day, SUM(seconds) AS seconds, SUM(messages) AS messages, SUM(words) AS words, SUM(speak_seconds) AS speak, SUM(spoken_words) AS spoken
                     FROM activity WHERE user_id = ?${langSql} AND day >= ? GROUP BY day ORDER BY day`, ...p, since);
  const allDays = all('SELECT DISTINCT day FROM activity WHERE user_id = ? AND messages > 0', uid).map((r) => r.day);
  const mistakeTypes = all(`SELECT type, COUNT(*) AS n FROM mistakes WHERE user_id = ?${langSql} GROUP BY type ORDER BY n DESC`, ...p);
  const recentMistakes = all(`SELECT lang, type, wrong, right_text AS right, created_at AS at FROM mistakes WHERE user_id = ?${langSql} ORDER BY id DESC LIMIT 12`, ...p);
  const levels = all(`SELECT lang, level, at FROM level_history WHERE user_id = ?${langSql} ORDER BY at`, ...p);
  const aiSessions = one(`SELECT COUNT(*) AS n, AVG(json_extract(report, '$.score')) AS avg_score FROM ai_sessions WHERE user_id = ? AND report IS NOT NULL${langSql}`, ...p);
  const scores = all(`SELECT ended_at AS at, json_extract(report, '$.score') AS score FROM ai_sessions WHERE user_id = ? AND report IS NOT NULL AND json_extract(report, '$.empty') IS NULL${langSql} ORDER BY id DESC LIMIT 20`, ...p).reverse();
  const savedWords = one('SELECT COUNT(*) AS n FROM saved_words WHERE user_id = ?', uid).n;

  const lbLang = lang || req.user.learning_lang;
  const weekAgo = new Date(Date.now() - 6 * 86400e3).toISOString().slice(0, 10);
  const leaderboard = lbLang ? all(`SELECT u.id, u.name, u.country, SUM(a.words) + SUM(a.spoken_words) AS words, SUM(a.speak_seconds) AS speak
                                     FROM activity a JOIN users u ON u.id = a.user_id
                                     WHERE a.lang = ? AND a.day >= ? AND u.banned = 0
                                     GROUP BY u.id ORDER BY speak DESC, words DESC LIMIT 10`, lbLang, weekAgo).map((r) => ({ ...r, speakMinutes: Math.round(r.speak / 60) })) : [];

  res.json({
    totals: {
      minutes: Math.round(totals.seconds / 60), messages: totals.messages, words: totals.words, savedWords,
      speakMinutes: Math.round(totals.speak / 60), spokenWords: totals.spoken,
      wpm: totals.speak >= 30 ? Math.round(totals.spoken / (totals.speak / 60)) : null, aiSessions: aiSessions.n, avgScore: aiSessions.avg_score ? Math.round(aiSessions.avg_score) : null },
    streak: streak(allDays),
    daily: daily.map((d) => ({ day: d.day, minutes: Math.round(d.seconds / 60), speakMinutes: Math.round((d.speak || 0) / 6) / 10, messages: d.messages, words: d.words, wpm: d.speak >= 30 ? Math.round(d.spoken / (d.speak / 60)) : null })),
    mistakeTypes, recentMistakes, levels, scores, leaderboard, leaderboardLang: lbLang,
  });
});

// ---------------------------------------------------------------- mock exams
const exam = require('./exam');
const SECTIONS = ['listening', 'reading', 'writing', 'speaking'];

router.post('/exam/generate', auth.requireUser, wrap(async (req, res) => {
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  const section = SECTIONS.includes(req.body.section) ? req.body.section : null;
  const level = catalog.LEVEL_CODES.includes(req.body.level) ? req.body.level : (req.user.level || 'B1');
  if (!section) return bad(res, 'invalid_section');
  if (ai.DEMO) return res.json({ content: exam.DEMO[section], demo: true });
  if (!useAiQuota(req.user)) return bad(res, 'daily_limit', 429);
  try {
    const raw = await ai.callClaude({ system: exam.generatePrompt(section, lang, level), messages: [{ role: 'user', content: 'Create the material now.' }], maxTokens: 2500, model: ai.REPORT_MODEL });
    res.json({ content: ai.parseJson(raw) });
  } catch (err) {
    console.error('[exam generate]', err.message);
    bad(res, 'ai_unavailable', 502);
  }
}));

router.post('/exam/grade', auth.requireUser, wrap(async (req, res) => {
  const b = req.body;
  const lang = catalog.isLearnable(b.lang) ? b.lang : req.user.learning_lang;
  const level = catalog.LEVEL_CODES.includes(b.level) ? b.level : (req.user.level || 'B1');
  const score = (x) => (x && Number.isFinite(+x.correct) && Number.isFinite(+x.total) ? { correct: Math.max(0, Math.min(+x.total, +x.correct)), total: Math.max(1, Math.min(20, +x.total)) } : null);
  const listening = score(b.listening);
  const reading = score(b.reading);
  const writing = b.writing && typeof b.writing.text === 'string' ? { task: str(b.writing.task, 1200), text: String(b.writing.text).slice(0, 8000), words: (String(b.writing.text).match(/[\p{L}\p{N}']+/gu) || []).length } : null;
  const speaking = Array.isArray(b.speaking) ? b.speaking.slice(0, 12).map((x) => ({ q: str(x.q, 400), a: str(x.a, 3000) })) : null;
  let graded;
  if (ai.DEMO || (!writing && !speaking)) graded = exam.demoGrade({ writing, speaking });
  else {
    try {
      const raw = await ai.callClaude({ system: exam.gradePrompt({ lang, level, native: req.user.native_lang || 'en', writing, speaking, listening, reading }), messages: [{ role: 'user', content: 'Grade the exam now.' }], maxTokens: 1800, model: ai.REPORT_MODEL });
      graded = ai.parseJson(raw);
    } catch (err) {
      console.error('[exam grade]', err.message);
      return bad(res, 'ai_unavailable', 502);
    }
  }
  const result = exam.finalize({ lang, listening, reading, graded });
  if (speaking) logActivity(req.user.id, lang, { messages: speaking.length, speakSeconds: Math.min(900, +b.speakSeconds || 0), spokenText: speaking.map((x) => x.a).join(' ') });
  const info = run('INSERT INTO exams (user_id, lang, level, result, created_at) VALUES (?,?,?,?,?)', req.user.id, lang, level, JSON.stringify(result), now());
  res.json({ id: Number(info.lastInsertRowid), result });
}));

router.get('/exams', auth.requireUser, (req, res) => {
  res.json({ exams: all('SELECT id, lang, level, result, created_at AS at FROM exams WHERE user_id = ? ORDER BY id DESC LIMIT 20', req.user.id).map((e) => ({ ...e, result: JSON.parse(e.result) })) });
});


// ---------------------------------------------------------------- server speech: transcription and natural voices
const STT_DAILY = parseInt(process.env.STT_DAILY_SECONDS || '3600', 10);
// one utterance of the live call (16 kHz WAV) -> text
router.post('/stt', auth.requireUser, wrap(async (req, res) => {
  if (!speech.sttEnabled()) return bad(res, 'voice_unavailable', 503);
  const wav = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const secs = voices.wavSeconds(wav);
  if (secs < 0.3 || secs > 45) return bad(res, 'voice_sample_length');
  const day = today();
  const u = one('SELECT stt_day, stt_secs FROM users WHERE id = ?', req.user.id);
  const used = u.stt_day === day ? u.stt_secs : 0;
  if (!req.user.is_admin && used + secs > STT_DAILY) return bad(res, 'daily_limit', 429);
  const lang = catalog.isLearnable(req.query.lang) ? req.query.lang : null;
  // beginners mix languages: let the model detect the language then
  const mixed = req.query.mixed === '1';
  try {
    const text = await speech.transcribe(wav, { lang: mixed ? null : lang, prompt: str(req.query.context, 300) });
    run('UPDATE users SET stt_day = ?, stt_secs = ? WHERE id = ?', day, Math.round(used + secs), req.user.id);
    // Whisper sometimes "hears" these in silence
    const junk = /^(thanks? for watching|thank you\.?|bye\.?|you|\.+|продолжение следует\.*|субтитры.*)$/i.test(text);
    res.json({ text: junk ? '' : text });
  } catch (err) {
    console.error('[stt]', err.message);
    bad(res, 'voice_unavailable', 502);
  }
}));

// the partner's line in a natural, emotional voice -> MP3
const sayCache = new Map();
router.post('/tts/say', auth.requireUser, wrap(async (req, res) => {
  if (!speech.ttsEnabled()) return bad(res, 'voice_unavailable', 503);
  const text = str(req.body.text, 600);
  if (!text) return bad(res, 'empty_message');
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : 'en';
  const gender = req.body.gender === 'male' ? 'male' : 'female';
  const emotion = /^[a-z]{3,12}$/.test(req.body.emotion || '') ? req.body.emotion : 'neutral';
  const key = `${speech.pickVoice(gender, req.body.voiceKey)}|${lang}|${emotion}|${req.body.slow ? 1 : 0}|${text}`;
  let audio = sayCache.get(key);
  if (!audio) {
    const day = today();
    const u = one('SELECT tts_day, tts_chars FROM users WHERE id = ?', req.user.id);
    const used = u.tts_day === day ? u.tts_chars : 0;
    if (!req.user.is_admin && used + text.length > TTS_DAILY * 5) return bad(res, 'daily_limit', 429);
    try { audio = await speech.synthesize(text, { lang, gender, emotion, voiceKey: str(req.body.voiceKey, 60), slow: !!req.body.slow }); }
    catch (err) { console.error('[tts say]', err.message); return bad(res, 'voice_unavailable', 502); }
    run('UPDATE users SET tts_day = ?, tts_chars = ? WHERE id = ?', day, used + text.length, req.user.id);
    sayCache.set(key, audio);
    if (sayCache.size > 400) sayCache.delete(sayCache.keys().next().value);
  }
  res.set('Content-Type', 'audio/mpeg').set('Cache-Control', 'private, max-age=86400').send(audio);
}));

// ---------------------------------------------------------------- music the partner can play
// Full songs through YouTube when YOUTUBE_API_KEY is set; otherwise 30-second previews from Apple's public iTunes search.
const musicCache = new Map();
router.get('/music/search', auth.requireUser, wrap(async (req, res) => {
  const q = str(req.query.q, 120);
  if (!q) return bad(res, 'empty_message');
  if (musicCache.has(q)) return res.json({ track: musicCache.get(q) });
  let track = null;
  try {
    if (process.env.YOUTUBE_API_KEY) {
      const u = new URL('https://www.googleapis.com/youtube/v3/search');
      Object.entries({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '1', q, key: process.env.YOUTUBE_API_KEY }).forEach(([k, v]) => u.searchParams.set(k, v));
      const j = await (await fetch(u, { signal: AbortSignal.timeout(8000) })).json();
      const it = j.items?.[0];
      if (it) track = { source: 'youtube', videoId: it.id.videoId, title: it.snippet.title, artist: it.snippet.channelTitle, artwork: it.snippet.thumbnails?.high?.url || '' };
    }
    if (!track) {
      const u = new URL('https://itunes.apple.com/search');
      Object.entries({ term: q, media: 'music', entity: 'song', limit: '1' }).forEach(([k, v]) => u.searchParams.set(k, v));
      const j = await (await fetch(u, { signal: AbortSignal.timeout(8000) })).json();
      const it = j.results?.[0];
      if (it?.previewUrl) track = { source: 'preview', previewUrl: it.previewUrl, title: it.trackName, artist: it.artistName, artwork: (it.artworkUrl100 || '').replace('100x100', '300x300'), link: it.trackViewUrl };
    }
  } catch (err) { console.error('[music]', err.message); }
  if (track) { musicCache.set(q, track); if (musicCache.size > 300) musicCache.delete(musicCache.keys().next().value); }
  res.json({ track });
}));

// ---------------------------------------------------------------- study plan (IELTS / CEFR goal + deadline -> daily tasks)
function planOut(p, user) {
  const plan = JSON.parse(p.data);
  const day = notifier.localDay(p.tz_offset);
  const di = notifier.dayIndex(p.start_day, day);
  const { week, tasks } = planLib.tasksForDay(plan, di);
  const saved = new Map(all('SELECT * FROM plan_tasks WHERE plan_id = ? AND day = ?', p.id, day).map((r) => [r.idx, r]));
  // automatic progress: lessons finished, minutes spoken today, mock sections taken today
  const lessonsDone = new Set(all('SELECT code FROM lesson_progress WHERE user_id = ? AND lang = ?', user.id, p.lang).map((r) => r.code));
  const act = one('SELECT COALESCE(SUM(seconds),0) AS s FROM activity WHERE user_id = ? AND day = ? AND lang = ?', user.id, today(), p.lang);
  const dayStart = Date.parse(`${day}T00:00:00Z`) + p.tz_offset * 60000;
  const examsToday = all('SELECT result FROM exams WHERE user_id = ? AND lang = ? AND created_at >= ?', user.id, p.lang, dayStart)
    .flatMap((e) => Object.keys(JSON.parse(e.result).sections || {}));
  const out = tasks.map((t, idx) => {
    const r = saved.get(idx);
    let status = r?.status || 'todo';
    if (status !== 'done') {
      if (t.kind === 'lesson' && lessonsDone.has(t.lesson)) status = 'done';
      if (t.kind === 'talk' && act.s >= t.minutes * 60 * 0.8) status = 'done';
      if (t.kind === 'exam' && examsToday.includes(t.section)) status = 'done';
    }
    return { idx, ...t, status, result: r?.result ? JSON.parse(r.result) : null, answer: r?.answer || '' };
  });
  const totalDays = plan.roadmap.length * 7;
  const doneDays = all("SELECT day, COUNT(*) AS n FROM plan_tasks WHERE plan_id = ? AND status = 'done' GROUP BY day", p.id);
  // streak: consecutive past days (ending yesterday or today) with at least one finished task
  const doneSet = new Set(doneDays.map((d) => d.day));
  if (out.some((x) => x.status === 'done')) doneSet.add(day);
  let streak = 0;
  for (let d = new Date(`${day}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() - 1)) {
    const k = d.toISOString().slice(0, 10);
    if (doneSet.has(k)) streak++; else if (k !== day) break;
    if (streak > 400) break;
  }
  return {
    id: p.id, lang: p.lang, target: p.target, months: p.months, startDay: p.start_day, remindAt: p.remind_at,
    day, dayIndex: di, totalDays, plan, week, tasks: out, streak, activeDays: doneSet.size,
  };
}
const activePlan = (userId) => one('SELECT * FROM study_plans WHERE user_id = ? AND active = 1 ORDER BY id DESC LIMIT 1', userId);

router.get('/plan', auth.requireUser, (req, res) => {
  const p = activePlan(req.user.id);
  res.json({ plan: p ? planOut(p, req.user) : null });
});

// preview a plan before saving it (no AI, instant)
router.post('/plan/preview', auth.requireUser, (req, res) => {
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  const target = lang === 'en' ? Math.max(3, Math.min(9, Math.round((Number(req.body.target) || 6.5) * 2) / 2)) : (catalog.LEVEL_CODES.includes(req.body.target) ? req.body.target : 'B2');
  const months = Math.max(1, Math.min(36, parseInt(req.body.months, 10) || 6));
  res.json({ preview: planLib.makePlan({ lang, level: req.user.level || 'A0', target, months, minutes: Number(req.body.minutes) || null }) });
});

router.post('/plan', auth.requireUser, (req, res) => {
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : req.user.learning_lang;
  if (!lang) return bad(res, 'onboarding_required');
  const target = lang === 'en' ? Math.max(3, Math.min(9, Math.round((Number(req.body.target) || 6.5) * 2) / 2)) : (catalog.LEVEL_CODES.includes(req.body.target) ? req.body.target : 'B2');
  const months = Math.max(1, Math.min(36, parseInt(req.body.months, 10) || 6));
  const tz = Math.max(-840, Math.min(720, parseInt(req.body.tzOffset, 10) || 0));
  const remindAt = /^\d{2}:\d{2}$/.test(req.body.remindAt || '') ? req.body.remindAt : '19:00';
  const plan = planLib.makePlan({ lang, level: req.user.level || 'A0', target, months, minutes: Number(req.body.minutes) || null });
  run('UPDATE study_plans SET active = 0 WHERE user_id = ?', req.user.id);
  const start = notifier.localDay(tz);
  // the reminder for today is not due if the learner set the plan up after the reminder time
  const info = run('INSERT INTO study_plans (user_id, lang, target, months, start_day, data, remind_at, tz_offset, last_reminded, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    req.user.id, lang, typeof target === 'number' ? target : catalog.LEVEL_CODES.indexOf(target), months, start, JSON.stringify(plan), remindAt, tz, start, now());
  const unit = { uz: ['oy', 'daqiqa/kun'], ru: ['мес.', 'мин/день'] }[req.user.ui_lang] || ['months', 'min/day'];
  notifier.notify(req.user.id, { kind: 'plan', title: lang === 'en' ? `IELTS ${target}` : `${target}`, body: `${months} ${unit[0]} · ${plan.daily} ${unit[1]}`, link: '/plan' });
  res.json({ plan: planOut(one('SELECT * FROM study_plans WHERE id = ?', info.lastInsertRowid), req.user) });
});

router.put('/plan', auth.requireUser, (req, res) => {
  const p = activePlan(req.user.id);
  if (!p) return bad(res, 'not_found', 404);
  const remindAt = /^\d{2}:\d{2}$/.test(req.body.remindAt || '') ? req.body.remindAt : p.remind_at;
  const tz = Number.isFinite(parseInt(req.body.tzOffset, 10)) ? parseInt(req.body.tzOffset, 10) : p.tz_offset;
  run('UPDATE study_plans SET remind_at = ?, tz_offset = ? WHERE id = ?', remindAt, tz, p.id);
  res.json({ plan: planOut(one('SELECT * FROM study_plans WHERE id = ?', p.id), req.user) });
});

router.delete('/plan', auth.requireUser, (req, res) => {
  run('UPDATE study_plans SET active = 0 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

// Written homework (notebook text or a photo of the notebook, or a rule from memory) checked by the AI.
router.post('/plan/tasks/:idx/check', auth.requireUser, wrap(async (req, res) => {
  const p = activePlan(req.user.id);
  if (!p) return bad(res, 'not_found', 404);
  const day = notifier.localDay(p.tz_offset);
  const { tasks } = planLib.tasksForDay(JSON.parse(p.data), notifier.dayIndex(p.start_day, day));
  const idx = parseInt(req.params.idx, 10);
  const task = tasks[idx];
  if (!task || !['notebook', 'rule'].includes(task.kind)) return bad(res, 'invalid_task');
  const text = str(req.body.text, 4000);
  const image = typeof req.body.image === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(req.body.image) && req.body.image.length < 5_500_000 ? req.body.image : null;
  if (!text && !image) return bad(res, 'empty_message');
  if (!useAiQuota(req.user)) return bad(res, 'daily_limit', 429);
  let result;
  if (ai.DEMO) result = planLib.demoGrade({ text });
  else {
    try {
      const content = [];
      if (image) { const [, mt, data] = image.match(/^data:(image\/\w+);base64,(.*)$/); content.push({ type: 'image', source: { type: 'base64', media_type: mt, data } }); }
      content.push({ type: 'text', text: text || '(see the photo)' });
      const raw = await ai.callClaude({ system: planLib.gradePrompt({ task, lang: p.lang, native: req.user.native_lang || 'en', level: req.user.level || 'A1', hasImage: !!image }), messages: [{ role: 'user', content }], maxTokens: 900 });
      const j = ai.parseJson(raw);
      result = { score: Math.max(0, Math.min(10, Number(j.score) || 0)), feedback: str(j.feedback, 900), band: Number(j.band) || null,
        corrections: (Array.isArray(j.corrections) ? j.corrections : []).slice(0, 6).map((c) => ({ wrong: str(c.wrong), right: str(c.right), note: str(c.note, 300) })).filter((c) => c.wrong && c.right) };
    } catch (err) {
      run('UPDATE users SET ai_count = ai_count - 1 WHERE id = ? AND ai_count > 0', req.user.id);
      console.error('[plan check]', err.message);
      return bad(res, 'ai_unavailable', 502);
    }
  }
  const status = result.score >= 5 ? 'done' : 'tried';
  run(`INSERT INTO plan_tasks (plan_id, day, idx, status, answer, result, done_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(plan_id, day, idx) DO UPDATE SET status = excluded.status, answer = excluded.answer, result = excluded.result, done_at = excluded.done_at`,
  p.id, day, idx, status, text || '[photo]', JSON.stringify(result), now());
  for (const c of result.corrections) run('INSERT INTO mistakes (user_id, lang, type, wrong, right_text, created_at) VALUES (?,?,?,?,?,?)', req.user.id, p.lang, 'other', c.wrong, c.right, now());
  res.json({ result, status, plan: planOut(p, req.user) });
}));

router.post('/plan/tasks/:idx/done', auth.requireUser, (req, res) => {
  const p = activePlan(req.user.id);
  if (!p) return bad(res, 'not_found', 404);
  const day = notifier.localDay(p.tz_offset);
  const { tasks } = planLib.tasksForDay(JSON.parse(p.data), notifier.dayIndex(p.start_day, day));
  const idx = parseInt(req.params.idx, 10);
  if (!tasks[idx] || ['notebook', 'rule'].includes(tasks[idx].kind)) return bad(res, 'invalid_task');
  run(`INSERT INTO plan_tasks (plan_id, day, idx, status, done_at) VALUES (?,?,?,'done',?)
       ON CONFLICT(plan_id, day, idx) DO UPDATE SET status = 'done', done_at = excluded.done_at`, p.id, day, idx, now());
  res.json({ plan: planOut(p, req.user) });
});

// ---------------------------------------------------------------- notifications
router.get('/notifications', auth.requireUser, (req, res) => {
  res.json({
    items: all('SELECT id, kind, title, body, link, read, created_at AS at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id),
    unread: one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', req.user.id).n,
  });
});
router.post('/notifications/read', auth.requireUser, (req, res) => {
  run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});
router.get('/push/key', (_req, res) => res.json({ key: notifier.publicKey() || null }));
router.post('/push/subscribe', auth.requireUser, (req, res) => {
  const sub = req.body.subscription;
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return bad(res, 'invalid_subscription');
  run('INSERT INTO push_subs (endpoint, user_id, sub, created_at) VALUES (?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, sub = excluded.sub',
    sub.endpoint.slice(0, 600), req.user.id, JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } }), now());
  res.json({ ok: true });
});
router.delete('/push/subscribe', auth.requireUser, (req, res) => {
  run('DELETE FROM push_subs WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});
// External scheduler (GitHub Actions) calls this every 15 minutes; it also wakes a sleeping free server.
router.all('/cron/reminders', (req, res) => {
  if (!process.env.CRON_KEY || req.get('x-cron-key') !== process.env.CRON_KEY) return bad(res, 'forbidden', 403);
  res.json({ sent: notifier.runReminders() });
});

// ---------------------------------------------------------------- cloned voices (NeuronAI)
const TTS_DAILY = parseInt(process.env.TTS_DAILY_CHARS || '4000', 10);
const ttsCache = new Map();
router.get('/voices', auth.requireUser, (req, res) => {
  res.json({ enabled: voices.enabled(), voices: all('SELECT id, name, owner_name AS ownerName, lang, created_at AS at FROM voices WHERE user_id = ? ORDER BY id DESC', req.user.id) });
});
router.get('/voices/consent', auth.requireUser, (req, res) => {
  const owner = str(req.query.owner, 40);
  const lang = catalog.UI_LANGS.includes(req.query.lang) ? req.query.lang : (req.user.native_lang || 'uz');
  if (!owner) return bad(res, 'invalid_name');
  res.json({ text: voices.consentText(lang, owner, req.user.name), lang });
});
router.post('/voices', auth.requireUser, wrap(async (req, res) => {
  if (!voices.enabled()) return bad(res, 'voice_unavailable', 503);
  const name = str(req.body.name, 30);
  const owner = str(req.body.ownerName, 40);
  const lang = catalog.UI_LANGS.includes(req.body.lang) ? req.body.lang : 'uz';
  if (!name || !owner) return bad(res, 'invalid_name');
  if (req.body.consent !== true) return bad(res, 'consent_required');
  if (one('SELECT COUNT(*) AS n FROM voices WHERE user_id = ?', req.user.id).n >= 5) return bad(res, 'too_many_voices');
  const b64 = String(req.body.audio || '').replace(/^data:audio\/wav;base64,/, '');
  const wav = Buffer.from(b64, 'base64');
  const secs = voices.wavSeconds(wav);
  if (secs < 6 || secs > 30) return bad(res, 'voice_sample_length');
  const refText = voices.consentText(lang, owner, req.user.name); // what the owner was asked to say
  try {
    const providerId = await voices.cloneVoice({ wav, name: `${name} (${req.user.id})`, lang, refText });
    const info = run('INSERT INTO voices (user_id, name, owner_name, provider, provider_id, lang, consent_text, created_at) VALUES (?,?,?,?,?,?,?,?)',
      req.user.id, name, owner, 'neuronai', providerId, lang, refText, now());
    res.json({ voice: { id: Number(info.lastInsertRowid), name, ownerName: owner, lang } });
  } catch (err) {
    console.error('[voice clone]', err.message);
    bad(res, 'voice_clone_failed', 502);
  }
}));
router.delete('/voices/:id', auth.requireUser, wrap(async (req, res) => {
  const v = one('SELECT * FROM voices WHERE id = ? AND user_id = ?', Number(req.params.id) || 0, req.user.id);
  if (!v) return bad(res, 'not_found', 404);
  try { await voices.deleteVoice(v.provider_id); } catch (err) { console.error('[voice delete]', err.message); }
  run('UPDATE personas SET voice_id = NULL WHERE voice_id = ?', v.id);
  run('DELETE FROM voices WHERE id = ?', v.id);
  res.json({ ok: true });
}));
// speak text with a cloned voice: returns MP3
router.post('/tts', auth.requireUser, wrap(async (req, res) => {
  const v = one('SELECT * FROM voices WHERE id = ? AND user_id = ?', Number(req.body.voiceId) || 0, req.user.id);
  if (!v || !voices.enabled()) return bad(res, 'voice_unavailable', 404);
  const text = str(req.body.text, 600);
  const lang = catalog.isLearnable(req.body.lang) ? req.body.lang : v.lang;
  if (!text) return bad(res, 'empty_message');
  const key = `${v.provider_id}|${lang}|${text}`;
  let audio = ttsCache.get(key);
  if (!audio) {
    const day = today();
    const u = one('SELECT tts_day, tts_chars FROM users WHERE id = ?', req.user.id);
    const used = u.tts_day === day ? u.tts_chars : 0;
    if (!req.user.is_admin && used + text.length > TTS_DAILY) return bad(res, 'daily_limit', 429);
    try { audio = await voices.synth({ voiceId: v.provider_id, text, lang }); }
    catch (err) { console.error('[tts]', err.message); return bad(res, 'voice_unavailable', 502); }
    run('UPDATE users SET tts_day = ?, tts_chars = ? WHERE id = ?', day, used + text.length, req.user.id);
    ttsCache.set(key, audio);
    if (ttsCache.size > 200) ttsCache.delete(ttsCache.keys().next().value);
  }
  res.set('Content-Type', 'audio/mpeg').set('Cache-Control', 'private, max-age=86400').send(audio);
}));

// ---------------------------------------------------------------- admin
router.get('/admin/overview', auth.requireUser, auth.requireAdmin, (_req, res) => {
  const day = today();
  res.json({
    users: one('SELECT COUNT(*) AS n FROM users').n,
    newToday: one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', new Date(`${day}T00:00:00Z`).getTime()).n,
    activeToday: one('SELECT COUNT(DISTINCT user_id) AS n FROM activity WHERE day = ?', day).n,
    messagesToday: one('SELECT COALESCE(SUM(messages),0) AS n FROM activity WHERE day = ?', day).n,
    aiCallsToday: one('SELECT COALESCE(SUM(ai_count),0) AS n FROM users WHERE ai_day = ?', day).n,
    openReports: one("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").n,
    byLang: all('SELECT learning_lang AS lang, COUNT(*) AS n FROM users WHERE learning_lang IS NOT NULL GROUP BY learning_lang ORDER BY n DESC'),
    openGroups: one("SELECT COUNT(*) AS n FROM rooms WHERE kind='group' AND closed=0").n,
  });
});

router.get('/admin/users', auth.requireUser, auth.requireAdmin, (req, res) => {
  const q = `%${str(req.query.q, 80)}%`;
  const rows = all(`SELECT u.*, (SELECT COUNT(*) FROM reports r WHERE r.target_id = u.id) AS reports
                    FROM users u WHERE u.email LIKE ? OR u.name LIKE ? ORDER BY u.id DESC LIMIT 100`, q, q);
  res.json({ users: rows.map((u) => ({ id: u.id, email: u.email, name: u.name, country: u.country, learningLang: u.learning_lang, level: u.level, isAdmin: !!u.is_admin, banned: !!u.banned, reports: u.reports, createdAt: u.created_at, lastSeen: u.last_seen })) });
});

router.post('/admin/users/:id/ban', auth.requireUser, auth.requireAdmin, (req, res) => {
  const banned = req.body.banned ? 1 : 0;
  if (Number(req.params.id) === req.user.id) return bad(res, 'self');
  run('UPDATE users SET banned = ? WHERE id = ?', banned, req.params.id);
  if (banned) run('DELETE FROM sessions WHERE user_id = ?', req.params.id);
  req.app.get('realtime')?.kickUser(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/admin/reports', auth.requireUser, auth.requireAdmin, (req, res) => {
  const status = ['open', 'resolved', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
  const rows = all(`SELECT r.*, a.name AS reporter_name, b.name AS target_name, b.email AS target_email, b.banned AS target_banned
                    FROM reports r JOIN users a ON a.id = r.reporter_id JOIN users b ON b.id = r.target_id
                    WHERE r.status = ? ORDER BY r.id DESC LIMIT 100`, status);
  res.json({
    reports: rows.map((r) => {
      const context = r.room_id ? all(`SELECT m.content, m.created_at AS at, u.name FROM room_messages m LEFT JOIN users u ON u.id = m.user_id
                                       WHERE m.room_id = ? AND m.user_id = ? AND m.kind = 'text' ORDER BY m.id DESC LIMIT 5`, r.room_id, r.target_id).reverse() : [];
      return { id: r.id, reason: r.reason, status: r.status, at: r.created_at, reporter: r.reporter_name, target: { id: r.target_id, name: r.target_name, email: r.target_email, banned: !!r.target_banned }, context };
    }),
  });
});

router.post('/admin/reports/:id', auth.requireUser, auth.requireAdmin, (req, res) => {
  const status = ['resolved', 'dismissed', 'open'].includes(req.body.status) ? req.body.status : 'resolved';
  run('UPDATE reports SET status = ? WHERE id = ?', status, req.params.id);
  res.json({ ok: true });
});

module.exports = router;

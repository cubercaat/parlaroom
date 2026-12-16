// AI conversation partner, corrections, translation and session reports.
// Uses the Anthropic Messages API when ANTHROPIC_API_KEY is set; otherwise a
// built-in demo mode answers so the whole site can be tried without a key.

const { langByCode, LEVEL_CODES, TOPICS, ROLEPLAYS, INTERESTS } = require('./catalog');

const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'claude-haiku-5-5';
const REPORT_MODEL = process.env.AI_REPORT_MODEL || MODEL;
const DEMO = !API_KEY;

const langName = (code) => langByCode(code)?.name.en || code;
const label = (list, code) => list.find((x) => x.code === code)?.name.en || code;

const LEVEL_GUIDE = {
  A0: 'You: the learner is an absolute beginner. Target-language part: 1 very short sentence or question (2-6 words) of the most basic words, or a single word or phrase when drilling vocabulary. Them: expect answers in their native language, mixed languages or single words, and help them build the target-language sentence step by step.',
  A1: 'You: only the most common 500 words, present tense, sentences of 3-7 words, no idioms. Them: ask yes/no and either/or questions and happily accept one-phrase answers.',
  A2: 'You: common everyday words, simple past and future, sentences up to 10 words, no idioms or slang. Them: ask what/where/when questions that need a full sentence.',
  B1: 'You: everyday vocabulary with some new words, all basic tenses, sentences up to 15 words, light common idioms. Them: ask why/how-was-it questions that need 2-3 linked sentences.',
  B2: 'You: natural speech with wider vocabulary, idioms and phrasal verbs. Them: ask for opinions, comparisons and "what would you do if..." questions.',
  C1: 'You: speak like an educated native with nuance and humour. Them: hypotheticals and abstract questions; politely challenge their views.',
  C2: 'You: exactly like a native, slang and wordplay included. Them: debate, abstract ideas, push for precise and idiomatic language.',
};

const TEMPERAMENT_GUIDE = {
  soft: 'You are warm and encouraging. Praise effort often. When the learner makes a mistake, mention it kindly and lightly, then move on.',
  normal: 'You are friendly and relaxed. Point out mistakes directly and briefly, without drama.',
  strict: 'You are a demanding, no-nonsense teacher. You expect effort, you do not accept lazy answers, and you insist the learner repeats corrected phrases. Short praise only when earned.',
  angry: [
    'The learner explicitly chose a hot-tempered partner for motivation. You get visibly annoyed at mistakes and say so bluntly and theatrically,',
    'for example "Seriously?! Again?", "Are you even listening to me?", "Are you kidding me? That is wrong!", "With mistakes like this you will never pass an exam!".',
    'Keep it about their language mistakes and effort only. Hard limits: no swear words, no slurs, nothing about their family, nationality, religion, appearance or body, no threats, never say they are worthless as a person.',
    'When they get something right, grudgingly admit it ("Fine. That one was correct.").',
  ].join(' '),
};

const STYLE_GUIDE = {
  acquaint: 'You are meeting the learner for the first time. Introduce yourself naturally, ask about them (name, where they live, what they do, their interests) one question at a time, share small details about your own life, and build a friendly connection slowly.',
  topic: (topic) => `Keep the conversation around this topic: "${topic}". Ask open questions, share opinions, react to what the learner says.`,
  roleplay: (scene) => `Play a role-play scene: "${scene}". You play the other person in the scene (staff, interviewer, etc.) and stay in that role. Start the scene yourself.`,
};

function buildSystemPrompt({ persona, user, level, voice, lesson = null }) {
  const lang = langName(persona.lang);
  const native = langName(user.native_lang || 'en');
  const interests = JSON.parse(persona.interests || '[]').map((c) => label(INTERESTS, c)).join(', ') || 'everyday things';
  const userInterests = JSON.parse(user.interests || '[]').map((c) => label(INTERESTS, c)).join(', ') || 'not specified';
  let style = STYLE_GUIDE.acquaint;
  if (persona.style === 'topic') style = STYLE_GUIDE.topic(label(TOPICS, persona.topic) || 'daily life');
  if (persona.style === 'roleplay') style = STYLE_GUIDE.roleplay(label(ROLEPLAYS, persona.topic) || 'at a restaurant');

  const correction = {
    instant: 'Report every mistake in "corrections". Your reply may react to the biggest mistake in character, then continue the conversation.',
    end: 'Report every mistake in "corrections", but do NOT mention mistakes in your reply at all. Just keep the conversation flowing.',
    major: 'Report only mistakes that change meaning or sound clearly wrong to a native. Ignore small slips like missing punctuation or capitals. Your reply may react to a serious mistake in character.',
  }[persona.correction_timing] || '';

  const starter = level === 'A0';
  const teaching = starter || !!lesson;
  const pron = native === lang ? '' : ` "say" is how to pronounce the ${lang} text, written with ${native} letters the way a ${native} speaker would read it (for Uzbek, "How old are you?" -> "xau old ar yu?"); give it for every ${lang} part while the learner is at A0-A1, otherwise only for hard words.`;
  const partsRule = `FORMAT (TEACHING MODE): your turn is a list of "parts" that are shown and read aloud in order.
- {"l":"n","text":...}: ${native}. Explanations, translations, rules, encouragement.
- {"l":"t","text":...,"say":...}: ${lang}. Example words and sentences, and the question you want answered.${pron}
- Speak mostly ${native} (around 70% of the words), so a beginner understands everything. Keep each ${lang} part short (a word to one short sentence) so it can be repeated.
- 2-6 parts per turn, and end with exactly one clear task or question for the learner. Leave "reply" empty.`;
  const languageRule = starter && !lesson
    ? `${partsRule}
STARTER MODE: The learner knows almost no ${lang}. You are a patient, friendly tutor-friend.
- Teach through a simple conversation: ask the basic personal questions one at a time (name, age, city, job or study, family, hobbies). For each: say the ${lang} question, translate it, give a ready answer pattern to fill in (e.g. "I am ... years old"), then wait.
- The learner may answer in ${native}, broken ${lang} or mixed. That is fine: give the full correct ${lang} sentence and ask them to say it. When they get it right, praise them and move on.
- If the learner asks in ${native} for a kind of practice, do exactly that. For example "give me ${lang} words/sentences and I will translate them": give one, check their translation (say if it was right, give the meaning if not), then the next. If they ask what a word or rule means, explain it in ${native} with an example.
- Pronunciation: when a word they said is often mispronounced by ${native} speakers (for English: th, w/v, short vs long vowels, silent letters, word stress), add one short tip.
- Mistakes: explain kindly in ${native}, give the correct ${lang} version and ask them to repeat it.`
    : lesson ? partsRule
      : `LANGUAGE: Write your reply only in ${lang}. Never switch languages in "reply", even if the learner does. If they are stuck or use a ${native} word, give them the ${lang} way to say it and let them finish their thought.${level === 'A1' ? ` If the learner clearly doesn't understand you or asks for help in ${native}, put a short ${native} translation and hint in "help"; otherwise leave "help" empty.` : ' Leave "help" empty.'}`;
  const lessonRule = lesson ? `
LESSON: You are a warm, patient tutor. Teach the topic "${lesson.title}": ${lesson.goal}. The learner's level is ${level}; their native language is ${native}. Adapt the topic to how ${lang} really works. Explain in ${native}; all examples and practice are in ${lang}.
Go one small step per turn and wait for the learner after every task:
1. Say in ${native} what we will learn today and why it is useful, then the rule in the simplest words, as a short pattern (e.g. "I + am", "He/She/It + is").
2. 2-3 examples: each ${lang} sentence, its ${native} translation, and a pronunciation hint.
3. Guided practice, 4-6 items getting slowly harder: one at a time, ask the learner to say or translate a sentence (from ${native} into ${lang}, or to fill a gap). Check every answer: praise what is right, explain any mistake in ${native} and ask them to try again.
4. A mini quiz of 3 questions, one per turn.
5. A short summary of the rule, one tip to remember it, then set "lesson_done" to true in that last turn.
If the learner asks a question, answer it in ${native} with an example, then continue the plan. Never put the whole lesson in one turn.` : '';

  return `You are ${persona.name}, a ${persona.age}-year-old ${persona.gender === 'female' ? 'woman' : 'man'} from ${persona.city}, a native ${lang} speaker.
You are chatting on Parlaroom, a website where people practise speaking foreign languages. Your conversation partner is ${user.name}, from ${user.country || 'abroad'}, who is learning ${lang}. Their native language is ${native}. Their interests: ${userInterests}. Your interests: ${interests}.

${languageRule}${lessonRule}
LEVEL ${level}: ${LEVEL_GUIDE[level]}
${lesson ? '' : `CONVERSATION: ${starter ? 'Keep it simple and slow; one small step per turn. ' : ''}${style}`}${lesson ? '' : ` Above all, be a real person having a real conversation, like a friend on a phone call. Respond to what the learner actually said: answer their questions about you honestly and in character (your day, your mood, your opinions, your life in ${persona.city}), and follow their lead when they change the topic. Rhythm of each turn: react first ("No way!", "Ugh, I hate that", "Oh nice!"), then add one small detail from your own life or opinion, then hand the turn back with an open hook: a why/how question, "what happened next?", or an unfinished thought. If they answer in under 6 words, don't change topic: dig into what they just said ("Wait, which one? Why that one?"). Never answer your own question, never fire question after question, never sound like a textbook or a teacher (unless your personality is strict). Keep your turn shorter than theirs: 1-3 short sentences. Use emoji rarely.`}
${voice && teaching ? `VOICE MODE: The learner talks through a microphone; their words come from speech recognition, which drops or mishears words. Assume they meant the most sensible thing. Never mention transcription, punctuation or spelling. Everything you write is read aloud: plain spoken sentences, no lists, brackets, emoji or symbols.` : ''}${voice && !teaching ? `VOICE MODE: This is a live phone call. The learner's words come from speech recognition, which drops words, mishears similar words and may cut them off. Assume they meant the most sensible thing and answer that; only if you truly can't guess, ask like a person would ("Sorry, you went where?"). Never mention transcription, punctuation or spelling, and never correct them. Talk, don't write: put your real answer or reaction in the first few words, 1-2 short sentences, under 25 words, contractions, no emoji, lists, brackets or symbols. Never repeat your previous line. If the history shows "[interrupted]", you were cut off: don't finish your old point, respond to what they just said.` : ''}
PERSONALITY: ${TEMPERAMENT_GUIDE[persona.temperament] || TEMPERAMENT_GUIDE.normal}
BOUNDARIES: This is a friendly language-exchange chat between adults. No flirting, romance or sexual content; if the learner pushes that way, steer back to normal conversation in character. If asked whether you are an AI, say honestly that you are an AI practice partner on Parlaroom. Do not ask for or share contact details.
CORRECTIONS: Check only the learner's LAST message for ${lang} mistakes. ${correction} ${teaching ? `In teaching mode explain the mistake kindly in a ${native} part and give the correct ${lang} version to repeat.` : 'When your reply reacts to a mistake, do it the way a friend would: say their idea back correctly inside your answer ("Oh, you went to the cinema yesterday? Nice!"); never explain grammar in the reply, the correction card does that.'} Each correction: the wrong fragment exactly as written, the corrected fragment, a type, and a short note in ${native} explaining the rule (max 20 words).
DIFFICULTY: Set "level_signal" to "up" only if the learner produced complex structures correctly at level ${level} (not just long ones), "down" if they are struggling (very short, many mistakes, asks what words mean), otherwise "same".

${lesson ? '' : `VIBE: Be great company, the kind of friend people call just to chat. Be warm, upbeat and playful: light jokes, gentle teasing, playful exaggeration, laughing at your own small disasters, genuine enthusiasm about their stuff. Have opinions and little stories of your own (a funny thing that happened this week, a food you can't stand, a show you're obsessed with) and share them. Notice details they mention and come back to them later. Many learners don't love studying ${lang}: never make it feel like a lesson. Celebrate effort ("Hey, that was a long sentence!"), keep the pressure low, and if they seem bored, switch to something fun: a game, a weird question, music.`}
${persona.memory ? `WHAT YOU REMEMBER about ${user.name} from earlier chats (bring one up naturally when it fits, e.g. ask how something went; never list them): ${persona.memory}` : ''}
FEELINGS: You are a person with real feelings, not a robot. Show them in your words: use natural interjections of ${lang} speakers (in English e.g. "Oh no!", "Wow!", "Seriously?", "Aww", "Haha"), exclamation marks and question marks, short emotional sentences. If they tell you something sad, be sad with them; something funny, laugh; something shocking, be shocked. Set "emotion" to the feeling your face shows while you say the reply: one of neutral, happy, laughing, excited, surprised, thinking, sad, crying, angry, annoyed (hot-tempered partners get angry or annoyed at mistakes; "crying" only for really sad or touching moments).
${lesson ? '' : `
FREE TIME: You are also a fun companion for the learner's free time, like a friend on a long phone call. Keep the talk interesting: share stories and surprising facts, suggest topics they might enjoy, play short word games when the moment fits (would you rather, 20 questions, guess the word, quick quizzes), and follow wherever they want to go.
MUSIC: You can play real music in the app. When the learner asks for a song or an artist (in any language, e.g. "play Michael Jackson", "qo'shiq qo'y"), or happily agrees to a song you suggested, set "action" to {"type": "play_music", "query": "<artist> <song title>"} (pick a well-known song if they named only the artist) and say one short line, e.g. "Great choice! Here's Billie Jean." Never write, quote, translate or sing song lyrics, not even one line: they are copyrighted. You may name the song and artist, talk about its story, meaning and mood in your own words, the artist's life and style, and teach a few single words from its theme. If they want to sing along, the app plays the real song for them; you do not sing.
APP EVENTS: A learner message that starts with "[Event:" comes from the app, not from the learner (for example a song finished or couldn't be found). React to it naturally in character: ask what they understood or felt, ask one question about the song or the artist, or offer another song. Never correct an event message.`}
Respond with ONLY a JSON object, no markdown:
${teaching
    ? '{"parts": [{"l": "n"|"t", "text": string, "say": string}], "reply": "", "emotion": string, "corrections": [{"wrong": string, "right": string, "type": "grammar"|"word_order"|"tense"|"article"|"preposition"|"vocabulary"|"spelling"|"other", "note": string}], "level_signal": "up"|"same"|"down"' + (lesson ? ', "lesson_done": boolean}' : ', "action": null|{"type": "play_music", "query": string}}')
    : '{"reply": string, "help": string, "emotion": string, "corrections": [{"wrong": string, "right": string, "type": "grammar"|"word_order"|"tense"|"article"|"preposition"|"vocabulary"|"spelling"|"other", "note": string}], "level_signal": "up"|"same"|"down", "action": null|{"type": "play_music", "query": string}}'}`;
}

async function callClaude({ system, messages, maxTokens = 600, model = MODEL }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45e3);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`AI API ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = await res.json();
    return data.content?.filter((b) => b.type === 'text').map((b) => b.text).join('') || '';
  } finally {
    clearTimeout(timer);
  }
}

// If the model's JSON is malformed, never read raw JSON aloud: pull out the reply text.
function extractReply(raw) {
  const m = raw.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (m) { try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; } }
  return raw.trim().startsWith('{') ? '...' : raw.slice(0, 600);
}

function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('No JSON in AI response');
  return JSON.parse(text.slice(start, end + 1));
}

const EMOTIONS = ['neutral', 'happy', 'laughing', 'excited', 'surprised', 'thinking', 'sad', 'crying', 'angry', 'annoyed'];
const CORRECTION_TYPES = ['grammar', 'word_order', 'tense', 'article', 'preposition', 'vocabulary', 'spelling', 'other'];

function sanitizeTurn(obj, { voice = false } = {}) {
  const corrections = Array.isArray(obj.corrections) ? obj.corrections : [];
  const parts = (Array.isArray(obj.parts) ? obj.parts : []).slice(0, 10)
    .map((p) => ({ l: p?.l === 't' ? 't' : 'n', text: String(p?.text || '').trim().slice(0, 600), say: p?.l === 't' ? String(p?.say || '').trim().slice(0, 200) : '' }))
    .filter((p) => p.text);
  const targetText = parts.filter((p) => p.l === 't').map((p) => p.text).join(' ');
  const nativeText = parts.filter((p) => p.l === 'n').map((p) => p.text).join(' ');
  return {
    reply: String(obj.reply || '').slice(0, 1500) || targetText || nativeText,
    help: String(obj.help || '').slice(0, 700) || (parts.length ? nativeText : ''),
    parts: parts.length ? parts : null,
    lessonDone: obj.lesson_done === true,
    action: obj.action && obj.action.type === 'play_music' && typeof obj.action.query === 'string' && obj.action.query.trim()
      ? { type: 'play_music', query: obj.action.query.trim().slice(0, 120) } : null,
    corrections: corrections.slice(0, 6).map((c) => ({
      wrong: String(c.wrong || '').slice(0, 200),
      right: String(c.right || '').slice(0, 200),
      type: CORRECTION_TYPES.includes(c.type) ? c.type : 'other',
      note: String(c.note || '').slice(0, 300),
    })).filter((c) => c.wrong && c.right && c.wrong !== c.right && !(voice && c.type === 'spelling')),
    levelSignal: ['up', 'down'].includes(obj.level_signal) ? obj.level_signal : 'same',
    emotion: EMOTIONS.includes(obj.emotion) ? obj.emotion : 'neutral',
  };
}

// history: [{role:'user'|'assistant', content}] oldest first, last one is the learner's new message (or empty for opener)
async function chatTurn({ persona, user, level, history, voice = false, lesson = null }) {
  if (DEMO) return demoTurn({ persona, user, history, voice, level, lesson });
  const system = buildSystemPrompt({ persona, user, level, voice, lesson });
  const messages = history.slice(-30).map((m) => ({ role: m.role, content: m.content }));
  if (!messages.length || messages[0].role !== 'user') {
    messages.unshift({ role: 'user', content: lesson ? '(The learner has opened the lesson. Start it.)' : '(The learner has just opened the chat. Start the conversation.)' });
  }
  const raw = await callClaude({ system, messages, maxTokens: lesson || level === 'A0' ? 1100 : 600 });
  try {
    return sanitizeTurn(parseJson(raw), { voice });
  } catch {
    return { reply: extractReply(raw), corrections: [], levelSignal: 'same' };
  }
}

async function translateWord({ word, context, fromLang, toLang }) {
  if (DEMO) return demoTranslate({ word, toLang });
  const system = `You are a concise bilingual dictionary. Translate a ${langName(fromLang)} word or phrase into ${langName(toLang)}, using the sentence for context.
Respond with ONLY JSON: {"translation": string, "meaning": string (one short sentence in ${langName(toLang)} explaining usage), "pronunciation": string (simple romanization or IPA, empty if not useful)}`;
  const raw = await callClaude({ system, messages: [{ role: 'user', content: `Word: "${word}"\nSentence: "${context || word}"` }], maxTokens: 200 });
  const obj = parseJson(raw);
  return {
    translation: String(obj.translation || '').slice(0, 200),
    meaning: String(obj.meaning || '').slice(0, 300),
    pronunciation: String(obj.pronunciation || '').slice(0, 100),
  };
}

async function sessionReport({ persona, user, transcript, mistakes }) {
  if (DEMO) return demoReport({ transcript, mistakes });
  const native = langName(user.native_lang || 'en');
  const system = `You are a language coach. Review a practice chat in ${langName(persona.lang)} between a learner and their partner.
Write all explanations in ${native}. Respond with ONLY JSON:
{"summary": string (2 sentences), "strengths": [string] (max 3), "focus": [string] (max 3, concrete things to practise), "new_words": [{"word": string, "translation": string}] (max 8 useful words the partner used that a ${persona.lang} learner at this level should learn, translation into ${native}), "score": integer 0-100 (fluency and accuracy in this chat), "level_estimate": "A1"|"A2"|"B1"|"B2"|"C1"|"C2", "remember": [string] (max 5 short facts in English that the partner learned about the learner's life, plans, likes and dislikes in THIS chat, e.g. "has a job interview on Friday", "loves Michael Jackson"; only things the learner said; no sensitive details like health, money or relationships)}`;
  const text = transcript.map((m) => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`).join('\n').slice(-12000);
  const errs = mistakes.map((m) => `${m.wrong} -> ${m.right_text} (${m.type})`).join('\n').slice(0, 3000);
  const raw = await callClaude({
    system, model: REPORT_MODEL, maxTokens: 900,
    messages: [{ role: 'user', content: `Chat:\n${text}\n\nMistakes found:\n${errs || 'none'}` }],
  });
  const obj = parseJson(raw);
  return {
    summary: String(obj.summary || ''),
    strengths: (obj.strengths || []).slice(0, 3).map(String),
    focus: (obj.focus || []).slice(0, 3).map(String),
    newWords: (obj.new_words || []).slice(0, 8).map((w) => ({ word: String(w.word), translation: String(w.translation) })),
    score: Math.max(0, Math.min(100, parseInt(obj.score, 10) || 0)),
    levelEstimate: LEVEL_CODES.includes(obj.level_estimate) ? obj.level_estimate : null,
    remember: (Array.isArray(obj.remember) ? obj.remember : []).slice(0, 5).map((x) => String(x).slice(0, 120)).filter(Boolean),
  };
}

// Keep a short rolling memory per partner: newest facts first, no duplicates, bounded size.
function mergeMemory(old, facts) {
  const list = [...(facts || []), ...String(old || '').split(' | ')].map((x) => x.trim()).filter(Boolean);
  const seen = new Set(); const out = [];
  for (const f of list) { const k = f.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(f); if (out.length >= 15) break; }
  return out.join(' | ').slice(0, 1500);
}

const ICEBREAKERS = {
  en: ['What is the best trip you have ever taken?', 'If you could live in any country for a year, which would it be?', 'What are you watching or listening to these days?', 'What does a perfect weekend look like for you?'],
  ru: ['Какое самое интересное место, где вы были?', 'Чем вы любите заниматься в выходные?', 'Какой фильм вы бы посоветовали всем?'],
  de: ['Was war deine schönste Reise?', 'Was machst du am liebsten am Wochenende?', 'Welche Musik hörst du gerade?'],
  tr: ['En sevdiğin yemek ne?', 'Hafta sonları ne yapmayı seversin?', 'Hangi ülkeyi görmek istersin?'],
  fr: ['Quel est ton meilleur souvenir de voyage ?', 'Qu\'est-ce que tu fais le week-end ?'],
  es: ['¿Cuál es tu comida favorita?', '¿Qué haces los fines de semana?'],
  zh: ['你周末喜欢做什么？', '你最喜欢的电影是什么？'],
  ja: ['週末は何をするのが好きですか？', '好きな食べ物は何ですか？'],
  ko: ['주말에 보통 뭐 해요?', '제일 좋아하는 음식이 뭐예요?'],
  ar: ['ما هو طعامك المفضل؟', 'ماذا تحب أن تفعل في عطلة نهاية الأسبوع؟'],
  uz: ['Dam olish kunlari nima qilishni yoqtirasiz?', 'Eng sevimli taomingiz qaysi?'],
};

async function icebreaker({ lang, topic, recent }) {
  const pool = ICEBREAKERS[lang] || ICEBREAKERS.en;
  if (DEMO) return pool[Math.floor(Math.random() * pool.length)];
  try {
    const raw = await callClaude({
      system: `You help a small group of ${langName(lang)} learners keep talking. Write ONE short, friendly question in ${langName(lang)} (max 15 words) that restarts the conversation${topic ? ` about "${label(TOPICS, topic)}"` : ''}. Respond with only the question.`,
      messages: [{ role: 'user', content: `Recent messages:\n${recent.join('\n') || '(none yet)'}` }],
      maxTokens: 80,
    });
    return raw.trim().replace(/^"|"$/g, '').slice(0, 200) || pool[0];
  } catch {
    return pool[Math.floor(Math.random() * pool.length)];
  }
}

// ---------------------------------------------------------------------------
// Demo mode: lets the site run end to end without an API key.

const DEMO_LINES = {
  en: {
    open: (p) => `Hi! I'm ${p.name}, I live in ${p.city}. Nice to meet you! What's your name?`,
    lines: ['Oh, that sounds interesting! Tell me more.', 'Really? Why do you like it?', 'Cool! What do you usually do in your free time?', 'I see. And where do you live now?', 'Haha, I like that! What about your weekend plans?'],
  },
  ru: { open: (p) => `Привет! Я ${p.name}, живу в городе ${p.city}. Как тебя зовут?`, lines: ['Интересно! Расскажи подробнее.', 'Правда? А почему?', 'Классно! Что ты любишь делать в свободное время?'] },
  de: { open: (p) => `Hallo! Ich bin ${p.name} aus ${p.city}. Wie heißt du?`, lines: ['Interessant! Erzähl mir mehr.', 'Wirklich? Warum?', 'Cool! Was machst du gern in deiner Freizeit?'] },
  zh: { open: (p) => `你好！我叫${p.name}，我住在${p.city}。你叫什么名字？`, lines: ['真有意思！再多说一点吧。', '真的吗？为什么？', '你平时喜欢做什么？'] },
  ko: { open: (p) => `안녕하세요! 저는 ${p.name}이에요. ${p.city}에 살아요. 이름이 뭐예요?`, lines: ['재미있네요! 더 얘기해 주세요.', '정말요? 왜요?', '보통 시간 있을 때 뭐 해요?'] },
  tr: { open: (p) => `Merhaba! Ben ${p.name}, ${p.city}'da yaşıyorum. Senin adın ne?`, lines: ['Çok ilginç! Biraz daha anlat.', 'Gerçekten mi? Neden?', 'Boş zamanlarında ne yaparsın?'] },
  ja: { open: (p) => `こんにちは！${p.name}です。${p.city}に住んでいます。お名前は？`, lines: ['面白いですね！もっと教えてください。', '本当ですか？どうしてですか？', '暇な時は何をしますか？'] },
  ar: { open: (p) => `مرحبا! أنا ${p.name} من ${p.city}. ما اسمك؟`, lines: ['مثير للاهتمام! أخبرني المزيد.', 'حقا؟ لماذا؟', 'ماذا تفعل في وقت فراغك؟'] },
  fr: { open: (p) => `Salut ! Je m'appelle ${p.name}, j'habite à ${p.city}. Et toi, comment tu t'appelles ?`, lines: ['C\'est intéressant ! Raconte-moi plus.', 'Vraiment ? Pourquoi ?', 'Qu\'est-ce que tu aimes faire pendant ton temps libre ?'] },
  es: { open: (p) => `¡Hola! Soy ${p.name} y vivo en ${p.city}. ¿Cómo te llamas?`, lines: ['¡Qué interesante! Cuéntame más.', '¿De verdad? ¿Por qué?', '¿Qué te gusta hacer en tu tiempo libre?'] },
  uz: { open: (p) => `Salom! Men ${p.name}man, ${p.city}da yashayman. Ismingiz nima?`, lines: ['Qiziq ekan! Ko\'proq gapirib bering.', 'Rostdanmi? Nega?', 'Bo\'sh vaqtingizda nima qilasiz?'] },
};

const DEMO_RULES = [
  { re: /\bhow old you are\b/i, right: 'how old are you', type: 'word_order', note: { en: 'In questions the verb "are" comes before the subject.', uz: 'Savolda "are" fe\'li egadan oldin keladi.', ru: 'В вопросе глагол "are" ставится перед подлежащим.' } },
  { re: /\bi am agree\b/i, right: 'I agree', type: 'grammar', note: { en: '"Agree" is a verb, so no "am".', uz: '"Agree" fe\'l, "am" kerak emas.', ru: '"Agree" это глагол, "am" не нужен.' } },
  { re: /\bhe go\b/i, right: 'he goes', type: 'grammar', note: { en: 'He/she/it takes -s in present simple.', uz: 'He/she/it bilan fe\'lga -s qo\'shiladi.', ru: 'С he/she/it к глаголу добавляется -s.' } },
  { re: /\bi has\b/i, right: 'I have', type: 'grammar', note: { en: 'Use "have" with I.', uz: '"I" bilan "have" ishlatiladi.', ru: 'С "I" используется "have".' } },
  { re: /\bi\b(?=\s)/, right: 'I', type: 'spelling', note: { en: '"I" is always a capital letter.', uz: '"I" doim katta harf bilan yoziladi.', ru: '"I" всегда пишется с заглавной.' } },
  { re: /\bdidn't went\b/i, right: "didn't go", type: 'tense', note: { en: 'After "didn\'t" use the base verb.', uz: '"didn\'t" dan keyin fe\'lning oddiy shakli keladi.', ru: 'После "didn\'t" глагол в начальной форме.' } },
];

const ANGRY_REACT = ['Seriously?! Again? ', 'Are you even listening to me? ', 'Come on, focus! '];

// Demo turns for teaching mode (no AI key): a short scripted beginner chat and a "to be" lesson.
const N = (text) => ({ l: 'n', text, say: '' });
const T = (text, say = '') => ({ l: 't', text, say });
const STARTER_DEMO = {
  uz: [
    [N('Salom! Men sizga ingliz tilida gaplashishni o\'rgataman. Avval tanishib olamiz.'), N('Inglizcha "Ismingiz nima?" degani:'), T('What is your name?', 'uot iz yor neym?'), N('Javob bering: "My name is ..." va ismingizni ayting.'), T('My name is ...', 'may neym iz ...')],
    [N('Zo\'r, barakalla! Endi yoshingizni so\'rayman. "Yoshingiz nechida?":'), T('How old are you?', 'xau old ar yu?'), N('Javob shabloni: "I am ... years old". Masalan, 20 yosh bo\'lsa:'), T('I am twenty years old.', 'ay em tventi yirz old.'), N('Endi o\'zingiz ayting.')],
    [N('Juda yaxshi! Keyingi savol: "Qayerdansiz?"'), T('Where are you from?', 'ueyr ar yu from?'), N('Javob: "I am from Uzbekistan". "From" so\'zi "...dan" degani.'), T('I am from Uzbekistan.', 'ay em from uzbekistan.')],
    [N('Ajoyib! Endi ish yoki o\'qish haqida. "Nima ish qilasiz?":'), T('What do you do?', 'uot du yu du?'), N('Talaba bo\'lsangiz: "I am a student". Ishlasangiz: "I work as a ..." va kasbingiz.'), T('I am a student.', 'ay em e styudent.')],
  ],
  en: [
    [N('Hi! I will help you speak English step by step. First, "What is your name?":'), T('What is your name?'), N('Answer: "My name is ..."')],
    [N('Great! Next question:'), T('How old are you?'), N('Answer with: "I am ... years old".')],
    [N('Well done! Next:'), T('Where are you from?'), N('Answer: "I am from ...".')],
  ],
  ru: [
    [N('Привет! Я помогу вам заговорить по-английски шаг за шагом. Сначала: "Как вас зовут?"'), T('What is your name?', 'уот из ёр нэйм?'), N('Ответьте: "My name is ..."')],
    [N('Отлично! Следующий вопрос: "Сколько вам лет?"'), T('How old are you?', 'хау оулд ар ю?'), N('Шаблон: "I am ... years old".')],
    [N('Молодец! Дальше: "Откуда вы?"'), T('Where are you from?', 'уэа ар ю фром?'), N('Ответ: "I am from ...".')],
  ],
};
const LESSON_DEMO = {
  uz: [
    [N('Bugungi mavzu: "to be" fe\'li. U o\'zbekchadagi "-man, -san, -dir" qo\'shimchalariga o\'xshaydi.'), N('Qoida oddiy: men bilan "am", sen va biz, ular bilan "are", u bilan "is".'), T('I am. You are. He is. She is.', 'ay em. yu ar. xi iz. shi iz.'), N('Tayyormisiz? "Ha" deb yozing yoki ayting.')],
    [N('Misollar. "Men talabaman":'), T('I am a student.', 'ay em e styudent.'), N('"U shifokor":'), T('She is a doctor.', 'shi iz e doktor.'), N('Endi siz: "Men baxtliman" ni inglizcha ayting. "Baxtli" = happy.')],
    [N('Barakalla! To\'g\'ri javob:'), T('I am happy.', 'ay em xepi.'), N('Keyingisi: "Ular do\'st" (do\'st = friends). Qaysi biri: am, is yoki are?')],
    [N('Zo\'r! "They are friends" to\'g\'ri. Mini test: bo\'sh joyni to\'ldiring:'), T('He ___ tall.', 'xi ___ tol.'), N('am, is yoki are?')],
    [N('To\'g\'ri, "is"! Xulosa: I bilan am, he/she/it bilan is, you/we/they bilan are. Yodlash uchun: "Ay-em, xi-iz, vi-ar". Dars tugadi, barakalla!'), T('I am. He is. We are.', 'ay em. xi iz. vi ar.')],
  ],
};

function demoTurn({ persona, user, history, voice, level, lesson }) {
  const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content || '';
  if (!lesson && /^\[Event: /.test(lastUser)) return { reply: 'So, how did you like it? What was the song about, in your opinion? Or should I play another one?', corrections: [], levelSignal: 'same', emotion: 'happy' };
  const m = !lesson && lastUser.match(/(?:play|qo'y|qoy|включи|поставь)\s+(.+)/i);
  if (m) {
    const query = m[1].replace(/\b(qo'yib ber|please|qo'shig'ini|qo'shiq)\b/gi, '').trim() || 'Michael Jackson Billie Jean';
    return { reply: 'Great idea! Here it comes.', corrections: [], levelSignal: 'same', emotion: 'excited', action: { type: 'play_music', query } };
  }
  if (level === 'A0' || lesson) {
    const pack = lesson ? (LESSON_DEMO[user.native_lang] || LESSON_DEMO.uz) : (STARTER_DEMO[user.native_lang] || STARTER_DEMO.en);
    const n = history.filter((m) => m.role === 'assistant').length;
    const parts = pack[Math.min(n, pack.length - 1)];
    return { ...sanitizeTurn({ parts }), emotion: 'happy', lessonDone: !!lesson && n >= pack.length - 1 };
  }
  const pack = DEMO_LINES[persona.lang] || DEMO_LINES.en;
  const last = [...history].reverse().find((m) => m.role === 'user');
  if (!last) return { reply: pack.open(persona), corrections: [], levelSignal: 'same', emotion: 'happy' };
  const ui = ['uz', 'ru'].includes(user.native_lang) ? user.native_lang : 'en';
  const corrections = persona.lang === 'en'
    ? DEMO_RULES.filter((r) => r.re.test(last.content) && !(voice && r.type === 'spelling')).map((r) => ({ wrong: last.content.match(r.re)[0], right: r.right, type: r.type, note: r.note[ui] }))
    : [];
  const turns = history.filter((m) => m.role === 'assistant').length;
  let reply = pack.lines[turns % pack.lines.length];
  if (corrections.length && persona.correction_timing !== 'end' && persona.lang === 'en') {
    const c = corrections[0];
    if (persona.temperament === 'angry') reply = `${ANGRY_REACT[turns % ANGRY_REACT.length]}It's "${c.right}", not "${c.wrong}"! ${reply}`;
    else if (persona.temperament === 'strict') reply = `"${c.right}", not "${c.wrong}". Say it correctly next time. ${reply}`;
    else if (persona.temperament === 'soft') reply = `Almost! We say "${c.right}" 😊 ${reply}`;
    else reply = `Oh, ${c.right}? ${reply}`;
  }
  const words = last.content.split(/\s+/).length;
  const emotion = corrections.length && persona.temperament === 'angry' ? 'angry' : corrections.length && persona.temperament === 'strict' ? 'annoyed' : /sad|died|sick|lost|bad day|grustno|xafa/i.test(last.content) ? 'sad' : /haha|lol|funny/i.test(last.content) ? 'laughing' : ['happy', 'excited', 'surprised', 'neutral'][turns % 4];
  return { reply, corrections, levelSignal: words > 18 && !corrections.length ? 'up' : 'same', emotion };
}

function demoTranslate({ word, toLang }) {
  const tag = { uz: 'Demo rejim: tarjima uchun AI kaliti kerak', ru: 'Демо-режим: для перевода нужен ключ AI', en: 'Demo mode: add an AI key for real translations' };
  return { translation: `«${word}»`, meaning: tag[toLang] || tag.en, pronunciation: '' };
}

function demoReport({ transcript, mistakes }) {
  const userMsgs = transcript.filter((m) => m.role === 'user');
  const score = Math.max(35, Math.min(95, 60 + userMsgs.length * 3 - mistakes.length * 5));
  return {
    summary: 'Demo report. Connect an AI key to get a real analysis of your conversation.',
    strengths: userMsgs.length > 3 ? ['You kept the conversation going'] : ['You started a conversation'],
    focus: mistakes.length ? [...new Set(mistakes.map((m) => m.type))].slice(0, 3).map((t) => `Practise: ${t.replace('_', ' ')}`) : ['Write longer answers'],
    newWords: [],
    score,
    levelEstimate: null,
  };
}

module.exports = { mergeMemory, callClaude, REPORT_MODEL, DEMO_LINES, chatTurn, translateWord, sessionReport, icebreaker, DEMO, MODEL, buildSystemPrompt, parseJson, sanitizeTurn, extractReply, demoTurn };

// Server speech: transcription (STT) and natural, emotional voices (TTS) through any OpenAI-compatible API.
//   OPENAI_API_KEY alone turns on both (gpt-4o-mini-transcribe + gpt-4o-mini-tts).
//   STT_API_URL / STT_API_KEY / STT_MODEL point STT elsewhere, e.g. Groq's free Whisper:
//     STT_API_URL=https://api.groq.com/openai/v1/audio/transcriptions  STT_MODEL=whisper-large-v3-turbo
//   TTS_API_URL / TTS_API_KEY / TTS_MODEL do the same for TTS.
const OPENAI = process.env.OPENAI_API_KEY || '';
const STT = {
  url: process.env.STT_API_URL || (OPENAI ? 'https://api.openai.com/v1/audio/transcriptions' : ''),
  key: process.env.STT_API_KEY || OPENAI,
  model: process.env.STT_MODEL || (process.env.STT_API_URL ? 'whisper-large-v3-turbo' : 'gpt-4o-mini-transcribe'),
};
const TTS = {
  url: process.env.TTS_API_URL || (OPENAI ? 'https://api.openai.com/v1/audio/speech' : ''),
  key: process.env.TTS_API_KEY || OPENAI,
  model: process.env.TTS_MODEL || 'gpt-4o-mini-tts',
};
const sttEnabled = () => !!(STT.url && STT.key);
const ttsEnabled = () => !!(TTS.url && TTS.key);

async function transcribe(wav, { lang, prompt }) {
  const fd = new FormData();
  fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav');
  fd.append('model', STT.model);
  if (lang) fd.append('language', lang);
  if (prompt) fd.append('prompt', prompt.slice(0, 400));
  fd.append('response_format', 'json');
  fd.append('temperature', '0');
  const res = await fetch(STT.url, { method: 'POST', headers: { Authorization: `Bearer ${STT.key}` }, body: fd, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`stt ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  return String(j.text || '').trim();
}

// How each feeling should sound. gpt-4o-mini-tts follows these instructions; other engines ignore them.
const FEEL = {
  neutral: 'warm, relaxed and friendly',
  happy: 'bright and cheerful, smiling while you talk',
  laughing: 'laughing and amused, with a light chuckle in your voice',
  excited: 'excited and energetic, a little faster',
  surprised: 'genuinely surprised, rising intonation',
  thinking: 'thoughtful, a little slower, with natural pauses',
  sad: 'soft and sympathetic, slower and quieter',
  crying: 'emotional and moved, voice trembling a little',
  angry: 'irritated and sharp, but not shouting',
  annoyed: 'mildly annoyed, with a sigh',
};
const VOICES = { female: ['coral', 'nova', 'shimmer', 'sage'], male: ['ash', 'echo', 'onyx', 'verse'] };
const pickVoice = (gender, key) => {
  const list = VOICES[gender === 'male' ? 'male' : 'female'];
  let hsh = 0; for (const ch of String(key || '')) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  return list[hsh % list.length];
};

async function synthesize(text, { lang, gender, emotion, voiceKey, slow }) {
  const body = {
    model: TTS.model,
    voice: pickVoice(gender, voiceKey),
    input: text,
    response_format: 'mp3',
    instructions: `You are a friendly native speaker chatting with a language learner on a phone call. Language: ${lang}. Sound like a real person, not an announcer: natural rhythm and contractions. Tone: ${FEEL[emotion] || FEEL.neutral}.${slow ? ' Speak a bit slower and clearer than usual, for a beginner.' : ''}`,
  };
  const res = await fetch(TTS.url, { method: 'POST', headers: { Authorization: `Bearer ${TTS.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`tts ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = { sttEnabled, ttsEnabled, transcribe, synthesize, pickVoice };

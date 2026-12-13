// Cloned voices through NeuronAI (https://docs.neuronai.uz/api). Needs NEURONAI_API_KEY with the
// voices:write and tts:write scopes. A clone needs a clean 10-15 second clip plus its transcript; we use
// the voice owner's spoken consent sentence as that clip, so no voice is cloned without its owner saying yes.
const BASE = process.env.NEURONAI_BASE_URL || 'https://my.neuronai.uz/api/v1';
const KEY = process.env.NEURONAI_API_KEY || '';
const enabled = () => !!KEY;

async function call(path, init = {}) {
  const res = await fetch(BASE + path, { ...init, headers: { Authorization: `Bearer ${KEY}`, ...(init.headers || {}) } });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { const j = await res.json(); msg = j.error?.message || j.message || j.error || msg; } catch { /* not JSON */ }
    const e = new Error(`neuronai ${path}: ${msg}`); e.status = res.status; throw e;
  }
  return res;
}

async function cloneVoice({ wav, name, lang, refText }) {
  const fd = new FormData();
  fd.append('name', name);
  fd.append('language', lang);
  fd.append('ref_text', refText);
  fd.append('ref_audio', new Blob([wav], { type: 'audio/wav' }), 'sample.wav');
  const j = await (await call('/tts/voices', { method: 'POST', body: fd })).json();
  const id = j.data?.id || j.data?.voice?.id || j.voice?.id || j.id;
  if (!id) throw new Error('neuronai: no voice id in response');
  return String(id);
}

async function synth({ voiceId, text, lang }) {
  const res = await call('/tts/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice_id: voiceId, text, language: lang, quality: 'standard', format: 'mp3' }),
  });
  return Buffer.from(await res.arrayBuffer());
}

async function deleteVoice(voiceId) {
  try { await call(`/tts/voices/${encodeURIComponent(voiceId)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; }
}

// WAV duration in seconds from the header (16-bit PCM written by the browser)
function wavSeconds(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return 0;
  const byteRate = buf.readUInt32LE(28);
  return byteRate ? (buf.length - 44) / byteRate : 0;
}

// The sentence the voice owner must say. It is also the clip's transcript.
const CONSENT = {
  uz: (owner, user) => `Men, ${owner}, ${user} mening ovozimni Parlaroom saytida til o'rganish uchun ishlatishiga roziman.`,
  en: (owner, user) => `I, ${owner}, agree that ${user} may use my voice on Parlaroom to practise languages.`,
  ru: (owner, user) => `Я, ${owner}, согласен, чтобы ${user} использовал мой голос на Parlaroom для изучения языков.`,
};
const consentText = (lang, owner, user) => (CONSENT[lang] || CONSENT.en)(owner, user);

module.exports = { enabled, cloneVoice, synth, deleteVoice, wavSeconds, consentText };

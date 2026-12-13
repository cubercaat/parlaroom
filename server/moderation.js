// Lightweight first line of moderation for human-to-human chats.
// Profanity is masked; phone and card numbers are hidden to protect users.
// Reports + admin review are the second line (see routes).

const BAD_WORDS = [
  // en
  'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'nigger', 'faggot', 'retard',
  // ru
  'хуй', 'пизд', 'ебат', 'ебан', 'сука', 'блядь', 'бля', 'мудак', 'пидор', 'шлюх',
  // de
  'scheiße', 'scheisse', 'fotze', 'hure', 'arschloch', 'wichser',
  // tr
  'orospu', 'siktir', 'amına', 'piç',
  // uz
  'jalab', 'qo\'taq', 'qotaq', 'skay', 'sikay', 'onangni',
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BAD_RE = new RegExp(`(${BAD_WORDS.map(escapeRe).join('|')})[\\p{L}]*`, 'giu');
const CARD_RE = /\b(?:\d[ -]?){13,19}\b/g;
const PHONE_RE = /(?:\+?\d[\d ()-]{8,}\d)/g;

function cleanMessage(text) {
  let flagged = false;
  let out = String(text).slice(0, 2000);
  out = out.replace(BAD_RE, (m) => { flagged = true; return m[0] + '•'.repeat(Math.max(2, [...m].length - 1)); });
  let hidContact = false;
  out = out.replace(CARD_RE, () => { hidContact = true; return '[hidden]'; });
  out = out.replace(PHONE_RE, () => { hidContact = true; return '[hidden]'; });
  return { text: out.trim(), flagged, hidContact };
}

module.exports = { cleanMessage };

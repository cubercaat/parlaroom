const crypto = require('node:crypto');
const { one, run, now } = require('./db');

const SESSION_DAYS = 30;
const COOKIE = 'pr_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, actual);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const t = now();
  run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    token, userId, t, t + SESSION_DAYS * 86400e3);
  return token;
}

function userFromToken(token) {
  if (!token) return null;
  const row = one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token = ? AND s.expires_at > ?`, token, now());
  if (!row || row.banned) return null;
  return row;
}

function destroySession(token) {
  if (token) run('DELETE FROM sessions WHERE token = ?', token);
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 86400e3,
    path: '/',
  });
}

// Fills req.user when a valid session cookie is present.
function attachUser(req, _res, next) {
  req.user = userFromToken(req.cookies?.[COOKIE]);
  next();
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'auth_required' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'admin_only' });
  next();
}

// Strict per-IP limiter for login and register (in memory).
const attempts = new Map();
function authRateLimit(req, res, next) {
  const key = req.ip;
  const t = now();
  const list = (attempts.get(key) || []).filter((x) => t - x < 15 * 60e3);
  if (list.length >= 20) return res.status(429).json({ error: 'too_many_attempts' });
  list.push(t);
  attempts.set(key, list);
  next();
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    country: u.country,
    bio: u.bio,
    learningLang: u.learning_lang,
    level: u.level,
    interests: JSON.parse(u.interests || '[]'),
  };
}

function selfUser(u) {
  return {
    ...publicUser(u),
    email: u.email,
    uiLang: u.ui_lang,
    nativeLang: u.native_lang,
    onboarded: !!u.onboarded,
    isAdmin: !!u.is_admin,
  };
}

module.exports = {
  COOKIE, hashPassword, verifyPassword, createSession, userFromToken, destroySession,
  setSessionCookie, attachUser, requireUser, requireAdmin, authRateLimit, publicUser, selfUser,
};

const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');

// Minimal .env loader (no dependency)
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const express = require('express');
const cookieParser = require('cookie-parser');
const { attachUser } = require('./auth');
const api = require('./api');
const { setupRealtime } = require('./realtime');
const ai = require('./ai');

const PORT = parseInt(process.env.PORT || '3000', 10);
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'", // meshopt decoder for the 3D faces
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob: https://*.mzstatic.com https://i.ytimg.com",
    "media-src 'self' blob: data: https://*.itunes.apple.com https://*.mzstatic.com https://*.apple.com",
    "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
    "connect-src 'self' ws: wss: data: blob:",
    "frame-ancestors 'none'",
  ].join('; '));
  next();
});

// small JSON everywhere; larger bodies only where a voice sample or a notebook photo is uploaded
const jsonSmall = express.json({ limit: '32kb' });
const jsonLarge = express.json({ limit: '6mb' });
const rawAudio = express.raw({ type: () => true, limit: '4mb' });
app.use((req, res, next) => (req.path === '/api/stt' ? rawAudio : /^\/api\/(voices$|plan\/tasks\/\d+\/check$)/.test(req.path) ? jsonLarge : jsonSmall)(req, res, next));
app.use(cookieParser());
app.use(attachUser);

// Same-origin check for state-changing API calls (CSRF protection alongside SameSite cookies)
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'bad_origin' });
  next();
});

app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

const PUBLIC = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC, { maxAge: '1h', index: false }));
app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

const server = http.createServer(app);
const realtime = setupRealtime(server);
app.set('realtime', realtime);

// daily study reminders while the server is awake (the GitHub Actions cron covers sleeping free servers)
const { runReminders } = require('./notify');
setInterval(() => { try { runReminders(); } catch (e) { console.error('[reminders]', e.message); } }, 5 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`Parlaroom running on http://localhost:${PORT}`);
  console.log(ai.DEMO ? 'AI: demo mode (set ANTHROPIC_API_KEY for real conversations)' : `AI: ${ai.MODEL}`);
});

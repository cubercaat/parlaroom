// Notifications: stored in the site (the bell) and, when the learner allowed it, sent as browser push.
const { one, all, run, now } = require('./db');
const planLib = require('./plan');

let webpush = null;
try { webpush = require('web-push'); } catch { /* push is optional */ }

// VAPID keys identify this server to the browsers' push services. Set them in the environment so they
// survive redeploys (npx web-push generate-vapid-keys); otherwise they are generated once and stored.
function vapid() {
  if (!webpush) return null;
  let pub = process.env.VAPID_PUBLIC_KEY; let priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    const saved = one("SELECT value FROM settings WHERE key = 'vapid'");
    if (saved) ({ pub, priv } = JSON.parse(saved.value));
    else {
      const k = webpush.generateVAPIDKeys();
      pub = k.publicKey; priv = k.privateKey;
      run("INSERT INTO settings (key, value) VALUES ('vapid', ?)", JSON.stringify({ pub, priv }));
    }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@parlaroom.com', pub, priv);
  return pub;
}
let PUBLIC_KEY = null;
function publicKey() { if (PUBLIC_KEY === null) { try { PUBLIC_KEY = vapid(); } catch (e) { console.error('[push]', e.message); PUBLIC_KEY = ''; } } return PUBLIC_KEY; }

async function push(userId, payload) {
  if (!publicKey()) return;
  for (const s of all('SELECT endpoint, sub FROM push_subs WHERE user_id = ?', userId)) {
    try { await webpush.sendNotification(JSON.parse(s.sub), JSON.stringify(payload), { TTL: 3600 * 6 }); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) run('DELETE FROM push_subs WHERE endpoint = ?', s.endpoint); }
  }
}

function notify(userId, { kind, title, body = '', link = '' }) {
  run('INSERT INTO notifications (user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?)', userId, kind, title, body, link, now());
  run('DELETE FROM notifications WHERE user_id = ? AND id NOT IN (SELECT id FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60)', userId, userId);
  push(userId, { title, body, link }).catch(() => {});
}

const TEXT = {
  en: { title: 'Time to study', body: (n, m) => `Today's plan: ${n} tasks, about ${m} minutes.` },
  uz: { title: 'Mashg\'ulot vaqti', body: (n, m) => `Bugungi reja: ${n} ta vazifa, taxminan ${m} daqiqa.` },
  ru: { title: 'Время заниматься', body: (n, m) => `План на сегодня: ${n} задач, около ${m} минут.` },
};

// learner's local date/time from the browser's timezone offset (minutes, as Date#getTimezoneOffset gives it)
function localNow(tzOffset) { return new Date(Date.now() - (tzOffset || 0) * 60000); }
function localDay(tzOffset) { return localNow(tzOffset).toISOString().slice(0, 10); }
function dayIndex(startDay, day) { return Math.max(0, Math.round((Date.parse(day) - Date.parse(startDay)) / 86400000)); }

// Daily reminders. Called every few minutes in-process and by the external cron (GitHub Actions),
// which also wakes a sleeping free-tier server.
function runReminders() {
  let sent = 0;
  for (const p of all('SELECT p.*, u.ui_lang FROM study_plans p JOIN users u ON u.id = p.user_id WHERE p.active = 1 AND u.banned = 0')) {
    const t = localNow(p.tz_offset);
    const day = t.toISOString().slice(0, 10);
    const hhmm = t.toISOString().slice(11, 16);
    if (p.last_reminded === day || hhmm < (p.remind_at || '19:00')) continue;
    const plan = JSON.parse(p.data);
    const { tasks } = planLib.tasksForDay(plan, dayIndex(p.start_day, day));
    const done = all('SELECT idx FROM plan_tasks WHERE plan_id = ? AND day = ? AND status = ?', p.id, day, 'done').length;
    run('UPDATE study_plans SET last_reminded = ? WHERE id = ?', day, p.id);
    if (done >= tasks.length) continue; // already finished today
    const tx = TEXT[p.ui_lang] || TEXT.en;
    notify(p.user_id, { kind: 'reminder', title: tx.title, body: tx.body(tasks.length - done, tasks.reduce((a, x) => a + x.minutes, 0)), link: '/plan' });
    sent++;
  }
  return sent;
}

module.exports = { notify, push, publicKey, runReminders, localDay, dayIndex };

// Live chat: 1-on-1 matching, group rooms (max 5), typing, presence, AI icebreakers.
const { Server } = require('socket.io');
const cookie = require('cookie-parser');
const { one, all, run, now, logActivity } = require('./db');
const { userFromToken, COOKIE, publicUser } = require('./auth');
const { cleanMessage } = require('./moderation');
const { icebreaker } = require('./ai');
const catalog = require('./catalog');

const LEVEL_INDEX = Object.fromEntries(catalog.LEVEL_CODES.map((c, i) => [c, i]));
const QUIET_MS = 90e3;            // group silence before an icebreaker
const ICEBREAKER_GAP_MS = 4 * 60e3;

function setupRealtime(httpServer, { cookieSecret } = {}) {
  const io = new Server(httpServer, { cors: { origin: false }, maxHttpBufferSize: 64e3 });
  const parse = cookie(cookieSecret);

  const sockets = new Map();       // userId -> Set<socket>
  const queue = [];                // [{ userId, lang, level, socket, at }]
  const presence = new Map();      // `${roomId}:${userId}` -> joinedAt
  const rate = new Map();          // userId -> [timestamps]
  const lastIcebreaker = new Map();// roomId -> ts

  // After a restart nobody is connected: close stale group memberships so rooms don't fill with ghosts.
  run("UPDATE room_members SET left_at = ? WHERE left_at IS NULL AND room_id IN (SELECT id FROM rooms WHERE kind = 'group')", now());

  io.use((socket, next) => {
    const req = socket.request;
    parse(req, {}, () => {
      const user = userFromToken(req.cookies?.[COOKIE]);
      if (!user) return next(new Error('auth_required'));
      socket.data.userId = user.id;
      next();
    });
  });

  const freshUser = (id) => one('SELECT * FROM users WHERE id = ?', id);
  const isOnline = (id) => (sockets.get(id)?.size || 0) > 0;
  const blockedBetween = (a, b) => !!one('SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?)', a, b, b, a);
  const activeMembers = (roomId) => all(`SELECT u.* FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? AND m.left_at IS NULL`, roomId);

  function messageOut(m) {
    return { id: m.id, roomId: m.room_id, userId: m.user_id, name: m.name || null, kind: m.kind, content: m.content, at: m.created_at };
  }

  function postMessage(roomId, userId, kind, content) {
    const info = run('INSERT INTO room_messages (room_id, user_id, kind, content, created_at) VALUES (?,?,?,?,?)', roomId, userId, kind, content, now());
    const m = one('SELECT m.*, u.name FROM room_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ?', info.lastInsertRowid);
    io.to(`room:${roomId}`).emit('room:message', messageOut(m));
    return m;
  }

  function introCard(u) {
    return JSON.stringify({ ...publicUser(u), nativeLang: u.native_lang });
  }

  const memberOut = (roomId, u) => ({ ...publicUser(u), nativeLang: u.native_lang, online: isOnline(u.id), inRoom: presence.has(`${roomId}:${u.id}`) });
  function roomState(roomId, viewerId) {
    const room = one('SELECT * FROM rooms WHERE id = ?', roomId);
    const members = activeMembers(roomId).map((u) => memberOut(roomId, u));
    const messages = all(`SELECT m.*, u.name FROM room_messages m LEFT JOIN users u ON u.id = m.user_id
                          WHERE m.room_id = ? ORDER BY m.id DESC LIMIT 60`, roomId).reverse().map(messageOut);
    const blocked = all('SELECT blocked_id FROM blocks WHERE user_id = ?', viewerId).map((r) => r.blocked_id);
    return {
      room: { id: room.id, kind: room.kind, lang: room.lang, level: room.level, topic: room.topic, title: room.title, max: room.max_members, closed: !!room.closed },
      members, messages, blocked,
    };
  }

  function broadcastMembers(roomId) {
    const members = activeMembers(roomId).map((u) => memberOut(roomId, u));
    io.to(`room:${roomId}`).emit('room:members', { roomId, members });
    io.emit('rooms:changed', { roomId });
  }

  function logPresence(roomId, userId) {
    const key = `${roomId}:${userId}`;
    const joined = presence.get(key);
    if (!joined) return;
    presence.delete(key);
    const room = one('SELECT lang FROM rooms WHERE id = ?', roomId);
    const seconds = Math.min(2 * 3600, Math.round((now() - joined) / 1000));
    if (room && seconds > 5) logActivity(userId, room.lang, { seconds });
  }

  function leaveGroup(socket, roomId, { announce = true } = {}) {
    const uid = socket.data.userId;
    socket.leave(`room:${roomId}`);
    const stillHere = [...(sockets.get(uid) || [])].some((s) => s !== socket && s.rooms.has(`room:${roomId}`));
    if (stillHere) return;
    const wasHere = presence.has(`${roomId}:${uid}`);
    logPresence(roomId, uid);
    const room = one('SELECT * FROM rooms WHERE id = ?', roomId);
    if (room?.kind === 'group') {
      const res = run('UPDATE room_members SET left_at = ? WHERE room_id = ? AND user_id = ? AND left_at IS NULL', now(), roomId, uid);
      if (res.changes && announce) postMessage(roomId, null, 'system', JSON.stringify({ event: 'left', name: freshUser(uid)?.name }));
      broadcastMembers(roomId);
    } else if (room) {
      if (announce && wasHere) postMessage(roomId, null, 'system', JSON.stringify({ event: 'left', name: freshUser(uid)?.name }));
      broadcastMembers(roomId);
    }
  }

  // separate budgets so live captions never eat the text-chat limit
  const LIMITS = { msg: 8, cap: 12, interim: 40 };
  function allowed(uid, kind = 'msg') {
    const key = `${uid}:${kind}`;
    const t = now();
    const list = (rate.get(key) || []).filter((x) => t - x < 10e3);
    if (list.length >= LIMITS[kind]) return false;
    list.push(t);
    rate.set(key, list);
    return true;
  }

  // ------------------------------------------------------------- matching
  function removeFromQueue(uid) {
    const i = queue.findIndex((q) => q.userId === uid);
    if (i !== -1) queue.splice(i, 1);
  }

  function tryMatch(entry) {
    let best = null;
    for (const other of queue) {
      if (other.userId === entry.userId || other.lang !== entry.lang) continue;
      const diff = Math.abs((LEVEL_INDEX[other.level] ?? 2) - (LEVEL_INDEX[entry.level] ?? 2));
      const waited = now() - other.at;
      const maxDiff = waited > 30e3 ? 2 : 1; // widen the level window after 30 s
      if (diff > maxDiff || blockedBetween(entry.userId, other.userId)) continue;
      if (!best || diff < best.diff) best = { other, diff };
    }
    if (!best) return false;
    removeFromQueue(best.other.userId);
    const info = run('INSERT INTO rooms (kind, lang, level, max_members, created_at) VALUES (?,?,?,?,?)', 'dm', entry.lang, entry.level, 2, now());
    const roomId = Number(info.lastInsertRowid);
    for (const uid of [entry.userId, best.other.userId]) {
      run('INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?,?,?)', roomId, uid, now());
    }
    for (const uid of [entry.userId, best.other.userId]) {
      postMessage(roomId, uid, 'intro', introCard(freshUser(uid)));
    }
    entry.socket.emit('match:found', { roomId });
    best.other.socket.emit('match:found', { roomId });
    return true;
  }

  // ------------------------------------------------------------- icebreakers for quiet groups
  setInterval(async () => {
    const rooms = all(`SELECT r.id, r.lang, r.topic, (SELECT MAX(created_at) FROM room_messages x WHERE x.room_id = r.id) AS last_at
                       FROM rooms r WHERE r.kind = 'group' AND r.closed = 0
                       AND (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.left_at IS NULL) >= 2`);
    for (const r of rooms) {
      const t = now();
      if (r.last_at && t - r.last_at < QUIET_MS) continue;
      if (activeMembers(r.id).filter((m) => isOnline(m.id)).length < 2) continue;
      if (t - (lastIcebreaker.get(r.id) || 0) < ICEBREAKER_GAP_MS) continue;
      lastIcebreaker.set(r.id, t);
      const recent = all(`SELECT u.name, m.content FROM room_messages m LEFT JOIN users u ON u.id = m.user_id
                          WHERE m.room_id = ? AND m.kind IN ('text','voice') ORDER BY m.id DESC LIMIT 6`, r.id).reverse().map((m) => `${m.name}: ${m.content}`);
      const q = await icebreaker({ lang: r.lang, topic: r.topic, recent });
      postMessage(r.id, null, 'ai', q);
    }
  }, 20e3).unref();

  // ------------------------------------------------------------- connection
  io.on('connection', (socket) => {
    const uid = socket.data.userId;
    if (!sockets.has(uid)) sockets.set(uid, new Set());
    sockets.get(uid).add(socket);
    run('UPDATE users SET last_seen = ? WHERE id = ?', now(), uid);

    socket.on('match:start', ({ lang } = {}) => {
      const user = freshUser(uid);
      const l = catalog.isLearnable(lang) ? lang : user.learning_lang;
      if (!l) return socket.emit('match:error', { error: 'onboarding_required' });
      removeFromQueue(uid);
      const entry = { userId: uid, lang: l, level: user.learning_lang === l ? user.level : 'B1', socket, at: now() };
      if (!tryMatch(entry)) {
        queue.push(entry);
        socket.emit('match:waiting', { position: queue.filter((q) => q.lang === l).length });
      }
    });

    socket.on('match:cancel', () => removeFromQueue(uid));

    socket.on('room:join', ({ roomId } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const room = one('SELECT * FROM rooms WHERE id = ?', Number(roomId));
      if (!room || room.closed) return reply({ error: 'not_found' });
      const membership = one('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?', room.id, uid);
      if (room.kind === 'dm') {
        if (!membership) return reply({ error: 'forbidden' });
      } else {
        const active = membership && !membership.left_at;
        if (!active) {
          const count = activeMembers(room.id).length;
          if (count >= room.max_members) return reply({ error: 'room_full' });
          const blockedInside = activeMembers(room.id).some((m) => blockedBetween(uid, m.id));
          if (blockedInside) return reply({ error: 'blocked_member' });
          if (membership) run('UPDATE room_members SET left_at = NULL, joined_at = ? WHERE room_id = ? AND user_id = ?', now(), room.id, uid);
          else run('INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?,?,?)', room.id, uid, now());
          socket.join(`room:${room.id}`);
          const recentIntro = one("SELECT 1 FROM room_messages WHERE room_id = ? AND user_id = ? AND kind = 'intro' AND created_at > ?", room.id, uid, now() - 30 * 60e3);
          if (recentIntro) postMessage(room.id, null, 'system', JSON.stringify({ event: 'joined', name: freshUser(uid)?.name }));
          else postMessage(room.id, uid, 'intro', introCard(freshUser(uid)));
        }
      }
      socket.join(`room:${room.id}`);
      if (!presence.has(`${room.id}:${uid}`)) presence.set(`${room.id}:${uid}`, now());
      reply(roomState(room.id, uid));
      broadcastMembers(room.id);
    });

    socket.on('room:leave', ({ roomId } = {}) => {
      if (socket.data.voiceRoom === Number(roomId)) {
        socket.leave(`voice:${roomId}`);
        socket.to(`voice:${roomId}`).emit('rtc:left', { socketId: socket.id, userId: uid });
        socket.data.voiceRoom = null;
      }
      leaveGroup(socket, Number(roomId));
    });

    socket.on('room:message', ({ roomId, text } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const id = Number(roomId);
      if (!socket.rooms.has(`room:${id}`)) return reply({ error: 'not_in_room' });
      const member = one('SELECT * FROM room_members WHERE room_id = ? AND user_id = ? AND left_at IS NULL', id, uid);
      if (!member) return reply({ error: 'not_in_room' });
      if (!allowed(uid)) return reply({ error: 'slow_down' });
      const room = one('SELECT * FROM rooms WHERE id = ?', id);
      if (room.kind === 'dm') {
        const other = one('SELECT user_id FROM room_members WHERE room_id = ? AND user_id != ?', id, uid);
        if (other && blockedBetween(uid, other.user_id)) return reply({ error: 'blocked' });
      }
      const { text: clean, hidContact } = cleanMessage(text || '');
      if (!clean) return reply({ error: 'empty_message' });
      const m = postMessage(id, uid, 'text', clean);
      logActivity(uid, room.lang, { messages: 1, text: clean });
      reply({ ok: true, id: m.id, hidContact });
    });

    socket.on('room:typing', ({ roomId } = {}) => {
      const id = Number(roomId);
      if (socket.rooms.has(`room:${id}`)) socket.to(`room:${id}`).emit('room:typing', { roomId: id, userId: uid, name: freshUser(uid)?.name });
    });

    // ---------------- live voice (WebRTC mesh, max 5 people) ----------------
    // Signaling only: audio flows browser-to-browser.
    socket.on('rtc:join', ({ roomId } = {}) => {
      const id = Number(roomId);
      if (!socket.rooms.has(`room:${id}`) || socket.data.voiceRoom === id) return;
      socket.data.voiceRoom = id;
      socket.join(`voice:${id}`);
      socket.to(`voice:${id}`).emit('rtc:peer', { roomId: id, socketId: socket.id, userId: uid });
    });
    socket.on('rtc:signal', ({ to, data } = {}) => {
      const target = io.sockets.sockets.get(to);
      if (!target || !socket.data.voiceRoom || target.data.voiceRoom !== socket.data.voiceRoom) return;
      target.emit('rtc:signal', { from: socket.id, userId: uid, data });
    });
    socket.on('rtc:state', ({ muted, speaking } = {}) => {
      if (socket.data.voiceRoom) socket.to(`voice:${socket.data.voiceRoom}`).emit('rtc:state', { socketId: socket.id, userId: uid, muted: !!muted, speaking: !!speaking });
    });
    const leaveVoice = () => {
      const id = socket.data.voiceRoom;
      if (!id) return;
      socket.leave(`voice:${id}`);
      socket.to(`voice:${id}`).emit('rtc:left', { socketId: socket.id, userId: uid });
      socket.data.voiceRoom = null;
    };
    socket.on('rtc:leave', leaveVoice);

    // Live captions: interim text is relayed, final text is saved so people can read and translate it.
    socket.on('room:caption', ({ roomId, text, final, seconds } = {}) => {
      const id = Number(roomId);
      if (!socket.rooms.has(`room:${id}`) || !allowed(uid, final ? 'cap' : 'interim')) return;
      const member = one('SELECT r.kind FROM room_members m JOIN rooms r ON r.id = m.room_id WHERE m.room_id = ? AND m.user_id = ? AND m.left_at IS NULL', id, uid);
      if (!member) return;
      if (member.kind === 'dm') {
        const o = one('SELECT user_id FROM room_members WHERE room_id = ? AND user_id != ?', id, uid);
        if (o && blockedBetween(uid, o.user_id)) return;
      }
      const { text: clean } = cleanMessage(String(text || '').slice(0, 500));
      if (!clean) return;
      if (!final) { socket.to(`room:${id}`).emit('room:caption', { roomId: id, userId: uid, text: clean }); return; }
      const room = one('SELECT lang FROM rooms WHERE id = ?', id);
      postMessage(id, uid, 'voice', clean);
      logActivity(uid, room.lang, { messages: 1, speakSeconds: Math.max(0, Math.min(60, Number(seconds) || 0)), spokenText: clean });
    });

    socket.on('disconnect', () => {
      leaveVoice();
      removeFromQueue(uid);
      sockets.get(uid)?.delete(socket);
      run('UPDATE users SET last_seen = ? WHERE id = ?', now(), uid);
      const joined = [...presence.keys()].filter((k) => k.endsWith(`:${uid}`)).map((k) => Number(k.split(':')[0]));
      for (const roomId of joined) leaveGroup(socket, roomId);
    });
  });

  return {
    io,
    kickUser(userId) {
      for (const s of sockets.get(userId) || []) s.disconnect(true);
    },
  };
}

module.exports = { setupRealtime };

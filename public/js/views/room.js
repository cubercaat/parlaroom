// Live room (1-on-1 or group of up to five): voice first, with live captions and text chat at the side.
import { state, navigate, langLabel, langFlag } from '../app.js';
import { t, L } from '../i18n.js';
import { getSocket, emit, post } from '../api.js';
import { h, icon, userAvatar, toast, errorText, clock, modal, confirmBox } from '../ui.js';
import { tappableText, composer, typingDots, scrollToEnd } from './chatkit.js';
import { canListen, listen } from '../voice.js';
import { VoiceMesh } from '../rtc.js';

export default async function room({ params, onLeave, alive }) {
  const me = state.user;
  const cfg = state.config;
  const roomId = Number(params.id);
  const socket = getSocket();

  let st;
  try {
    st = await emit('room:join', { roomId });
  } catch (ex) {
    toast(errorText(ex), 'error');
    navigate('/groups', { replace: true });
    return h('div');
  }
  if (!alive()) { socket.emit('room:leave', { roomId }); return h('div'); }

  const { room: r } = st;
  const lang = r.lang;
  const isGroup = r.kind === 'group';
  let members = st.members;
  const blocked = new Set(st.blocked);
  const mutedUsers = new Set();
  const interestName = (c) => L(cfg.interests.find((x) => x.code === c)?.name);

  // ---------------------------------------------------------------- side: captions + text chat
  const thread = h('div', { class: 'thread', role: 'log', 'aria-live': 'polite' });
  const typing = h('div', { class: 'typing' });

  function introCard(card) {
    const isMe = card.id === me.id;
    return h('div', { class: 'intro-card' },
      h('div', { class: 'top' }, userAvatar(card),
        h('div', null, h('b', null, `${card.name}${isMe ? ` (${t('land.temper.you')})` : ''}`),
          h('small', { class: 'faint' }, [card.country, card.nativeLang ? langLabel(card.nativeLang) : null, card.learningLang === lang ? card.level : null].filter(Boolean).join(' · ')))),
      card.bio ? h('p', null, card.bio) : null,
      card.interests?.length ? h('div', { class: 'tags' }, card.interests.map((i) => h('span', null, interestName(i)))) : null);
  }

  function renderMsg(m) {
    if (m.userId && blocked.has(m.userId)) return null;
    if (m.kind === 'intro') { try { return introCard(JSON.parse(m.content)); } catch { return null; } }
    if (m.kind === 'system') {
      try { const e = JSON.parse(m.content); return h('p', { class: 'sys' }, t(e.event === 'left' ? 'chat.left' : 'chat.joined', { name: e.name })); } catch { return null; }
    }
    if (m.kind === 'ai') {
      return h('div', { class: 'icebreak' }, icon('spark'), h('div', null, h('small', { class: 'faint' }, t('chat.icebreaker')), h('p', { lang }, tappableText(m.content, lang))));
    }
    const mine = m.userId === me.id;
    const author = members.find((x) => x.id === m.userId) || { id: m.userId, name: m.name };
    return h('div', { class: `msg ${mine ? 'me' : ''}` },
      mine ? null : userAvatar(author, 'sm'),
      h('div', { class: 'stack' },
        !mine ? h('span', { class: 'author' }, m.name) : null,
        h('div', { class: `bubble ${m.kind === 'voice' ? 'spoken' : ''}`, lang }, mine ? m.content : tappableText(m.content, lang)),
        h('span', { class: 'time' }, clock(m.at))));
  }
  const add = (m) => { const el = renderMsg(m); if (el) thread.append(el); };

  // ---------------------------------------------------------------- stage: people tiles
  const tiles = new Map(); // userId -> { el, cap }
  const seatsStage = h('div', { class: 'seats-stage' });

  function drawSeats() {
    tiles.clear();
    const list = [...members].sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0));
    const els = list.map((m) => {
      const cap = h('p', { class: 'live-cap', lang });
      const ring = h('div', { class: 'ring' }, userAvatar(m),
        mutedUsers.has(m.id) || (m.id === me.id && muted) ? h('span', { class: 'muted-mark' }, icon('micOff')) : null);
      const el = h('div', { class: `person ${m.inRoom === false && m.id !== me.id ? 'away' : ''}`, role: m.id === me.id ? null : 'button', tabindex: m.id === me.id ? null : '0', onclick: () => m.id !== me.id && personSheet(m) },
        ring, h('b', null, m.id === me.id ? `${m.name} (${t('land.temper.you')})` : m.name),
        h('small', null, [m.country, m.level].filter(Boolean).join(' · ')), cap);
      tiles.set(m.id, { el, cap });
      return el;
    });
    if (isGroup) for (let i = list.length; i < r.max; i++) els.push(h('div', { class: 'person empty-seat' }, h('div', { class: 'ring' }, h('span', { class: 'avatar' }, '+')), h('small', null, t('voice.seat'))));
    seatsStage.replaceChildren(...els);
  }

  function setLevel(userId, level) {
    const tile = tiles.get(userId);
    if (!tile) return;
    tile.el.style.setProperty('--level', level);
    tile.el.classList.toggle('speaking', level > 0.08);
  }

  // ---------------------------------------------------------------- people actions
  function personSheet(p) {
    modal((close) => [introCard(p), h('div', { class: 'modal-actions', style: { justifyContent: 'flex-start' } },
      h('button', { class: 'btn btn-sm', onclick: async () => { await post(`/friends/${p.id}`).catch(() => {}); toast(t('chat.friend')); close(); } }, t('chat.addfriend')),
      h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { close(); reportPerson(p); } }, t('chat.report')),
      h('button', {
        class: 'btn btn-ghost btn-sm', onclick: async () => {
          close();
          if (!await confirmBox({ title: t('block.title', { name: p.name }), text: t('block.text'), yes: t('block.yes'), danger: true })) return;
          await post(`/blocks/${p.id}`).catch(() => {});
          blocked.add(p.id);
          toast(t('block.done'));
          navigate(isGroup ? '/groups' : '/home');
        },
      }, t('chat.block')))]);
  }

  function reportPerson(p) {
    modal((close) => {
      const ta = h('textarea', { class: 'textarea', maxlength: 500, placeholder: t('rep.ph'), required: true });
      return h('form', {
        style: { display: 'grid', gap: '1rem' },
        onsubmit: async (e) => {
          e.preventDefault();
          try { await post('/reports', { targetId: p.id, roomId, reason: ta.value }); toast(t('rep.sent')); close(); } catch (ex) { toast(errorText(ex), 'error'); }
        },
      }, h('h3', null, t('rep.title', { name: p.name })), h('label', { class: 'field' }, h('span', null, t('rep.reason')), ta),
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: close }, t('common.cancel')), h('button', { class: 'btn btn-danger' }, t('rep.send'))));
    });
  }

  // ---------------------------------------------------------------- voice
  let mesh = null; let muted = false; let captions = null; let voiceOn = false;
  const micBtn = h('button', { class: 'mic', 'aria-label': t('voice.mute') }, icon('mic'));
  const voiceNote = h('p', { class: 'vstatus' });

  function startCaptions() {
    if (!canListen() || captions || muted) return;
    let lastSent = 0;
    captions = listen(lang, {
      continuous: true,
      onInterim: (x) => {
        const tile = tiles.get(me.id); if (tile) tile.cap.textContent = x;
        if (Date.now() - lastSent > 500) { lastSent = Date.now(); socket.emit('room:caption', { roomId, text: x, final: false }); }
      },
      onFinal: (x, seconds) => {
        const tile = tiles.get(me.id); if (tile) tile.cap.textContent = x;
        socket.emit('room:caption', { roomId, text: x, final: true, seconds });
      },
      onError: () => {},
      onEnd: () => { captions = null; },
    });
  }
  const stopCaptions = () => { captions?.stop(); captions = null; };

  async function joinVoice() {
    if (window.__DEMO__) { // preview build: no real audio; the other people are simulated and speak with a voice
      voiceOn = true;
      voiceNote.textContent = canListen() ? t('voice.tapturn') : t('voice.preview');
      return;
    }
    try {
      mesh = new VoiceMesh({
        socket, roomId, iceServers: cfg.iceServers,
        onLevel: (key, lv) => setLevel(key === 'me' ? me.id : key, lv),
        onState: (userId, { muted: m }) => { if (m) mutedUsers.add(userId); else mutedUsers.delete(userId); drawSeats(); },
      });
      await mesh.join();
      if (mesh.left) return;
      voiceOn = true;
      voiceNote.textContent = canListen() ? t('voice.room.on') : t('voice.room.nocaptions');
      startCaptions();
    } catch {
      mesh = null;
      voiceNote.textContent = t('voice.nomic');
      micBtn.disabled = true;
    }
  }

  // Preview build: no peer audio, so one tap = one spoken turn through the host's dictation.
  let demoTurn = null;
  function demoSpeak() {
    if (!canListen()) { toast(t('voice.preview')); return; }
    if (demoTurn) { demoTurn.stop(); return; }
    let said = ''; let secs = 0;
    micBtn.classList.add('on'); micBtn.replaceChildren(icon('stop'));
    voiceNote.textContent = t('voice.listening.call');
    demoTurn = listen(lang, {
      onInterim: (x) => { const tile = tiles.get(me.id); if (tile) tile.cap.textContent = said ? `${said} ${x}` : x; setLevel(me.id, 0.4 + Math.random() * 0.4); },
      onFinal: (x, s) => { said = said ? `${said} ${x}` : x; secs += s; },
      onError: () => {},
      onEnd: () => {
        demoTurn = null; setLevel(me.id, 0);
        micBtn.classList.remove('on'); micBtn.replaceChildren(icon('mic'));
        voiceNote.textContent = t('voice.tapturn');
        if (said.trim()) socket.emit('room:caption', { roomId, text: said.trim(), final: true, seconds: secs });
      },
    });
  }

  micBtn.onclick = () => {
    if (window.__DEMO__) { demoSpeak(); return; }
    if (!voiceOn) { joinVoice(); return; }
    muted = !muted;
    mesh?.setMuted(muted);
    micBtn.classList.toggle('on', muted);
    micBtn.replaceChildren(icon(muted ? 'micOff' : 'mic'));
    micBtn.setAttribute('aria-label', t(muted ? 'voice.unmute' : 'voice.mute'));
    if (muted) stopCaptions(); else startCaptions();
    drawSeats();
  };

  // ---------------------------------------------------------------- socket events
  const typers = new Map();
  const drawTyping = () => {
    const names = [...typers.values()].map((x) => x.name);
    typing.replaceChildren(names.length ? typingDots(t('chat.typing', { name: names.join(', ') })) : '');
  };
  const onMessage = (m) => {
    if (m.roomId !== roomId) return;
    st.messages.push(m);
    if (m.kind === 'voice' && m.userId !== me.id) { const tile = tiles.get(m.userId); if (tile) tile.cap.textContent = m.content; }
    if (m.userId && typers.has(m.userId)) { clearTimeout(typers.get(m.userId).timer); typers.delete(m.userId); drawTyping(); }
    const nearBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 160;
    add(m);
    if (nearBottom || m.userId === me.id) scrollToEnd(thread);
  };
  const onCaption = ({ roomId: id, userId, text }) => {
    if (id !== roomId || blocked.has(userId)) return;
    const tile = tiles.get(userId); if (tile) tile.cap.textContent = text;
  };
  const onMembers = ({ roomId: id, members: list }) => { if (id === roomId) { members = list; drawSeats(); drawHead(); } };
  const onTyping = ({ roomId: id, userId, name }) => {
    if (id !== roomId || blocked.has(userId)) return;
    clearTimeout(typers.get(userId)?.timer);
    typers.set(userId, { name, timer: setTimeout(() => { typers.delete(userId); drawTyping(); }, 3500) });
    drawTyping();
  };
  const onReconnect = async () => {
    try { st = await emit('room:join', { roomId }); members = st.members; thread.replaceChildren(); st.messages.forEach(add); drawSeats(); drawHead(); scrollToEnd(thread); } catch { /* ignore */ }
  };
  const onDemoLevel = ({ userId, level }) => setLevel(userId, level);
  socket.on('demo:level', onDemoLevel);
  socket.on('room:message', onMessage);
  socket.on('room:caption', onCaption);
  socket.on('room:members', onMembers);
  socket.on('room:typing', onTyping);
  socket.io.on('reconnect', onReconnect);
  onLeave(() => {
    socket.off('demo:level', onDemoLevel);
    socket.off('room:message', onMessage);
    socket.off('room:caption', onCaption);
    socket.off('room:members', onMembers);
    socket.off('room:typing', onTyping);
    socket.io.off('reconnect', onReconnect);
    typers.forEach((x) => clearTimeout(x.timer));
    stopCaptions();
    mesh?.leave();
    socket.emit('room:leave', { roomId });
  });

  // ---------------------------------------------------------------- layout
  const head = h('header', { class: 'vstage-head' });
  const sideBtn = h('button', { class: 'btn btn-ghost btn-sm', 'aria-label': t('voice.chat') }, icon('transcript'));
  function drawHead() {
    const others = members.filter((m) => m.id !== me.id);
    const title = isGroup
      ? (r.title || L(cfg.topics.find((x) => x.code === r.topic)?.name) || t('groups.anytopic'))
      : (others[0]?.name || st.messages.filter((m) => m.kind === 'intro').map((m) => JSON.parse(m.content)).find((c) => c.id !== me.id)?.name || '…');
    head.replaceChildren(
      h('div', { class: 'who' }, h('b', null, title),
        h('small', null, langFlag(lang), ' ', `${langLabel(lang)}${r.level ? ` · ${r.level}` : ''}${isGroup ? ` · ${t('chat.members', { n: members.length, max: r.max })}` : ''}`)),
      sideBtn,
      h('button', { class: 'btn btn-ghost btn-sm', onclick: () => navigate(isGroup ? '/groups' : '/home', { replace: true }) }, icon('leave'), t('chat.leave')));
  }

  st.messages.forEach(add);
  // show the latest spoken line under each speaker
  drawSeats();
  drawHead();
  for (const m of st.messages) if (m.kind === 'voice') { const tile = tiles.get(m.userId); if (tile) tile.cap.textContent = m.content; }

  const comp = composer({
    placeholder: t('chat.placeholder', { lang: langLabel(lang) }),
    hint: t('chat.hidden'),
    onTyping: () => socket.emit('room:typing', { roomId }),
    onSend: async (text) => {
      try {
        const res = await emit('room:message', { roomId, text });
        if (res.hidContact) toast(t('chat.hidden'));
      } catch (ex) { toast(errorText(ex), 'error'); throw ex; }
    },
  });

  const view = h('section', { class: 'room' },
    h('div', { class: 'room-stage' }, head, seatsStage,
      h('div', { class: 'vcontrols', style: { flexDirection: 'column', gap: '.6rem' } }, micBtn, voiceNote)),
    h('aside', { class: 'room-side' },
      h('header', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', null, h('h4', null, t('voice.chat')), h('small', { class: 'faint' }, t('chat.tapword'))),
        h('button', { class: 'btn btn-quiet btn-sm', onclick: () => view.classList.remove('show-side') }, '×')),
      thread, typing, comp));
  sideBtn.onclick = () => view.classList.toggle('show-side');

  scrollToEnd(thread);
  joinVoice();
  return view;
}

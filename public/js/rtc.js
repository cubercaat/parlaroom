// Live voice for rooms: a small WebRTC mesh (max 5 people, so everyone connects to everyone).
// The server only relays signaling messages; audio goes peer-to-peer.

export class VoiceMesh {
  constructor({ socket, roomId, iceServers, onPeersChange, onLevel, onState }) {
    Object.assign(this, { socket, roomId, iceServers, onPeersChange, onLevel, onState });
    this.peers = new Map(); // socketId -> { pc, userId, audio, meterStop }
    this.local = null;
    this.muted = false;
    this.ctx = null;
    this._handlers = [];
  }

  async join() {
    this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.left) { this.local.getTracks().forEach((tr) => tr.stop()); this.local = null; return; } // user left while the mic prompt was open
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._meter(this.local, 'me');
    const on = (ev, fn) => { this.socket.on(ev, fn); this._handlers.push([ev, fn]); };

    // Someone new joined voice: existing members call them.
    on('rtc:peer', async ({ roomId, socketId, userId }) => {
      if (roomId !== this.roomId || this.left) return;
      this._drop(socketId);
      const pc = this._peer(socketId, userId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.socket.emit('rtc:signal', { to: socketId, data: { sdp: pc.localDescription } });
    });
    on('rtc:signal', async ({ from, userId, data }) => {
      if (this.left) return;
      let entry = this.peers.get(from);
      if (data.sdp?.type === 'offer' && entry && entry.pc.signalingState !== 'stable') { this._drop(from); entry = null; }
      const pc = entry ? entry.pc : this._peer(from, userId);
      try {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          if (data.sdp.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            this.socket.emit('rtc:signal', { to: from, data: { sdp: pc.localDescription } });
          }
        } else if (data.candidate) {
          await pc.addIceCandidate(data.candidate);
        }
      } catch (err) { console.warn('[rtc]', err); }
    });
    on('rtc:left', ({ socketId }) => this._drop(socketId));
    on('rtc:state', ({ userId, muted }) => this.onState?.(userId, { muted }));
    on('connect', () => { for (const id of [...this.peers.keys()]) this._drop(id); this.socket.emit('rtc:join', { roomId: this.roomId }); });

    this.socket.emit('rtc:join', { roomId: this.roomId });
  }

  _peer(socketId, userId) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.local.getTracks().forEach((tr) => pc.addTrack(tr, this.local));
    const audio = new Audio();
    audio.autoplay = true;
    const entry = { pc, userId, audio, meterStop: null };
    pc.onicecandidate = (e) => { if (e.candidate) this.socket.emit('rtc:signal', { to: socketId, data: { candidate: e.candidate } }); };
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      audio.play().catch(() => {});
      entry.meterStop?.();
      entry.meterStop = this._meter(e.streams[0], userId);
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) this._drop(socketId);
      this.onPeersChange?.(this.connectedUsers());
    };
    this.peers.set(socketId, entry);
    return pc;
  }

  _meter(stream, key) {
    if (!this.ctx) return () => {};
    const src = this.ctx.createMediaStreamSource(stream);
    const an = this.ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      const level = key === 'me' && this.muted ? 0 : Math.min(1, Math.sqrt(sum / buf.length) * 4);
      this.onLevel?.(key, level);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); src.disconnect(); };
  }

  _drop(socketId) {
    const p = this.peers.get(socketId);
    if (!p) return;
    p.meterStop?.();
    p.pc.close();
    p.audio.srcObject = null;
    this.peers.delete(socketId);
    this.onLevel?.(p.userId, 0);
    this.onPeersChange?.(this.connectedUsers());
  }

  connectedUsers() { return [...this.peers.values()].map((p) => p.userId); }

  setMuted(muted) {
    this.muted = muted;
    this.local?.getAudioTracks().forEach((tr) => { tr.enabled = !muted; });
    this.socket.emit('rtc:state', { muted });
  }

  leave() {
    this.left = true;
    for (const id of [...this.peers.keys()]) this._drop(id);
    this._handlers.forEach(([ev, fn]) => this.socket.off(ev, fn));
    this._handlers = [];
    this.local?.getTracks().forEach((tr) => tr.stop());
    this.ctx?.close();
    this.socket.emit('rtc:leave');
  }
}

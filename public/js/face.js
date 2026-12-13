// Living portrait: the photo talks (jaw/lips move), blinks, breathes and shows emotions.
// Works on a 200x200 source photo with hand-placed landmarks per face.

// Landmarks in the 200px photo: eyes [x, y], mouth center + half width, upper/lower lip y, chin y, jaw half width, brows y.
export const FACE_MAP = {
  emma: { eyes: [[86, 74], [120, 70]], eyeW: 8, mouth: [108, 100], mouthHalf: 15, lipTop: 98, lipBot: 103.5, chin: 128, jawHalf: 27, brows: [63, 60] },
  jake: { eyes: [[85, 70], [115, 68]], eyeW: 8, mouth: [102, 99], mouthHalf: 15, lipTop: 96, lipBot: 102, chin: 123, jawHalf: 26, brows: [61, 59] },
  alina: { eyes: [[85, 72], [115, 67]], eyeW: 8, mouth: [103, 98], mouthHalf: 12, lipTop: 95, lipBot: 99.5, chin: 118, jawHalf: 24, brows: [62, 58] },
  dima: { eyes: [[85, 72], [115, 71]], eyeW: 8, mouth: [104, 100], mouthHalf: 14, lipTop: 97, lipBot: 101.5, chin: 119, jawHalf: 25, brows: [63, 62] },
  lin: { eyes: [[87, 80], [115, 79]], eyeW: 7, mouth: [104, 109], mouthHalf: 13, lipTop: 106, lipBot: 112, chin: 129, jawHalf: 24, brows: [71, 70] },
};

export const EMOTIONS = ['neutral', 'happy', 'laughing', 'excited', 'surprised', 'thinking', 'sad', 'crying', 'angry', 'annoyed'];

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class TalkingFace {
  constructor({ faceId, src, size = 160 }) {
    this.map = FACE_MAP[faceId];
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'talking-face';
    this.canvas.setAttribute('role', 'img');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.canvas.height = Math.round(size * dpr);
    this.ctx = this.canvas.getContext('2d');
    this.scale = (size * dpr) / 200;
    this.img = new Image();
    this.img.src = src;
    this.jawBuf = document.createElement('canvas');
    this.jawBuf.width = this.jawBuf.height = 200;
    this.state = { open: 0, targetOpen: 0, blink: 0, emotion: 'neutral', emoAmt: 0, talking: false, level: 0 };
    this.nextBlink = performance.now() + 1500;
    this.tears = [];
    this.t0 = performance.now();
    this.img.onload = () => { this.skin = this._sampleSkin(); this._loop(); };
  }

  get el() { return this.canvas; }

  // 0..1 voice level while talking (drives the jaw)
  setLevel(v) { this.state.level = v; }
  setTalking(on) { this.state.talking = on; if (!on) this.state.level = 0; }
  setEmotion(e) {
    if (!EMOTIONS.includes(e)) e = 'neutral';
    if (e !== this.state.emotion) { this.state.emotion = e; this.state.emoAmt = 0; this.emoStart = performance.now(); }
  }

  destroy() { this.dead = true; cancelAnimationFrame(this.raf); }

  _sampleSkin() {
    const c = document.createElement('canvas'); c.width = c.height = 200;
    const x = c.getContext('2d'); x.drawImage(this.img, 0, 0, 200, 200);
    const m = this.map;
    const pts = [[m.eyes[0][0], m.eyes[0][1] + 13], [m.eyes[1][0], m.eyes[1][1] + 13]];
    let r = 0, g = 0, b = 0;
    for (const [px, py] of pts) { const d = x.getImageData(px - 2, py - 2, 4, 4).data; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } }
    const n = pts.length * 16;
    return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
  }

  _loop() {
    if (this.dead) return;
    this._frame(performance.now());
    this.raf = requestAnimationFrame(() => this._loop());
  }

  _frame(now) {
    const s = this.state; const m = this.map; const ctx = this.ctx;
    const t = (now - this.t0) / 1000;
    const still = reduceMotion();
    s.emoAmt = Math.min(1, s.emoAmt + 0.06);
    const emo = s.emotion; const amt = s.emoAmt;

    // jaw: follow the voice level with a little natural jitter, close between words
    let target = 0;
    if (s.talking) target = Math.min(1, s.level * 1.25 + (Math.sin(t * 17) > 0.6 ? 0.12 : 0));
    if (emo === 'laughing') target = Math.max(target, 0.35 + 0.35 * Math.abs(Math.sin(t * 9)));
    if (emo === 'surprised' && amt < 1) target = Math.max(target, 0.55 * amt);
    s.open += (target - s.open) * (target > s.open ? 0.55 : 0.35);

    // blink every 2.5-5.5 s (faster when anxious/sad), crying keeps eyes half shut
    if (now > this.nextBlink) { this.blinkStart = now; this.nextBlink = now + 2500 + Math.random() * 3000; }
    const bt = this.blinkStart ? (now - this.blinkStart) / 140 : 9;
    s.blink = bt < 1 ? bt : bt < 2 ? 2 - bt : 0;

    // head motion
    let rot = still ? 0 : Math.sin(t * 0.7) * 0.012 + (s.talking ? Math.sin(t * 2.3) * 0.01 : 0);
    let dy = still ? 0 : Math.sin(t * 1.1) * 0.8;
    let dx = 0; let zoom = 1;
    if (!still) {
      if (emo === 'angry') { dx = Math.sin(t * 38) * 0.9 * amt; rot += 0.01 * amt; }
      if (emo === 'annoyed') rot += Math.sin(t * 1.5) * 0.02 * amt;
      if (emo === 'laughing') dy += Math.abs(Math.sin(t * 9)) * -1.6;
      if (emo === 'excited' || emo === 'happy') dy += Math.sin(t * 5) * 0.6 * amt;
      if (emo === 'surprised') zoom = 1 + 0.035 * Math.min(1, amt * 2);
      if (emo === 'sad' || emo === 'crying') { dy += 2 * amt; rot -= 0.03 * amt; }
      if (emo === 'thinking') rot += 0.04 * amt;
    }

    const W = this.canvas.width;
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.scale(this.scale, this.scale);
    ctx.translate(100 + dx, 100 + dy); ctx.rotate(rot); ctx.scale(zoom * 1.02, zoom * 1.02); ctx.translate(-100, -100);
    let filter = 'none';
    if (emo === 'sad') filter = `saturate(${1 - 0.35 * amt}) brightness(${1 - 0.06 * amt})`;
    if (emo === 'crying') filter = `saturate(${1 - 0.45 * amt}) brightness(${1 - 0.08 * amt})`;
    if (emo === 'angry') filter = `saturate(${1 + 0.25 * amt}) contrast(${1 + 0.08 * amt})`;
    if (emo === 'happy' || emo === 'laughing' || emo === 'excited') filter = `brightness(${1 + 0.06 * amt}) saturate(${1 + 0.12 * amt})`;
    ctx.filter = filter;
    ctx.drawImage(this.img, 0, 0, 200, 200);
    ctx.filter = 'none';

    this._brows(ctx, emo, amt);
    this._mouth(ctx, s.open * (m.chin - m.lipTop) * 0.17);
    this._eyes(ctx, s.blink);
    this._effects(ctx, emo, amt, t);
    ctx.restore();
  }

  // re-draw brow areas rotated/shifted for the emotion
  _brows(ctx, emo, amt) {
    const m = this.map;
    let lift = 0; let tilt = 0;
    if (emo === 'surprised') lift = -3.2;
    if (emo === 'excited') lift = -1.6;
    if (emo === 'angry') { lift = 1.2; tilt = 0.22; }
    if (emo === 'annoyed') { lift = 0.8; tilt = 0.12; }
    if (emo === 'sad' || emo === 'crying') { tilt = -0.2; lift = -0.6; }
    if (emo === 'thinking') lift = -1;
    if (!lift && !tilt) return;
    lift *= amt; tilt *= amt;
    m.eyes.forEach(([ex], i) => {
      const by = m.brows[i];
      const inner = i === 0 ? 1 : -1; // inner end points toward the nose
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, by, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(ex, by + lift);
      ctx.rotate(tilt * inner);
      ctx.translate(-ex, -by);
      ctx.drawImage(this.img, 0, 0, 200, 200);
      ctx.restore();
    });
  }

  _mouth(ctx, px) {
    if (px < 0.4) return;
    const m = this.map; const [mx] = m.mouth;
    const cut = m.lipBot - 1.5; // everything below the upper lip/teeth line moves with the jaw
    // dark gap that opens under the upper teeth
    ctx.save();
    const w = m.mouthHalf * 0.74;
    const g0 = ctx.createLinearGradient(0, cut, 0, cut + px + 1);
    g0.addColorStop(0, '#1d0709'); g0.addColorStop(1, '#5a1f24');
    ctx.fillStyle = g0;
    ctx.beginPath(); // flat top under the upper teeth, rounded bottom like an open mouth
    ctx.moveTo(mx - w, cut);
    ctx.quadraticCurveTo(mx, cut - 1, mx + w, cut);
    ctx.quadraticCurveTo(mx + w * 0.7, cut + px + 1.2, mx, cut + px + 1.4);
    ctx.quadraticCurveTo(mx - w * 0.7, cut + px + 1.2, mx - w, cut);
    ctx.fill();
    ctx.restore();
    // lower jaw (lower lip + chin) slides down, soft-edged so the cheeks don't tear
    const j = this.jawBuf.getContext('2d');
    j.setTransform(1, 0, 0, 1, 0, 0);
    j.globalCompositeOperation = 'source-over';
    j.clearRect(0, 0, 200, 200);
    j.drawImage(this.img, 0, px, 200, 200);
    j.globalCompositeOperation = 'destination-in';
    const cy = (cut + m.chin) / 2 + 3;
    const ry = (m.chin - cut) / 2 + 11;
    j.save();
    j.translate(mx, cy); j.scale(1, ry / m.jawHalf);
    const g = j.createRadialGradient(0, 0, m.jawHalf * 0.5, 0, 0, m.jawHalf);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    j.fillStyle = g;
    j.fillRect(-m.jawHalf, -m.jawHalf, m.jawHalf * 2, m.jawHalf * 2);
    j.restore();
    j.globalCompositeOperation = 'destination-out';
    j.fillRect(0, 0, 200, cut + px);
    ctx.drawImage(this.jawBuf, 0, 0);
  }

  _eyes(ctx, blink) {
    if (blink < 0.05 || !this.skin) return;
    const m = this.map;
    ctx.save();
    ctx.fillStyle = this.skin;
    for (const [ex, ey] of m.eyes) {
      const h = m.eyeW * 0.75 * blink;
      ctx.beginPath();
      ctx.ellipse(ex, ey - m.eyeW * 0.55 + h / 2, m.eyeW + 1.5, h / 2 + 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,15,.35)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(ex, ey - m.eyeW * 0.55 + h, m.eyeW + 1, 1.2, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  _effects(ctx, emo, amt, t) {
    const m = this.map;
    if (emo === 'angry' || emo === 'annoyed') {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      for (const [ex, ey] of m.eyes) {
        const g = ctx.createRadialGradient(ex, ey + 18, 1, ex, ey + 18, 12);
        g.addColorStop(0, `rgba(225,70,70,${(emo === 'angry' ? 0.22 : 0.12) * amt})`); g.addColorStop(1, 'rgba(230,60,60,0)');
        ctx.fillStyle = g; ctx.fillRect(ex - 16, ey, 32, 32);
      }
      ctx.restore();
    }
    if (emo === 'happy' || emo === 'laughing' || emo === 'excited') {
      ctx.save();
      for (const [ex, ey] of m.eyes) {
        const g = ctx.createRadialGradient(ex, ey + 15, 1, ex, ey + 15, 13);
        g.addColorStop(0, `rgba(255,120,120,${0.18 * amt})`); g.addColorStop(1, 'rgba(255,120,120,0)');
        ctx.fillStyle = g; ctx.fillRect(ex - 14, ey, 28, 30);
      }
      ctx.restore();
    }
    if (emo === 'crying' || (emo === 'sad' && amt > 0.9)) {
      const rate = emo === 'crying' ? 0.07 : 0.012;
      if (Math.random() < rate) {
        const i = Math.random() < 0.5 ? 0 : 1;
        this.tears.push({ x: m.eyes[i][0] + (i ? 4 : -4), y: m.eyes[i][1] + 4, v: 0.15, life: 1 });
      }
      ctx.save();
      for (const d of this.tears) {
        d.y += d.v; d.v = Math.min(1.2, d.v + 0.02); d.life -= 0.008;
        ctx.fillStyle = `rgba(190,225,255,${Math.max(0, d.life) * 0.9})`;
        ctx.beginPath(); ctx.ellipse(d.x, d.y, 1.3, 2.1, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${Math.max(0, d.life)})`;
        ctx.beginPath(); ctx.arc(d.x - 0.4, d.y - 0.6, 0.45, 0, Math.PI * 2); ctx.fill();
      }
      this.tears = this.tears.filter((d) => d.life > 0 && d.y < 200);
      ctx.restore();
    } else if (this.tears.length) this.tears = [];
  }
}

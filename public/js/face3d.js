// 3D talking head. The source models have no facial blendshapes, so we build our own at load time:
// a hinged jaw (the lips are cut apart so the mouth really opens), smile, frown, pucker, brows and blinks.
// Lip shapes follow the actual words being spoken; emotions blend in on top; head, eyes and breath move all the time.
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Group, Vector3, Matrix3,
  Float32BufferAttribute, BufferAttribute, MeshBasicMaterial, PlaneGeometry, SphereGeometry, Mesh, CanvasTexture,
  SRGBColorSpace, Color, MathUtils, GLTFLoader, MeshoptDecoder,
} from './vendor/three.js';

// Landmarks in model space after `rot` (face looks down +z). Measured on orthographic front and side renders.
export const MODELS = {
  adam: {
    rot: 0, mouth: { x: -0.01, y: -0.079, z: 0.37, half: 0.093 }, chin: -0.245, jawHalf: 0.2, pivot: [0.03, 0.02], jawMax: 0.17,
    eyes: [[-0.119, 0.151], [0.092, 0.153]], eyeHalf: 0.05, eyeTop: 0.168, eyeBot: 0.134, eyeZ: 0.33,
    brows: { y: 0.205, inner: 0.05, outer: 0.19 }, depth: 0.2, cut: true, cavity: true,
    frame: { x: -0.01, y: 0.02, half: 0.47 }, neck: -0.35, unlit: false,
  },
  aria: {
    rot: Math.PI, mouth: { x: 0, y: 1.3845, z: 0.075, half: 0.017 }, chin: 1.353, jawHalf: 0.055, pivot: [1.405, 0.0], jawMax: 0.32,
    eyes: [[-0.04, 1.441], [0.039, 1.441]], eyeHalf: 0.022, eyeTop: 1.457, eyeBot: 1.426, eyeZ: 0.05,
    brows: { y: 1.479, inner: 0.018, outer: 0.066 }, depth: 0.06, cut: false, cavity: false,
    frame: { x: 0, y: 1.43, half: 0.15 }, neck: 1.33, toon: true,
    headBone: /^J_Bip_C_Head/, eyeBones: [/^J_Adj_L_FaceEye/, /^J_Adj_R_FaceEye/],
    arms: [[/^J_Bip_L_UpperArm/, 'z', 1.15], [/^J_Bip_R_UpperArm/, 'z', -1.15]],
  },
  samir: {
    rot: 0, mouth: { x: 0.001, y: 2.947, z: 0.236, half: 0.053 }, chin: 2.862, jawHalf: 0.12, pivot: [2.985, 0.05], jawMax: 0.26,
    eyes: [[-0.056, 3.077], [0.058, 3.077]], eyeHalf: 0.027, eyeTop: 3.088, eyeBot: 3.066, eyeZ: 0.197,
    brows: { y: 3.106, inner: 0.02, outer: 0.09 }, depth: 0.12, cut: false, cavity: false, hide: /glass/i,
    blinkExclude: /Eyeball|Cornea/i, frame: { x: 0, y: 2.99, half: 0.27 }, neck: 2.8,
    headBone: /^Head(_\d+)?$/, eyeBones: [/^LeftEye/, /^RightEye/],
    arms: [[/^LeftArm(_\d+)?$/, 'z', -1.2], [/^RightArm(_\d+)?$/, 'z', 1.2]],
  },
};
export const has3d = (id) => !!MODELS[id];

export const EMOTIONS = ['neutral', 'happy', 'laughing', 'excited', 'surprised', 'thinking', 'sad', 'crying', 'angry', 'annoyed'];
const EMO = {
  neutral: {},
  happy: { smile: 0.55, browUp: 0.15 },
  laughing: { smile: 1, browUp: 0.3, laugh: 1, blink: 0.25 },
  excited: { smile: 0.75, browUp: 0.65 },
  surprised: { browUp: 1, jaw: 0.35, pucker: 0.25 },
  thinking: { browDown: 0.25, browUp: 0.25, pucker: 0.2, tilt: 0.12, look: [0.18, 0.15] },
  sad: { frown: 0.65, browSad: 0.9, nod: 0.1, blink: 0.12 },
  crying: { frown: 0.95, browSad: 1, blink: 0.45, sob: 1, nod: 0.14, tears: 1, flush: 0.35 },
  angry: { browDown: 1, frown: 0.35, flush: 0.6, shake: 1, nod: -0.05 },
  annoyed: { browDown: 0.55, frown: 0.25, blink: 0.18, tilt: -0.08 },
};
const MORPHS = ['jaw', 'smile', 'frown', 'pucker', 'browUp', 'browDown', 'browSad', 'blinkL', 'blinkR'];

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (dx, dy, rx, ry) => Math.exp(-((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)));
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Displacement fields (world space). Each returns [dx, dy, dz] for a point.
function fields(c) {
  const m = c.mouth;
  const faceFront = (z, ref) => ss(ref - c.depth, ref - c.depth * 0.45, z);
  const eyeY = (c.eyes[0][1] + c.eyes[1][1]) / 2;
  const browH = c.brows.y - eyeY;
  const corners = [m.x - m.half, m.x + m.half];
  return {
    jaw(x, y, z) {
      const [py, pz] = c.pivot;
      const tol = m.half * 0.06;
      let w = ss(m.y + tol, m.y - tol, y) * (1 - ss(c.jawHalf * 0.72, c.jawHalf * 1.08, Math.abs(x - m.x))) * ss(pz, pz + (m.z - pz) * 0.55, z);
      w *= 1 - ss(c.chin - (m.y - c.chin) * 0.15, c.chin - (m.y - c.chin) * 0.9, y) * (1 - ss(pz, m.z, z) * 0.4);
      // rounded opening: the lips stay closer together near the corners
      const nearCorner = Math.max(...corners.map((cx) => gauss(x - cx, y - m.y, m.half * 0.42, m.half * 0.5)));
      w *= 1 - 0.65 * nearCorner;
      if (w <= 0.001) return null;
      const a = c.jawMax * w;
      const dy0 = y - py; const dz0 = z - pz;
      const ny = dy0 * Math.cos(a) - dz0 * Math.sin(a);
      const nz = dy0 * Math.sin(a) + dz0 * Math.cos(a);
      return [0, ny - dy0, nz - dz0];
    },
    smile(x, y, z) {
      let dx = 0; let dy = 0; let dz = 0;
      for (const cx of corners) {
        const g = gauss(x - cx, y - m.y, m.half * 0.85, m.half * 0.75) * faceFront(z, m.z);
        dy += 0.46 * m.half * g; dx += Math.sign(cx - m.x) * 0.28 * m.half * g; dz -= 0.1 * m.half * g;
        const ck = gauss(x - (m.x + (cx - m.x) * 1.45), y - (m.y + (eyeY - m.y) * 0.42), m.half * 0.8, m.half * 0.7) * faceFront(z, m.z);
        dy += 0.2 * m.half * ck; dz += 0.04 * m.half * ck;
      }
      return dy || dx ? [dx, dy, dz] : null;
    },
    frown(x, y, z) {
      let dx = 0; let dy = 0;
      for (const cx of corners) {
        const g = gauss(x - cx, y - (m.y - m.half * 0.1), m.half * 0.8, m.half * 0.85) * faceFront(z, m.z);
        dy -= 0.34 * m.half * g; dx -= Math.sign(cx - m.x) * 0.08 * m.half * g;
      }
      const chin = gauss(x - m.x, y - (m.y - m.half * 0.55), m.half * 0.7, m.half * 0.4) * faceFront(z, m.z);
      dy += 0.07 * m.half * chin;
      return dy ? [dx, dy, 0] : null;
    },
    pucker(x, y, z) {
      const g = gauss(x - m.x, y - m.y, m.half * 1.15, m.half * 0.55) * faceFront(z, m.z);
      return g > 0.001 ? [-(x - m.x) * 0.38 * g, 0, 0.22 * m.half * g] : null;
    },
    browUp(x, y, z) {
      let g = 0;
      for (const [ex] of c.eyes) g += gauss(x - ex, y - c.brows.y, (c.brows.outer - c.brows.inner) * 0.85, browH * 1.1);
      g *= faceFront(z, c.eyeZ + c.depth * 0.15) * ss(c.eyeBot, c.eyeTop + browH * 0.2, y);
      return g > 0.001 ? [0, 0.32 * browH * g, 0] : null;
    },
    browDown(x, y, z) {
      let dx = 0; let dy = 0;
      for (const [ex] of c.eyes) {
        const side = Math.sign(ex - m.x);
        const ix = m.x + side * (c.brows.inner + (c.brows.outer - c.brows.inner) * 0.3);
        const g = gauss(x - ix, y - c.brows.y, (c.brows.outer - c.brows.inner) * 0.6, browH * 0.9) * faceFront(z, c.eyeZ + c.depth * 0.15) * ss(c.eyeTop - browH * 0.1, c.eyeTop + browH * 0.3, y);
        dy -= 0.3 * browH * g; dx -= side * 0.1 * browH * g;
      }
      return dy ? [dx, dy, 0] : null;
    },
    browSad(x, y, z) {
      let dy = 0;
      for (const [ex] of c.eyes) {
        const side = Math.sign(ex - m.x);
        const ix = m.x + side * (c.brows.inner + (c.brows.outer - c.brows.inner) * 0.15);
        const ox = m.x + side * c.brows.outer;
        const f = faceFront(z, c.eyeZ + c.depth * 0.15) * ss(c.eyeTop - browH * 0.1, c.eyeTop + browH * 0.3, y);
        dy += 0.35 * browH * gauss(x - ix, y - c.brows.y, (c.brows.outer - c.brows.inner) * 0.45, browH * 0.9) * f;
        dy -= 0.12 * browH * gauss(x - ox, y - c.brows.y, (c.brows.outer - c.brows.inner) * 0.45, browH * 0.9) * f;
      }
      return dy ? [0, dy, 0] : null;
    },
    blink(i) {
      const [ex] = c.eyes[i];
      const band = (c.brows.y - c.eyeTop) * 0.65;
      const lowBand = (c.eyeTop - c.eyeBot) * 0.35;
      return (x, y, z) => {
        const wx = 1 - ss(c.eyeHalf * 1.05, c.eyeHalf * 1.45, Math.abs(x - ex));
        if (wx <= 0) return null;
        const wz = ss(c.eyeZ - c.depth * 0.6, c.eyeZ - c.depth * 0.25, z);
        const closeLine = c.eyeBot + (c.eyeTop - c.eyeBot) * 0.18;
        let dy = 0;
        if (y >= closeLine) dy = (closeLine - y) * (1 - ss(c.eyeTop, c.eyeTop + band, y));
        else dy = (closeLine - y) * 0.6 * (1 - ss(c.eyeBot - lowBand, c.eyeBot - lowBand * 2.5, y));
        dy *= wx * wz;
        return Math.abs(dy) > 1e-6 ? [0, dy, 0] : null;
      };
    },
  };
}

// Rest-pose world position of a vertex (skinned meshes go through their bones).
function worldPos(mesh, i, out) {
  out.fromBufferAttribute(mesh.geometry.attributes.position, i);
  if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i, out);
  return out.applyMatrix4(mesh.matrixWorld);
}

// Open the lips: triangles that bridge the upper and lower lip (half moved by the jaw, half not) go into a
// second group whose material fades out as the jaw opens, so the mouth opens onto the dark cavity behind
// instead of stretching skin, and still looks closed at rest.
function cutMouth(mesh, c, jawW) {
  const g = mesh.geometry;
  if (!g.index || Array.isArray(mesh.material)) return null;
  const m = c.mouth;
  const v = new Vector3();
  const idx = g.index.array;
  const keep = []; const seam = [];
  const near = (i) => { worldPos(mesh, i, v); return Math.abs(v.x - m.x) < m.half * 1.02 && Math.abs(v.y - m.y) < m.half * 0.3 && v.z > m.z - c.depth * 0.4; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]; const b = idx[t + 1]; const cc = idx[t + 2];
    const spread = Math.max(jawW[a], jawW[b], jawW[cc]) - Math.min(jawW[a], jawW[b], jawW[cc]);
    (spread > 0.3 && near(a) && near(b) && near(cc) ? seam : keep).push(a, b, cc);
  }
  if (!seam.length) return null;
  if (window.__FACE_DEBUG__) console.log('[face3d] lip seam', mesh.name, seam.length / 3);
  const all = new (idx.constructor)(keep.length + seam.length); all.set(keep); all.set(seam, keep.length);
  g.setIndex(new BufferAttribute(all, 1));
  g.clearGroups(); g.addGroup(0, keep.length, 0); g.addGroup(keep.length, seam.length, 1);
  const seamMat = mesh.material.clone(); seamMat.transparent = true; seamMat.depthWrite = false;
  mesh.material = [mesh.material, seamMat];
  return seamMat;
}

function buildMorphs(mesh, c, F) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const n = pos.count;
  const inv = new Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
  const v = new Vector3(); const d = new Vector3();
  const skinned = mesh.isSkinnedMesh;
  // local->world is not one matrix for skinned meshes: invert the per-vertex Jacobian instead
  const jac = new Matrix3(); const e = [new Vector3(), new Vector3(), new Vector3()]; const b0 = new Vector3();
  const localDelta = (i, r) => {
    d.set(r[0], r[1], r[2]);
    if (!skinned) return d.applyMatrix3(inv);
    const p0 = new Vector3().fromBufferAttribute(pos, i);
    b0.copy(p0); mesh.applyBoneTransform(i, b0); b0.applyMatrix4(mesh.matrixWorld);
    for (let k = 0; k < 3; k++) {
      const p = p0.clone(); p.setComponent(k, p.getComponent(k) + 0.01);
      const q = p; mesh.applyBoneTransform(i, q); q.applyMatrix4(mesh.matrixWorld);
      e[k].copy(q).sub(b0).multiplyScalar(100);
    }
    jac.set(e[0].x, e[1].x, e[2].x, e[0].y, e[1].y, e[2].y, e[0].z, e[1].z, e[2].z).invert();
    return d.applyMatrix3(jac);
  };
  const blinkOK = !(c.blinkExclude && c.blinkExclude.test(`${mesh.name} ${[].concat(mesh.material).map((x) => x.name).join(' ')}`));
  const fns = { jaw: F.jaw, smile: F.smile, frown: F.frown, pucker: F.pucker, browUp: F.browUp, browDown: F.browDown, browSad: F.browSad, blinkL: blinkOK ? F.blink(0) : null, blinkR: blinkOK ? F.blink(1) : null };
  const world = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { worldPos(mesh, i, v); world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z; }
  const targets = []; let any = false;
  for (const name of MORPHS) {
    const arr = new Float32Array(n * 3);
    const fn = fns[name];
    if (fn) {
      for (let i = 0; i < n; i++) {
        const r = fn(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]);
        if (!r) continue;
        localDelta(i, r);
        arr[i * 3] = d.x; arr[i * 3 + 1] = d.y; arr[i * 3 + 2] = d.z;
        any = true;
      }
    }
    targets.push(new Float32BufferAttribute(arr, 3));
  }
  if (!any) return false;
  if (c.cut) {
    const ja = targets[0].array; const jw = new Float32Array(n); let mx = 0;
    for (let i = 0; i < n; i++) { jw[i] = Math.hypot(ja[i * 3], ja[i * 3 + 1], ja[i * 3 + 2]); mx = Math.max(mx, jw[i]); }
    if (mx > 0) { for (let i = 0; i < n; i++) jw[i] /= mx; mesh.userData.seam = cutMouth(mesh, c, jw); }
  }
  g.morphAttributes.position = targets;
  g.morphTargetsRelative = true;
  mesh.updateMorphTargets();
  mesh.morphTargetDictionary = Object.fromEntries(MORPHS.map((k, i) => [k, i]));
  mesh.morphTargetInfluences = new Array(MORPHS.length).fill(0);
  return true;
}

function cavityPlane(c) {
  // a dark curved pocket behind the lips, with a soft band of upper teeth at the top
  const m = c.mouth;
  const g = new Group();
  const pocket = new Mesh(new SphereGeometry(1, 24, 16), new MeshBasicMaterial({ color: 0x240a0c }));
  pocket.scale.set(m.half * 1.15, m.half * 0.85, c.depth * 0.25);
  pocket.position.set(m.x, m.y - m.half * 0.35, m.z - c.depth * 0.56);
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32;
  const x = cv.getContext('2d');
  const tg = x.createLinearGradient(0, 0, 0, 32); tg.addColorStop(0, '#d8d0c3'); tg.addColorStop(0.5, '#a99c8c'); tg.addColorStop(1, 'rgba(60,20,20,0)');
  x.fillStyle = tg; x.beginPath(); x.ellipse(64, 0, 60, 30, 0, 0, Math.PI); x.fill();
  const tex = new CanvasTexture(cv); tex.colorSpace = SRGBColorSpace;
  const teeth = new Mesh(new PlaneGeometry(m.half * 1.1, m.half * 0.26), new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0 }));
  g.userData.teeth = teeth.material;
  teeth.position.set(m.x, m.y - m.half * 0.1, m.z - c.depth * 0.26);
  g.add(pocket, teeth);
  return g;
}

// Lip shapes for letters. Works for Latin and Cyrillic text; other scripts get a syllable rhythm.
function visemesFor(word) {
  const out = [];
  for (const ch of word.toLowerCase()) {
    if (/[aаäáàâ]/.test(ch)) out.push({ jaw: 0.8 });
    else if (/[eеэéèêë]/.test(ch)) out.push({ jaw: 0.45, smile: 0.35 });
    else if (/[iyиыíïìî]/.test(ch)) out.push({ jaw: 0.28, smile: 0.55 });
    else if (/[oоöóòô]/.test(ch)) out.push({ jaw: 0.55, pucker: 0.6 });
    else if (/[uуüúùûюw]/.test(ch)) out.push({ jaw: 0.25, pucker: 0.9 });
    else if (/[яё]/.test(ch)) out.push({ jaw: 0.65, smile: 0.2 });
    else if (/[mbpмбп]/.test(ch)) out.push({ jaw: 0 });
    else if (/[fvфв]/.test(ch)) out.push({ jaw: 0.08 });
    else if (/[\p{L}]/u.test(ch)) out.push(/[a-zа-я]/.test(ch) ? { jaw: 0.22 } : { jaw: out.length % 2 ? 0.25 : 0.6 });
  }
  return out;
}

export class Face3D {
  constructor({ faceId, size = 160, poster }) {
    this.id = faceId;
    this.c = MODELS[faceId];
    this.size = size;
    this.wrap = document.createElement('div');
    this.wrap.className = 'face3d';
    this.wrap.setAttribute('role', 'img');
    if (poster) { const img = document.createElement('img'); img.src = poster; img.alt = ''; img.className = 'face3d-poster'; this.wrap.append(img); this.poster = img; }
    this.st = { emotion: 'neutral', level: 0, talking: false, vis: [], visT: 0, lastWord: 0 };
    this.w = Object.fromEntries(MORPHS.map((k) => [k, 0]));
    this.head = { x: 0, y: 0, z: 0 };
    this.blinkAt = performance.now() + 1200; this.blinkPhase = 0;
    this.look = [0, 0]; this.lookAt = performance.now() + 800;
    this.ready = this._init().catch((e) => { console.warn('[face3d]', e); this.failed = true; });
  }

  get el() { return this.wrap; }

  async _init() {
    const c = this.c;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    r.setPixelRatio(dpr); r.setSize(this.size, this.size, false); r.outputColorSpace = SRGBColorSpace;
    r.domElement.className = 'face3d-canvas';
    this.renderer = r;
    const scene = new Scene();
    scene.add(new HemisphereLight(0xfff6e6, 0x3b3550, 1.9));
    const key = new DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 0.8, 2); scene.add(key);
    const rim = new DirectionalLight(0xffc93c, 1.1); rim.position.set(-1.5, 0.6, -1.2); scene.add(rim);
    this.scene = scene;

    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const url = window.__MODEL_URIS__?.[this.id] || `/models/${this.id}.glb`;
    const gltf = await loader.loadAsync(url);
    if (this.dead) return;
    const root = gltf.scene;
    root.rotation.y = c.rot;
    const pivot = new Group(); // whole-head motion for models without a head bone
    pivot.position.set(c.mouth.x, c.neck, 0);
    root.position.set(-c.mouth.x, -c.neck, 0);
    pivot.add(root); scene.add(pivot);
    this.pivot = pivot; this.root = root;
    scene.updateMatrixWorld(true);

    const find = (re) => { let b = null; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b; };
    for (const [re, axis, ang] of c.arms || []) { const b = find(re); if (b) b.rotation[axis] += ang; }
    scene.updateMatrixWorld(true);
    this.headBone = c.headBone ? find(c.headBone) : null;
    this.headRest = this.headBone?.quaternion.clone();
    this.eyeBones = (c.eyeBones || []).map(find).filter(Boolean);
    this.eyeRest = this.eyeBones.map((b) => b.rotation.clone());
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.update(); });

    const F = fields(c);
    this.meshes = [];
    this.tint = [];
    const meshes = [];
    root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      if (c.hide && c.hide.test(`${o.name} ${o.parent?.name || ''} ${[].concat(o.material).map((m) => m.name).join(' ')}`)) { o.visible = false; continue; }
      o.geometry = o.geometry.clone();
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (c.toon) {
        o.material = mats.map((mt) => new MeshBasicMaterial({ map: mt.map, color: mt.color, transparent: mt.transparent, alphaTest: mt.alphaTest, side: mt.side, depthWrite: mt.depthWrite }));
        if (o.material.length === 1) o.material = o.material[0];
      }
      // only meshes near the face get facial shapes
      let minY = Infinity; let maxY = -Infinity; const tv = new Vector3();
      const cnt = o.geometry.attributes.position.count;
      for (let i = 0; i < cnt; i += Math.max(1, cnt >> 9)) { worldPos(o, i, tv); minY = Math.min(minY, tv.y); maxY = Math.max(maxY, tv.y); }
      const bb = { min: { y: minY }, max: { y: maxY } };
      if (bb.max.y < c.chin - (c.mouth.y - c.chin) * 1.5 || bb.min.y > c.brows.y + (c.brows.y - c.mouth.y)) continue;
      if (buildMorphs(o, c, F)) this.meshes.push(o);
    }
    // things that ride on the head: the mouth cavity and tears (placed at rest, then re-parented)
    const holder = this.headBone || root;
    for (const o of meshes) for (const mt of [].concat(o.material)) if (mt.color) this.tint.push({ mt, base: mt.color.clone() });
    if (c.cavity) { const cav = cavityPlane(c); scene.add(cav); holder.attach(cav); this.teethMat = cav.userData.teeth; }
    const fall = (c.mouth.y - c.eyeBot) * 0.85;
    this.tears = c.eyes.map(([ex], i) => {
      const t = new Mesh(new SphereGeometry(c.eyeHalf * 0.26, 12, 8), new MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0, depthTest: false }));
      const z = c.eyeZ + c.depth * 0.08;
      const a = new Vector3(ex + (ex - c.mouth.x) * 0.05, c.eyeBot - (c.eyeTop - c.eyeBot) * 0.2, z);
      const b = new Vector3(ex + (ex - c.mouth.x) * 0.2, c.eyeBot - fall, z - c.depth * 0.1);
      holder.worldToLocal(a); holder.worldToLocal(b);
      const sc = 1 / new Vector3().setFromMatrixScale(holder.matrixWorld).x;
      t.scale.set(sc, sc * 1.5, sc * 0.7);
      t.userData = { a, b, t: i * 0.45 };
      t.renderOrder = 5;
      holder.add(t);
      return t;
    });

    const f = c.frame;
    const cam = new PerspectiveCamera(20, 1, f.half * 0.05, f.half * 40);
    const dist = f.half / Math.tan(MathUtils.degToRad(10));
    cam.position.set(f.x, f.y + f.half * 0.04, c.mouth.z + dist);
    cam.lookAt(f.x, f.y, c.mouth.z * 0.3);
    this.cam = cam;
    this.wrap.append(r.domElement);
    this.t0 = performance.now();
    this._frame = this._frame.bind(this);
    this.raf = requestAnimationFrame(this._frame);
    r.render(scene, cam);
    if (this.poster) setTimeout(() => this.poster?.remove(), 250);
    this.wrap.classList.add('live');
  }

  // ------------------------------------------------------------------ public API (same as the 2D face)
  setLevel(v) { this.st.level = v; }
  setTalking(on) { this.st.talking = on; if (!on) { this.st.level = 0; this.st.vis = []; } }
  setEmotion(e) { this.st.emotion = EMOTIONS.includes(e) ? e : 'neutral'; this.emoT = performance.now(); }
  // Called for every spoken word: lips follow its letters.
  word(w, msPerChar = 68) {
    const v = visemesFor(w || '');
    if (!v.length) return;
    const now = performance.now();
    const dur = Math.max(140, Math.min(900, v.length * msPerChar));
    this.st.vis = v.map((x, i) => ({ ...x, at: now + (i * dur) / v.length }));
    this.st.vis.push({ jaw: 0.05, at: now + dur });
    this.st.lastWord = now;
  }
  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.renderer) {
      this.scene?.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose?.(); }); });
      this.renderer.dispose(); this.renderer.forceContextLoss();
    }
  }

  // ------------------------------------------------------------------ animation
  _frame(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this._frame);
    if (!this.wrap.isConnected) { if (now - this.t0 > 3000) this.destroy(); return; }
    if (document.hidden) return;
    const t = (now - this.t0) / 1000;
    const rm = reduceMotion();
    const st = this.st;
    const E = EMO[st.emotion] || {};
    const target = { jaw: 0, smile: E.smile || 0, frown: E.frown || 0, pucker: E.pucker || 0, browUp: E.browUp || 0, browDown: E.browDown || 0, browSad: E.browSad || 0, blinkL: E.blink || 0, blinkR: E.blink || 0 };

    // speech: word-driven visemes, or the generic level when no word timing is available
    let speakJaw = 0;
    if (st.talking) {
      const vis = st.vis;
      let cur = null;
      for (const v of vis) if (v.at <= now) cur = v;
      if (cur && now - st.lastWord < 1200) {
        speakJaw = cur.jaw;
        if (cur.smile) target.smile = Math.max(target.smile * 0.6, cur.smile);
        if (cur.pucker) target.pucker = Math.max(target.pucker, cur.pucker);
      } else speakJaw = st.level * 0.75;
    }
    target.jaw = Math.min(1, speakJaw + (E.jaw || 0) + (E.laugh ? (0.18 + Math.max(0, Math.sin(t * 13)) * 0.22) : 0));
    if (target.pucker > 0.3) target.smile *= 0.4;

    // blinks
    if (!rm && now > this.blinkAt) { this.blinkPhase = now; this.blinkAt = now + 2200 + Math.random() * 3400; if (Math.random() < 0.15) this.blinkAt = now + 260; }
    const bp = (now - this.blinkPhase) / 150;
    const blink = bp < 1 ? Math.sin(bp * Math.PI) : 0;
    target.blinkL = Math.max(target.blinkL, blink); target.blinkR = Math.max(target.blinkR, blink);

    // test hook (unused in the app)
    if (this.debug) Object.assign(target, this.debug);
    // smoothing: the jaw is fast, expressions settle more slowly
    for (const k of MORPHS) {
      const speed = k === 'jaw' ? 0.45 : k.startsWith('blink') ? 0.7 : 0.09;
      this.w[k] += (target[k] - this.w[k]) * speed;
    }
    for (const o of this.meshes) {
      if (o.userData.seam) o.userData.seam.opacity = 1 - ss(0.02, 0.14, this.w.jaw);
      if (this.teethMat) this.teethMat.opacity = ss(0.04, 0.22, this.w.jaw) * 0.9;
      const inf = o.morphTargetInfluences;
      MORPHS.forEach((k, i) => { inf[i] = this.w[k]; });
    }

    // head: breath, sway, nods, emotion poses
    const shake = (E.shake || 0) * Math.sin(t * 9) * 0.03 * Math.min(1, (now - (this.emoT || 0)) / 300) * Math.max(0, 1 - (now - (this.emoT || 0)) / 1800);
    const sob = (E.sob || 0) * Math.max(0, Math.sin(t * 7)) * 0.025;
    const talkNod = st.talking ? Math.sin(t * 4.3) * 0.025 * Math.min(1, st.level + this.w.jaw) : 0;
    const laughBob = E.laugh ? Math.abs(Math.sin(t * 6.5)) * 0.04 : 0;
    const tx = rm ? 0 : (E.nod || 0) + Math.sin(t * 0.7) * 0.025 + talkNod + sob - laughBob;
    const ty = rm ? 0 : Math.sin(t * 0.43) * 0.05 + shake + (E.look ? E.look[0] * 0.4 : 0);
    const tz = rm ? 0 : (E.tilt || 0) + Math.sin(t * 0.31 + 1) * 0.022;
    this.head.x += (tx - this.head.x) * 0.08; this.head.y += (ty - this.head.y) * 0.08; this.head.z += (tz - this.head.z) * 0.08;
    if (this.headBone) {
      this.headBone.quaternion.copy(this.headRest);
      this.headBone.rotateX(this.c.rot ? -this.head.x : this.head.x);
      this.headBone.rotateY(this.head.y);
      this.headBone.rotateZ(this.c.rot ? -this.head.z : this.head.z);
    } else {
      this.pivot.rotation.set(this.head.x, this.head.y, this.head.z);
    }
    this.pivot.position.y = this.c.neck + (rm ? 0 : Math.sin(t * 1.6) * this.c.frame.half * 0.004);

    // eyes wander a little (only models with eye bones)
    if (this.eyeBones.length && !rm) {
      if (now > this.lookAt) { this.look = E.look ? [E.look[1], E.look[0]] : [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.2]; this.lookAt = now + 900 + Math.random() * 2200; }
      this.eyeBones.forEach((b, i) => { b.rotation.x = this.eyeRest[i].x - this.look[0]; b.rotation.y = this.eyeRest[i].y + this.look[1]; });
    }

    // flush (angry/crying) and tears
    const flush = E.flush || 0;
    this.fl = (this.fl || 0) + (flush - (this.fl || 0)) * 0.05;
    for (const { mt, base } of this.tint) mt.color.copy(base).lerp(new Color(1, 0.62, 0.6), this.fl * 0.35);
    const crying = E.tears ? 1 : 0;
    this.tearA = (this.tearA || 0) + (crying - (this.tearA || 0)) * 0.04;
    this.tears.forEach((tr) => {
      const u = tr.userData; u.t = (u.t + 0.006) % 1;
      tr.position.lerpVectors(u.a, u.b, u.t * u.t);
      tr.material.opacity = this.tearA * 0.85 * Math.sin(u.t * Math.PI);
      tr.visible = this.tearA > 0.02;
    });

    this.renderer.render(this.scene, this.cam);
  }
}

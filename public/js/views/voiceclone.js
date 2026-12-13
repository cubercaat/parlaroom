// Clone a voice for an AI partner. The voice's owner must read a consent sentence aloud; that recording is
// the sample the voice is made from, so a voice cannot be cloned without its owner taking part.
import { state } from '../app.js';
import { t } from '../i18n.js';
import { get, post } from '../api.js';
import { h, icon, modal, toast, errorText } from '../ui.js';

// browser recording (webm/ogg) -> 16 kHz mono 16-bit WAV, the format the voice service expects
async function toWav(blob) {
  const buf = await blob.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const decoded = await ctx.decodeAudioData(buf);
  ctx.close?.();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const bytes = new Uint8Array(out.buffer);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), seconds: pcm.length / rate };
}

export function openVoiceClone({ onSaved }) {
  if (!state.config.voiceClone) {
    modal((close) => [h('h3', null, t('voice.clone.title')), h('p', { class: 'muted' }, t('voice.clone.off')), h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: close }, t('common.close')))]);
    return;
  }
  modal((close) => {
    const u = state.user;
    let recorder = null; let chunks = []; let blob = null; let started = 0; let tick = 0;
    const nameIn = h('input', { class: 'input', maxlength: 30, placeholder: t('voice.clone.name.ph') });
    const ownerIn = h('input', { class: 'input', maxlength: 40, placeholder: t('voice.clone.owner.ph') });
    const langSel = h('select', { class: 'select' }, ['uz', 'en', 'ru'].map((l) => h('option', { value: l, selected: l === (u.nativeLang || 'uz') }, l.toUpperCase())));
    const sentence = h('blockquote', { class: 'consent-line' }, t('voice.clone.owner.first'));
    const loadSentence = async () => {
      if (!ownerIn.value.trim()) { sentence.textContent = t('voice.clone.owner.first'); return; }
      try { const r = await get(`/voices/consent?owner=${encodeURIComponent(ownerIn.value.trim())}&lang=${langSel.value}`); sentence.textContent = r.text; } catch { /* keep the hint */ }
    };
    ownerIn.onchange = loadSentence; langSel.onchange = loadSentence;
    const timer = h('span', { class: 'rec-time' }, '0:00');
    const player = h('audio', { controls: true, hidden: true });
    const recBtn = h('button', { type: 'button', class: 'mic' }, icon('mic'));
    const consent = h('input', { type: 'checkbox' });
    const save = h('button', { class: 'btn btn-sun', disabled: true }, t('voice.clone.save'));
    const ready = () => { save.disabled = !(blob && consent.checked && nameIn.value.trim() && ownerIn.value.trim()); };
    consent.onchange = ready; nameIn.oninput = ready; ownerIn.oninput = ready;
    recBtn.onclick = async () => {
      if (recorder) { recorder.stop(); return; }
      if (!ownerIn.value.trim()) { ownerIn.focus(); return; }
      await loadSentence();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        chunks = []; recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          clearInterval(tick); recorder = null;
          recBtn.classList.remove('on'); recBtn.replaceChildren(icon('mic'));
          blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });
          player.src = URL.createObjectURL(blob); player.hidden = false; ready();
        };
        recorder.start(); started = Date.now();
        recBtn.classList.add('on'); recBtn.replaceChildren(icon('stop'));
        tick = setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); timer.textContent = `0:${String(s).padStart(2, '0')}`; if (s >= 25) recorder?.stop(); }, 250);
      } catch { toast(t('voice.nomic'), 'error'); }
    };
    save.onclick = async () => {
      save.disabled = true; save.textContent = t('voice.clone.saving');
      try {
        const { b64, seconds } = await toWav(blob);
        if (seconds < 6) { toast(t('voice.clone.short'), 'error'); save.disabled = false; save.textContent = t('voice.clone.save'); return; }
        const { voice } = await post('/voices', { name: nameIn.value.trim(), ownerName: ownerIn.value.trim(), lang: langSel.value, consent: true, audio: b64 });
        toast(t('voice.clone.done', { name: voice.name }));
        close(); onSaved?.(voice);
      } catch (ex) { toast(errorText(ex), 'error'); save.disabled = false; save.textContent = t('voice.clone.save'); }
    };
    return [
      h('h3', null, t('voice.clone.title')),
      h('p', { class: 'muted' }, t('voice.clone.sub')),
      h('div', { class: 'row-2' }, h('label', { class: 'field' }, h('span', null, t('voice.clone.name')), nameIn), h('label', { class: 'field' }, h('span', null, t('voice.clone.owner')), ownerIn)),
      h('label', { class: 'field' }, h('span', null, t('voice.clone.lang')), langSel),
      h('div', { class: 'field' }, h('span', null, t('voice.clone.read')), sentence),
      h('div', { class: 'rec-row' }, recBtn, timer, player),
      h('label', { class: 'consent' }, consent, h('span', null, t('voice.clone.consent'))),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-ghost', onclick: () => { recorder?.stop(); close(); } }, t('common.cancel')), save),
    ];
  });
}

export function voicePicker(data) {
  const box = h('div', { class: 'voice-pick' });
  const draw = async () => {
    let list = [];
    try { list = (await get('/voices')).voices; } catch { /* none */ }
    const opt = (id, label, sub) => {
      const b = h('button', { type: 'button', role: 'radio', class: 'voice-opt', 'aria-checked': String((data.voiceId || null) === id) }, h('b', null, label), sub ? h('small', null, sub) : null);
      b.onclick = () => { data.voiceId = id; box.querySelectorAll('.voice-opt').forEach((x) => x.setAttribute('aria-checked', String(x === b))); };
      return b;
    };
    box.replaceChildren(
      h('div', { class: 'voice-opts', role: 'radiogroup' }, opt(null, t('voice.default'), t('voice.default.sub')), ...list.map((v) => opt(v.id, v.name, t('voice.clone.of', { owner: v.ownerName })))),
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => openVoiceClone({ onSaved: (v) => { data.voiceId = v.id; draw(); } }) }, '+ ', t('voice.clone.add')));
  };
  draw();
  return box;
}

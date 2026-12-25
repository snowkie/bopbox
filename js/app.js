import { COUNT, SCALES, blankSound, createProject, toggleNote, repairProject, copyPattern, clearPattern, patternIsEmpty, addToChain, History } from './model.js';
import { EFFECTS } from './sequencer.js';
import { MAX_SECONDS, prepareSample, peaks } from './dsp.js';
import { starterKit, starterProject, HIT_NAMES } from './kit.js';
import { Engine } from './engine.js';
import { Face } from './face.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const COLOURS = ['#FF6B6B', '#FF9A4D', '#35C98A', '#3FC1E0', '#8CA0FF', '#C49AF7', '#FF8AC6', '#CDB08A'];
const colourOf = i => COLOURS[i % 8];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let project = createProject(), audio = Array(COUNT).fill(null);
const ui = { sound: 8, key: 0, mode: 'play', writing: false, takeSaved: false, copyFrom: null, songEdit: false };
const history = new History(), engine = new Engine(() => project), face = new Face($('face'));
let steps = [], playhead = null, voices = [], wavePeaks = null, rec = null, level = 0;

// ---------- saving and undo
let saveTimer, saveFailed = false;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  store.save(project, audio).then(() => { saveFailed = false; }, () => { if (!saveFailed) toast("Couldn't save. Your phone's storage may be full or private browsing is on."); saveFailed = true; });
}
addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); if (engine.playing) stop(); if (rec?.stop) finishRecording(); if (saveTimer) saveNow(); } });
const remember = () => { history.save(project, audio); $('undoBtn').disabled = false; };
function edit(change) { remember(); change(); saveSoon(); render(); }
function setAudio(i, sample) { audio[i] = sample; engine.setSample(i, sample); if (i === ui.sound) wavePeaks = null; }
function undo() {
  const back = history.undo(); if (!back) return;
  project = back.project;
  back.audio.forEach((a, i) => { if (a !== audio[i]) setAudio(i, a); });
  $('undoBtn').disabled = !history.past.length; ui.takeSaved = false;
  saveSoon(); render();
}
let toastTimer;
function toast(text) { const el = $('toast'); el.textContent = text; if (el.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2800); }

// ---------- building the controls
const soundBtns = Array.from({ length: COUNT }, (_, i) => {
  const b = document.createElement('button'); b.textContent = i + 1; b.style.setProperty('--c', colourOf(i));
  b.onclick = () => { ui.sound = i; wavePeaks = null; ui.key = project.sounds[i].kind === 'melodic' ? 5 : 0; render(); if (audio[i]) sound(i, ui.key); pop(b); };
  $('sounds').append(b); return b;
});
const padBtns = Array.from({ length: COUNT }, (_, i) => {
  const b = document.createElement('button'); b.className = 'pad'; $('pads').append(b);
  b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); b.setPointerCapture?.(e.pointerId); press(i, e.pointerId); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, e => release(e.pointerId));
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (e.detail === 0) { press(i, 'click'); setTimeout(release, 160, 'click'); } }); // keyboard and screen readers
  return b;
});
const pop = (el, size = 1.12) => { if (!calm.matches) el.animate([{ scale: size }, { scale: 0.97, offset: 0.6 }, { scale: 1 }], { duration: 200, easing: 'ease-out' }); };

// ---------- pads
const held = new Map(); // pointer -> pad
function sound(i, key) { engine.wake().catch(() => {}); engine.tap(i, key); }
function press(i, pointer) {
  if (rec) return;
  engine.wake().catch(() => {});
  held.set(pointer, i); padBtns[i].classList.add('down'); navigator.vibrate?.(8);
  if (ui.mode === 'play') playPad(i);
  else if (ui.mode === 'steps') tapStep(i);
  else if (i === 15) clearEffects();
  else { engine.heldFx = i + 1; face.dizzy = true; if (!engine.playing) toast('Press play, then hold an effect'); }
  kick();
}
function release(pointer) {
  const i = held.get(pointer); if (i === undefined) return;
  held.delete(pointer);
  if (![...held.values()].includes(i)) padBtns[i].classList.remove('down');
  const fx = ui.mode === 'fx' ? [...held.values()].filter(x => x < 15).at(-1) : undefined;
  engine.heldFx = fx === undefined ? 0 : fx + 1; face.dizzy = engine.heldFx > 0; kick();
}
function releaseAll() { for (const p of [...held.keys()]) release(p); }
function playPad(i) {
  ui.key = i;
  if (!audio[ui.sound]) { toast('This slot is empty. Hold the record button to fill it.'); render(); return; }
  sound(ui.sound, i);
  if (ui.writing && engine.playing) {
    const spot = engine.place(ui.sound, i);
    if (spot && !project.patterns[spot.pattern].steps[spot.step][ui.sound]?.includes(i)) {
      takeUndo(); toggleNote(project, spot.pattern, spot.step, ui.sound, i); saveSoon();
    }
  }
  render();
}
// One undo per take, not one per note.
function takeUndo() { if (!ui.takeSaved) { remember(); ui.takeSaved = true; } }
function tapStep(i) {
  if (!audio[ui.sound]) { toast('This slot is empty. Hold the record button to fill it.'); return; }
  let added; edit(() => { added = toggleNote(project, project.current, i, ui.sound, ui.key); });
  if (added && !engine.playing) sound(ui.sound, ui.key);
}
function clearEffects() {
  if (project.patterns[project.current].fx.some(Boolean)) { edit(() => project.patterns[project.current].fx.fill(0)); toast('Effects cleared from this pattern'); }
  else toast('No effects are written in this pattern');
}

// ---------- transport
async function start() { try { await engine.wake(); } catch { toast("Sound couldn't start. Tap play again."); return; } steps = []; ui.takeSaved = false; engine.start(); render(); kick(); }
function stop() { engine.stop(); steps = []; playhead = null; ui.writing = false; ui.takeSaved = false; render(); }
const togglePlay = () => (engine.playing ? stop() : start());
engine.onStep = tick => {
  steps.push(tick);
  if (ui.writing && engine.heldFx && project.patterns[tick.pattern].fx[tick.step] !== engine.heldFx) {
    takeUndo(); project.patterns[tick.pattern].fx[tick.step] = engine.heldFx; saveSoon();
  }
};
engine.onVoice = v => { voices.push(v); kick(); };
$('playBtn').onclick = togglePlay;
$('undoBtn').onclick = undo;
$('writeBtn').onclick = () => { if (rec) return; ui.writing = !ui.writing; ui.takeSaved = false; if (ui.writing && !engine.playing) start(); if (ui.writing && ui.mode === 'steps') setMode('play'); render(); };
function setMode(m) { releaseAll(); ui.mode = m; render(); }
for (const b of $('modes').children) b.onclick = () => { setMode(b.dataset.mode); pop(b, 1.06); };

// ---------- recording: hold, or tap once to start and again to stop
async function startRecording() {
  if (rec) return;
  if (engine.playing) stop();
  const mine = rec = { slot: ui.sound, at: performance.now(), stop: null, released: false, seconds: 0, peaks: [] };
  render();
  try {
    const finish = await engine.record((l, s) => { level = Math.min(1, l * 1.6); mine.seconds = s; mine.peaks.push(l); if (s >= MAX_SECONDS) finishRecording(); kick(); });

    if (performance.now() - mine.at > 1200 && mine.released) { finish(); rec = null; toast('Microphone ready. Hold to record.'); render(); return; }
    mine.stop = finish; mine.liveAt = performance.now(); navigator.vibrate?.(20); render(); kick();
  } catch (e) {
    rec = null; level = 0; render();
    toast(e.name === 'NotAllowedError' ? 'Microphone is blocked. Allow it in your browser settings, or use an audio file.' : e.name === 'NotFoundError' ? 'No microphone found. You can use an audio file instead.' : "The microphone couldn't start. You can use an audio file instead.");
  }
}
function finishRecording() {
  const r = rec; if (!r?.stop) return;
  const raw = r.stop(); rec = null; level = 0;
  useClip(raw, r.slot, 'My sound');
}
function useClip(raw, slot, name) {
  const clip = prepareSample(raw.data, raw.rate);
  if (!clip) { toast("Didn't hear anything, so nothing changed."); render(); return; }
  edit(() => { setAudio(slot, clip); project.sounds[slot] = { ...blankSound(slot), name }; });
  ui.mode = 'play'; render(); sound(slot, project.sounds[slot].kind === 'melodic' ? 5 : 0); pop(soundBtns[slot], 1.4);
}
$('recBtn').addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); $('recBtn').setPointerCapture?.(e.pointerId); if (rec?.stop) finishRecording(); else startRecording(); });
const recUp = () => { if (!rec || rec.released) return; rec.released = true; if (rec.stop && performance.now() - rec.at > 450) finishRecording(); };
$('recBtn').addEventListener('pointerup', recUp); $('recBtn').addEventListener('pointercancel', recUp);
$('recBtn').addEventListener('contextmenu', e => e.preventDefault());
$('recBtn').addEventListener('click', e => { if (e.detail === 0) { if (rec) finishRecording(); else startRecording().then(() => { if (rec) rec.released = true; }); } });

// ---------- faders and trim
let dragging = null;
for (const id of ['pitch', 'volume', 'filter']) {
  const el = $(id);
  el.addEventListener('input', () => {
    if (dragging !== id) { remember(); dragging = id; }
    let v = Number(el.value);
    if (id === 'filter' && Math.abs(v) < 0.07) v = 0;
    project.sounds[ui.sound][id] = v; saveSoon(); renderFaders();
  });
  el.addEventListener('change', () => { dragging = null; if (audio[ui.sound] && !engine.playing) sound(ui.sound, ui.key); });
  el.addEventListener('dblclick', () => { edit(() => { project.sounds[ui.sound][id] = id === 'volume' ? 0.8 : 0; }); });
}
function moveTrim(which, value) {
  const s = project.sounds[ui.sound];
  if (which === 'start') s.start = Math.max(0, Math.min(value, s.end - 0.02)); else s.end = Math.min(1, Math.max(value, s.start + 0.02));
  saveSoon(); renderTrim(); kick();
}
for (const [id, which] of [['trimA', 'start'], ['trimB', 'end']]) {
  const el = $(id); let active = false;
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); remember(); active = true; });
  el.addEventListener('pointermove', e => { if (!active) return; const r = $('waveBox').getBoundingClientRect(); moveTrim(which, (e.clientX - r.left) / r.width); });
  const done = () => { if (!active) return; active = false; if (!engine.playing) sound(ui.sound, ui.key); };
  el.addEventListener('pointerup', done); el.addEventListener('pointercancel', done);
  el.addEventListener('keydown', e => { const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) remember(); moveTrim(which, project.sounds[ui.sound][which] + d); } });
}

// ---------- sheets
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', e => { if (e.target === d || e.target.classList.contains('done')) d.close(); });
  d.addEventListener('close', () => { ui.copyFrom = null; ui.songEdit = false; dragging = null; render(); });
}
const openSheet = id => { if (rec) return; releaseAll(); render(); $(id).showModal(); };
$('tempoBtn').onclick = () => openSheet('tempoSheet');
$('patternBtn').onclick = () => { ui.songEdit = project.song; openSheet('patternSheet'); };
$('menuBtn').onclick = () => openSheet('menuSheet');
for (const name of new Set(Object.values(SCALES).map(s => s.group))) {
  const group = Object.assign(document.createElement('optgroup'), { label: name });
  for (const [id, s] of Object.entries(SCALES)) if (s.group === name) group.append(new Option(s.label, id));
  $('scale').append(group);
}
$('scale').onchange = () => edit(() => { project.scale = $('scale').value; });
for (const id of ['bpm', 'swing']) {
  $(id).addEventListener('input', () => { if (dragging !== id) { remember(); dragging = id; } project[id] = Number($(id).value); saveSoon(); renderTop(); });
  $(id).addEventListener('change', () => { dragging = null; });
}
let taps = [];
$('tapBtn').onclick = () => {
  const now = performance.now(); if (now - (taps.at(-1) ?? 0) > 2000) taps = [];
  taps = [...taps, now].slice(-6);
  if (taps.length > 1) { if (taps.length === 2) remember(); project.bpm = Math.max(60, Math.min(240, Math.round(60000 * (taps.length - 1) / (now - taps[0])))); saveSoon(); render(); }
  pop($('bpmBig'));
};
const patBtns = Array.from({ length: COUNT }, (_, i) => {
  const b = document.createElement('button'); b.textContent = i + 1; $('patternGrid').append(b);
  b.onclick = () => {
    if (ui.copyFrom !== null) { const from = ui.copyFrom; ui.copyFrom = null; edit(() => { copyPattern(project, from, i); project.current = i; }); }
    else if (ui.songEdit) edit(() => { if (!addToChain(project, i)) toast('A song can hold 128 patterns'); project.song = true; });
    else { project.current = i; saveSoon(); render(); }
    pop(b);
  };
  return b;
});
$('copyPat').onclick = () => { ui.copyFrom = ui.copyFrom === null ? project.current : null; render(); };
$('clearPat').onclick = () => edit(() => clearPattern(project, project.current));
$('songBtn').onclick = () => { ui.songEdit = !ui.songEdit; project.song = ui.songEdit && project.chain.length > 0; saveSoon(); render(); };
$('chainBack').onclick = () => edit(() => { project.chain.pop(); project.song = project.chain.length > 0; });
$('chainClear').onclick = () => edit(() => { project.chain = []; project.song = false; });

$('importBtn').onclick = () => { engine.wake().catch(() => {}); $('file').click(); };
$('file').onchange = async () => {
  const f = $('file').files[0], slot = ui.sound; $('file').value = ''; if (!f) return;
  $('menuSheet').close();
  try { const raw = await engine.decode(f); useClip(raw, slot, f.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'My sound'); if (raw.data.length / raw.rate > MAX_SECONDS + 1) toast(`Used the first ${MAX_SECONDS} seconds`); }
  catch { toast("That file couldn't be read. Try a WAV, MP3 or M4A."); }
};
$('copySound').onclick = () => {
  const from = ui.sound, low = from < 8 ? 0 : 8, to = [...Array(8).keys()].map(i => i + low).find(i => !audio[i]);
  if (to === undefined) { toast('No empty slots left in this row'); return; }
  edit(() => { setAudio(to, audio[from]); project.sounds[to] = structuredClone(project.sounds[from]); ui.sound = to; wavePeaks = null; });
  $('menuSheet').close(); toast(`Copied to sound ${to + 1}`);
};
$('deleteSound').onclick = () => { const i = ui.sound; edit(() => { setAudio(i, null); project.sounds[i] = blankSound(i); }); $('menuSheet').close(); toast('Sound deleted. Undo brings it back.'); };
$('exportBtn').onclick = async () => {
  const b = $('exportBtn'); b.disabled = true; b.textContent = 'Mixing…';
  try {
    const file = new File([await engine.exportWav()], 'bopbox-beat.wav', { type: 'audio/wav' });
    // Phones open the share sheet; computers download.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(file); }
    } else download(file);
  } catch { toast("Couldn't make the audio file. Try a shorter song."); }
  b.disabled = false; b.textContent = 'Save as audio (WAV)';
};
function download(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
$('resetBtn').onclick = () => { stop(); edit(() => { project = starterProject(); starterKit().forEach((s, i) => setAudio(i, s)); ui.sound = 8; ui.key = 0; wavePeaks = null; }); $('menuSheet').close(); toast('Fresh start. Undo brings your beat back.'); };

// ---------- computer keyboard: 1234 / qwer / asdf / zxcv, space to play
const KEYS = '1234qwerasdfzxcv';
addEventListener('keydown', e => {
  if (e.repeat || document.querySelector('dialog[open]')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); togglePlay(); return; }
  const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0 && e.key.length === 1) press(i, `key${i}`);
});
addEventListener('keyup', e => { const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) release(`key${i}`); });
addEventListener('blur', releaseAll);

// ---------- showing the state
function renderTop() {
  document.body.style.setProperty('--c', colourOf(ui.sound));
  $('playBtn').classList.toggle('playing', engine.playing); $('playBtn').setAttribute('aria-label', engine.playing ? 'Stop' : 'Play');
  $('bpmText').textContent = $('bpmBig').textContent = project.bpm; $('bpm').value = project.bpm; $('swing').value = project.swing; $('scale').value = project.scale;
  $('patternBtn').firstChild.textContent = project.song ? 'Song · ' : 'Pattern '; $('patternText').textContent = project.current + 1;
}
function hint() {
  const s = project.sounds[ui.sound];
  if (rec) return rec.stop ? `Listening… ${Math.max(0, MAX_SECONDS - rec.seconds).toFixed(0)}s left` : 'Getting the microphone ready…';
  if (!audio[ui.sound]) return `Sound ${ui.sound + 1} is empty`;
  if (ui.mode === 'steps') return `Placing ${s.kit ? HIT_NAMES[ui.key].toLowerCase() : `pad ${ui.key + 1}`} from ${s.name}`;
  if (ui.mode === 'fx') return ui.writing ? 'Hold to write an effect' : 'Hold an effect while it plays';
  return ui.writing ? `Writing ${s.name}. Tap along!` : s.name;
}
function render() {
  renderTop();
  const s = project.sounds[ui.sound], has = Boolean(audio[ui.sound]), pat = project.patterns[project.current];
  soundBtns.forEach((b, i) => { b.classList.toggle('none', !audio[i]); b.setAttribute('aria-pressed', i === ui.sound); b.setAttribute('aria-label', `Sound ${i + 1}, ${audio[i] ? project.sounds[i].name : 'empty'}`); });
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === ui.mode);
  padBtns.forEach((b, i) => {
    const keys = pat.steps[i][ui.sound], stepsMode = ui.mode === 'steps', on = stepsMode && keys?.includes(ui.key);
    b.textContent = ui.mode === 'fx' ? (i === 15 ? 'Clear' : EFFECTS[i + 1].name) : !stepsMode && s.kit ? HIT_NAMES[i] : i + 1;
    b.classList.toggle('beat', stepsMode && i % 4 === 0); b.classList.toggle('on', Boolean(on)); b.classList.toggle('other', Boolean(stepsMode && keys && !on));
    b.classList.toggle('key', ui.mode === 'play' && i === ui.key && has); b.classList.toggle('off', ui.mode !== 'fx' && !has);
    if (stepsMode) { b.setAttribute('aria-pressed', Boolean(on)); b.setAttribute('aria-label', `Step ${i + 1}`); } else { b.removeAttribute('aria-pressed'); b.removeAttribute('aria-label'); }
  });
  $('hint').textContent = hint(); $('screen').classList.toggle('empty', !has || Boolean(rec));
  $('recBtn').classList.toggle('live', Boolean(rec?.stop)); $('recText').textContent = rec ? (rec.stop ? (rec.released ? 'Tap to stop' : 'Let go to stop') : 'One moment…') : 'Hold to record';
  $('writeBtn').setAttribute('aria-pressed', ui.writing);
  renderFaders(); renderTrim(); renderPatterns();
  $('menuTitle').textContent = has ? s.name : `Sound ${ui.sound + 1}`; $('copySound').disabled = $('deleteSound').disabled = !has;
  kick();
}
function renderFaders() {
  const s = project.sounds[ui.sound];
  const show = (id, v, centre, text) => { const el = $(id); el.value = s[id]; el.setAttribute('aria-valuetext', text); const box = el.parentElement; box.style.setProperty('--a', `${Math.min(v, centre) * 100}%`); box.style.setProperty('--b', `${Math.max(v, centre) * 100}%`); box.firstElementChild.textContent = text; };
  show('pitch', (s.pitch + 12) / 24, 0.5, s.pitch ? `Pitch ${s.pitch > 0 ? '+' : '−'}${Math.abs(s.pitch)}` : 'Pitch');
  show('volume', s.volume, 0, `Volume ${Math.round(s.volume * 100)}`);
  show('filter', (s.filter + 1) / 2, 0.5, s.filter < 0 ? 'Muffled' : s.filter > 0 ? 'Thin' : 'Filter');
}
function renderTrim() { const s = project.sounds[ui.sound]; for (const [id, v] of [['trimA', s.start], ['trimB', s.end]]) { $(id).style.left = `${v * 100}%`; $(id).setAttribute('aria-valuenow', Math.round(v * 100)); } }
function renderPatterns() {
  patBtns.forEach((b, i) => { b.classList.toggle('full', !patternIsEmpty(project.patterns[i])); b.setAttribute('aria-pressed', i === project.current); });
  $('patternHint').textContent = ui.copyFrom !== null ? `Tap where to paste pattern ${ui.copyFrom + 1}` : ui.songEdit ? 'Tap patterns in the order you want them' : engine.playing ? 'A new pattern starts when this one ends' : 'Pick a pattern';
  $('copyPat').textContent = ui.copyFrom !== null ? 'Cancel' : 'Copy';
  $('songBtn').setAttribute('aria-pressed', ui.songEdit); $('songBox').hidden = !ui.songEdit;
  $('chain').replaceChildren(...project.chain.map(p => Object.assign(document.createElement('li'), { textContent: p + 1 })));
}

// ---------- animation: runs only while something moves
let frame = 0, last = 0;
function kick() { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }
function tick(now) {
  frame = 0; const dt = Math.min(0.05, (now - last) / 1000), t = engine.time; last = now;
  while (steps.length && steps[0].time <= t) { playhead = steps.shift(); if (playhead.step % 4 === 0) face.beat(); }
  voices = voices.filter(v => v.end > t);
  for (const v of voices) if (!v.seen && v.start <= t) {
    v.seen = true; face.hit(v.key, colourOf(v.sound)); pop(soundBtns[v.sound], 1.2);
    if (ui.mode === 'play' && v.sound === ui.sound) pop(padBtns[v.key]);
  }
  padBtns.forEach((b, i) => b.classList.toggle('now', ui.mode === 'steps' && engine.playing && playhead?.pattern === project.current && playhead.step === i));
  if (project.song && playhead && $('patternSheet').open) [...$('chain').children].forEach((li, i) => li.classList.toggle('now', engine.playing && i === engine.seq.chainPos));
  if (rec?.stop) $('hint').textContent = hint();
  $('recBtn').style.setProperty('--level', level);
  face.draw(dt, rec ? '#FF6B6B' : colourOf(ui.sound), level, !audio[ui.sound] && !rec);
  drawWave(t);
  if (engine.playing || rec || voices.length || face.busy) { frame = requestAnimationFrame(tick); }
}
setInterval(() => { if (!document.hidden && !calm.matches) { face.blink = 0.14; kick(); } }, 4200);

function drawWave(t) {
  const el = $('wave'), c = el.getContext('2d'), d = Math.min(3, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
  if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); wavePeaks = null; }
  c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
  const bars = Math.max(1, Math.floor(w / 5)), s = project.sounds[ui.sound], clip = audio[ui.sound];
  const bar = (i, v) => { const y = Math.max(3, v * h); c.beginPath(); c.roundRect(i * 5, (h - y) / 2, 3, y, 1.5); c.fill(); };
  if (rec) { c.fillStyle = '#FF6B6B'; const p = (rec.peaks ?? []).slice(-bars); p.forEach((v, i) => bar(i + bars - p.length, Math.min(1, v * 1.6))); return; }
  if (!clip) { c.fillStyle = '#5b5b66'; for (let i = 0; i < bars; i++) bar(i, 0); return; }
  wavePeaks ??= peaks(clip.data, bars);
  const heads = voices.filter(v => v.sound === ui.sound && v.start <= t).map(v => { const k = (t - v.start) / (v.end - v.start); return { from: v.from, to: v.to, x: v.reverse ? v.to - k * (v.to - v.from) : v.from + k * (v.to - v.from) }; });
  for (let i = 0; i < bars; i++) {
    const x = (i + 0.5) / bars, inside = x >= s.start && x <= s.end, lit = heads.some(v => x >= v.from && x <= v.to);
    c.fillStyle = !inside ? '#4a4a55' : lit ? '#fff' : colourOf(ui.sound); bar(i, wavePeaks[i]);
  }
  c.fillStyle = '#FFD23F'; for (const v of heads) c.fillRect(v.x * w - 1, 0, 2, h);
}
new ResizeObserver(kick).observe($('screen'));

// ---------- start up
$('undoBtn').disabled = true;
try {
  const saved = await store.load();
  if (saved) { project = repairProject(saved.project); audio = saved.audio; } else throw null;
} catch { project = starterProject(); audio = starterKit(); saveSoon(); }
audio.forEach((a, i) => engine.setSample(i, a));
if (!audio[ui.sound]) ui.sound = Math.max(0, audio.findIndex(Boolean));
render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// The project: plain data plus the rules for changing it. No audio, no DOM.
export const COUNT = 16;
export const MAX_CHAIN = 128;
// Steps are semitones above the root. Gamelan tunings fall between piano keys, hence the decimals;
// every gamelan is tuned differently, so those two are typical values rather than a standard.
const FEEL = 'By feel', WORLD = 'Around the world';
export const SCALES = {
  pentatonic: { label: 'Always sounds good', group: FEEL, steps: [0, 3, 5, 7, 10] },
  major: { label: 'Happy', group: FEEL, steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Moody', group: FEEL, steps: [0, 2, 3, 5, 7, 8, 10] },
  chromatic: { label: 'Every note', group: FEEL, steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  arabian: { label: 'Arabian (Hijaz)', group: WORLD, steps: [0, 1, 4, 5, 7, 8, 10] },
  japanese: { label: 'Japanese (Hirajoshi)', group: WORLD, steps: [0, 2, 3, 7, 8] },
  chinese: { label: 'Chinese (Gong)', group: WORLD, steps: [0, 2, 4, 7, 9] },
  javanese: { label: 'Javanese (Slendro)', group: WORLD, steps: [0, 2.4, 4.8, 7.2, 9.6] },
  balinese: { label: 'Balinese (Pelog)', group: WORLD, steps: [0, 1.3, 2.9, 6.8, 8] },
  indian: { label: 'Indian (Todi)', group: WORLD, steps: [0, 1, 3, 6, 7, 8, 11] },
};

const range = f => Array.from({ length: COUNT }, (_, i) => f(i));
const kindOf = i => (i < 8 ? 'melodic' : 'drum');
export const blankSound = i => ({ name: `Sound ${i + 1}`, kind: kindOf(i), pitch: 0, volume: 0.8, filter: 0, start: 0, end: 1, kit: false });
const blankPattern = () => ({ steps: range(() => ({})), fx: range(() => 0) });

export const createProject = () => ({
  version: 1, bpm: 120, swing: 0, scale: 'pentatonic', current: 0, song: false, chain: [],
  sounds: range(blankSound), patterns: range(blankPattern),
});

export function noteSemitones(scale, key) {
  const s = (SCALES[scale] ?? SCALES.pentatonic).steps;
  return 12 * Math.floor(key / s.length) + s[key % s.length] - 12;
}

export function toggleNote(project, pattern, step, sound, key) {
  const notes = project.patterns[pattern].steps[step];
  const keys = notes[sound] ?? [];
  const adding = !keys.includes(key);
  const next = adding ? [...keys, key].sort((a, b) => a - b) : keys.filter(k => k !== key);
  if (next.length) notes[sound] = next; else delete notes[sound];
  return adding;
}

export const copyPattern = (p, from, to) => { p.patterns[to] = structuredClone(p.patterns[from]); };
export const clearPattern = (p, i) => { p.patterns[i] = blankPattern(); };
export const patternIsEmpty = pat => pat.steps.every(s => !Object.keys(s).length);
export function addToChain(p, i) { if (p.chain.length >= MAX_CHAIN) return false; p.chain.push(i); return true; }

const num = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const index = v => Number.isInteger(v) && v >= 0 && v < COUNT;

// Anything read from storage passes through here, so a damaged save can't break the app.
export function repairProject(raw) {
  const p = createProject();
  if (!raw || typeof raw !== 'object') return p;
  p.bpm = num(raw.bpm, 60, 240, p.bpm);
  p.swing = num(raw.swing, 0, 1, p.swing);
  if (Object.hasOwn(SCALES, raw.scale)) p.scale = raw.scale;
  if (index(raw.current)) p.current = raw.current;
  p.chain = Array.isArray(raw.chain) ? raw.chain.filter(index).slice(0, MAX_CHAIN) : [];
  p.song = raw.song === true && p.chain.length > 0;
  p.sounds.forEach((s, i) => {
    const r = Array.isArray(raw.sounds) ? raw.sounds[i] : null;
    if (!r || typeof r !== 'object') return;
    if (typeof r.name === 'string') s.name = r.name.slice(0, 24);
    s.pitch = num(r.pitch, -12, 12, s.pitch);
    s.volume = num(r.volume, 0, 1, s.volume);
    s.filter = num(r.filter, -1, 1, s.filter);
    const a = num(r.start, 0, 1, 0), b = num(r.end, 0, 1, 1);
    if (b - a >= 0.02) { s.start = a; s.end = b; }
    s.kit = r.kit === true;
  });
  p.patterns.forEach((pat, i) => {
    const r = Array.isArray(raw.patterns) ? raw.patterns[i] : null;
    for (let n = 0; n < COUNT; n++) {
      const step = r?.steps?.[n];
      if (step && typeof step === 'object') for (const [sound, keys] of Object.entries(step)) {
        if (!index(Number(sound)) || !Array.isArray(keys)) continue;
        const good = [...new Set(keys.filter(index))].sort((a, b) => a - b);
        if (good.length) pat.steps[n][sound] = good;
      }
      const fx = r?.fx?.[n];
      if (Number.isInteger(fx) && fx >= 0 && fx <= 15) pat.fx[n] = fx;
    }
  });
  return p;
}

export class History {
  constructor(limit = 60) { this.limit = limit; this.past = []; }
  // Audio clips are never edited in place, so keeping references is enough.
  save(project, audio) {
    this.past.push({ project: structuredClone(project), audio: audio.slice() });
    if (this.past.length > this.limit) this.past.shift();
  }
  undo() { return this.past.pop() ?? null; }
}

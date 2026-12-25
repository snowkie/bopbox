// Decides what sounds on each step. Times are in fractions of a step; the engine turns them into seconds.
export const EFFECTS = [
  null,
  { name: 'Loop 8', loop: 8 }, { name: 'Loop 4', loop: 4 }, { name: 'Loop 2', loop: 2 }, { name: 'Loop 1', loop: 1 },
  { name: 'Thick', layers: [1.008, 0.992] }, { name: 'Thick low', layers: [1, 0.5] },
  { name: 'Octave up', layers: [2] }, { name: 'Octave down', layers: [0.5] },
  { name: 'Stutter', cuts: 2 }, { name: 'Roll', cuts: 3 },
  { name: 'Scratch', cuts: 2, scratch: 1.5 }, { name: 'Fast scratch', cuts: 4, scratch: 2.2 },
  { name: 'Triplet', triplet: true }, { name: 'Restart', restart: true }, { name: 'Reverse', reverse: true },
];
export const stepSeconds = bpm => 60 / bpm / 4;

export class Sequencer {
  constructor(project) {
    this.n = 0; this.step = 0; this.chainPos = 0;
    this.pattern = this.pick(project);
    this.fx = 0; this.anchor = null; this.lastNotes = []; this.muted = new Map();
  }
  pick(p) { return p.song && p.chain.length ? p.chain[this.chainPos % p.chain.length] : p.current; }

  next(project, held = 0) {
    const { n, step, pattern } = this;
    const fx = held || project.patterns[pattern].fx[step] || 0;
    if (fx !== this.fx) { this.fx = fx; this.anchor = { n, step, pattern }; }
    const effect = EFFECTS[fx];

    let from = pattern, source = step, delay = step % 2 ? project.swing * 0.5 : 0, silent = false;
    if (effect?.loop) { from = this.anchor.pattern; source = (this.anchor.step + ((n - this.anchor.n) % effect.loop)) % 16; }
    if (effect?.restart) source = (n - this.anchor.n) % 16;
    if (effect?.triplet) { delay = (step % 4) / 3; silent = step % 4 === 3; }

    let base = [];
    if (!silent) for (const [sound, keys] of Object.entries(project.patterns[from].steps[source]))
      for (const key of keys) if (!this.muted.get(n)?.has(`${sound}:${key}`)) base.push({ sound: Number(sound), key });
    if (base.length) this.lastNotes = base;
    else if (effect?.scratch) base = this.lastNotes;
    this.muted.delete(n);

    const notes = base.flatMap(b => shape(b, effect, delay));
    const tick = { n, step, pattern, fx, notes };
    this.advance(project);
    return tick;
  }

  advance(project) {
    this.n++;
    this.step = (this.step + 1) % 16;
    if (this.step === 0) {
      if (project.song && project.chain.length) this.chainPos = (this.chainPos + 1) % project.chain.length;
      this.pattern = this.pick(project);
    }
  }

  // Which step is a live tap closest to? `log` holds steps already handed out, oldest first.
  nearest(log, time, stepDur) {
    const last = log.at(-1);
    if (!last) return null;
    if (time - last.time > stepDur / 2) return { n: this.n, step: this.step, pattern: this.pattern, ahead: true };
    return log.reduce((a, b) => (Math.abs(b.time - time) < Math.abs(a.time - time) ? b : a));
  }
  // The tap was already heard, so skip it when its step comes round this once.
  suppress(n, sound, key) {
    if (!this.muted.has(n)) this.muted.set(n, new Set());
    this.muted.get(n).add(`${sound}:${key}`);
  }
}

function shape(note, effect, delay) {
  const base = { ...note, delay, rate: 1, reverse: false, gain: 1, length: null };
  if (!effect) return [base];
  if (effect.reverse) return [{ ...base, reverse: true }];
  if (effect.layers) return effect.layers.map(rate => ({ ...base, rate, gain: effect.layers.length > 1 ? 0.65 : 1 }));
  if (effect.cuts) return Array.from({ length: effect.cuts }, (_, i) => ({
    ...base, delay: delay + i / effect.cuts, length: 1 / effect.cuts,
    rate: effect.scratch ?? 1, reverse: Boolean(effect.scratch) && i % 2 === 1,
  }));
  return [base];
}

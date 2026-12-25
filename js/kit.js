// Starter sounds, synthesized so the app ships without any samples.
import { createProject, toggleNote } from './model.js';
const RATE = 22050, TAU = Math.PI * 2;
export const HIT_NAMES = ['Kick', 'Thud', 'Snare', 'Clap', 'Hat', 'Open hat', 'Low tom', 'Mid tom', 'High tom', 'Rim', 'Cowbell', 'Shaker', 'Zap', 'Blip', 'Crash', 'Sub'];

function noiseSource(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }
const decay = (t, k) => Math.exp(-t * k);
const sweep = (t, from, to, k) => Math.sin(TAU * (to * t + ((from - to) * (1 - Math.exp(-k * t))) / k));
const square = x => (Math.sin(TAU * x) > 0 ? 1 : -1);

function hits(tune, noisy, bits) {
  const size = Math.round(RATE * 0.3), out = new Float32Array(size * 16), rand = noiseSource(7);
  let prev = 0;
  const bright = () => { const n = rand(), h = (n - prev) * 0.6; prev = n; return h; };
  const voices = [
    t => sweep(t, 190 * tune, 48 * tune, 28) * decay(t, 11),
    t => Math.tanh(2.5 * sweep(t, 130 * tune, 58 * tune, 18)) * decay(t, 16),
    t => 0.5 * Math.sin(TAU * 190 * tune * t) * decay(t, 24) + rand() * noisy * 0.7 * decay(t, 17),
    t => bright() * 1.2 * (t < 0.03 ? decay(t % 0.01, 160) : decay(t - 0.03, 20)),
    t => bright() * decay(t, 60), t => bright() * decay(t, 11),
    t => sweep(t, 150 * tune, 92 * tune, 14) * decay(t, 11), t => sweep(t, 220 * tune, 140 * tune, 14) * decay(t, 12),
    t => sweep(t, 320 * tune, 210 * tune, 14) * decay(t, 14),
    t => (Math.sin(TAU * 1700 * tune * t) + rand() * 0.3) * decay(t, 90),
    t => 0.45 * (square(540 * tune * t) + square(800 * tune * t)) * decay(t, 15),
    t => bright() * Math.min(1, t * 30) * decay(t, 28),
    t => sweep(t, 2400 * tune, 90, 22) * decay(t, 12),
    t => 0.7 * square(880 * tune * t) * (t < 0.07 ? 1 : decay(t - 0.07, 70)),
    t => bright() * 1.1 * decay(t, 7), t => Math.sin(TAU * 49 * tune * t) * decay(t, 5),
  ];
  const levels = 2 ** (bits - 1);
  voices.forEach((voice, v) => {
    for (let i = 0; i < size; i++) {
      const fade = Math.min(1, i / 20, (size - 1 - i) / 250);
      const x = Math.max(-1, Math.min(1, voice(i / RATE) * 0.9 * fade));
      out[v * size + i] = Math.round(x * levels) / levels;
    }
  });
  return { data: out, rate: RATE };
}

function tone(seconds, fn) {
  const data = new Float32Array(Math.round(seconds * RATE));
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] = fn(i / RATE, i) * Math.min(1, i / 40, (data.length - 1 - i) / 800);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < data.length; i++) data[i] *= 0.85 / peak;
  return { data, rate: RATE };
}
function pluck() {
  const rand = noiseSource(3), string = Float32Array.from({ length: Math.round(RATE / 261.6) }, rand);
  return tone(1.4, (_, i) => { const a = i % string.length, b = (a + 1) % string.length, x = string[a]; string[a] = (x + string[b]) * 0.497; return x; });
}
function bass() {
  let low = 0;
  return tone(0.9, t => { const saw = 2 * ((t * 130.8) % 1) - 1; low += (saw - low) * (0.05 + 0.4 * decay(t, 9)); return low * decay(t, 3); });
}
const bell = () => tone(1.6, t => Math.sin(TAU * 523.3 * t + 2.5 * decay(t, 4) * Math.sin(TAU * 1465 * t)) * decay(t, 3.2));
const choir = () => tone(1.3, t => {
  const f = 261.6 * t + 0.012 * Math.sin(TAU * 5 * t) * 4; let x = 0;
  for (const [h, g] of [[1, 1], [2, 0.6], [3, 0.5], [4, 0.12], [5, 0.08]]) x += g * Math.sin(TAU * f * h);
  return x * Math.min(1, t * 14) * decay(t, 1.2);
});

export function starterKit() {
  const k = Array(16).fill(null);
  k[0] = pluck(); k[1] = bass(); k[2] = bell(); k[3] = choir();
  k[8] = hits(1, 1, 12); k[9] = hits(1.45, 0.8, 8); k[10] = hits(0.8, 1.3, 5);
  return k;
}

export function starterProject() {
  const p = createProject();
  for (const [i, name] of [[0, 'Pluck'], [1, 'Bass'], [2, 'Bell'], [3, 'Choir'], [8, 'Boom kit'], [9, 'Tin kit'], [10, 'Dusty kit']]) p.sounds[i].name = name;
  for (const i of [8, 9, 10]) p.sounds[i].kit = true;
  p.bpm = 104; p.swing = 0.25;
  const put = (sound, key, steps, pattern = 0) => steps.forEach(s => toggleNote(p, pattern, s, sound, key));
  for (const pattern of [0, 1]) {
    put(8, 0, [0, 6, 10], pattern); put(8, 2, [4, 12], pattern); put(8, 4, [0, 2, 4, 6, 8, 10, 12], pattern); put(8, 5, [14], pattern);
  }
  put(1, 0, [0, 6]); put(1, 3, [10]); put(0, 5, [2]); put(0, 7, [5]); put(0, 9, [11]);
  put(1, 2, [0, 6], 1); put(1, 1, [10], 1); put(2, 7, [0], 1); put(2, 6, [8], 1);
  return p;
}

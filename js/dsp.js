// Number crunching on raw audio. No Web Audio, so it runs in tests.
export const MAX_SECONDS = 20;
const peakOf = d => { let m = 0; for (const x of d) { const a = Math.abs(x); if (a > m) m = a; } return m; };

// Trim silence, cap the length and raise the level. Returns null when there's nothing to hear.
export function prepareSample(input, rate) {
  const peak = peakOf(input);
  if (!(peak > 0.004)) return null;
  const gate = peak * 0.04;
  let a = 0, b = input.length - 1;
  while (Math.abs(input[a]) < gate) a++;
  while (Math.abs(input[b]) < gate) b--;
  a = Math.max(0, a - Math.round(rate * 0.003));
  b = Math.min(input.length, b + 1 + Math.round(rate * 0.05));
  const data = input.slice(a, Math.min(b, a + MAX_SECONDS * rate));
  const gain = 0.9 / peakOf(data);
  for (let i = 0; i < data.length; i++) data[i] *= gain;
  return { data, rate };
}

// The stretch of the clip (in seconds) that a pad plays.
export function region(sound, key, seconds) {
  const offset = sound.start * seconds, duration = (sound.end - sound.start) * seconds;
  if (sound.kind !== 'drum') return { offset, duration };
  return { offset: offset + (key * duration) / 16, duration: duration / 16 };
}

export function peaks(data, count) {
  const out = new Float32Array(count), size = data.length / count;
  for (let i = 0; i < count; i++) {
    let m = 0;
    for (let j = Math.floor(i * size); j < Math.floor((i + 1) * size); j++) m = Math.max(m, Math.abs(data[j]));
    out[i] = m;
  }
  return out;
}

export function encodeWav(data, rate) {
  const v = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) {
    const x = Math.max(-1, Math.min(1, data[i]));
    v.setInt16(44 + i * 2, Math.round(x < 0 ? x * 32768 : x * 32767), true);
  }
  return v.buffer;
}

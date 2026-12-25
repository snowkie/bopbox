import test from 'node:test'; import assert from 'node:assert/strict';
import { prepareSample, peaks, encodeWav, region } from '../js/dsp.js';
import { starterKit } from '../js/kit.js';
const R = 8000;
test('silence is rejected', () => { assert.equal(prepareSample(new Float32Array(R), R), null); assert.equal(prepareSample(new Float32Array(0), R), null); });
test('silence is trimmed and level raised', () => {
  const d = new Float32Array(R * 3); for (let i = R; i < 2 * R; i++) d[i] = .1 * Math.sin(i / 3);
  const s = prepareSample(d, R); assert.ok(s.data.length < R * 1.2 && s.data.length >= R * .98);
  assert.ok(Math.abs(Math.max(...s.data) - .9) < .02);
});
test('recordings cap at 20 seconds', () => assert.equal(prepareSample(new Float32Array(R * 30).fill(.5), R).data.length, R * 20));
test('drum pads are sixteenths of the trimmed area', () => {
  const s = { kind: 'drum', start: .5, end: 1 }; assert.deepEqual(region(s, 15, 16), { offset: 15.5, duration: .5 });
  assert.deepEqual(region({ ...s, kind: 'melodic' }, 15, 16), { offset: 8, duration: 8 });
});
test('peaks', () => assert.deepEqual([...peaks(new Float32Array([0, -.5, .25, 1]), 2)], [.5, 1]));
test('wav header and clipping', () => {
  const v = new DataView(encodeWav(new Float32Array([0, 2, -2]), 44100)); assert.equal(v.byteLength, 50);
  assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getInt16(46, true), 32767); assert.equal(v.getInt16(48, true), -32768);
});
test('starter kit is audible and clean', () => {
  const k = starterKit(); assert.equal(k.length, 16); assert.ok(k[8] && k[0]);
  for (const s of k.filter(Boolean)) { let m = 0; for (const x of s.data) { assert.ok(Number.isFinite(x)); m = Math.max(m, Math.abs(x)); } assert.ok(m > .3 && m <= 1); }
});

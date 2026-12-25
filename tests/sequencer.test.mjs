import test from 'node:test'; import assert from 'node:assert/strict';
import { createProject, toggleNote } from '../js/model.js';
import { Sequencer, stepSeconds } from '../js/sequencer.js';
const run = (s, p, n, fx = 0) => Array.from({ length: n }, () => s.next(p, fx));
const marked = () => { const p = createProject(); for (let i = 0; i < 16; i++) toggleNote(p, 0, i, 8, i); return p; };
const keys = ts => ts.map(t => t.notes.map(n => n.key)[0]);

test('tempo: a step is a sixteenth', () => assert.equal(stepSeconds(120), .125));
test('plays 16 steps and loops', () => {
  const p = marked(), s = new Sequencer(p); assert.deepEqual(keys(run(s, p, 18)), [...Array(16).keys(), 0, 1]);
});
test('changing pattern waits for the end of the bar', () => {
  const p = marked(), s = new Sequencer(p); run(s, p, 5); p.current = 3;
  assert.equal(run(s, p, 11).at(-1).pattern, 0); assert.equal(s.next(p).pattern, 3);
});
test('song mode follows the chain and loops', () => {
  const p = createProject(); p.chain = [2, 2, 5]; p.song = true; const s = new Sequencer(p);
  assert.deepEqual(run(s, p, 64).filter((_, i) => i % 16 === 0).map(t => t.pattern), [2, 2, 5, 2]);
});
test('swing delays only off steps', () => {
  const p = marked(); p.swing = 1; const s = new Sequencer(p); const [a, b] = run(s, p, 2);
  assert.equal(a.notes[0].delay, 0); assert.equal(b.notes[0].delay, .5);
});
test('loop effect repeats, then playback rejoins the beat', () => {
  const p = marked(), s = new Sequencer(p); run(s, p, 4);
  assert.deepEqual(keys(run(s, p, 5, 3)), [4, 5, 4, 5, 4]); assert.equal(keys(run(s, p, 1))[0], 9);
});
test('loop held across a pattern change keeps looping', () => {
  const p = marked(), s = new Sequencer(p); run(s, p, 14); p.current = 6;
  assert.deepEqual(keys(run(s, p, 6, 3)), [14, 15, 14, 15, 14, 15]); assert.equal(s.next(p).pattern, 6);
});
test('restart effect plays from step one', () => {
  const p = marked(), s = new Sequencer(p); run(s, p, 6); assert.deepEqual(keys(run(s, p, 3, 14)), [0, 1, 2]);
});
test('triplet effect plays three evenly per beat', () => {
  const p = marked(), s = new Sequencer(p); const t = run(s, p, 4, 13);
  assert.deepEqual(t.map(x => x.notes.length), [1, 1, 1, 0]);
  assert.ok(Math.abs(2 + t[2].notes[0].delay - 8 / 3) < 1e-9);
});
test('note effects: octave, reverse, stutter, scratch over gaps', () => {
  const p = createProject(); toggleNote(p, 0, 0, 8, 1);
  assert.equal(new Sequencer(p).next(p, 7).notes[0].rate, 2);
  assert.equal(new Sequencer(p).next(p, 15).notes[0].reverse, true);
  assert.equal(new Sequencer(p).next(p, 10).notes.length, 3);
  const s = new Sequencer(p); s.next(p); assert.ok(s.next(p, 11).notes.length > 0);
});
test('written effects play back; a held one wins', () => {
  const p = marked(); p.patterns[0].fx[0] = 8;
  assert.equal(new Sequencer(p).next(p).notes[0].rate, .5); assert.equal(new Sequencer(p).next(p, 7).notes[0].rate, 2);
});
test('nearest step rounds both ways and suppresses a double hit', () => {
  const p = marked(), s = new Sequencer(p); run(s, p, 3); // steps 0,1,2 handed out; last at t=.25
  const log = [{ n: 0, time: 0, pattern: 0, step: 0 }, { n: 1, time: .125, pattern: 0, step: 1 }, { n: 2, time: .25, pattern: 0, step: 2 }];
  assert.equal(s.nearest(log, .14, .125, p).step, 1);
  const ahead = s.nearest(log, .34, .125, p); assert.equal(ahead.step, 3); assert.equal(ahead.n, 3);
  s.suppress(ahead.n, 8, 3); assert.equal(s.next(p).notes.length, 0);
});

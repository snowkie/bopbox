import test from 'node:test'; import assert from 'node:assert/strict';
import { createProject, toggleNote, repairProject, noteSemitones, copyPattern, clearPattern, addToChain, History } from '../js/model.js';

test('new project has the agreed shape', () => {
  const p = createProject();
  assert.equal(p.sounds.length, 16); assert.equal(p.patterns.length, 16);
  assert.equal(p.sounds[7].kind, 'melodic'); assert.equal(p.sounds[8].kind, 'drum');
  assert.ok(p.patterns.every(x => x.steps.length === 16 && x.fx.length === 16));
});
test('toggleNote adds, stacks and removes', () => {
  const p = createProject();
  assert.equal(toggleNote(p, 0, 3, 8, 2), true); toggleNote(p, 0, 3, 8, 5);
  assert.deepEqual(p.patterns[0].steps[3][8], [2, 5]);
  assert.equal(toggleNote(p, 0, 3, 8, 2), false); toggleNote(p, 0, 3, 8, 5);
  assert.equal(p.patterns[0].steps[3][8], undefined);
});
test('repairProject survives junk and clamps values', () => {
  for (const junk of [null, 5, 'x', {}, { sounds: 3, patterns: [null] }]) assert.equal(repairProject(junk).patterns.length, 16);
  const p = repairProject({ bpm: 9999, swing: -4, current: 77, sounds: [{ start: .9, end: .1, volume: 'loud' }],
    patterns: [{ steps: [{ 8: [2, 99, 'a'], 44: [1] }], fx: [3, 99] }], chain: [1, 50] });
  assert.equal(p.bpm, 240); assert.equal(p.swing, 0); assert.equal(p.current, 0);
  assert.ok(p.sounds[0].end > p.sounds[0].start); assert.equal(p.sounds[0].volume, .8);
  assert.deepEqual(p.patterns[0].steps[0], { 8: [2] }); assert.deepEqual(p.patterns[0].fx.slice(0, 2), [3, 0]);
  assert.deepEqual(p.chain, [1]);
});
test('repairProject keeps a good project unchanged', () => {
  const p = createProject(); toggleNote(p, 2, 1, 0, 4); assert.deepEqual(repairProject(structuredClone(p)), p);
});
test('scales rise from an octave below the recording', () => {
  assert.equal(noteSemitones('chromatic', 12), 0); assert.equal(noteSemitones('major', 7), 0);
  assert.equal(noteSemitones('pentatonic', 0), -12); assert.equal(noteSemitones('pentatonic', 5), 0);
});
test('pattern copy is independent; clear empties; chain caps at 128', () => {
  const p = createProject(); toggleNote(p, 0, 0, 8, 1); copyPattern(p, 0, 4); clearPattern(p, 0);
  assert.deepEqual(p.patterns[0].steps[0], {}); assert.deepEqual(p.patterns[4].steps[0], { 8: [1] });
  for (let i = 0; i < 140; i++) addToChain(p, 1); assert.equal(p.chain.length, 128);
});
test('history restores project and audio', () => {
  const h = new History(2); const p = createProject(); const audio = ['a'];
  h.save(p, audio); p.bpm = 99; const back = h.undo();
  assert.equal(back.project.bpm, 120); assert.deepEqual(back.audio, ['a']); assert.equal(h.undo(), null);
});

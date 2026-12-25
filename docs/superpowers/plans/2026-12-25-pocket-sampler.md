# Bopbox Implementation Plan

> Executed natively in one session (superpowers:executing-plans style), test-first for logic.

**Goal:** An installable, phone-first web sampler with 16 pads, a sequencer and hold-to-play effects.

**Architecture:** Pure modules (`model`, `sequencer`, `dsp`, `kit`) hold all rules and are unit-tested in Node.
`engine` turns sequencer events into Web Audio, live or offline. `app` owns the UI; `store` persists to IndexedDB.

**Tech Stack:** Plain JS modules, Web Audio, IndexedDB, service worker. No dependencies.

**Spec:** ../specs/2026-12-25-pocket-sampler-design.md

## Global Constraints
- 16 sounds (0-7 melodic, 8-15 drum), 16 patterns x 16 steps, chain up to 128, tempo 60-240, 20 s per recording.
- 15 effects; pad 16 clears written effects. Honour prefers-reduced-motion. No hidden combos.

## Review Focus
1. Microphone refused: clear message, app stays usable (browser check).
2. Silent recording: existing sound is kept (`prepareSample` returns null).
3. Damaged or old save: repaired, never a blank screen (`repairProject`).
4. Live note rounded forward must not sound twice (`Sequencer.suppress`).
5. Effect held across a pattern change stays in time (`Sequencer` test).

## Tasks
- [x] 1. `js/model.js`, `js/sequencer.js`, `js/dsp.js`, `js/kit.js` with `tests/*.test.mjs`. Run `node --test`.
- [x] 2. `js/engine.js`, `js/recorder-worklet.js`: live playback, mic capture, offline render.
- [x] 3. `index.html`, `style.css`, `js/app.js`, `js/face.js`: single-screen UI with feedback.
- [x] 4. `js/store.js`, `sw.js`, `manifest.webmanifest`, `icons/`: autosave, offline, install.
- [x] 5. Browser checks at 375x667 and 390x844.

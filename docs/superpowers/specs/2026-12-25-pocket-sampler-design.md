# Pocket sampler: design

Status: approved in conversation, 2026-12-25. Working name "Bopbox" (builder's call).

## Intent
A personal, phone-first sampler and beat maker with the immediacy of the PO-33 K.O!
(record a sound, chop it, make a beat in minutes) and none of its hidden button combos.

## What the user decided
- Personal use; an installable web app.
- UI is simple but playful, with visual feedback.

## Goals
- One portrait screen, three pad modes: Play, Steps, FX. 16 large pads.
- 8 melodic slots (sample across a scale) and 8 drum slots (sample in 16 slices).
- Record by mic (hold) or import a file. A synthesized starter kit makes sound on first launch.
- 16 patterns of 16 steps, chaining, tempo 60-240, swing, quantized live recording.
- Per-sound pitch, volume, filter and trim.
- 15 hold-to-play effects, recordable into steps.
- Undo, autosave, WAV export, works offline.
- Every action answers visually: pads pop in their sound's colour, waveform shows a playhead,
  a character reacts to the beat, recording shows live level. Honour prefers-reduced-motion.

## Non-goals (version one)
Accounts, cloud sync, clock/alarm, hardware sync, app stores.

## Anti-goals
Hidden button combinations; Teenage Engineering's name, artwork or layout; laggy pads.

## Constraints
- Microphone and offline install need HTTPS (or localhost).
- iOS Safari: audio starts only after a tap; no vibration API.

## Approaches
1. **Installable web app (picked by user)**: one codebase, no store; slightly looser audio latency.
2. Native-packaged app: tighter timing, but needs store or developer tooling. Unneeded for personal use.

## Builder's calls
- Plain JavaScript modules, Web Audio, IndexedDB; no dependencies and no build step.
- Sequencer logic is pure and unit-tested; audio is scheduled ahead on the audio clock.
- Up to 20 seconds per recording.

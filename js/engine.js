// Turns sequencer steps and pad taps into sound.
import { Sequencer, stepSeconds } from './sequencer.js';
import { noteSemitones } from './model.js';
import { region, encodeWav } from './dsp.js';

const LOOKAHEAD = 0.1, MAX_VOICES = 24;

function toBuffers(sample) {
  if (!sample) return null;
  const make = data => {
    const b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: sample.rate });
    b.copyToChannel(data, 0); return b;
  };
  return { forward: make(sample.data), backward: make(sample.data.slice().reverse()) };
}

// Works on a live or an offline context, so exports match what you hear.
function voice(ctx, out, clip, project, note, when, stepDur) {
  const sound = project.sounds[note.sound], total = clip.forward.duration;
  const part = region(sound, note.key, total);
  const semis = sound.pitch + (sound.kind === 'melodic' ? noteSemitones(project.scale, note.key) : 0);
  const rate = 2 ** (semis / 12) * note.rate;
  const duration = note.length ? Math.min(part.duration, note.length * stepDur * rate) : part.duration;
  const offset = note.reverse ? Math.max(0, total - part.offset - part.duration) : part.offset;
  const source = new AudioBufferSourceNode(ctx, { buffer: note.reverse ? clip.backward : clip.forward, playbackRate: rate });
  const gain = new GainNode(ctx, { gain: 0 });
  const level = sound.volume ** 1.5 * note.gain, end = when + duration / rate;
  const fade = Math.min(0.004, (end - when) / 3);
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(level, when + fade);
  gain.gain.setValueAtTime(level, end - fade);
  gain.gain.linearRampToValueAtTime(0, end);
  let tail = source;
  if (Math.abs(sound.filter) > 0.02) {
    const amount = Math.abs(sound.filter), low = sound.filter < 0;
    tail = tail.connect(new BiquadFilterNode(ctx, {
      type: low ? 'lowpass' : 'highpass', Q: 3 * amount,
      frequency: low ? 18000 * (120 / 18000) ** amount : 30 * (7000 / 30) ** amount,
    }));
  }
  tail.connect(gain).connect(out);
  source.start(when, offset, duration);
  return { source, gain, start: when, end, sound: note.sound, key: note.key, reverse: note.reverse,
    from: part.offset / total, to: (part.offset + duration) / total };
}

const limiter = ctx => new DynamicsCompressorNode(ctx, { threshold: -8, knee: 6, ratio: 12, attack: 0.002, release: 0.12 });

export class Engine {
  constructor(getProject) {
    this.getProject = getProject;
    this.clips = Array(16).fill(null); this.voices = []; this.log = [];
    this.heldFx = 0; this.playing = false; this.ctx = null;
    this.onStep = () => {}; this.onVoice = () => {};
  }

  // Phones only allow sound after a tap, so every tap calls this.
  wake() {
    if (!this.ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = new GainNode(this.ctx, { gain: 0.9 });
      this.out.connect(limiter(this.ctx)).connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') return this.ctx.resume();
    return Promise.resolve();
  }
  get time() { return this.ctx?.currentTime ?? 0; }
  setSample(i, sample) { this.clips[i] = toBuffers(sample); }

  play(note, when) {
    const clip = this.clips[note.sound];
    if (!clip || !this.ctx) return;
    this.voices = this.voices.filter(v => v.end > this.time);
    if (this.voices.length >= MAX_VOICES) {
      const old = this.voices.shift();
      old.gain.gain.cancelScheduledValues(this.time);
      old.gain.gain.setTargetAtTime(0, this.time, 0.005);
      old.source.stop(this.time + 0.03);
    }
    const project = this.getProject();
    const v = voice(this.ctx, this.out, clip, project, note, Math.max(when, this.time), stepSeconds(project.bpm));
    this.voices.push(v); this.onVoice(v);
  }
  tap(sound, key) { this.play({ sound, key, rate: 1, reverse: false, gain: 1, length: null }, this.time); }

  start() {
    this.stop();
    this.seq = new Sequencer(this.getProject());
    this.nextTime = this.time + 0.06; this.log = []; this.playing = true;
    this.timer = setInterval(() => this.pump(), 25);
    this.pump();
  }
  stop() {
    clearInterval(this.timer); this.playing = false; this.log = [];
    for (const v of this.voices) { v.gain.gain.cancelScheduledValues(this.time); v.gain.gain.setTargetAtTime(0, this.time, 0.01); v.source.stop(this.time + 0.06); }
    this.voices = [];
  }
  pump() {
    if (this.nextTime < this.time - 0.2) this.nextTime = this.time + 0.02; // the phone paused us; don't machine-gun missed steps
    while (this.playing && this.nextTime < this.time + LOOKAHEAD) {
      const project = this.getProject(), dur = stepSeconds(project.bpm);
      const tick = this.seq.next(project, this.heldFx);
      tick.time = this.nextTime;
      for (const note of tick.notes) this.play(note, tick.time + note.delay * dur);
      this.log.push(tick); if (this.log.length > 12) this.log.shift();
      this.onStep(tick);
      this.nextTime += dur;
    }
  }
  // Where a live tap belongs in the beat.
  place(sound, key) {
    const project = this.getProject();
    const spot = this.playing && this.seq.nearest(this.log, this.time, stepSeconds(project.bpm), project);
    if (spot?.ahead) this.seq.suppress(spot.n, sound, key);
    return spot || null;
  }

  async exportWav() {
    const project = structuredClone(this.getProject()), dur = stepSeconds(project.bpm), rate = 44100;
    const bars = project.song && project.chain.length ? project.chain.length : 4;
    const ctx = new OfflineAudioContext(1, Math.ceil((bars * 16 * dur + 1.5) * rate), rate);
    const out = new GainNode(ctx, { gain: 0.9 }); out.connect(limiter(ctx)).connect(ctx.destination);
    const seq = new Sequencer(project);
    for (let i = 0; i < bars * 16; i++) for (const n of seq.next(project).notes)
      if (this.clips[n.sound]) voice(ctx, out, this.clips[n.sound], project, n, (i + n.delay) * dur, dur);
    return encodeWav((await ctx.startRendering()).getChannelData(0), rate);
  }

  async record(onLevel) {
    const session = navigator.audioSession;
    if (session) session.type = 'play-and-record';
    let stream;
    try {
      await this.wake();
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No microphone here', 'NotSupportedError');
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!this.workletReady) { await this.ctx.audioWorklet.addModule('js/recorder-worklet.js'); this.workletReady = true; }
    } catch (e) { stream?.getTracks().forEach(t => t.stop()); if (session) session.type = 'playback'; throw e; }
    const mic = this.ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(this.ctx, 'recorder');
    const mute = new GainNode(this.ctx, { gain: 0 }), chunks = [];
    let size = 0;
    node.port.onmessage = ({ data }) => { chunks.push(data); size += data.length; let m = 0; for (const x of data) m = Math.max(m, Math.abs(x)); onLevel(m, size / this.ctx.sampleRate); };
    mic.connect(node).connect(mute).connect(this.ctx.destination);
    return () => {
      node.port.onmessage = null; mic.disconnect(); node.disconnect(); stream.getTracks().forEach(t => t.stop());
      if (session) session.type = 'playback';
      const data = new Float32Array(size); let at = 0;
      for (const c of chunks) { data.set(c, at); at += c.length; }
      return { data, rate: this.ctx.sampleRate };
    };
  }
  async decode(file) {
    await this.wake();
    const b = await this.ctx.decodeAudioData(await file.arrayBuffer()), data = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) data[i] += d[i] / b.numberOfChannels; }
    return { data, rate: b.sampleRate };
  }
}

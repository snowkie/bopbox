registerProcessor('recorder', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.at = 0; }
  process([input]) {
    const d = input[0];
    if (d) for (let i = 0; i < d.length; i++) {
      this.buf[this.at++] = d[i];
      if (this.at === 1024) { this.port.postMessage(this.buf.slice()); this.at = 0; }
    }
    return true;
  }
});

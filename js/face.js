// The little creature on the screen: bops to the beat, sings when you record, blinks when idle.
const INK = '#1B1B1F';
export class Face {
  constructor(canvas) { this.canvas = canvas; this.c = canvas.getContext('2d'); this.squash = 0; this.mouth = 0; this.look = 0; this.bits = []; this.blink = 0; this.dizzy = false;
    this.still = matchMedia('(prefers-reduced-motion: reduce)'); }
  hit(key, colour, strength = 1) {
    this.mouth = 1; this.look = ((key % 4) - 1.5) / 1.5;
    if (this.still.matches) return;
    this.squash = Math.min(1, this.squash + 0.6 * strength);
    for (let i = 0; i < 3 && this.bits.length < 40; i++) this.bits.push({ x: 0, y: -0.2, vx: (Math.random() - 0.5) * 3, vy: -1.6 - Math.random() * 1.4, life: 1, colour, shape: key % 3 });
  }
  beat() { if (!this.still.matches) this.squash = Math.max(this.squash, 0.45); }
  get busy() { return this.squash > 0.01 || this.mouth > 0.01 || this.bits.length > 0 || this.blink > 0; }
  draw(dt, colour, level, asleep) {
    const { canvas, c } = this, d = Math.min(3, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    this.squash *= Math.exp(-dt * 11); this.mouth *= Math.exp(-dt * 8); this.blink = Math.max(0, this.blink - dt);
    const r = Math.min(w, h) * 0.34, sx = 1 + this.squash * 0.28, sy = 1 - this.squash * 0.3 + level * 0.15;
    const mouth = Math.max(level, this.mouth * 0.7);
    c.save(); c.translate(w / 2 + 3, h / 2 + r); c.scale(sx, sy);
    c.fillStyle = colour; c.beginPath();
    c.moveTo(-r, 0); c.bezierCurveTo(-r * 1.25, -r * 1.2, -r * 0.8, -r * 2, 0, -r * 2); c.bezierCurveTo(r * 0.8, -r * 2, r * 1.25, -r * 1.2, r, 0);
    c.quadraticCurveTo(0, r * 0.22, -r, 0); c.fill();
    const shut = asleep || this.blink > 0;
    for (const side of [-1, 1]) {
      const x = side * r * 0.36 + this.look * r * 0.1, y = -r * 1.25;
      c.fillStyle = c.strokeStyle = INK; c.lineWidth = r * 0.09; c.lineCap = 'round';
      c.beginPath();
      if (shut) { c.arc(x, y, r * 0.13, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }
      else if (this.dizzy) { const k = r * 0.12; c.moveTo(x - k, y - k); c.lineTo(x + k, y + k); c.moveTo(x + k, y - k); c.lineTo(x - k, y + k); c.stroke(); }
      else { c.ellipse(x, y, r * 0.13, r * 0.2, 0, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x + r * 0.04, y - r * 0.08, r * 0.05, 0, 7); c.fill(); }
    }
    c.fillStyle = c.strokeStyle = INK; c.beginPath();
    if (mouth > 0.08) { c.ellipse(this.look * r * 0.06, -r * 0.72, r * (0.14 + mouth * 0.12), r * (0.05 + mouth * 0.28), 0, 0, 7); c.fill(); }
    else { c.arc(0, -r * 0.86, r * 0.18, 0.2 * Math.PI, 0.8 * Math.PI); c.stroke(); }
    c.restore();
    for (const b of this.bits) {
      b.vy += dt * 6; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt * 1.5;
      const x = w / 2 + b.x * r, y = h / 2 + b.y * r, s = r * 0.13 * Math.max(0, b.life);
      c.fillStyle = b.colour; c.beginPath();
      if (b.shape === 0) c.arc(x, y, s, 0, 7); else if (b.shape === 1) c.rect(x - s, y - s, s * 2, s * 2); else { c.moveTo(x, y - s * 1.2); c.lineTo(x + s, y + s); c.lineTo(x - s, y + s); }
      c.fill();
    }
    this.bits = this.bits.filter(b => b.life > 0);
  }
}

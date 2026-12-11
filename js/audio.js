// audio.js: everything synthesised with Web Audio, started on the first click
export class Audio {
  constructor() { this.ctx = null; this.vol = 0.7; this.lastHit = 0; this.lastGlass = 0; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (freq, q, type = 'bandpass') => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(this.master); s.start();
      return { f, g };
    };
    this.wind = loop(500, 0.6);
    this.rumbleN = loop(90, 0.7, 'lowpass');
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 110;
    const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 900;
    this.beamG = c.createGain(); this.beamG.gain.value = 0;
    o.connect(lf); lf.connect(this.beamG); this.beamG.connect(this.master); o.start();
    this.beamO = o;
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  frame(speed, rumble, beam) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const w = Math.min(1, speed / 140);
    this.wind.g.gain.setTargetAtTime(0.04 + w * 0.5, t, 0.1);
    this.wind.f.frequency.setTargetAtTime(300 + w * 1600, t, 0.1);
    this.rumbleN.g.gain.setTargetAtTime(Math.min(1.4, rumble * 0.025), t, 0.15);
    this.beamG.gain.setTargetAtTime(beam ? 0.12 : 0, t, 0.05);
    if (beam) this.beamO.frequency.setTargetAtTime(100 + Math.random() * 40, t, 0.02);
  }
  burst(dur, freq, gain, type = 'lowpass', q = 0.8) {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.6 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  thump(f0, f1, dur, gain) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  hit(n) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastHit < 45) return;
    this.lastHit = now;
    const k = Math.min(1, 0.35 + n * 0.12);
    this.burst(0.35, 700 + Math.random() * 900, 0.7 * k);
    this.thump(90, 40, 0.25, 0.6 * k);
  }
  glass() {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastGlass < 70) return;
    this.lastGlass = now;
    this.burst(0.25, 5000, 0.25, 'highpass');
    const c = this.ctx, t = c.currentTime;
    for (let k = 0; k < 3; k++) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 2500 + Math.random() * 4000;
      const g = c.createGain(); const t0 = t + k * 0.03 + Math.random() * 0.05;
      g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t0 + 0.25);
    }
  }
  boom(size = 1) {
    if (!this.ctx) return;
    this.thump(120 * size, 28, 1.2 * size, 1.0);
    this.burst(1.4 * size, 400, 0.9);
  }
  collapse() { if (!this.ctx) return; this.burst(3, 160, 1.0); this.thump(60, 25, 2.5, 0.8); }
  sonic() { if (!this.ctx) return; this.thump(200, 40, 0.5, 0.8); this.burst(0.4, 2000, 0.5, 'bandpass'); }
  bell() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    for (const [f, d] of [[1180, 0], [1480, 0.18]]) {
      const o = c.createOscillator(); o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(0.18, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + 0.7);
    }
  }
  whoosh() { if (!this.ctx) return; this.burst(0.5, 900, 0.5, 'bandpass', 1.5); }
}

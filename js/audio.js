// audio.js: everything synthesised with Web Audio, started on the first click
// Tunable sound parameters: [value, min, max, step]. The sound lab (js/soundlab.js, the ` key) edits these live
// and keeps them in localStorage; pasting them back here makes them the defaults.
export const SND = {
  wind: { legacy: [0, 0, 1, 1], gain0: [0.03, 0, 0.3, 0.005], gain: [0.5, 0, 1.5, 0.01], curve: [1.4, 0.5, 3, 0.1], f0: [110, 40, 600, 5], f1: [650, 100, 3000, 10], q: [0.6, 0.1, 4, 0.05], rush: [0.12, 0, 1, 0.01], rushF: [900, 200, 4000, 10], gustRate: [0.5, 0, 3, 0.05], gustDepth: [0.35, 0, 1, 0.01] },
  beat: { legacy: [0, 0, 1, 1], gain: [0.9, 0, 2, 0.01], thumpF0: [52, 20, 200, 1], thumpF1: [24, 10, 100, 1], thumpDur: [0.9, 0.1, 3, 0.05], bodyF: [220, 40, 1500, 5], bodyQ: [0.4, 0.1, 4, 0.05], bodyDur: [1.4, 0.1, 4, 0.05], body: [0.8, 0, 2, 0.01], crackle: [0.18, 0, 1, 0.01], crackleF: [1200, 200, 6000, 20], crackleDur: [0.6, 0.05, 2, 0.05], vary: [0.3, 0, 1, 0.01], attack: [0.03, 0, 0.3, 0.005], delay: [1, 0, 1, 0.05], far: [1, 0, 2, 0.05] },
  rumble: { gain: [0.025, 0, 0.1, 0.001], max: [1.4, 0, 3, 0.05], f: [90, 30, 300, 5] },
};
export const SND_DEF = JSON.parse(JSON.stringify(SND));
try { const o = JSON.parse(localStorage.getItem('cc-snd') || 'null'); if (o) for (const g in o) for (const k in o[g]) if (SND[g]?.[k]) SND[g][k][0] = o[g][k]; } catch {}
const P = (g, k) => SND[g][k][0];
export class Audio {
  constructor() { this.ctx = null; this.vol = 0.7; this.lastHit = 0; this.lastGlass = 0; this.gust = 0; this.gustV = 0; }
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
    // flowing wind: brown noise (deep, no hiss) through a low-pass, plus a little band-passed air rush
    const bb = c.createBuffer(1, len, c.sampleRate), bd = bb.getChannelData(0); let lv = 0;
    for (let i = 0; i < len; i++) { lv = (lv + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = lv * 3.5; }
    this.brown = bb;
    const bl = (type) => { const s = c.createBufferSource(); s.buffer = bb; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2;
      const f = c.createBiquadFilter(); f.type = type; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(Math.random()); return { f, g }; };
    this.flow = bl('lowpass'); this.rush = loop(900, 0.8);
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
    if (this.speedOv >= 0) speed = this.speedOv; if (this.rumbleOv >= 0) rumble = this.rumbleOv; // (sound lab test overrides)
    const t = this.ctx.currentTime;
    const w = Math.min(1, speed / 140);
    if (P('wind', 'legacy')) {
      this.wind.g.gain.setTargetAtTime(0.04 + w * 0.5, t, 0.1);
      this.wind.f.frequency.setTargetAtTime(300 + w * 1600, t, 0.1);
      this.flow.g.gain.setTargetAtTime(0, t, 0.1); this.rush.g.gain.setTargetAtTime(0, t, 0.1);
    } else {
      // gusts: a smoothed random walk, so the flow swells and eases instead of holding one note
      const dt = Math.min(0.1, t - (this.lastT || t)); this.lastT = t;
      this.gustV += ((Math.random() * 2 - 1) * 4 - this.gustV * 1.5 - this.gust * 2) * dt * P('wind', 'gustRate');
      this.gust = Math.max(-1, Math.min(1, this.gust + this.gustV * dt * 3 * P('wind', 'gustRate')));
      const wc = Math.pow(w, P('wind', 'curve')), gu = 1 + this.gust * P('wind', 'gustDepth');
      const g = (P('wind', 'gain0') + wc * P('wind', 'gain')) * gu;
      this.wind.g.gain.setTargetAtTime(0, t, 0.1);
      this.flow.g.gain.setTargetAtTime(g, t, 0.12);
      this.flow.f.frequency.setTargetAtTime(P('wind', 'f0') + (P('wind', 'f1') - P('wind', 'f0')) * wc * (1 + this.gust * 0.3), t, 0.15);
      this.flow.f.Q.value = P('wind', 'q');
      this.rush.g.gain.setTargetAtTime(g * P('wind', 'rush') * wc, t, 0.12);
      this.rush.f.frequency.setTargetAtTime(P('wind', 'rushF') * (0.7 + 0.6 * wc), t, 0.15);
    }
    this.rumbleN.f.frequency.value = P('rumble', 'f');
    this.rumbleN.g.gain.setTargetAtTime(Math.min(P('rumble', 'max'), rumble * P('rumble', 'gain')), t, 0.15);
    this.beamG.gain.setTargetAtTime(beam ? 0.12 : 0, t, 0.05);
    if (beam) this.beamO.frequency.setTargetAtTime(100 + Math.random() * 40, t, 0.02);
  }
  burst(dur, freq, gain, type = 'lowpass', q = 0.8, t = this.ctx.currentTime, atk = 0, buf = this.noise) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = 0.6 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    if (atk > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + atk); } else g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + atk + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + atk + dur + 0.05);
  }
  thump(f0, f1, dur, gain, t = this.ctx.currentTime, atk = 0) {
    const c = this.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + atk + dur);
    const g = c.createGain();
    if (atk > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + atk); } else g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + atk + dur);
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
  // one floor of a pancake giving way, heard from dist metres: a deep, soft-edged crunch of concrete rather than
  // a bang. Far away it arrives late (sound travels 343 m/s), duller and quieter.
  floorBeat(dist = 100) {
    if (!this.ctx) return;
    if (P('beat', 'legacy')) { this.hit(3); return; }
    const t = this.ctx.currentTime + P('beat', 'delay') * dist / 343, v = P('beat', 'vary'), r = () => 1 + (Math.random() * 2 - 1) * v;
    const far = 1 / (1 + P('beat', 'far') * dist / 400), dull = 0.35 + 0.65 * far, G = P('beat', 'gain') * (0.4 + 0.6 * far) * r();
    const atk = P('beat', 'attack') * r();
    this.thump(P('beat', 'thumpF0') * r(), P('beat', 'thumpF1'), P('beat', 'thumpDur') * r(), 0.7 * G, t, atk);
    this.burst(P('beat', 'bodyDur') * r(), P('beat', 'bodyF') * dull * r(), P('beat', 'body') * G, 'lowpass', P('beat', 'bodyQ'), t, atk * 2, this.brown);
    if (P('beat', 'crackle') > 0) this.burst(P('beat', 'crackleDur') * r(), P('beat', 'crackleF') * dull * r(), P('beat', 'crackle') * G, 'bandpass', 0.7, t + 0.02 + Math.random() * 0.05, atk * 3);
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

// audio.js: everything synthesised with Web Audio, started on the first click
// Tunable sound parameters: [value, min, max, step]. The sound lab (js/soundlab.js, the ` key) edits these live
// and keeps them in localStorage; pasting them back here makes them the defaults.
export const SND = {
  wind: { legacy: [0, 0, 1, 1], gain0: [0.03, 0, 0.3, 0.005], gain: [0.5, 0, 1.5, 0.01], curve: [1.4, 0.5, 3, 0.1], f0: [110, 40, 600, 5], f1: [650, 100, 3000, 10], q: [0.6, 0.1, 4, 0.05], rush: [0.12, 0, 1, 0.01], rushF: [900, 200, 4000, 10], gustRate: [0.5, 0, 3, 0.05], gustDepth: [0.35, 0, 1, 0.01] },
  beat: { legacy: [0, 0, 1, 1], gain: [0.9, 0, 2, 0.01], thumpF0: [52, 20, 200, 1], thumpF1: [24, 10, 100, 1], thumpDur: [0.9, 0.1, 3, 0.05], bodyF: [220, 40, 1500, 5], bodyQ: [0.4, 0.1, 4, 0.05], bodyDur: [1.4, 0.1, 4, 0.05], body: [0.8, 0, 2, 0.01], crackle: [0.18, 0, 1, 0.01], crackleF: [1200, 200, 6000, 20], crackleDur: [0.6, 0.05, 2, 0.05], vary: [0.3, 0, 1, 0.01], attack: [0.03, 0, 0.3, 0.005], delay: [1, 0, 2, 0.05], far: [1, 0, 2, 0.05] },
  rumble: { gain: [0.095, 0, 0.2, 0.001], max: [2.4, 0, 3, 0.05], f: [180, 30, 300, 5] },
  // smash: the punch through walls and floors (also wreck and tram hits). Old one was white noise at 700-1600 Hz.
  hit: { legacy: [0, 0, 1, 1], gain: [0.93, 0, 2, 0.01], bodyF: [2460, 80, 3000, 10], bodyQ: [0.1, 0.1, 4, 0.05], bodyDur: [0.1, 0.05, 2, 0.05], air: [0.02, 0, 1, 0.01], airF: [4400, 300, 8000, 20], airDur: [0.49, 0.02, 1, 0.01], thump: [1.76, 0, 2, 0.01], thumpF0: [27, 20, 300, 1], thumpF1: [53, 10, 150, 1], thumpDur: [0.15, 0.05, 2, 0.05], vary: [0.25, 0, 1, 0.01], gap: [45, 0, 300, 5] },
  // glass: smashed through at speed. A sharp crack, a short crunchy crash, then a spray of tiny noise grains
  // (resonant, so they read as shards) scattering and thinning out. More, louder and tighter the faster you go.
  glass: { variant: [1, 1, 5, 1], gain: [0.6, 0, 2, 0.01], crack: [0.7, 0, 2, 0.01], crackF: [3200, 500, 10000, 50], crackDur: [0.03, 0.005, 0.3, 0.005], body: [0.35, 0, 2, 0.01], bodyF: [1800, 200, 8000, 20], bodyDur: [0.25, 0.02, 2, 0.01], grains: [26, 0, 80, 1], grain: [0.35, 0, 1.5, 0.01], grainLo: [2200, 300, 10000, 50], grainHi: [7500, 500, 14000, 50], grainQ: [6, 0.5, 30, 0.5], grainDur: [0.025, 0.003, 0.2, 0.001], spread: [0.45, 0.02, 3, 0.01], speedK: [0.6, 0, 1, 0.01], gap: [70, 0, 300, 5] },
  boom: { thump: [1.82, 0, 4, 0.01], thumpF0: [51, 20, 400, 1], thumpF1: [28, 10, 150, 1], thumpDur: [1.15, 0.1, 4, 0.05], body: [2, 0, 4, 0.01], bodyF: [290, 50, 3000, 10], bodyDur: [3.7, 0.1, 5, 0.05] },
  collapse: { body: [1, 0, 2, 0.01], bodyF: [160, 30, 1500, 5], bodyDur: [3, 0.2, 8, 0.1], thump: [0.8, 0, 2, 0.01], thumpF0: [60, 15, 300, 1], thumpF1: [25, 10, 150, 1], thumpDur: [2.5, 0.1, 8, 0.1] },
  sonic: { thump: [1.42, 0, 2, 0.01], thumpF0: [40, 30, 600, 5], thumpF1: [10, 10, 200, 1], thumpDur: [0.2, 0.05, 3, 0.05], crack: [0.15, 0, 2, 0.01], crackF: [200, 200, 8000, 20], crackDur: [1, 0.02, 2, 0.01] },
  bell: { gain: [0.03, 0, 1, 0.01], f1: [1180, 200, 4000, 10], f2: [1480, 200, 4000, 10], gapS: [0.18, 0, 1, 0.01], dur: [0.6, 0.05, 3, 0.05] },
  beam: { gain: [0.19, 0, 1, 0.01], f: [298, 30, 600, 1], jitter: [65, 0, 300, 1], cutoff: [4410, 100, 6000, 10] },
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
    this.beamLF = lf; o.connect(lf); lf.connect(this.beamG); this.beamG.connect(this.master); o.start();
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
    if (this.beamOv) beam = true;
    this.beamG.gain.setTargetAtTime(beam ? P('beam', 'gain') : 0, t, 0.05); this.beamLF.frequency.value = P('beam', 'cutoff');
    if (beam) this.beamO.frequency.setTargetAtTime(P('beam', 'f') + Math.random() * P('beam', 'jitter'), t, 0.02);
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
    if (now - this.lastHit < P('hit', 'gap')) return;
    this.lastHit = now;
    const k = Math.min(1, 0.35 + n * 0.12);
    if (P('hit', 'legacy')) { this.burst(0.35, 700 + Math.random() * 900, 0.7 * k); this.thump(90, 40, 0.25, 0.6 * k); return; }
    const v = P('hit', 'vary'), r = () => 1 + (Math.random() * 2 - 1) * v, G = P('hit', 'gain') * k;
    this.burst(P('hit', 'bodyDur') * r(), P('hit', 'bodyF') * r(), G, 'lowpass', P('hit', 'bodyQ'), undefined, 0, this.brown);
    if (P('hit', 'air') > 0) this.burst(P('hit', 'airDur') * r(), P('hit', 'airF') * r(), G * P('hit', 'air'), 'lowpass', 0.7);
    this.thump(P('hit', 'thumpF0') * r(), P('hit', 'thumpF1'), P('hit', 'thumpDur'), P('hit', 'thump') * k);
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
  // five different glass designs (SND.glass.variant); the shard sliders shape option 1
  glass(speed = 60, variant = P('glass', 'variant')) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastGlass < P('glass', 'gap')) return;
    this.lastGlass = now;
    const c = this.ctx, t = c.currentTime, sk = P('glass', 'speedK'), v = Math.min(1, speed / 140), k = 1 - sk + sk * v, G = P('glass', 'gain') * (0.4 + 0.6 * k);
    if (variant === 2) { // one big pane: a bright crack racing across it (a falling high-pass sweep), then the frame thuds
      const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = 'highpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(1200, t + 0.18);
      const g = c.createGain(); g.gain.setValueAtTime(0.9 * G, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + 0.4);
      this.thump(140, 60, 0.12, 0.4 * G, t + 0.01);
      return;
    }
    if (variant === 3) { // tempered safety glass: crumbles into pebbles, a dense, duller crunchy rattle
      for (let i = 0; i < 60 * k + 20; i++) this.burst(0.008 + Math.random() * 0.015, 900 + Math.random() * 2600, (0.25 + Math.random() * 0.35) * G, 'bandpass', 1.5, t + Math.pow(Math.random(), 1.6) * 0.35);
      this.burst(0.3, 1500, 0.3 * G, 'lowpass', 0.7);
      return;
    }
    if (variant === 4) { // the fall: a short hit, then shards raining onto the street far below over ~2 s
      this.burst(0.05, 4000, 0.6 * G, 'bandpass', 1);
      for (let i = 0; i < 30; i++) { const d = 0.6 + Math.random() * 1.6; this.burst(0.015 + Math.random() * 0.02, 2500 + Math.random() * 5000, (0.12 + Math.random() * 0.2) * G * (1.4 - d / 2.2), 'bandpass', 8, t + d); }
      return;
    }
    if (variant === 5) { // whip-crack: very short and bright, with a glassy metallic ring from a tight comb filter
      const s = c.createBufferSource(); s.buffer = this.noise; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      const d = c.createDelay(0.01); d.delayTime.value = 0.0006 + Math.random() * 0.0008; const fb = c.createGain(); fb.gain.value = 0.82;
      const g = c.createGain(); g.gain.setValueAtTime(0.7 * G, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      const out = c.createGain(); out.gain.setValueAtTime(1, t); out.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      s.connect(hp); hp.connect(g); g.connect(d); d.connect(fb); fb.connect(d); d.connect(out); g.connect(out); out.connect(this.master);
      s.start(t, Math.random()); s.stop(t + 0.1); setTimeout(() => { try { out.disconnect(); fb.disconnect(); } catch {} }, 600);
      return;
    }
    this.burst(P('glass', 'crackDur'), P('glass', 'crackF'), P('glass', 'crack') * G, 'bandpass', 1.2);
    this.burst(P('glass', 'bodyDur'), P('glass', 'bodyF'), P('glass', 'body') * G, 'highpass', 0.7);
    const n = Math.round(P('glass', 'grains') * (0.4 + 0.6 * k)), sp = P('glass', 'spread') * (1.3 - 0.6 * k), lo = P('glass', 'grainLo'), hi = Math.max(lo, P('glass', 'grainHi'));
    for (let i = 0; i < n; i++) {
      // most shards right away, a thinning tail after (exponential spacing)
      const t0 = t + 0.005 + sp * -Math.log(1 - Math.random() * 0.98) / 3.9;
      const far = (t0 - t) / Math.max(0.05, sp);
      this.burst(P('glass', 'grainDur') * (0.5 + Math.random()), lo + Math.random() * (hi - lo), P('glass', 'grain') * G * (1 - 0.7 * Math.min(1, far)) * (0.4 + Math.random() * 0.6), 'bandpass', P('glass', 'grainQ'), t0);
    }
  }
  boom(size = 1) {
    if (!this.ctx) return;
    this.thump(P('boom', 'thumpF0') * size, P('boom', 'thumpF1'), P('boom', 'thumpDur') * size, P('boom', 'thump'));
    this.burst(P('boom', 'bodyDur') * size, P('boom', 'bodyF'), P('boom', 'body'));
  }
  collapse() { if (!this.ctx) return; this.burst(P('collapse', 'bodyDur'), P('collapse', 'bodyF'), P('collapse', 'body')); this.thump(P('collapse', 'thumpF0'), P('collapse', 'thumpF1'), P('collapse', 'thumpDur'), P('collapse', 'thump')); }
  sonic() { if (!this.ctx) return; this.thump(P('sonic', 'thumpF0'), P('sonic', 'thumpF1'), P('sonic', 'thumpDur'), P('sonic', 'thump')); this.burst(P('sonic', 'crackDur'), P('sonic', 'crackF'), P('sonic', 'crack'), 'bandpass'); }
  bell() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, d1 = P('bell', 'dur');
    for (const [f, d] of [[P('bell', 'f1'), 0], [P('bell', 'f2'), P('bell', 'gapS')]]) {
      const o = c.createOscillator(); o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(Math.max(0.0001, P('bell', 'gain')), t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + d1);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + d1 + 0.1);
    }
  }
}

// audio.js: everything synthesised with Web Audio, started on the first click
// Tunable sound parameters: [value, min, max, step]. The sound lab (soundlab/, a standalone page) edits these live
// and keeps them in localStorage; pasting them back here makes them the defaults.
export const SND = {
  // the whole mix: a gentle dip where ears are most sensitive (and where harshness hurts), and a soft top cut
  master: { dip: [-4, -12, 0, 0.5], dipF: [3500, 1500, 8000, 50], dipQ: [0.9, 0.3, 3, 0.05], top: [11000, 3000, 20000, 100], trim: [-6, -18, 0, 0.5], limit: [-1, -12, 0, 0.5] },
  wind: { gain0: [0.03, 0, 0.3, 0.005], gain: [0.5, 0, 1.5, 0.01], curve: [1.2, 0.5, 3, 0.1], smooth: [1.2, 0, 4, 0.05], f0: [110, 40, 600, 5], f1: [650, 100, 3000, 10], q: [0.6, 0.1, 4, 0.05], rush: [0.12, 0, 1, 0.01], rushF: [900, 200, 4000, 10], gustRate: [0.5, 0, 3, 0.05], gustDepth: [0.35, 0, 1, 0.01] },
  beat: { legacy: [0, 0, 1, 1], boom: [2.94, 0, 6, 0.01], gain: [0.9, 0, 2, 0.01], thumpF0: [52, 20, 200, 1], thumpF1: [24, 10, 100, 1], thumpDur: [0.9, 0.1, 3, 0.05], bodyF: [220, 40, 1500, 5], bodyQ: [0.1, 0.1, 4, 0.05], bodyDur: [1.4, 0.1, 4, 0.05], body: [0.8, 0, 2, 0.01], crackle: [0.18, 0, 1, 0.01], crackleF: [1200, 200, 6000, 20], crackleDur: [0.6, 0.05, 2, 0.05], vary: [0.3, 0, 1, 0.01], attack: [0.03, 0, 0.3, 0.005], delay: [1, 0, 2, 0.05], far: [1, 0, 2, 0.05] },
  // collapse rumble as thunder: a deep sub layer and a rolling low-mid layer whose loudness swells and rolls at
  // random, both following how much is collapsing, with a long release so it rolls on after the crashing stops
  rumble: { gain: [0.095, 0, 0.3, 0.001], max: [2.4, 0, 5, 0.05], f: [180, 30, 400, 5], sub: [1.2, 0, 3, 0.01], subF: [60, 20, 150, 1], roll: [0.9, 0, 3, 0.01], rollF: [320, 80, 1200, 10], rollRate: [0.8, 0, 4, 0.05], rollDepth: [0.7, 0, 1, 0.01], release: [4, 0.2, 15, 0.1], kick: [0, 0, 5, 0.05], preFlow: [0.6, 0, 1, 0.01], flowK: [0.08, 0, 1, 0.005], booms: [2.2, 0, 6, 0.01], flowBooms: [5, 0, 15, 0.1], boomRate: [0.3, 0, 10, 0.1], boomF: [110, 30, 400, 5], boomDur: [1.2, 0.2, 4, 0.05], drive: [4, 1, 20, 0.5], punch: [0.9, 0, 3, 0.01], bang: [2, 0, 6, 0.05], space: [0.4, 0, 1, 0.01] },
  // break-off crack: concrete splitting. A rapid ragged run of sharp snaps (like the first crack of thunder) over
  // ~0.1 s, a short gritty body, a little bass under it
  crack: { gain: [1.3, 0, 5, 0.01], snaps: [6, 1, 20, 1], spread: [0.12, 0.01, 0.6, 0.01], f: [1600, 200, 6000, 20], q: [0.9, 0.1, 6, 0.05], snapDur: [0.025, 0.003, 0.2, 0.001], body: [0.6, 0, 3, 0.01], bodyF: [500, 80, 3000, 10], bodyDur: [0.5, 0.05, 3, 0.05], boom: [0.5, 0, 4, 0.01], gap: [80, 0, 1000, 10] },
  // creak: a weakened building groaning. Stick-slip: an uneven train of tiny clicks (friction catching and
  // letting go) rung through a few wooden/concrete resonances, slowing and speeding as the load shifts
  creak: { gain: [0.8, 0, 3, 0.01], rate: [89, 5, 150, 1], glide: [1.39, 0, 2, 0.01], rough: [0.5, 0, 1, 0.01], f: [420, 80, 2000, 10], q: [18, 0.5, 30, 0.5], dur: [1.1, 0.2, 4, 0.05], gap: [600, 0, 3000, 50] },
  // metal straining: steel under load before it lets go. The same stick-slip, faster, through ringing inharmonic
  // metal resonances that slide in pitch, swelling for as long as the section hangs before it falls
  strain: { gain: [0.7, 0, 3, 0.01], rate: [110, 20, 400, 5], glide: [0.35, 0, 2, 0.01], rough: [0.4, 0, 1, 0.01], f: [230, 60, 1500, 5], q: [18, 1, 60, 1], spread: [2.76, 1.1, 6, 0.01], dur: [1.6, 0.3, 5, 0.05], gap: [400, 0, 3000, 50] },
  // heave: picking something heavy up. A low, effortful swell of air and weight that lifts in pitch, no click
  heave: { gain: [0.6, 0, 3, 0.01], f0: [110, 30, 600, 5], f1: [320, 50, 1500, 10], up: [0.18, 0.02, 1, 0.01], down: [0.45, 0.05, 2, 0.01], thump: [0.3, 0, 2, 0.01] },
  // thunderclap: a big piece slamming into the ground or another building. A hard, mid crack then a huge bass bang
  // with a long rolling echo; far away it arrives late and duller
  clap: { gain: [1.5, 0, 5, 0.01], crack: [0.25, 0, 3, 0.01], crackF: [1400, 200, 6000, 20], crackDur: [0.08, 0.01, 0.5, 0.01], boom: [2.8, 0, 6, 0.01], roll: [1.2, 0, 4, 0.01], rollDur: [2.5, 0.2, 8, 0.1], min: [0.25, 0, 1, 0.01], gap: [120, 0, 1000, 10] },
  // full flow: the eye of a hurricane. A huge roaring wind (deep body + a howl that rises and falls) swirling
  // round you left to right, in only while a pancake is in full flow, easing out after
  storm: { gain: [2.6, 0, 6, 0.01], low: [1.3, 0, 3, 0.01], lowF: [260, 60, 1500, 10], howl: [0.6, 0, 2, 0.01], howlF: [480, 100, 2000, 10], howlQ: [3, 0.3, 12, 0.1], gustRate: [0.9, 0, 4, 0.05], gustDepth: [0.6, 0, 1, 0.01], swirl: [0.25, 0, 2, 0.01], attack: [0.8, 0.05, 6, 0.05], release: [3, 0.2, 12, 0.1] },
  // glass travelling with you: when shards are flying along beside you after you smash through, a faint, sparse
  // tinkle of them knocking together; it follows how many are with you and fades as they drop away
  tinkle: { gain: [0.12, 0, 1, 0.005], shh: [1, 0, 2, 0.01], ping: [0.15, 0, 1, 0.01], low: [2800, 500, 8000, 50], ref: [12, 1, 60, 1], bright: [7000, 1500, 14000, 100], fade: [0.4, 0.05, 3, 0.05] },
  // debris landing during a collapse: a dull, low thud, no treble
  debris: { gain: [0.5, 0, 2, 0.01], f: [260, 60, 1500, 10], dur: [0.35, 0.05, 2, 0.05], thump: [0.5, 0, 2, 0.01], thumpF: [70, 20, 200, 1], gap: [60, 0, 400, 5] },
  // smash: the punch through walls and floors (also wreck and tram hits). Old one was white noise at 700-1600 Hz.
  hit: { variant: [6, 0, 6, 1], whump: [0.7, 0, 3, 0.01], whumpF: [380, 100, 2000, 10], dust: [1.3, 0, 3, 0.01], paper: [0.95, 0, 3, 0.01], knock: [0.5, 0, 3, 0.01], sub: [1.2, 0, 4, 0.01], top: [3400, 600, 8000, 50], subF: [70, 25, 200, 1], subDur: [0.4, 0.05, 2, 0.05], legacy: [0, 0, 1, 1], gain: [0.58, 0, 2, 0.01], bodyF: [1380, 80, 3000, 10], bodyQ: [2.75, 0.1, 4, 0.05], bodyDur: [1.5, 0.05, 2, 0.05], airLo: [0.3, 0, 1, 0.01], airHi: [0.6, 0, 1, 0.01], airF: [4060, 300, 8000, 20], airDur: [0.49, 0.02, 1, 0.01], thump: [1.22, 0, 2, 0.01], thumpF0: [27, 20, 300, 1], thumpF1: [53, 10, 150, 1], thumpDur: [0.15, 0.05, 2, 0.05], vary: [0.25, 0, 1, 0.01], gap: [45, 0, 300, 5] },
  boom: { thump: [1.82, 0, 4, 0.01], thumpF0: [22, 20, 400, 1], thumpF1: [12, 10, 150, 1], thumpDur: [1.15, 0.1, 4, 0.05], body: [1.22, 0, 4, 0.01], bodyF: [290, 50, 3000, 10], bodyDur: [3.7, 0.1, 5, 0.05] },
  collapse: { body: [1, 0, 2, 0.01], bodyF: [160, 30, 1500, 5], bodyDur: [3, 0.2, 8, 0.1], thump: [0.8, 0, 2, 0.01], thumpF0: [60, 15, 300, 1], thumpF1: [25, 10, 150, 1], thumpDur: [2.5, 0.1, 8, 0.1] },
  sonic: { thump: [1.42, 0, 2, 0.01], thumpF0: [40, 30, 600, 5], thumpF1: [10, 10, 200, 1], thumpDur: [0.2, 0.05, 3, 0.05], crack: [0.15, 0, 2, 0.01], crackF: [200, 200, 8000, 20], crackDur: [1, 0.02, 2, 0.01] },
  bell: { gain: [0.03, 0, 1, 0.01], f1: [1180, 200, 4000, 10], f2: [1480, 200, 4000, 10], gapS: [0.18, 0, 1, 0.01], dur: [0.6, 0.05, 3, 0.05] },
  beam: { gain: [0.19, 0, 1, 0.01], f: [298, 30, 600, 1], jitter: [65, 0, 300, 1], cutoff: [4410, 100, 6000, 10] },
};
export const SND_DEF = JSON.parse(JSON.stringify(SND));
try { const o = JSON.parse(localStorage.getItem('cc-snd') || 'null'); if (o) for (const g in o) for (const k in o[g]) if (SND[g]?.[k]) SND[g][k][0] = o[g][k]; } catch {}
const P = (g, k) => SND[g][k][0];
export class Audio {
  constructor() { this.ctx = null; this.vol = 0.7; this.lastHit = 0; this.gust = 0; this.gustV = 0; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.eqDip = c.createBiquadFilter(); this.eqDip.type = 'peaking';
    this.eqTop = c.createBiquadFilter(); this.eqTop.type = 'lowpass'; this.eqTop.Q.value = 0.5;
    // priority: three ways into the mix. The metal clank (top) plays clear; a thwack (mid) sits under it; everything
    // else (the bed: debris, thumps, smashes, wind, storm) ducks under both for a moment, so a hit always reads
    this.mainG = this.master; this.bedDuck = c.createGain(); this.master.connect(this.bedDuck); this.bedDuck.connect(this.eqDip);
    this.midG = c.createGain(); this.midDuck = c.createGain(); this.midG.connect(this.midDuck); this.midDuck.connect(this.eqDip);
    this.topG = c.createGain(); this.topG.connect(this.eqDip);
    this.eqDip.connect(this.eqTop); this.eqTop.connect(comp); // final sum: main mix + hurricane bus meet here, then a hard limiter just under full scale (no clipping)
    this.sum = c.createGain(); this.lim = c.createDynamicsCompressor(); this.lim.knee.value = 0; this.lim.ratio.value = 20; this.lim.attack.value = 0.002; this.lim.release.value = 0.15;
    comp.connect(this.sum); this.duck = c.createGain(); this.sum.connect(this.duck); this.duck.connect(this.lim); // duck: the whole game mix, lowered under the elevator music
    // safety: linear to 0.8, then a soft knee that never passes 0.98 (catches the few ms the limiter lets through)
    const sc0 = c.createWaveShaper(), sn = 2049, scv = new Float32Array(sn);
    for (let i = 0; i < sn; i++) { const x = (i / (sn - 1)) * 4 - 2, ax = Math.abs(x); scv[i] = Math.sign(x) * (ax <= 0.8 ? ax : 0.8 + 0.18 * Math.tanh((ax - 0.8) / 0.18)); }
    sc0.curve = scv; sc0.oversample = '2x'; this.lim.connect(sc0); sc0.connect(c.destination); this.eqSet();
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
    // flowing wind: brown noise (deep, no hiss) through a low-pass, plus a little band-passed air rush
    const bb = c.createBuffer(1, len, c.sampleRate), bd = bb.getChannelData(0); let lv = 0;
    for (let i = 0; i < len; i++) { lv = (lv + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = lv * 3.5; }
    this.brown = bb;
    const bl = (type) => { const s = c.createBufferSource(); s.buffer = bb; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2;
      const f = c.createBiquadFilter(); f.type = type; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(Math.random()); return { f, g }; };
    this.flow = bl('lowpass'); this.rush = loop(900, 0.8);
    const sl = (type) => { const s = c.createBufferSource(); s.buffer = bb; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
      const f = c.createBiquadFilter(); f.type = type; const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner ? c.createStereoPanner() : null;
      s.connect(f); f.connect(g); if (p) { g.connect(p); p.connect(this.sBus); } else g.connect(this.sBus); s.start(Math.random()); return { f, g, p }; };
    // (the hurricane has its own limiter into the output, so its roar never squashes the thunder and bangs)
    this.sBus = c.createGain(); this.sBus.gain.value = this.vol; const sc = c.createDynamicsCompressor(); sc.threshold.value = -10; sc.ratio.value = 4; this.sBus.connect(sc); this.sDuck = c.createGain(); sc.connect(this.sDuck); this.sDuck.connect(this.sum); this.eqSet();
    this.sLow = sl('lowpass'); this.sHowl = sl('bandpass'); this.sLvl = 0; this.sG = 0; this.sGV = 0;
    this.tSub = bl('lowpass'); this.tRoll = bl('bandpass');
    if (c.createStereoPanner) { this.tRollP = c.createStereoPanner(); this.tRoll.g.disconnect(); this.tRoll.g.connect(this.tRollP); this.tRollP.connect(this.master); } this.tLvl = 0; this.tRollW = 0; this.tRollV = 0; // (the roll drifts slowly round you)
    this.rumbleN = loop(90, 0.7, 'lowpass');
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 110;
    const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 900;
    this.beamG = c.createGain(); this.beamG.gain.value = 0;
    this.beamLF = lf; o.connect(lf); lf.connect(this.beamG); this.beamG.connect(this.master); o.start();
    this.beamO = o;
    // booms: through a soft-clipping drive (grit, not a clean synth tone) and a long, dark outdoor echo
    this.bIn = c.createGain(); const ws = c.createWaveShaper(), cv = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cv[i] = Math.tanh(x * 3) / Math.tanh(3); } ws.curve = cv; ws.oversample = '2x';
    this.bDrive = c.createGain(); this.bIn.connect(this.bDrive); this.bDrive.connect(ws); this.bOut = c.createGain(); ws.connect(this.bOut); this.bOut.connect(this.master);
    const L = Math.round(3.5 * c.sampleRate), ir = c.createBuffer(2, L, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < L; i++) { const t = i / c.sampleRate; y += (0.25 * Math.exp(-t * 2) + 0.02) * (Math.random() * 2 - 1 - y); d[i] = y * Math.exp(-t * 1.4); } }
    const rv = c.createConvolver(); rv.buffer = ir; this.bWet = c.createGain(); this.bOut.connect(this.bWet); this.bWet.connect(rv); rv.connect(this.master);
    this.boomT = 0;
    this.dryInit();
    { // tinkle loop: sparse tiny glassy pings (a few ms of ring, random pitch and loudness) and soft ticks
      const sr = c.sampleRate, L = Math.round(5 * sr), tb = c.createBuffer(1, L, sr), d = tb.getChannelData(0);
      for (let e = 0; e < 5 * 30; e++) {
        const at = (Math.random() * L) | 0, f = 2800 + Math.random() * 4200, dur = sr * (0.015 + Math.random() * 0.05), a = 0.15 + Math.random() ** 2 * 0.85, ph = Math.random() * 6;
        for (let k = 0; k < dur; k++) d[(at + k) % L] += a * Math.exp(-6 * k / dur) * (Math.sin(ph + 2 * Math.PI * f * k / sr) * 0.7 + (k < 40 ? (Math.random() * 2 - 1) * 0.5 : 0));
      }
      let m = 0; for (let i = 0; i < L; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < L; i++) d[i] *= 0.9 / (m || 1);
      // and the shhh: bright noise with a fine, fluttering grain, like a shower of glass dust going by
      const hb = c.createBuffer(1, L, sr), hd = hb.getChannelData(0); let ga = 1;
      for (let i = 0; i < L; i++) { if (i % 48 === 0) ga = 0.4 + Math.random() * 1.0; hd[i] = (Math.random() * 2 - 1) * ga * 0.5; }
      this.tkBP = c.createBiquadFilter(); this.tkBP.type = 'bandpass'; // (one band-pass between 'low' and 'bright', instead of a high-pass + low-pass pair)
      this.tkG = c.createGain(); this.tkG.gain.value = 0; this.tkBP.connect(this.tkG); this.tkG.connect(this.master);
      const ps = c.createBufferSource(); ps.buffer = tb; ps.loop = true; this.tkPing = c.createGain(); ps.connect(this.tkPing); this.tkPing.connect(this.tkBP); ps.start(0, Math.random() * 5);
      const hs = c.createBufferSource(); hs.buffer = hb; hs.loop = true; this.tkShh = c.createGain(); hs.connect(this.tkShh); this.tkShh.connect(this.tkBP); hs.start(0, Math.random() * 5);
    }
  }
  eqSet() {
    if (!this.eqDip) return;
    // kaiju mode: a wide, deep cut at 2.8 kHz (the band that rings in the ears), the top rolled off at 5 kHz and the
    // whole sum 3 dB down, so a city falling reads as weight, not a wall of hiss and crack
    const K = this.kEQ;
    this.eqDip.frequency.value = K ? 2800 : P('master', 'dipF'); this.eqDip.gain.value = K ? -10 : P('master', 'dip'); this.eqDip.Q.value = K ? 0.6 : P('master', 'dipQ');
    this.eqTop.frequency.value = K ? 5000 : P('master', 'top');
    const g = this.vol * Math.pow(10, (P('master', 'trim') - (K ? 3 : 0)) / 20); (this.mainG || this.master).gain.value = g; if (this.musBus) this.musBus.gain.value = this.vol * 0.85; if (this.midG) this.midG.gain.value = this.topG.gain.value = g; if (this.sBus) this.sBus.gain.value = g; // (mainG: the real master, even while the muffle stands in for it)
    this.lim.threshold.value = P('master', 'limit');
  }
  // where a sound sits left-right (-1..1): its own equal-power panner into the mix. Only the upper parts of a sound
  // go through it; bass stays centred (no direction to hear down there, and split bass just muddies)
  panTo(pan) {
    if (!pan || Math.abs(pan) < 0.05 || !this.ctx.createStereoPanner) return this.master;
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(this.master); return p;
  }
  setVolume(v) { this.vol = v; this.eqSet(); }
  // ---------- the characters' entrance songs (the composer's own mp3s, assets/music) ----------
  // each plays once through and fades over its last 2 s; levels evened out here (measured: Stompa -20.3 LUFS,
  // Klimba -17.3, Seb-bot -15.0, TeMuffy -16.3), all brought to about -18. A new song fades the last one out.
  songLoad(name) {
    if (!this.ctx) return Promise.reject(new Error('no audio'));
    this.songBufs = this.songBufs || {};
    return (this.songBufs[name] = this.songBufs[name] || fetch(`assets/music/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)));
  }
  song(name) {
    if (!this.ctx) return;
    const LVL = { stompa: 2.3, klimba: -0.7, sebbot: -3, temuffy: -1.7 }, c = this.ctx;
    if (!this.musBus) { this.musBus = c.createGain(); this.musBus.connect(this.sum); }
    this.musBus.gain.value = this.vol * 0.85;
    const old = this.songNow; if (old) { const t = c.currentTime; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0.0001, t + 0.4); try { old.s.stop(t + 0.45); } catch { /* done already */ } this.songNow = null; }
    const want = this.songWant = name, M = this.tkMute(); { const t = c.currentTime; M.gain.cancelScheduledValues(t); M.gain.setValueAtTime(M.gain.value, t); M.gain.linearRampToValueAtTime(0.0001, t + 0.5); } // (the drum groove hushes for a character's song)
    this.songLoad(name).then((buf) => {
      if (this.songWant !== want) return; // (another song was asked for while this one loaded)
      const t = c.currentTime, s = c.createBufferSource(), g = c.createGain(), lv = Math.pow(10, (LVL[name] || 0) / 20), end = t + buf.duration;
      s.buffer = buf; s.connect(g); g.connect(this.musBus);
      g.gain.setValueAtTime(lv, t); g.gain.setValueAtTime(lv, Math.max(t, end - 4)); g.gain.linearRampToValueAtTime(0.0001, end); // (the last 4 s fade out)
      M.gain.setValueAtTime(0.0001, Math.max(t + 0.5, end - 1)); M.gain.linearRampToValueAtTime(1, end + 1.5); // (and comes back as it ends)
      s.start(t); this.songNow = { s, g }; s.onended = () => { if (this.songNow?.s === s) this.songNow = null; };
    }).catch((e) => { console.warn('song', e); const t = c.currentTime; M.gain.cancelScheduledValues(t); M.gain.setValueAtTime(M.gain.value, t); M.gain.linearRampToValueAtTime(1, t + 1); });
  }
  tkMute() { if (!this.tkM) { this.tkM = this.ctx.createGain(); this.tkM.connect(this.sum); } return this.tkM; } // (between the drums and the mix: songs mute it)
  // play fn's sounds into a priority bus (panners made by panTo inside it land there too)
  // the title screen: a 30 s taiko loop (96 bpm, 12 bars), big odaiko, the shime's "ka", and Seb-bot's own clank
  // in the gaps. Synthesised, scheduled half a second ahead; taiko(false, fade) eases it out.
  taiko(on, fade = 2.5) {
    if (!this.ctx) return; const c = this.ctx;
    if (!on) { const k = this.tk; if (!k) return; this.tk = null; clearInterval(k.iv); const t = c.currentTime; k.bus.gain.cancelScheduledValues(t); k.bus.gain.setValueAtTime(k.bus.gain.value, t); k.bus.gain.linearRampToValueAtTime(0.0001, t + fade); setTimeout(() => k.bus.disconnect(), fade * 1000 + 3000); return; }
    if (this.tk) { this.tk.last = null; return; } // (a pass that was finishing loops on again)
    const bus = c.createGain(); bus.gain.value = 0.0001; bus.connect(this.tkMute()); bus.gain.setTargetAtTime(0.2 * this.vol / 0.7, c.currentTime, 0.4);
    if (!this.tScore) { // [beat, kind, velocity]; a beat is 0.625 s, the loop 48 beats = 30 s
      const E = [], add = (b, k, v) => E.push([b, k, v]);
      for (let bar = 0; bar < 12; bar++) { const B = bar * 4;
        if (bar < 4) { add(B, 'don', bar ? 0.8 : 1.1); add(B + 2, 'don', 0.55); add(B + 2.5, 'ka', 0.6); add(B + 3.5, 'ka', 0.7); if (bar === 3) { add(B + 3, 'don', 0.6); add(B + 3.25, 'don', 0.7); } }
        else if (bar < 10) { add(B, 'don', 1); add(B + 0.75, 'don', 0.6); add(B + 1, 'ka', 0.6); add(B + 2, 'don', 0.9); add(B + 2.5, 'don', 0.65); add(B + 3, 'ka', 0.7); add(B + 3.75, 'ka', 0.5);
          if (bar % 2 === 1) add(B + 1.5, 'metal', bar === 9 ? 1 : 0.75); else add(B + 3.5, 'ka', 0.55); }
        else if (bar === 10) { for (let i = 0; i < 8; i++) add(B + i / 2, i % 2 ? 'ka' : 'don', 0.6 + i * 0.05); add(B + 2, 'metal', 0.8); }
        else { for (let i = 0; i < 14; i++) add(B + i / 4, 'don', 0.35 + i * 0.025); add(B + 3.5, 'metal', 1.1); } // (the roll up, and a clank into the top)
      }
      this.tScore = E.sort((a, b) => a[0] - b[0]).map(([b, k, v]) => [b * 0.625, k, v]);
    }
    const S = this.tScore, k = this.tk = { bus, t0: c.currentTime + 0.2, i: 0, n: 0 };
    const tick = () => { const now = c.currentTime; for (let g = 0; g < 64; g++) {
      if (k.last != null && k.n > k.last) { clearInterval(k.iv); if (this.tk === k) this.tk = null; setTimeout(() => k.bus.disconnect(), 5000); return; } // (finished: the last pass rang out in full)
      const e = S[k.i], at = k.t0 + k.n * 30 + e[0]; if (at > now + 0.5) break; if (at > now - 0.05) this.taikoHit(e[1], e[2], at, bus); if (++k.i >= S.length) { k.i = 0; k.n++; } } };
    tick(); k.iv = setInterval(tick, 100);
  }
  // play the pass under way to its end (the roll and the clank), no fade, then stop
  taikoFinish() { if (this.tk) this.tk.last = this.tk.n; }
  taikoHit(kind, v, t, bus) {
    this.via(bus, () => {
      if (kind === 'don') { this.thump(108 * (0.97 + Math.random() * 0.06), 48, 0.9, 1.1 * v, t); this.burst(0.08, 650, 0.5 * v, 'lowpass', 0.7, t, 0.001, this.noise, bus); }
      else if (kind === 'ka') { this.burst(0.04, 2300, 0.55 * v, 'bandpass', 3, t, 0.0005, this.noise, bus); this.thump(520, 380, 0.06, 0.25 * v, t); }
      else { const f = 31 * (0.95 + Math.random() * 0.1); this.burst(0.06, 1500, 0.5 * v, 'bandpass', 0.8, t, 0.002, this.noise, bus); this.resonate(bus, this.noise, [[f, 1], [f * 2.76, 0.7], [f * 5.4, 0.45], [f * 8.93, 0.25]], 40, 0.55 * v, t, 2.2, 0.01); this.thump(38, 22, 0.5, 0.45 * v, t); } // (Seb-bot's clank, as clank0 plays it)
    });
  }
  via(bus, fn) { if (!bus) return fn(); const m = this.master; this.master = bus; try { return fn(); } finally { this.master = m; } }
  // pull a duck gain down to lvl now, hold it, then let it back up (a deeper or longer duck already running wins)
  duckNode(n, lvl, hold, rel = 0.35) {
    if (!n) return; const now = this.ctx.currentTime, st = n._d || { l: 1, u: 0 };
    if (now < st.u) lvl = Math.min(lvl, st.l); const end = Math.max(st.u, now + hold);
    n.gain.cancelScheduledValues(now); n.gain.setValueAtTime(n.gain.value, now); n.gain.setTargetAtTime(lvl, now, 0.008); n.gain.setTargetAtTime(1, end, rel / 3);
    n._d = { l: lvl, u: end };
  }
  // kaiju mode: the collapse bangs, booms, thunder and storm duck back and dull (as if heard from further off)
  // a big character (a kaiju, Cannon, TeMuffy at 40 m): the city's crashes sit back, and the damage hits (smash, debris,
  // claps) go 60% down on top (dmg); wall damage (city smash hits and debris) drops to 5% (wall); collapses keep
  // their level. The banana and a 2 m TeMuffy hear it all.
  // bgK: floors and collapses, lower again
  background(on) { this.dmg = on ? 0.4 : 1; this.wall = on ? 0.05 : 1; this.bg = on ? 0.3 : 1; this.bgD = on ? 250 : 0; this.bgK = on ? 0.2 : 1; this.kEQ = on; this.eqSet(); }
  frame(speed, rumble, beam, flow = 0, shards = 0) {
    if (!this.ctx) return;
    this.eqSet();
    if (this.shardOv >= 0) shards = this.shardOv;
    if (this.tkG) { const tt = this.ctx.currentTime; { const lo = P('tinkle', 'low'), hi = Math.max(lo * 1.2, P('tinkle', 'bright')), f0 = Math.sqrt(lo * hi); this.tkBP.frequency.value = f0; this.tkBP.Q.value = Math.max(0.3, f0 / (hi - lo)); } this.tkShh.gain.value = P('tinkle', 'shh'); this.tkPing.gain.value = P('tinkle', 'ping');
      this.tkG.gain.setTargetAtTime(P('tinkle', 'gain') * Math.min(1, shards / P('tinkle', 'ref')), tt, P('tinkle', 'fade') / 3); }
    if (this.speedOv >= 0) speed = this.speedOv; if (this.rumbleOv >= 0) rumble = this.rumbleOv; if (this.flowOv >= 0) flow = this.flowOv; // (sound lab test overrides)
    const t = this.ctx.currentTime;
    const w = Math.min(1, speed / 140);
    {
      // gusts: a smoothed random walk, so the flow swells and eases instead of holding one note
      const dt = Math.min(0.1, t - (this.lastT || t)); this.lastT = t;
      this.gustV += ((Math.random() * 2 - 1) * 4 - this.gustV * 1.5 - this.gust * 2) * dt * P('wind', 'gustRate');
      this.gust = Math.max(-1, Math.min(1, this.gust + this.gustV * dt * 3 * P('wind', 'gustRate')));
      this.wS = (this.wS || 0) + (w - (this.wS || 0)) * Math.min(1, dt / Math.max(0.01, P('wind', 'smooth'))); // (eases in and out of speed changes)
      const wc = Math.pow(this.wS, P('wind', 'curve')), gu = 1 + this.gust * P('wind', 'gustDepth');
      const g = (P('wind', 'gain0') + wc * P('wind', 'gain')) * gu;
      this.flow.g.gain.setTargetAtTime(g, t, 0.12);
      this.flow.f.frequency.setTargetAtTime(P('wind', 'f0') + (P('wind', 'f1') - P('wind', 'f0')) * wc * (1 + this.gust * 0.3), t, 0.15);
      this.flow.f.Q.value = P('wind', 'q');
      this.rush.g.gain.setTargetAtTime(g * P('wind', 'rush') * wc, t, 0.12);
      this.rush.f.frequency.setTargetAtTime(P('wind', 'rushF') * (0.7 + 0.6 * wc), t, 0.15);
    }
    // thunder: fast attack, long release; rolls are a smoothed random walk
    { const dt = Math.min(0.1, t - (this.tLast || t)); this.tLast = t;
      // the full roar only once a pancake is in full flow; before that, a lower grind
      const fl = Math.min(1, flow * P('rumble', 'flowK')), tgt = Math.min(P('rumble', 'max'), rumble * P('rumble', 'gain')) * (P('rumble', 'preFlow') + (1 - P('rumble', 'preFlow')) * fl) * (this.bg ?? 1);
      this.tLvl = tgt > this.tLvl ? this.tLvl + (tgt - this.tLvl) * Math.min(1, dt * 6) : this.tLvl * Math.exp(-dt / P('rumble', 'release'));
      const rr = P('rumble', 'rollRate');
      this.tRollV += ((Math.random() * 2 - 1) * 6 - this.tRollV * 2 - this.tRollW * 3) * dt * rr;
      this.tRollW = Math.max(-1, Math.min(1, this.tRollW + this.tRollV * dt * 3 * rr));
      const L = this.tLvl, roll = Math.max(0, 1 + this.tRollW * P('rumble', 'rollDepth'));
      this.rumbleN.f.frequency.value = P('rumble', 'f');
      this.rumbleN.g.gain.setTargetAtTime(L * 0.5, t, 0.15);
      this.tSub.f.frequency.value = P('rumble', 'subF'); this.tSub.f.Q.value = 0.7;
      this.tSub.g.gain.setTargetAtTime(L * P('rumble', 'sub') * (0.7 + 0.3 * roll), t, 0.2);
      this.tRoll.f.frequency.setTargetAtTime(P('rumble', 'rollF') * (0.8 + 0.3 * roll), t, 0.3); this.tRoll.f.Q.value = 0.6;
      this.tRoll.g.gain.setTargetAtTime(L * P('rumble', 'roll') * roll, t, 0.12);
      if (this.tRollP) this.tRollP.pan.value = 0.35 * Math.sin(t * 0.21) + 0.15 * this.tRollW;
      // the hurricane: follows the flow, slow in, slow out, gusting and swirling
      const sT = fl * Math.min(1, L * 1.5);
      this.sLvl += (sT - this.sLvl) * Math.min(1, dt / (sT > this.sLvl ? P('storm', 'attack') : P('storm', 'release')));
      const gr = P('storm', 'gustRate');
      this.sGV += ((Math.random() * 2 - 1) * 6 - this.sGV * 1.5 - this.sG * 2.5) * dt * gr; this.sG = Math.max(-1, Math.min(1, this.sG + this.sGV * dt * 3 * gr));
      const sg = P('storm', 'gain') * this.sLvl * Math.max(0, 1 + this.sG * P('storm', 'gustDepth')), sw = P('storm', 'swirl');
      this.sLow.f.frequency.setTargetAtTime(P('storm', 'lowF') * (1 + 0.4 * this.sG), t, 0.2); this.sLow.f.Q.value = 0.5;
      this.sLow.g.gain.setTargetAtTime(sg * P('storm', 'low'), t, 0.1);
      this.sHowl.f.frequency.setTargetAtTime(P('storm', 'howlF') * (1 + 0.6 * this.sG), t, 0.25); this.sHowl.f.Q.value = P('storm', 'howlQ');
      this.sHowl.g.gain.setTargetAtTime(sg * P('storm', 'howl') * (0.6 + 0.4 * Math.max(0, this.sG)), t, 0.1);
      if (this.sLow.p) { this.sLow.p.pan.value = 0.6 * Math.sin(t * sw * 2.1); this.sHowl.p.pan.value = 0.8 * Math.sin(t * sw * 2.1 + 2.2); }
      // bass bangs at random through the roar, more often and harder the more is coming down
      // in full flow the bangs run together into near-continuous thunder
      if (L > 0.05 && Math.random() < dt * (P('rumble', 'boomRate') * Math.min(1.5, L) + P('rumble', 'flowBooms') * fl)) this.boomHit(Math.min(1, 0.35 + L * 0.5) * (0.6 + Math.random() * 0.4)); }
    if (this.beamOv) beam = true;
    this.beamG.gain.setTargetAtTime(beam ? P('beam', 'gain') : 0, t, 0.05); this.beamLF.frequency.value = P('beam', 'cutoff');
    if (beam) this.beamO.frequency.setTargetAtTime(P('beam', 'f') + Math.random() * P('beam', 'jitter'), t, 0.02);
  }
  burst(dur, freq, gain, type = 'lowpass', q = 0.8, t = this.ctx.currentTime, atk = 0, buf = this.noise, dst = this.master) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = 0.6 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    if (atk > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(1e-4, gain), t + atk); } else g.gain.setValueAtTime(Math.max(1e-4, gain), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + atk + dur);
    s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random()); s.stop(t + atk + dur + 0.05);
  }
  thump(f0, f1, dur, gain, t = this.ctx.currentTime, atk = 0) {
    const c = this.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + atk + dur);
    const g = c.createGain();
    if (atk > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(1e-4, gain), t + atk); } else g.gain.setValueAtTime(Math.max(1e-4, gain), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + atk + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  hit(n, wall = false) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastHit < P('hit', 'gap')) return;
    this.lastHit = now;
    const f = wall ? (this.wall ?? 1) : (this.dmg ?? 1), k = Math.min(1, 0.35 + n * 0.12) * f;
    if (P('hit', 'variant') > 0) { this.drywall(P('hit', 'variant'), k); return; }
    if (P('hit', 'legacy')) { this.burst(0.35, 700 + Math.random() * 900, 0.7 * k); this.thump(90, 40, 0.25, 0.6 * k); return; }
    const v = P('hit', 'vary'), r = () => 1 + (Math.random() * 2 - 1) * v, G = P('hit', 'gain') * k * (this.bg ?? 1);
    this.burst(P('hit', 'bodyDur') * r(), P('hit', 'bodyF') * r(), G, 'lowpass', P('hit', 'bodyQ'), undefined, 0, this.brown);
    const air = P('hit', 'airLo') + Math.random() * (P('hit', 'airHi') - P('hit', 'airLo')); // (a different treble edge on each smash)
    if (air > 0) this.burst(P('hit', 'airDur') * r(), P('hit', 'airF') * r(), G * air, 'lowpass', 0.7);
    this.thump(P('hit', 'thumpF0') * r(), P('hit', 'thumpF1'), P('hit', 'thumpDur'), P('hit', 'thump') * k);
  }
  // one floor of a pancake giving way, heard from dist metres: a deep, soft-edged crunch of concrete rather than
  // a bang. Far away it arrives late (sound travels 343 m/s), duller and quieter.
  floorBeat(dist = 100, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    if (P('beat', 'legacy')) { this.hit(3); return; }
    const t = this.ctx.currentTime + P('beat', 'delay') * dist / 343, v = P('beat', 'vary'), r = () => 1 + (Math.random() * 2 - 1) * v;
    const K = this.bgK ?? 1, far = 1 / (1 + P('beat', 'far') * dist / 400), dull = (0.35 + 0.65 * far) * (0.4 + 0.6 * K), G = P('beat', 'gain') * (0.4 + 0.6 * far) * r() * K;
    const atk = P('beat', 'attack') * r();
    this.thump(P('beat', 'thumpF0') * r(), P('beat', 'thumpF1'), P('beat', 'thumpDur') * r(), 0.7 * G, t, atk);
    const dst = this.panTo(pan * 0.6); // (the body half-way to its side: it's fairly low)
    this.burst(P('beat', 'bodyDur') * r(), P('beat', 'bodyF') * dull * r(), P('beat', 'body') * G, 'lowpass', P('beat', 'bodyQ'), t, atk * 2, this.brown, dst);
    if (P('beat', 'boom') > 0) this.boomHit(P('beat', 'boom') * (0.4 + 0.6 * far) * r() * K, t, pan); // (each floor that goes is a bass bang, in time with it)
    if (P('beat', 'crackle') > 0) this.burst(P('beat', 'crackleDur') * r(), P('beat', 'crackleF') * dull * r(), P('beat', 'crackle') * G, 'bandpass', 0.7, t + 0.02 + Math.random() * 0.05, atk * 3, this.noise, this.panTo(pan));
  }

  // one bass bang inside the roar: rumbling low noise hit hard, with a dropping punch underneath, driven into grit
  boomHit(k = 1, t = this.ctx?.currentTime, pan = 0) {
    if (!this.bIn) return;
    const c = this.ctx, r = () => 0.75 + Math.random() * 0.5, D = P('rumble', 'boomDur') * r(), G = P('rumble', 'booms') * k * (this.bg ?? 1);
    this.bDrive.gain.value = P('rumble', 'drive') * 0.25; this.bOut.gain.value = P('rumble', 'bang') / Math.max(1, P('rumble', 'drive') * 0.5); this.bWet.gain.value = P('rumble', 'space');
    // (a bang from one side leans half-way there: the drive and echo after it keep left and right apart)
    let into = this.bIn; if (pan && Math.abs(pan) > 0.05 && c.createStereoPanner) { into = c.createStereoPanner(); into.pan.value = Math.max(-1, Math.min(1, pan * 0.5)); into.connect(this.bIn); }
    const s = c.createBufferSource(); s.buffer = this.brown; s.playbackRate.value = 0.7 + Math.random() * 0.5;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(P('rumble', 'boomF') * 3 * r(), t); f.frequency.exponentialRampToValueAtTime(P('rumble', 'boomF') * 0.6, t + D * 0.5);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(1e-4, G * 2.5), t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + D);
    s.connect(f); f.connect(g); g.connect(into); s.start(t, Math.random() * 1.5); s.stop(t + D + 0.05);
    const o = c.createOscillator(); const f0 = 55 * r(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.5, t + 0.35);
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(Math.max(1e-4, G * P('rumble', 'punch')), t + 0.006); og.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(og); og.connect(into); o.start(t); o.stop(t + 0.5);
  }
  // an uneven click train (stick-slip friction) whose rate glides from r0 towards r1
  slipTrain(secs, r0, r1, rough) {
    const c = this.ctx, sr = c.sampleRate, len = Math.round(secs * sr), b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
    let t = 0, amp = 0.6;
    while (t < secs) {
      const r = r0 + (r1 - r0) * (t / secs) + (Math.random() - 0.5) * r0 * rough;
      amp = Math.max(0.1, Math.min(1, amp + (Math.random() - 0.5) * 0.5 * rough));
      const i0 = Math.round(t * sr), n = Math.round(sr * (0.0008 + Math.random() * 0.002));
      for (let k = 0; k < n && i0 + k < len; k++) d[i0 + k] += (Math.random() * 2 - 1) * amp * Math.exp(-5 * k / n);
      t += 1 / Math.max(3, r) * (1 + (Math.random() - 0.5) * rough);
    }
    return b;
  }
  resonate(g, buf, fs, q, G, t, dur, swell) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = buf;
    const env = c.createGain(); env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(1e-4, G), t + dur * swell); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [f, w] of fs) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(f, t); bp.frequency.linearRampToValueAtTime(f * (0.85 + Math.random() * 0.3), t + dur); bp.Q.value = q;
      const wg = c.createGain(); wg.gain.value = w * Math.sqrt(q); src.connect(bp); bp.connect(wg); wg.connect(env); }
    env.connect(g); src.start(t); src.stop(t + dur + 0.05);
  }
  creak(dist = 100, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    const now = performance.now(); if (now - (this.lastCreak || 0) < P('creak', 'gap')) return; this.lastCreak = now;
    const t = this.ctx.currentTime + P('beat', 'delay') * dist / 343, far = 1 / (1 + dist / 300), dur = P('creak', 'dur') * (0.7 + Math.random() * 0.6);
    const r = P('creak', 'rate') * (0.7 + Math.random() * 0.6), f = P('creak', 'f') * (0.8 + Math.random() * 0.4) * (0.5 + 0.5 * far);
    const buf = this.slipTrain(dur, r, r * (1 + (Math.random() - 0.3) * P('creak', 'glide')), P('creak', 'rough'));
    this.resonate(this.panTo(pan), buf, [[f, 1], [f * 1.9, 0.5], [f * 3.1, 0.25]], P('creak', 'q'), P('creak', 'gain') * (0.3 + 0.7 * far), t, dur, 0.35);
  }
  strain(k = 1, dist = 100, hang = 1.5, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    const now = performance.now(); if (now - (this.lastStrain || 0) < P('strain', 'gap')) return; this.lastStrain = now;
    const t = this.ctx.currentTime + P('beat', 'delay') * dist / 343, far = 1 / (1 + dist / 300), dur = Math.max(P('strain', 'dur'), hang) * (0.8 + Math.random() * 0.4);
    const r = P('strain', 'rate') * (0.7 + Math.random() * 0.6), f = P('strain', 'f') * (0.75 + Math.random() * 0.5) * (0.6 + 0.4 * far), sp = P('strain', 'spread');
    const buf = this.slipTrain(dur, r, r * (1 - P('strain', 'glide') * Math.random()), P('strain', 'rough'));
    this.resonate(this.panTo(pan), buf, [[f, 1], [f * sp, 0.6], [f * sp * 1.93, 0.35], [f * 0.51, 0.5]], P('strain', 'q'), P('strain', 'gain') * Math.min(1.5, Math.max(0.4, k)) * (0.3 + 0.7 * far), t, dur, 0.7);
  }
  heave(k = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, up = P('heave', 'up'), dn = P('heave', 'down'), G = Math.max(1e-4, P('heave', 'gain') * k);
    const s = c.createBufferSource(); s.buffer = this.brown; s.playbackRate.value = 0.8 + Math.random() * 0.3;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(P('heave', 'f0') / Math.sqrt(k), t); f.frequency.exponentialRampToValueAtTime(P('heave', 'f1') / Math.sqrt(k), t + up);
    const g = c.createGain(); g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(G, t + up); g.gain.exponentialRampToValueAtTime(1e-4, t + up + dn);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + up + dn + 0.05);
    if (P('heave', 'thump') > 0) this.thump(70 / Math.sqrt(k), 40, 0.25, P('heave', 'thump') * k, t + up * 0.8, 0.02);
  }
  // drywall: gypsum crumbling, paper tearing, studs thudding. Grit buffers are made once: thousands of tiny dull
  // grains (no ringing), densest at the start and thinning out
  grit(secs, rate, decay, b0, b1, chunk = 0, flutter = 0) {
    const c = this.ctx, sr = c.sampleRate, len = Math.round(secs * sr), b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
    const n = Math.round(rate * decay * 1.2);
    for (let e = 0; e < n; e++) {
      const at = Math.round(-Math.log(1 - Math.random() * 0.99) * decay * sr); if (at >= len) continue;
      const big = Math.random() < chunk, dur = sr * (big ? 0.008 + Math.random() * 0.02 : 0.0015 + Math.random() * 0.006);
      const amp = (big ? 0.7 : 0.15 + Math.random() * 0.5) * Math.exp(-at / sr / (decay * 2)), a = b0 + Math.random() * (b1 - b0);
      let y = 0, z = 0;
      for (let k = 0; k < dur && at + k < len; k++) { y += a * (Math.random() * 2 - 1 - y); z += 0.02 * (y - z); d[at + k] += (y - z) * amp * Math.exp(-3 * k / dur); }
    }
    if (flutter) { let ph = 0, fr = flutter; for (let i = 0; i < len; i++) { if (i % 400 === 0) fr = flutter * (0.6 + Math.random() * 0.8); ph += fr / sr; d[i] *= 0.35 + 0.65 * Math.abs(Math.sin(ph * Math.PI)); } }
    let m = 0; for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] *= 0.9 / (m || 1);
    return b;
  }
  dryInit() {
    const v = (f) => [0, 1, 2].map(f);
    this.dry = {
      crumble: v(() => this.grit(0.5, 4000, 0.09, 0.15, 0.5, 0.03)),
      snap: v(() => this.grit(0.35, 3000, 0.05, 0.2, 0.6, 0.02)),
      whump: v(() => this.grit(0.4, 2500, 0.08, 0.06, 0.25, 0.08)),
      dusty: v(() => this.grit(1.1, 1500, 0.3, 0.12, 0.45, 0.06)),
      paper: v(() => this.grit(0.45, 3500, 0.12, 0.2, 0.55, 0.02, 55)),
    };
  }
  playBuf(buf, G, t, lp = 0, hp = 0, rate = 1, dst = this.master) { // (hp unused: the grit buffers carry their own ~150 Hz low cut)
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    let n = s; if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; n.connect(f); n = f; }
    const g = c.createGain(); g.gain.value = G; n.connect(g); g.connect(dst); s.start(t); s.stop(t + buf.duration / rate + 0.05);
  }
  drywall(v, k = 1) {
    if (!this.dry) this.dryInit();
    const t = this.ctx.currentTime, G = P('hit', 'gain') * k * 0.8, pick = (a) => a[(Math.random() * a.length) | 0], r = () => 0.85 + Math.random() * 0.3;
    if (v === 1) { // crumble: a dense, dry gypsum crunch and a dull knock
      this.playBuf(pick(this.dry.crumble), G * 1.1, t, 3500, 150, r());
      this.thump(95 * r(), 50, 0.12, G * 0.6, t, 0.003);
    } else if (v === 2) { // snap: the board breaking (a dry crack), then a short crumble
      this.burst(0.018, 2600 * r(), G * 1.2, 'lowpass', 0.5, t, 0.001, this.noise);
      this.playBuf(pick(this.dry.snap), G * 0.8, t + 0.012, 4000, 250, r());
      this.thump(120 * r(), 70, 0.08, G * 0.4, t, 0.002);
    } else if (v === 3) { // whump: a heavy, dull punch through board and stud, the crunch kept low
      this.burst(0.22, 380 * r(), G * 1.3, 'lowpass', 0.5, t, 0.004, this.brown);
      this.playBuf(pick(this.dry.whump), G * 0.7, t + 0.005, 1800, 100, r());
      this.thump(70 * r(), 38, 0.2, G * 0.8, t, 0.004);
    } else if (v === 4) { // dusty: a longer crash with debris pattering down after it
      this.playBuf(pick(this.dry.dusty), G * 1.0, t, 3000, 120, r());
      this.burst(0.15, 600 * r(), G * 0.6, 'lowpass', 0.5, t, 0.003, this.brown);
      this.thump(85 * r(), 45, 0.15, G * 0.5, t, 0.003);
    } else if (v === 6) { // 3 + 4 + 5: the heavy whump, the dusty crash and patter, the paper tearing over it
      this.burst(0.22, P('hit', 'whumpF') * r(), G * 1.3 * P('hit', 'whump'), 'lowpass', 0.5, t, 0.004, this.brown);
      this.playBuf(pick(this.dry.whump), G * 0.6 * P('hit', 'whump'), t + 0.005, 1800, 100, r());
      this.playBuf(pick(this.dry.dusty), G * P('hit', 'dust'), t + 0.01, P('hit', 'top') * 0.85, 120, r());
      this.playBuf(pick(this.dry.paper), G * P('hit', 'paper'), t, P('hit', 'top'), 300, r()); // (top: a ceiling on the treble, so it never stings)
      this.thump(72 * r(), 38, 0.2, G * 0.8 * P('hit', 'knock'), t, 0.004);
      if (P('hit', 'sub') > 0) this.burst(P('hit', 'subDur') * r(), P('hit', 'subF') * r(), G * 1.6 * P('hit', 'sub'), 'lowpass', 0.7, t, 0.006, this.brown); // (extra deep bass)
    } else { // paper: the paper facing tearing (a fluttering rip) over the crunch
      this.playBuf(pick(this.dry.paper), G * 1.0, t, 4500, 300, r());
      this.playBuf(pick(this.dry.crumble), G * 0.5, t, 2500, 150, r());
      this.thump(100 * r(), 55, 0.1, G * 0.4, t, 0.003);
    }
  }
  crack(k = 1, dist = 100, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    const now = performance.now(); if (now - (this.lastCrack || 0) < P('crack', 'gap')) return; this.lastCrack = now;
    const c = this.ctx, t = c.currentTime + P('beat', 'delay') * dist / 343, far = 1 / (1 + dist / 400), dull = 0.35 + 0.65 * far;
    const G = P('crack', 'gain') * Math.min(1.5, Math.max(0.3, k)) * (0.35 + 0.65 * far), n = P('crack', 'snaps'), sp = P('crack', 'spread');
    const dst = this.panTo(pan);
    { // the snaps: one noise source through one band-pass that jumps in pitch for each snap (was a filter per snap)
      const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = P('crack', 'q');
      const g = c.createGain(); g.gain.setValueAtTime(0, t); let last = t;
      for (let i = 0; i < n; i++) { const ti = Math.max(last + 0.002, t + sp * Math.pow(i / Math.max(1, n - 1), 1.5) + Math.random() * 0.01); last = ti;
        f.frequency.setValueAtTime(P('crack', 'f') * dull * (0.6 + Math.random() * 0.8), ti);
        g.gain.setValueAtTime(G * (1 - 0.5 * i / n) * (0.6 + Math.random() * 0.4), ti); g.gain.setTargetAtTime(0, ti + 0.001, P('crack', 'snapDur') * (0.5 + Math.random()) / 5); }
      s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random()); s.stop(last + P('crack', 'snapDur') * 2 + 0.05); }
    this.burst(P('crack', 'bodyDur'), P('crack', 'bodyF') * dull, P('crack', 'body') * G, 'lowpass', 0.7, t + 0.01, 0.005, this.brown, this.panTo(pan * 0.5));
    if (P('crack', 'boom') > 0) this.boomHit(P('crack', 'boom') * G * 0.4, t, pan);
  }
  clap(k = 1, dist = 100, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    const now = performance.now(); if (now - (this.lastClap || 0) < P('clap', 'gap')) return; this.lastClap = now;
    const c = this.ctx, t = c.currentTime + P('beat', 'delay') * dist / 343, far = 1 / (1 + dist / 400), dull = 0.35 + 0.65 * far;
    const G = P('clap', 'gain') * Math.max(P('clap', 'min'), k) * (0.35 + 0.65 * far) * (this.dmg ?? 1);
    this.burst(P('clap', 'crackDur'), P('clap', 'crackF') * dull, P('clap', 'crack') * G, 'lowpass', 0.7, t, 0.002, this.brown, this.panTo(pan));
    this.boomHit(P('clap', 'boom') * G * 0.5, t, pan);
    this.burst(P('clap', 'rollDur') * (0.8 + Math.random() * 0.4), 140 * dull, P('clap', 'roll') * G, 'lowpass', 0.5, t + 0.05, 0.15, this.brown, this.panTo(pan * 0.3)); // (the echo spreads back towards the middle)
    this.tLvl = Math.min(P('rumble', 'max'), this.tLvl + 0.3 * G); // (and the thunder swells)
  }
  debris(dist = 100, pan = 0) {
    dist += this.bgD || 0; // (kaiju mode: the city's own crashes sit further back)
    if (!this.ctx) return;
    const now = performance.now();
    if (now - (this.lastDeb || 0) < P('debris', 'gap')) return;
    this.lastDeb = now;
    const far = 1 / (1 + dist / 150), G = P('debris', 'gain') * (0.3 + 0.7 * far) * (0.6 + Math.random() * 0.6) * (this.wall ?? 1);
    this.burst(P('debris', 'dur') * (0.7 + Math.random() * 0.6), P('debris', 'f') * (0.6 + 0.4 * far) * (0.8 + Math.random() * 0.4), G, 'lowpass', 0.7, undefined, 0.005, this.brown, this.panTo(pan * 0.7));
    this.thump(P('debris', 'thumpF') * (0.8 + Math.random() * 0.4), 30, 0.2, P('debris', 'thump') * G);
  }
  // the AI kaiju's wrecking, heard muffled: while muffleOn() is in force, every sound that would go to the master
  // bus goes instead through two lowpasses (~260 and ~420 Hz) at 3/4 level: the low end of it only, as if far off
  // elevator music (TeMuffy rising through a tall building): a soft bossa loop, e-piano chords, bass and a tune,
  // four bars round (F maj7, D min9, G min7, C9) at 96 bpm, until switched off
  elevator(on) {
    const c = this.ctx; if (!c) return;
    if (!on) { const E = this.elev; if (!E) return; this.elev = null; clearInterval(E.iv); E.g.gain.setTargetAtTime(0, c.currentTime, 0.25); this.duck.gain.setTargetAtTime(1, c.currentTime + 0.3, 0.4); setTimeout(() => E.g.disconnect(), 2500); return; }
    if (this.elev) return;
    const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(g);
    g.gain.value = 0; g.gain.setTargetAtTime(this.vol, c.currentTime, 0.3); g.connect(this.lim);
    this.duck.gain.cancelScheduledValues(c.currentTime); this.duck.gain.setTargetAtTime(0.12, c.currentTime, 0.2); // (the game mix sinks to about -18 dB while it plays)
    const E = this.elev = { g, step: 0, t: c.currentTime + 0.12 }, e8 = 60 / 96 / 2;
    const tone = (m, t, dur, gain, type = 'sine') => {
      const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = 440 * 2 ** ((m - 69) / 12);
      a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(gain, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(a); a.connect(lp); o.start(t); o.stop(t + dur + 0.05);
    };
    const keys = (m, t, dur, gain) => { tone(m, t, dur, gain); tone(m + 12, t, dur * 0.3, gain * 0.22); };
    const CH = [[53, 57, 60, 64], [50, 53, 57, 60, 64], [55, 58, 62, 65], [52, 58, 62, 67]], BASS = [[41, 48], [38, 45], [43, 50], [36, 43]];
    const MEL = [[72, 0, 69, 72, 0, 76, 74, 0], [72, 0, 69, 65, 0, 67, 69, 0], [70, 0, 67, 70, 0, 74, 72, 0], [70, 69, 0, 67, 0, 64, 65, 0]];
    E.iv = setInterval(() => {
      while (E.t < c.currentTime + 0.3) {
        const i = E.step % 32, bar = (i / 8) | 0, k = i % 8, t = E.t;
        if (k === 0 || k === 3 || k === 6) for (const m of CH[bar]) keys(m, t, k === 6 ? 0.5 : 0.35, 0.06);
        if (k === 0 || k === 4) tone(BASS[bar][k ? 1 : 0], t, 0.5, 0.22, 'triangle');
        if (MEL[bar][k]) keys(MEL[bar][k], t, 0.42, 0.13);
        E.step++; E.t += e8;
      }
    }, 40);
  }
  muffleOn(level = 0.75) {
    if (!this.ctx) return;
    if (!this.muf) { const c = this.ctx, a = c.createBiquadFilter(), b = c.createBiquadFilter(), g = c.createGain(); a.type = b.type = 'lowpass'; a.frequency.value = 260; b.frequency.value = 420; a.Q.value = 0.6; b.Q.value = 0.5; g.gain.value = 0.75; a.connect(b); b.connect(g); g.connect(this.master); this.muf = a; this.mufG = g; this.mufD = 0; }
    if (!this.mufD++) { this.mufG.gain.value = level; this.realMaster = this.master; this.master = this.muf; }
  }
  // run fn with the muffle lifted (a sound that belongs to you, made inside the AI kaiju's muffled turn)
  clear(fn) { if (!this.mufD) return fn(); const m = this.master; this.master = this.realMaster; try { return fn(); } finally { this.master = m; } }
  muffleOff() { if (this.mufD && !--this.mufD) this.master = this.realMaster; }
  // the kaiju's roar: one voice. A single pitch line (low saws, plus their 4th harmonics for the scream) shares one
  // vibrato (on detune, so the harmonics stay locked to the root), one rough 29 Hz flutter and one envelope; breath
  // noise joins the same bus. The bright part runs through vowel formants whose level falls as the roar goes on
  // (a scream sinking into a growl), the low part through a lowpass. All of it then rings in a short feedback delay
  // (a throat-and-tube hollow) and a slowly wobbling lowpass: the wet, underwater edge.
  roar(dist = 200, pan = 0, dur = 3.6, scream = false) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + dist / 343 * 0.5, far = 1 / (1 + dist / 600), G = 0.6 * (0.3 + 0.7 * far), dst = this.panTo(pan * 0.6), T = t + dur;
    const out = c.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(G, t + 0.15); out.gain.setValueAtTime(G, t + dur * 0.5); out.gain.setTargetAtTime(0.0001, t + dur * 0.5, dur * 0.17);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.value = 2600 * (0.45 + 0.55 * far);
    const wob = c.createOscillator(), wg = c.createGain(); wob.frequency.value = 4.2; wg.gain.value = 700 * (0.45 + 0.55 * far); wob.connect(wg); wg.connect(lp.frequency);
    const bus = c.createGain(), dl = c.createDelay(0.1), fb = c.createGain(), fbf = c.createBiquadFilter();
    dl.delayTime.value = 0.019; fb.gain.value = 0.55; fbf.type = 'lowpass'; fbf.frequency.value = 1700;
    bus.connect(lp); bus.connect(dl); dl.connect(fbf); fbf.connect(fb); fb.connect(dl); fbf.connect(lp);
    lp.connect(out); out.connect(dst);
    // the source: one pitch line, one vibrato, one flutter
    const src = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); src.gain.value = 0.7; lfo.frequency.value = 29; lg.gain.value = 0.3; lfo.connect(lg); lg.connect(src.gain);
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 6; vg.gain.value = 35; vib.connect(vg);
    const lo = c.createGain(), hi = c.createGain(); lo.gain.value = 1; hi.gain.setValueAtTime(0.55, t); hi.gain.setTargetAtTime(0.14, t + 0.35, 0.45); // (the scream leads, then sinks into the growl)
    for (const [k, dstG] of [[1, lo], [1.012, lo], [2, lo], [4, hi], [4.03, hi]]) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(85 * k, t); o.frequency.exponentialRampToValueAtTime(135 * k, t + 0.4); o.frequency.exponentialRampToValueAtTime(105 * k, t + 1.6); o.frequency.exponentialRampToValueAtTime(62 * k, T);
      vg.connect(o.detune); o.connect(dstG); o.start(t); o.stop(T + 0.1);
    }
    lo.connect(src); hi.connect(src);
    const nz = c.createBufferSource(); nz.buffer = this.noise; nz.loop = true; const ng = c.createGain(); ng.gain.value = 0.25; nz.connect(ng); ng.connect(src); nz.start(t); nz.stop(T + 0.1);
    // the bright half: vowel formants, loud at first, sinking as it goes
    const vo = c.createGain(); vo.gain.setValueAtTime(0.0001, t); vo.gain.exponentialRampToValueAtTime(1.2, t + 0.15); vo.gain.exponentialRampToValueAtTime(0.25, t + 1.8); vo.gain.exponentialRampToValueAtTime(0.06, T);
    for (const [F, q, g] of [[750, 4, 1], [1250, 5, 0.6], [2500, 6, 0.25]]) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = F; f.Q.value = q; const fg = c.createGain(); fg.gain.value = g; src.connect(f); f.connect(fg); fg.connect(vo); }
    vo.connect(bus);
    // the dark half: the same voice, lowpassed, holding on longer
    const body = c.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 480; body.Q.value = 1.2;
    const bo = c.createGain(); bo.gain.setValueAtTime(0.0001, t); bo.gain.exponentialRampToValueAtTime(0.8, t + 0.35); bo.gain.setValueAtTime(0.8, t + dur * 0.6); bo.gain.setTargetAtTime(0.0001, t + dur * 0.6, dur * 0.14);
    src.connect(body); body.connect(bo); bo.connect(bus);
    for (const o of [vib, wob, lfo]) { o.start(t); o.stop(T + 0.1); }
    // the attack shriek (E only), a wraith's on top of the roar: breathy noise rung through narrow resonances and a
    // thin pair of high saws. No waver: it starts at its top (2.4 kHz), holds a moment, then slides straight down to
    // ~900 Hz and is gone by ~1.8 s.
    // Dry to the limiter (the wet chain's lowpass and the kaiju EQ would cut exactly its band), a little into the wet bus.
    if (scream) {
      const sE = 1.8, P0 = (k, a) => { a.setValueAtTime(2400 * k, t); a.setValueAtTime(2400 * k, t + 0.2); a.exponentialRampToValueAtTime(900 * k, t + sE); };
      const wg = c.createGain(), A0 = 0.5 * G * (this.vol ?? 1); wg.gain.setValueAtTime(0.0001, t); wg.gain.exponentialRampToValueAtTime(A0, t + 0.05); wg.gain.setValueAtTime(A0, t + 1.0); wg.gain.setTargetAtTime(0.0001, t + 1.05, 0.25);
      const rm = c.createGain(); rm.gain.value = 0.7;
      for (const k of [1, 1.013]) { const o = c.createOscillator(); o.type = 'sawtooth'; P0(k, o.frequency); const og = c.createGain(); og.gain.value = 0.16; o.connect(og); og.connect(rm); o.start(t); o.stop(t + sE + 0.8); }
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900; rm.connect(hp); hp.connect(wg);
      const nz = c.createBufferSource(); nz.buffer = this.noise; nz.loop = true; nz.start(t); nz.stop(t + sE + 0.8);
      for (const [m, q, g] of [[1.3, 14, 1], [2, 16, 0.7], [2.95, 18, 0.45]]) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; P0(m, f.frequency); const fg = c.createGain(); fg.gain.value = g * 2.2; nz.connect(f); f.connect(fg); fg.connect(wg); }
      const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan * 0.6)); wg.connect(sp); sp.connect(this.sum);
      const wet = c.createGain(); wet.gain.value = 0.35; wg.connect(wet); wet.connect(dl);
    }
    this.tLvl = Math.min(P('rumble', 'max'), this.tLvl + 0.3 * far);
  }
  // something huge breaking the surface: a soft low whoomp, a broad wash of water, a long hiss of falling spray
  // (a big character's splashes sit at the wall-damage level, 5%; a cutscene's (full) keeps its own)
  splash(k = 1, dist = 200, pan = 0, full = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + dist / 343 * 0.5, far = 1 / (1 + dist / 500), G = 0.6 * k * (0.3 + 0.7 * far) * (full ? 1 : this.wall ?? 1), dst = this.panTo(pan);
    this.thump(65, 32, 0.9, 0.45 * G, t, 0.04);
    this.burst(1.4, 380, 0.5 * G, 'lowpass', 0.7, t, 0.06, this.brown, dst);
    this.burst(2.6, 1500 * (0.6 + 0.4 * far), 0.75 * G, 'bandpass', 0.55, t + 0.05, 0.15, this.noise, dst);
    this.burst(4.5, 3200 * (0.5 + 0.5 * far), 0.3 * G, 'bandpass', 0.7, t + 0.4, 0.8, this.noise, dst);
  }
  // a kaiju footfall: a deep thud and a short low crunch
  step(dist = 100, pan = 0, k = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + dist / 343 * 0.5, far = 1 / (1 + dist / 300), G = 0.5 * k * (0.35 + 0.65 * far);
    this.thump(52, 26, 0.55, G, t);
    this.burst(0.35, 220, 0.45 * G, 'lowpass', 0.7, t, 0.01, this.brown, this.panTo(pan * 0.6));
  }
  // the Cannon's quick little feet (~8 a second): a short clockwork clank and a light tap, no long thud
  patter(dist = 100, pan = 0, k = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + dist / 343 * 0.5, far = 1 / (1 + dist / 300), G = 0.32 * k * (0.35 + 0.65 * far), r = 0.85 + Math.random() * 0.3;
    this.thump(150 * r, 60, 0.09, G, t);
    this.burst(0.05, 1500 * r, 0.22 * G, 'bandpass', 2.5, t, 0.002, this.noise, this.panTo(pan * 0.6));
    this.burst(0.12, 300, 0.3 * G, 'lowpass', 0.7, t, 0.005, this.brown, this.panTo(pan * 0.6));
  }
  // a Cannon fist landing on a kaiju: a soft, heavy, meaty slap (a side of beef being hit), all noise, no pitch
  // oct: octaves down, as a slowed recording would be (every filter halved, every length doubled, per octave):
  // Seb-bot's blows 6, a 40 m TeMuffy's 3. Past 4 octaves only the pitch keeps falling (lengths stop at 16x, or a slap
  // would last seconds) and the floors halve, down to 15 Hz: felt more than heard on small speakers
  thwack(k = 1, dist = 100, pan = 0, oct = 0) {
    if (!this.ctx) return;
    if (!this.mufD) { this.duckNode(this.bedDuck, 0.35, 0.3 + 0.05 * Math.min(oct, 4)); this.duckNode(this.sDuck, 0.35, 0.3); return this.via(this.midG, () => this.thwack0(k, dist, pan, oct)); } // (heard over the rest; muffled AI blows stay in the muffle)
    return this.thwack0(k, dist, pan, oct);
  }
  thwack0(k, dist, pan, oct) {
    const t = this.ctx.currentTime + dist / 343 * 0.3, far = 1 / (1 + dist / 400), G = 3.6 * Math.min(1.5, k) * (0.4 + 0.6 * far), r = 0.85 + Math.random() * 0.3, pn = this.panTo(pan);
    const f = r / 2 ** oct, L = 2 ** Math.min(oct, 4), sL = Math.sqrt(L), lo = oct > 4 ? 0.5 : 1;
    // a breathy 'th' just before contact (air pushed out of the way; dropped only half as far, so it stays a hiss)
    // (past 4 octaves (Seb-bot) the 'th' would still be treble hiss through a highpass, however low its corner: so it
    // becomes a muffled whump instead, a band of brown noise around 300 Hz, the lowest a laptop speaker plays well)
    if (oct > 4) this.burst(0.06 * sL, Math.max(220, 2600 * f * 8), 0.55 * G, 'bandpass', 0.9, t, 0.012 * sL, this.brown, pn);
    else this.burst(0.04 * sL, 2600 * Math.sqrt(f), 0.35 * G, 'highpass', 0.5, t, 0.012 * sL, this.noise, pn);
    this.burst(0.045 * L, Math.max(60 * lo, 1800 * f), 0.8 * G, 'lowpass', 0.5, t + 0.012 * sL, 0.001, this.noise, pn); // (the flat slap on the slab)
    this.burst(0.07 * L, Math.max(45 * lo, 700 * f), 0.6 * G, 'bandpass', 0.8, t + 0.014 * sL, 0.002, this.brown, pn); // (the wet smack)
    this.burst(0.08 * L, Math.max(30 * lo, 220 * f), 0.45 * G, 'lowpass', 0.3, t + 0.016 * sL, 0.003, this.brown, pn); // (the dead weight: short, so no drum boom)
  }

  // a blow on the Cannon: a big, deep clank of a steel hull (bar-like, inharmonic partials) over a dull thud
  clank(k = 1, dist = 100, pan = 0) {
    if (!this.ctx) return;
    const now = performance.now(); if (now - (this.lastClank || 0) < 110) return; this.lastClank = now; // (a run of hits rings once, not in a pile)
    this.duckNode(this.bedDuck, 0.25, 0.6, 0.6); this.duckNode(this.sDuck, 0.25, 0.6, 0.6); this.duckNode(this.midDuck, 0.5, 0.35); // (the metal on top: the thwack half down, everything else to a quarter)
    this.via(this.topG, () => this.clank0(k, dist, pan));
  }
  clank0(k, dist, pan) {
    const t = this.ctx.currentTime + dist / 343 * 0.3, far = 1 / (1 + dist / 400), G = 2.2 * Math.min(1.3, k) * (0.4 + 0.6 * far), f = 31 * (0.9 + Math.random() * 0.2), pn = this.panTo(pan); // (an octave under the first, twice as loud)
    this.burst(0.06, 1500, 0.5 * G, 'bandpass', 0.8, t, 0.002, this.noise, pn); // (the strike)
    this.resonate(pn, this.noise, [[f, 1], [f * 2.76, 0.7], [f * 5.4, 0.45], [f * 8.93, 0.25]], 40, 0.5 * G, t, 2.4, 0.01); // (the hull ringing)
    this.thump(38, 22, 0.5, 0.45 * G, t); // (the thud kept low: the ringing carries the loudness, without clipping)
  }
  // a deep, long rumble from under the water
  rumble(dur = 5, dist = 200) {
    if (!this.ctx) return;
    const far = 1 / (1 + dist / 800), t = this.ctx.currentTime;
    this.burst(dur, 110, 0.7 * far, 'lowpass', 0.7, t, dur * 0.4, this.brown);
    this.thump(40, 26, dur, 0.5 * far, t, dur * 0.3);
  }
  boom(size = 1) {
    if (!this.ctx) return;
    this.thump(P('boom', 'thumpF0') * size, P('boom', 'thumpF1'), P('boom', 'thumpDur') * size, P('boom', 'thump'));
    this.burst(P('boom', 'bodyDur') * size, P('boom', 'bodyF'), P('boom', 'body'));
  }
  collapse() { if (!this.ctx) return; const K = this.bgK ?? 1; this.tLvl = Math.min(P('rumble', 'max'), this.tLvl + P('rumble', 'kick') * K); this.boomHit(K); this.burst(P('collapse', 'bodyDur'), P('collapse', 'bodyF') * (0.4 + 0.6 * K), P('collapse', 'body') * K); this.thump(P('collapse', 'thumpF0'), P('collapse', 'thumpF1'), P('collapse', 'thumpDur'), P('collapse', 'thump') * K); }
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

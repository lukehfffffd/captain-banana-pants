// TeMuffy: the third kaiju. One rig, four forms in one mesh (Normal, Pulse, Boulder, Tempest), each drawn from its
// own slice of the index buffer (drawranges.js, as supplied with the model). Two builds of the model: 2 m and 40 m.
// They differ in clip timing as well as scale (big things move slower), so each ships whole and loads on first use.
// The form logic follows the supplied controller: a switch clip plays between forms; Boulder rolls on movement and
// bounces on jump; every jump's rise is animated inside the rig (root travel stays zero), so none is added here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { drawRanges } from './drawranges.js';
import { cityGlow } from './kaiju.js';

export const FORMS = ['Normal', 'Pulse', 'Boulder', 'Tempest'];
const PRE = ['', 'pulse_', 'ball_', 'tempest_'];
const LOOP = new Set(['idle', 'walk', 'run', 'dance', 'peacock', 'roll']);
// when each strike lands, as a share of its clip
const HIT = { smashLeft: 0.5, smashRight: 0.5, headbutt: 0.5, chargeUpPunch: 0.62 };
const JUMPS = new Set(['jump', 'powerJumpStomp']);
// the jumps' gravity (m/s²). At 40 m: Normal and Pulse a little heavier than real, Tempest snappier. At 2 m the clips'
// own (fast) fall. Tempest's held leap: six times his height (600 m at 40 m, 30 m at 2 m), at SUPER_G at either size.
const JUMP_G = 12, TEMPEST_G = 40, SUPER_G = 40, SUPER_H = 6;
const TOSS_G = 12;

const _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
// each form's shoulders and hips (Boulder has none), for the spread-eagle of a throw; their side from their rest offset
const LIMBS = [['Arm6', 'Arm12', 'Leg9', 'Leg15', 'Elbow7', 'Elbow13', 'Knee10', 'Knee16'], ['Arm23', 'Arm30', 'Leg26', 'Leg33', 'Elbow24', 'Elbow31', 'Knee27', 'Knee34'], null,
  ['Arm48', 'Arm54', 'Leg51', 'Leg57', 'Elbow49', 'Elbow55', 'Knee52', 'Knee58']];

export class Muffy {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    // (a pivot at his middle, so a toss can tumble him about his centre rather than his feet)
    this.pivot = new THREE.Group(); this.root.add(this.pivot);
    this.state = 'hidden'; this.x = 0; this.z = 0; this.y = 0; this.face = 0; this.speed = 0;
    this.size = '40m'; this.form = 0; this.target = null; this.rolling = false; this.act = null;
    this.models = {}; this.m = null; this.cur = null; this.busy = false; this.smokeT = 0;
    // hooks, set by the game: a strike lands (name, act), a jump comes down (name), Pulse smoke (bone)
    this.onHit = null; this.onLand = null; this.onSmoke = null; this.onTossLand = null;
    // progress: which forms can be chosen (Pulse after his first toss, Boulder after five hits in Pulse) and Pulse's hits
    this.unlocked = [true, false, false, false]; this.hits = 0;
    // the toss, and a little shove (a bounce off a wall, a stagger)
    this.toss = null; this.push = new THREE.Vector2();
    // flight: vertical speed, airborne, the velocity steered in the air; whether Space is held (set by the game)
    this.vy = 0; this.air = false; this.av = new THREE.Vector2(); this.jumpHeld = false; this.floorAt = null; this.riseTo = null; this.riseV = 0; this.onRiseEnd = null;
    // seconds left at 40 m (2 m is his own size; a kaiju's blow makes him big, or adds time)
    this.bigT = 0;
  }
  get ready() { return !!this.m; }
  get ball() { return this.form === 2; }
  // standing height in metres (hat included): 2 or 40, Tempest 2.5 times that; the ball's height is its diameter
  get h() { const M = this.m; if (!M) return 40; return this.ball ? M.ex.rollRadius * 2 : M.ex.baseHeight * M.ex.formScale[this.form]; }
  get rollR() { return this.m ? this.m.ex.rollRadius : 50; }
  get damage() { return this.m ? this.m.ex.damage[this.form] : 1; }
  get switching() { return this.target !== null; }
  load(size) {
    if (this.models[size]) return this.models[size];
    // (the geometry ships as base64 text: the artifact host serves no raw binary)
    const F = 'temuffy' + size;
    return (this.models[size] = fetch(`assets/${F}-buf.txt`).then((r) => { if (!r.ok) throw new Error(F + ' ' + r.status); return r.text(); }).then((t) => {
      const s = atob(t.replace(/\s+/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager();
      mgr.setURLModifier((url) => (url.endsWith(F + '.bin') ? blob : url));
      return new GLTFLoader(mgr).loadAsync(`assets/${F}.json`);
    }).then((g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; cityGlow(o.material); } });
      const M = { scene: g.scene, ex: g.parser.json.extras, use: drawRanges(g), mixer: new THREE.AnimationMixer(g.scene), clips: {}, landT: {}, bones: {} };
      for (const c of g.animations) M.clips[c.name] = c;
      // (each loop's speed, km/h, from the clip extras: the loader keeps no extras on clips)
      M.kmh = {}; for (const a of g.parser.json.animations) if (a.extras?.kmh) M.kmh[a.name] = a.extras.kmh;
      const jx = {}; for (const a of g.parser.json.animations) jx[a.name] = a.extras || {};
      M.air = {};
      g.scene.traverse((o) => { if (o.isBone || o.type === 'Object3D') M.bones[o.name] = o; });
      // when each jump comes back down: the rise is in the rig, so read it off the track that rises most
      for (const c of g.animations) if (/jump|JumpStomp/i.test(c.name)) {
        let best = null, range = 0;
        for (const tr of c.tracks) if (tr.name.endsWith('.position')) {
          let lo = Infinity, hi = -Infinity; for (let i = 1; i < tr.values.length; i += 3) { lo = Math.min(lo, tr.values[i]); hi = Math.max(hi, tr.values[i]); }
          if (hi - lo > range) { range = hi - lo; best = tr; }
        }
        let t = c.duration * 0.8, t0 = 0, tp = c.duration * 0.5;
        if (best) {
          const v = best.values, n = best.times.length; let pk = 0, lo = Infinity;
          for (let i = 0; i < n; i++) { if (v[i * 3 + 1] > v[pk * 3 + 1]) pk = i; lo = Math.min(lo, v[i * 3 + 1]); }
          for (let i = pk; i < n; i++) if (v[i * 3 + 1] <= lo + range * 0.06) { t = best.times[i]; break; }
          for (let i = 0; i <= pk; i++) if (v[i * 3 + 1] > lo + range * 0.06) { t0 = best.times[i]; break; }
          tp = best.times[pk];
        }
        M.landT[c.name] = t;
        // The jumps' height is the game's, not the rig's: the rise is flattened out of the hips track (between take-off
        // and landing the hips stay no higher than at take-off), and the body is launched instead (see update). So he
        // can land on a roof, steer, and leap higher than the clip does. The ball keeps its own clip, rise and all.
        const rise = jx[c.name].clearanceM || range, up = Math.max(0.05, tp - t0);
        if (best && !c.name.startsWith('ball_')) {
          const v = best.values, T = best.times; let yb = null;
          for (let i = 0; i < T.length; i++) { if (yb === null && T[i] >= t0) yb = v[i * 3 + 1]; if (yb !== null && T[i] <= t) v[i * 3 + 1] = Math.min(v[i * 3 + 1], yb); }
        }
        // (gClip: the fall the clip itself shows. The 40 m build carries the 2 m build's timing there, some 150 g.)
        M.air[c.name] = { t0, t1: t, tp, rise, gClip: (2 * rise) / (up * up), ball: c.name.startsWith('ball_') };
      }
      // The 40 m build's walks and runs carry speeds (and cycle lengths) about three times what their steps cover: at
      // those speeds he glides, his feet sliding under him. So each loop's speed is measured off the clip itself: how
      // fast a planted foot moves back (the median over the foot's lowest 15% of the cycle). The 2 m build has the
      // same fault in its walks (its runs are left at their stated speeds, which play well enough).
      {
        const feet = [['Ankle11', 'Ankle17'], ['Ankle29', 'Ankle36'], null, ['Ankle53', 'Ankle59']], P = new THREE.Vector3();
        for (let f = 0; f < 4; f++) if (feet[f]) for (const k of ['walk', 'run']) {
          const name = PRE[f] + k, clip = M.clips[name], bs = feet[f].map((n) => M.bones[n]); if (!clip || bs.some((x) => !x)) continue;
          const a = M.mixer.clipAction(clip); a.reset().play(); const N = 120, D = clip.duration, S = [];
          for (let i = 0; i <= N; i++) { a.time = (i / N) * D; M.mixer.update(0); g.scene.updateMatrixWorld(true); S.push(bs.map((x) => { x.getWorldPosition(P); return [P.y, P.z]; })); }
          a.stop(); const v = [];
          for (let j = 0; j < bs.length; j++) {
            const idx = [...Array(N).keys()].map((i) => i + 1).sort((p, q) => S[p][j][0] - S[q][j][0]).slice(0, Math.round(N * 0.15));
            const sp = idx.map((i) => -(S[i][j][1] - S[i - 1][j][1]) / (D / N)).sort((p, q) => p - q); v.push(sp[sp.length >> 1]);
          }
          const ms = (v[0] + v[1]) / 2; if (ms > 0.5 && (M.ex.baseHeight > 10 || k === 'walk')) M.kmh[name] = ms * 3.6;
        }
        M.mixer.stopAllAction();
      }
      return M;
    }).catch((e) => { delete this.models[size]; throw e; }));
  }
  // show the given build (2m / 40m), keeping place, facing and form
  async setSize(size) {
    if (this.busy) return; this.busy = true; if (this.riseTo != null) { this.riseTo = null; this.onRiseEnd?.(); }
    try {
      const M = await this.load(size);
      if (this.m !== M) {
        if (this.m) { this.m.mixer.stopAllAction(); this.pivot.remove(this.m.scene); }
        this.m = M; this.size = size; this.pivot.add(M.scene); this.cur = null; this.target = null; this.act = null; this.speed = 0;
        this.play(this.ball ? 'ball_idle' : PRE[this.form] + 'idle');
        M.mixer.update(0);
      }
    } finally { this.busy = false; }
  }
  appear(x, z, face, size = this.size) {
    this.x = x; this.z = z; this.face = face; this.state = 'play'; this.root.visible = true;
    return this.setSize(size);
  }
  play(name, once = false, ts = 1, fade = 0) {
    const M = this.m, c = M?.clips[name]; if (!c) return null;
    if (!once && this.cur && this.cur.getClip() === c) { this.cur.timeScale = ts; return this.cur; }
    const prev = this.cur; M.use(name);
    const a = M.mixer.clipAction(c).reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once; a.timeScale = ts; a.setEffectiveWeight(1); a.play();
    // (a cross-fade only inside one form: the switch clips and other forms draw another slice of the mesh)
    const pn = prev?.getClip().name;
    if (prev && prev !== a && fade > 0 && !/^switch/.test(pn) && !/^switch/.test(name) && (PRE.find((p) => p && pn.startsWith(p)) || '') === (PRE.find((p) => p && name.startsWith(p)) || '')) a.crossFadeFrom(prev, fade, false);
    else if (prev && prev !== a) prev.stop();
    this.cur = a; return a;
  }
  // 1-4: the next form, by its switch clip
  setForm(n) {
    if (!this.m || this.switching || this.toss || n === this.form || !(n >= 0 && n < 4) || !this.unlocked[n]) return false;
    this.act = null; this.rolling = false; this.target = n; this.speed *= 0.3;
    this.play(`switch${this.form + 1}to${n + 1}`, true);
    return true;
  }
  // a one-off move (smashLeft, headbutt, jump, dance ...). Boulder has only its bounce.
  move(key, ts = 1) {
    if (!this.m || this.switching || this.toss) return false;
    // (in the air, a strike can cut into the jump: the punch or headbutt plays, then the jump's pose comes back)
    if (this.air && !this.ball && this.riseTo == null && HIT[key] !== undefined && (!this.act || this.act.phase === 'air' || LOOP.has(this.act.key))) {
      const R = this.act?.phase === 'air' ? this.act : null, a = this.play(PRE[this.form] + key, true, ts, 0.08); if (!a) return false;
      this.pivot.scale.set(1, 1, 1); this.act = { key, name: PRE[this.form] + key, a, done: false, loop: false, phase: null, g: R?.g, resume: R };
      return true;
    }
    if (this.act && !LOOP.has(this.act.key) && !(this.act.key === key && LOOP.has(key))) return false;
    if (this.ball) { if (key !== 'jump') return false; this.act = { key: 'jump', name: 'ball_jump', a: this.play('ball_jump', true), done: false }; return true; }
    const name = PRE[this.form] + key, loop = LOOP.has(key);
    if (JUMPS.has(key) && this.air) return false;
    const a = this.play(name, !loop, ts, 0.12); if (!a) return false;
    this.act = { key, name, a, done: false, loop, phase: JUMPS.has(key) ? 'crouch' : null };
    return true;
  }
  // thrown: a ballistic arc of about `dist` metres along (dx, dz), tumbling once about his middle, landing in a heap
  throw_(dx, dz, dist) {
    if (!this.m) return;
    const d = Math.hypot(dx, dz) || 1, v = Math.sqrt((dist * TOSS_G) / Math.sin(Math.PI / 3));
    this.toss = { vx: (dx / d) * v * Math.cos(Math.PI / 6), vz: (dz / d) * v * Math.cos(Math.PI / 6), t: 0, dur: (2 * v * Math.sin(Math.PI / 6)) / TOSS_G };
    this.vy = v * Math.sin(Math.PI / 6); this.air = true;
    this.act = null; this.target = null; this.speed = 0; this.rolling = false; this.pivot.scale.set(1, 1, 1); if (this.riseTo != null) { this.riseTo = null; this.onRiseEnd?.(); }
    // (held in the jump's take-off pose while he flies; the ball just flies)
    if (!this.ball) { const n = PRE[this.form] + 'jump', a = this.play(n, true); if (a) { a.time = this.m.air[n]?.t0 ?? 0.2; a.paused = true; } }
    const hc = this.h / 2; this.pivot.position.y = hc; this.m.scene.position.y = -hc;
    // the tumble turns him backwards over, along the throw
    this.toss.axis = new THREE.Vector3(dz / d, 0, -dx / d);
  }
  // thrown: arms flung out and up, legs apart, elbows and knees straight (k: 0..1, eased in over a quarter second)
  spreadEagle(k) {
    const L = LIMBS[this.form], B = this.m.bones; if (!L) return;
    for (let i = 0; i < 8; i++) { const b = B[L[i]]; if (!b) continue; const side = Math.sign(b.position.x) || 1;
      if (i < 2) b.rotation.set(b.rotation.x * (1 - k), b.rotation.y * (1 - k), b.rotation.z * (1 - k) + side * 2.1 * k);
      else if (i < 4) b.rotation.set(b.rotation.x * (1 - k), b.rotation.y * (1 - k), b.rotation.z * (1 - k) + side * 0.55 * k);
      else b.rotation.set(b.rotation.x * (1 - k), b.rotation.y * (1 - k), b.rotation.z * (1 - k)); }
  }
  // the surface under him: the ground (or the water he wades in), or a roof below his feet (set by the game)
  // straight up to height `to`, at v m/s, ignoring what's in the way (he holds still meanwhile)
  rise(to, v) { this.riseTo = to; this.riseV = v; this.act = null; this.speed = 0; this.air = false; this.vy = 0; this.av.set(0, 0); this.play(PRE[this.form] + 'idle'); }
  floor(yTop) { return this.floorAt ? this.floorAt(this.x, this.z, yTop, this.h) : 0; }
  // gravity for the jump now under way
  jumpG(J, sup) { if (sup) return SUPER_G; if (this.h <= 10 && this.m.ex.baseHeight <= 10) return J.gClip; return this.form === 3 ? TEMPEST_G : JUMP_G; }
  update(dt, mx = 0, mz = 0, run = false) {
    const M = this.m; if (!M || this.state === 'hidden') return;
    if (this.riseTo != null) { mx = mz = 0; this.speed = 0; }
    if (this.toss) {
      const T = this.toss; T.t += dt;
      const yPrev = this.y; this.x += T.vx * dt; this.z += T.vz * dt; this.y += this.vy * dt; this.vy -= TOSS_G * dt;
      const k = Math.min(1, T.t / T.dur); this.pivot.quaternion.setFromAxisAngle(_ax.copy(T.axis).applyAxisAngle(_up, -this.face), k * Math.PI * 2);
      const f = this.floor(yPrev + 0.01);
      if (this.y <= f && this.vy < 0) {
        this.y = f; this.vy = 0; this.air = false; this.toss = null; this.pivot.quaternion.identity(); this.pivot.position.y = 0; M.scene.position.y = 0;
        if (this.cur) this.cur.paused = false;
        if (!this.ball) { const a = this.play(PRE[this.form] + 'land', true); if (a) this.act = { key: 'land', name: a.getClip().name, a, done: true }; }
        this.onTossLand?.();
      }
      M.mixer.update(dt);
      if (this.toss) this.spreadEagle(Math.min(1, T.t / 0.25));
      this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face;
      return;
    }
    // a shove (a wall bounced off, a stagger) dies away in about half a second
    if (this.push.lengthSq() > 0.01) { this.x += this.push.x * dt; this.z += this.push.y * dt; this.push.multiplyScalar(Math.exp(-5 * dt)); } else this.push.set(0, 0);
    const A = this.act, J = A && M.air[A.name] && !M.air[A.name].ball ? M.air[A.name] : null;
    const busy = this.switching || (A && !A.loop && !JUMPS.has(A.key));
    const ml = Math.hypot(mx, mz), want = ml > 0.1; if (want) { mx /= ml; mz /= ml; }
    const big = this.h > 10, walkV = this.kmh(PRE[this.form] + 'walk') / 3.6, runV = this.kmh(PRE[this.form] + 'run') / 3.6;
    // the jump: crouch (the clip, at its own pace), then the launch. The height is the game's: the clip's rise or
    // more (Tempest, Space still held at take-off: six times his height), gravity by form and size.
    if (J && A.phase === 'crouch') {
      A.a.timeScale = big ? (this.form === 3 ? 0.8 : 0.5) : 1;
      if (A.a.time >= J.t0) {
        const sup = this.form === 3 && this.jumpHeld, H = sup ? SUPER_H * this.h : J.rise * (this.h / (this.m.ex.baseHeight * this.m.ex.formScale[this.form]));
        A.g = this.jumpG(J, sup); A.vy0 = this.vy = Math.sqrt(2 * A.g * H); A.super = sup; A.phase = 'air'; this.air = true; A.a.paused = true;
        this.av.set(Math.sin(this.face) * this.speed, Math.cos(this.face) * this.speed);
      }
    }
    // steering. In the air: the velocity follows the keys (a quick, light hand), the body turns to the way he flies.
    if (this.air) {
      // (Tempest flies: a firm hand, up to his run speed whichever key, and he turns fast)
      const T4 = this.form === 3;
      if (want) { const top = T4 ? runV : run ? runV : Math.max(walkV, this.av.length()); const k = Math.min(1, dt * (T4 ? 4 : 1.6)); this.av.x += (mx * top - this.av.x) * k; this.av.y += (mz * top - this.av.y) * k; }
      else if (T4) this.av.multiplyScalar(Math.exp(-1.5 * dt));
      this.x += this.av.x * dt; this.z += this.av.y * dt; this.speed = this.av.length();
      if (want) { const tr = T4 ? 7 : 4; let d = Math.atan2(mx, mz) - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += Math.max(-tr * dt, Math.min(tr * dt, d)); }
    } else {
      let top = 0;
      if (want && !busy) top = this.ball ? 125 : (run ? runV : walkV);
      if (A && A.loop && want) this.act = null;
      // (up to speed in about a second when big, a third of that when small: the fast forms get there as quickly)
      const v = Math.max(top, this.speed, 5), acc = this.ball ? 125 / 1.5 : (top > this.speed ? v / (big ? 1 : 0.35) : v / (big ? 0.7 : 0.25));
      this.speed += Math.max(-acc * dt, Math.min(acc * dt, top - this.speed));
      if (want && !this.switching) {
        const tgt = Math.atan2(mx, mz); let d = tgt - this.face; d = Math.atan2(Math.sin(d), Math.cos(d));
        const turn = this.ball ? 1.6 : big ? 2.6 : 7;
        this.face += Math.max(-turn * dt, Math.min(turn * dt, d));
      }
      this.x += Math.sin(this.face) * this.speed * dt; this.z += Math.cos(this.face) * this.speed * dt;
    }
    // height: on the ground he follows it (a step up of a tenth of his height at most); off an edge, or launched, he
    // falls, and lands on whatever is under him, a street or a roof
    const step = this.h * 0.1;
    if (this.riseTo != null) {
      // rising up through a building to its roof (stuck inside: Space): straight up, through everything, then he stands
      this.y = Math.min(this.riseTo, this.y + this.riseV * dt); this.air = false; this.vy = 0;
      if (this.y >= this.riseTo) { this.riseTo = null; this.onRiseEnd?.(); }
    } else {
    if (!this.air) { const f = this.floor(this.y + step); if (f < this.y - step) { this.air = true; this.vy = 0; this.av.set(Math.sin(this.face) * this.speed, Math.cos(this.face) * this.speed); } else this.y = f; }
    if (this.air) {
      const g = A?.g || (big ? JUMP_G : 30), yPrev = this.y; this.vy -= g * dt; this.y += this.vy * dt;
      // the airborne frames follow the flight: up to the clip's highest pose by the top, then down towards landing
      if (J && A.phase === 'air') {
        const r = this.vy / A.vy0; A.a.time = r > 0 ? J.t0 + (J.tp - J.t0) * (1 - r) : J.tp + (J.t1 - J.tp) * 0.95 * Math.min(1, -r);
        // Tempest's leap: stretched long on the way up, back to shape by the top
        if (A.super) { const sy = 1 + 0.2 * Math.max(0, r), sx = 1 / Math.sqrt(sy); this.pivot.scale.set(sx, sy, sx); }
      }
      // (a surface he has come down through this frame counts: below where his feet were at its start)
      const f = this.floor(yPrev + 0.01);
      if (this.vy < 0 && this.y <= f) {
        this.y = f; this.vy = 0; this.air = false; this.pivot.scale.set(1, 1, 1);
        // (on landing the speed carries on along his facing)
        const fx = Math.sin(this.face), fz = Math.cos(this.face); this.speed = Math.max(0, this.av.x * fx + this.av.y * fz);
        if (J && A.phase === 'air') { A.phase = 'land'; A.a.paused = false; A.a.time = J.t1; A.a.timeScale = big ? 0.6 : 1; A.done = true; this.onLand?.(A.key, A); }
      }
    }
    }
    // the loop: idle, walk or run (a roll for the ball), timed to the ground speed
    if (!this.switching && !this.air && (!A || A.loop) && !(A && A.loop && !want)) {
      if (this.ball) { this.rolling = this.speed > 5; this.play(this.rolling ? 'ball_roll' : 'ball_idle', false, this.rolling ? this.speed / 125 : 1, 0.15); }
      else if (this.speed < 0.6 && !A) this.play(PRE[this.form] + 'idle', false, 1, 0.25);
      else if (!A) {
        const k = this.speed > (walkV + runV) / 2 ? 'run' : 'walk';
        const v = k === 'run' ? runV : walkV; this.play(PRE[this.form] + k, false, Math.max(0.35, Math.min(1.3, this.speed / v)), 0.25);
      }
    }
    M.mixer.update(dt);
    // the move's moment: a strike lands; the ball's bounce comes down (the other jumps land above)
    if (A && !A.done && A.a) {
      const t = A.a.time, d = A.a.getClip().duration;
      if (HIT[A.key] !== undefined && t >= HIT[A.key] * d) { A.done = true; this.onHit?.(A.key, A); }
      else if (!J && M.landT[A.name] !== undefined && t >= M.landT[A.name]) { A.done = true; this.onLand?.(A.key, A); }
    }
    // a one-off clip has run out: the next form takes over, or the loop comes back
    const cur = this.cur;
    // (not the poses held by hand: thrown, or in the air. three pauses a clip itself once it has played out.)
    if (cur && !this.toss && !(this.act?.a === cur && this.act.phase === 'air') && cur.loop === THREE.LoopOnce && cur.time >= cur.getClip().duration - 1e-4) {
      if (this.target !== null) { this.form = this.target; this.target = null; }
      const R = this.act?.a === cur ? this.act.resume : null; if (this.act?.a === cur) this.act = null;
      // (an air strike done, still in the air: back to the jump, its frames following the flight again)
      if (this.air && !this.ball && this.target === null) {
        const n = R ? R.name : PRE[this.form] + 'jump', a = this.play(n, true, 1, 0.1);
        if (a) { a.paused = true; a.time = M.air[n]?.tp ?? a.time; if (R) { R.a = a; this.act = R; } }
      } else this.play(this.ball ? (this.rolling ? 'ball_roll' : 'ball_idle') : PRE[this.form] + 'idle');
      M.mixer.update(0);
    }
    // Pulse smokes from the chest (and its gauntlets)
    if (this.form === 1 && !this.switching && this.onSmoke && (this.smokeT -= dt) <= 0) { this.smokeT = 0.12; this.onSmoke(M.bones.Chest1, M.bones.Hand25, M.bones.Hand32); }
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face;
  }
  kmh(name) { return this.m?.kmh[name] || 0; }
  // the ball's centre in the world: the Boulder node (at the ball's foot) carries the bounce of ball_jump
  ballCentre(out) { const b = this.m?.bones.Boulder; if (!b) return this.local(0, this.rollR, 0, out); this.root.updateMatrixWorld(); b.getWorldPosition(out); out.y += this.rollR; return out; }
  local(x, y, z, out = new THREE.Vector3()) { const c = Math.cos(this.face), s = Math.sin(this.face); return out.set(this.x + x * c + z * s, this.y + y, this.z - x * s + z * c); }
  fwd(out = new THREE.Vector3()) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }
  hide() { this.state = 'hidden'; this.root.visible = false; this.act = null; this.speed = 0; }
}

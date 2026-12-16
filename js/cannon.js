// cannon.js: Cannon, the clockwork robot (assets/cannon.*: 74 m to the top of his head, one rig, 13 clips). A box
// chassis on two short legs, a box head on a ringed neck, and two long segmented arms (13 links, 23 m) that windmill.
// He plays like a kaiju (he wrecks what his body meets), but outreaches and outhits them.
// Clips (seconds): smashLeft/Right 0.72, a double windmill, the arm out front at ~0.14 and ~0.49; headbutt 1.4 (the
// head lunges at 0.67); chargeUpPunch 3.4, the cannonball: a crouch, then at 1.2 s he fires himself forward, chassis
// first, legs trailing, and strikes at 1.725 (175 m on, per the clip's own note); the clip moves nothing, so the
// flight is added here. powerJumpStomp 2.0 (a 12 m hop in the rig, down at 1.38); jumpCharge 1.0 (the crouch),
// jump 1.0 (in the air, legs paddling, looped), land 0.32; idle, walk (200 km/h), run (375), dance, peacock.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityGlow } from './kaiju.js';

const LOOP = new Set(['idle', 'walk', 'run', 'dance', 'peacock']);
// when a strike is live (clip seconds): the limb is out front and moving fast; a kaiju it meets then is hit
export const STRIKE = { smashLeft: [[0.06, 0.22], [0.41, 0.57]], smashRight: [[0.06, 0.22], [0.41, 0.57]], headbutt: [[0.55, 0.85]], chargeUpPunch: [[1.2, 1.78]] };
// the one moment a move lands (clip seconds): the game's onHit
const IMPACT = { headbutt: 0.672, chargeUpPunch: 1.725, powerJumpStomp: 1.38 };
// (the flight: 800 m, its frames played at 0.35x, so ~1.5 s in the air at ~530 m/s)
export const BALL = { launch: 1.2, impact: 1.725, dist: 800, ts: 0.35 };
// the one-two: a click once a smash's first swing has passed (clip s) cuts into the other arm's at double speed;
// a click before that waits for it. Mashed, ~10 punches a second, each able to land.
const COMBO_AT = 0.16, COMBO_TS = 2.0;
// the cannonball's wind-up, held like the kaiju's charged punch: the crouch stops at 1.0 s and fills over 3 s; the
// flight goes 30% of the way on a quick hold, all 800 m on a full one
export const HOLD = { at: 1.0, full: 3, min: 0.3 };
// body spheres (bone, radius m, offset from the bone in its own frame): what he hits the city and the kaiju with.
// Chassis and head are boxes ~20 m and ~26 m on a side; the legs are short posts; three points down each arm.
const SPH = [['Chassis', 14, [0, 13, 0]], ['Head', 13, [0, 13, 0]], ['Leg_L', 5, [0, -6, 0]], ['Leg_R', 5, [0, -6, 0]],
  ['L_arm_4', 4, [0, 0, 0]], ['L_arm_8', 5, [0, 0, 0]], ['L_arm_12', 7, [0, 0, 0]], ['R_arm_4', 4, [0, 0, 0]], ['R_arm_8', 5, [0, 0, 0]], ['R_arm_12', 7, [0, 0, 0]]];
// which spheres a strike swings
export const LIMB = { smashLeft: /^L_arm/, smashRight: /^R_arm/, headbutt: /^Head/, chargeUpPunch: /./ };
const G = 30, JUMP_V = 55;
const FEET = { walk: [0.115, 0.12], run: [0.08, 0.09] }; // (the first footfall, and the time between footfalls, clip s) // (a jump: ~50 m up, ~3.7 s in the air)

export class Cannon {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    this.state = 'hidden'; this.x = 0; this.y = 0; this.z = 0; this.face = 0; this.speed = 0; this.act = null;
    this.m = null; this.cur = null; this.loading = null; this.h = 74;
    this.vy = 0; this.air = false; this.av = new THREE.Vector2(); this.push = new THREE.Vector2();
    // (what the kaiju code reads: no toss, no ball, never jumping in its sense, never climbing)
    this.toss = null; this.ball = false; this.rollR = 0; this.jumpY = 0; this.tailOn = false; this.flungT = 0; this.kb = new THREE.Vector3();
    this.cfg = { name: 'Cannon', label: 'Seb-bot', B: { TRUNK: ['Chassis', 'Leg_L', 'Leg_R'], TAIL: {}, LEG: ['Leg'] } };
    this.sph = [];
    // hooks, set by the game: a move's moment (name, act); a jump comes down; the floor under him
    this.onHit = null; this.onLand = null; this.floorAt = null;
  }
  get ready() { return !!this.m; }
  load() {
    if (this.loading) return this.loading;
    // (the geometry ships as base64 text: the artifact host serves no raw binary)
    return (this.loading = fetch('assets/cannon-buf.txt').then((r) => { if (!r.ok) throw new Error('cannon ' + r.status); return r.text(); }).then((t) => {
      const s = atob(t.replace(/\s+/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager();
      mgr.setURLModifier((url) => (url.endsWith('cannon.bin') ? blob : url));
      return new GLTFLoader(mgr).loadAsync('assets/cannon.json');
    }).then((g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; cityGlow(o.material); } });
      const M = { scene: g.scene, mixer: new THREE.AnimationMixer(g.scene), clips: {}, kmh: {}, bones: {} };
      for (const c of g.animations) M.clips[c.name] = c;
      for (const a of g.parser.json.animations) if (a.extras?.kmh) M.kmh[a.name] = a.extras.kmh;
      g.scene.traverse((o) => { M.bones[o.name] = o; });
      this.m = M; this.root.add(M.scene);
      this.sph = SPH.filter(([n]) => M.bones[n]).map(([n, r, o]) => ({ n, r, b: M.bones[n], o: new THREE.Vector3(...o), p: new THREE.Vector3(), q: new THREE.Vector3(), v: new THREE.Vector3(), cd: 0, init: false }));
      this.play('idle'); M.mixer.update(0);
      return this;
    }));
  }
  appear(x, z, face) {
    return this.load().then(() => {
      this.x = x; this.z = z; this.face = face; this.y = this.floor(); this.state = 'play'; this.root.visible = true;
      this.act = null; this.speed = 0; this.air = false; this.vy = 0; for (const S of this.sph) S.init = false;
      this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face;
    });
  }
  hide() { this.state = 'hidden'; this.root.visible = false; this.act = null; this.speed = 0; }
  floor() { return this.floorAt ? this.floorAt(this.x, this.z) : 0; }
  fwd(out = new THREE.Vector3()) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }
  local(x, y, z, out = new THREE.Vector3()) { const c = Math.cos(this.face), s = Math.sin(this.face); return out.set(this.x + x * c + z * s, this.y + y, this.z - x * s + z * c); }
  kmh(name) { return this.m?.kmh[name] || 0; }
  play(name, once = false, ts = 1, fade = 0) {
    const M = this.m, c = M?.clips[name]; if (!c) return null;
    if (!once && this.cur && this.cur.getClip() === c) { this.cur.timeScale = ts; return this.cur; }
    const prev = this.cur, a = M.mixer.clipAction(c).reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.timeScale = ts; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) { if (fade > 0) a.crossFadeFrom(prev, fade, false); else prev.stop(); }
    this.cur = a; return a;
  }
  // a move: idle loops (dance, peacock) give way to anything; in the air, a smash or headbutt cuts into the jump
  move(key, ts = 1, hold = false) {
    if (!this.m || this.state !== 'play' || this.downT > 0) return false;
    if (/^smash/.test(key) && /^smash/.test(this.act?.key)) {
      key = this.act.key === 'smashLeft' ? 'smashRight' : 'smashLeft'; // (a combo always swaps arms)
      if (this.act.a.time < COMBO_AT) { this.queued = key; return true; }
      return this.smash(key, COMBO_TS);
    }
    if (this.air && (key === 'smashLeft' || key === 'smashRight' || key === 'headbutt') && (!this.act || this.act.key === 'jump')) {
      const a = this.play(key, true, ts, 0.08); if (!a) return false;
      this.act = { key, name: key, a, done: false, loop: false, hitK: new Set(), air: true }; return true;
    }
    if (this.act && !LOOP.has(this.act.key)) return false;
    if (key === 'jump') { if (this.air) return false; this.act = { key, name: 'jumpCharge', a: this.play('jumpCharge', true, 2.2, 0.1), phase: 'crouch', done: false }; return true; }
    const loop = LOOP.has(key), a = this.play(key, !loop, ts, 0.12); if (!a) return false;
    // (the cannonball is named apart from the kaiju's charged push, whose lunge must not smash: his whole body does)
    this.act = { key, name: key === 'chargeUpPunch' ? 'cannonball' : key, a, done: false, loop, hitK: new Set() };
    if (key === 'chargeUpPunch') Object.assign(this.act, { holding: hold, charge: 0, pow: hold ? HOLD.min : 1 });
    return true;
  }
  // floored for t s: no moves, no walking; he sinks into the landing crouch and holds it
  down(t) { this.downT = t; this.queued = null; if (!this.air) { this.act = { key: 'land', name: 'land', a: this.play('land', true, 0.25, 0.08), done: true }; } }
  // let go of the wind-up: the power is set by how long it was held
  release() {
    const A = this.act; if (!A?.holding) return false;
    A.holding = false; A.pow = HOLD.min + (1 - HOLD.min) * Math.min(1, A.charge / HOLD.full); return true;
  }
  // the wind-up's fill, 0..1 (-1: not winding up)
  get charge() { const A = this.act; return A?.holding ? Math.min(1, A.charge / HOLD.full) : -1;
  }
  smash(key, ts) {
    const air = this.act?.air || this.air, a = this.play(key, true, ts, 0.05); if (!a) return false;
    this.act = { key, name: key, a, done: false, loop: false, hitK: new Set(), air }; this.queued = null;
    if (!air) this.push.set(Math.sin(this.face) * 14, Math.cos(this.face) * 14); // (each combo punch steps him in after it)
    return true;
  }
  // which spheres are striking now (null: none): a smash's arm, the headbutt's head, the whole body in the cannonball
  striking() {
    const A = this.act, W = A && STRIKE[A.key]; if (!W) return null;
    const t = A.a.time; return W.some(([a, b]) => t >= a && t <= b) ? LIMB[A.key] : null;
  }
  get flying() { const A = this.act; return !!A && A.key === 'chargeUpPunch' && A.a.time >= BALL.launch && A.a.time < BALL.impact; }
  update(dt, mx = 0, mz = 0, run = false) {
    const M = this.m; if (!M || this.state !== 'play') return;
    if (this.push.lengthSq() > 0.01) { this.x += this.push.x * dt; this.z += this.push.y * dt; this.push.multiplyScalar(Math.exp(-4 * dt)); } else this.push.set(0, 0);
    this.clock = (this.clock || 0) + dt; // (his own game time: the floor counter's 15 s window, paused with the game)
    if (this.downT > 0) { this.downT -= dt; mx = mz = 0; }
    const A = this.act, ml = Math.hypot(mx, mz), want = ml > 0.1; if (want) { mx /= ml; mz /= ml; }
    const walkV = this.kmh('walk') / 3.6, runV = this.kmh('run') / 3.6;
    // the jump: the crouch clip, then up, the air clip looping till he lands
    if (A && A.phase === 'crouch' && A.a.time >= 0.85) {
      this.vy = JUMP_V; this.air = true; this.av.set(Math.sin(this.face) * this.speed, Math.cos(this.face) * this.speed);
      A.phase = 'air'; A.name = 'jump'; A.a = this.play('jump', false, 1, 0.1);
    }
    const busy = A && !A.loop && A.key !== 'jump';
    if (A && A.key === 'chargeUpPunch') {
      // the cannonball: aimed while he crouches, then fired straight ahead; the clip moves nothing, so the flight is here
      const t = A.a.time;
      if (t < BALL.launch && want) { let d = Math.atan2(mx, mz) - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += Math.max(-2 * dt, Math.min(2 * dt, d)); }
      if (A.holding) { A.charge += dt; if (t >= HOLD.at) A.a.time = HOLD.at; }
      const fly = t >= BALL.launch && t < BALL.impact; A.a.timeScale = A.holding && t >= HOLD.at ? 0 : fly ? BALL.ts : 1;
      this.speed = fly ? (BALL.dist * A.pow / (BALL.impact - BALL.launch)) * BALL.ts : 0;
      this.x += Math.sin(this.face) * this.speed * dt; this.z += Math.cos(this.face) * this.speed * dt;
    } else if (this.air) {
      // (in the air: the velocity follows the keys, gently; he turns to the way he flies)
      if (want) { const top = run ? runV : Math.max(walkV, this.av.length()), k = Math.min(1, dt * 1.2); this.av.x += (mx * top - this.av.x) * k; this.av.y += (mz * top - this.av.y) * k; }
      this.x += this.av.x * dt; this.z += this.av.y * dt; this.speed = this.av.length();
      if (want) { let d = Math.atan2(mx, mz) - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += Math.max(-3 * dt, Math.min(3 * dt, d)); }
    } else {
      const top = want && !busy ? (run ? runV : walkV) : 0;
      if (A && A.loop && want) this.act = null;
      // (up to speed in about a second; he stops in about half that)
      const acc = top > this.speed ? Math.max(top, 20) / 1 : Math.max(this.speed, 20) / 0.5;
      this.speed += Math.max(-acc * dt, Math.min(acc * dt, top - this.speed));
      if (want && !busy) { let d = Math.atan2(mx, mz) - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += Math.max(-2.6 * dt, Math.min(2.6 * dt, d)); }
      this.x += Math.sin(this.face) * this.speed * dt; this.z += Math.cos(this.face) * this.speed * dt;
    }
    // height: on the ground (he wades in water); in the air he falls and lands on the ground again
    const f = this.floor();
    if (!this.air) this.y = f;
    else {
      this.vy -= G * dt; this.y += this.vy * dt;
      if (this.vy < 0 && this.y <= f) {
        this.y = f; this.vy = 0; this.air = false;
        const fx = Math.sin(this.face), fz = Math.cos(this.face); this.speed = Math.max(0, this.av.x * fx + this.av.y * fz);
        // (an air strike still swinging carries on; a plain jump lands)
        if (this.act?.key === 'jump') this.act = { key: 'land', name: 'land', a: this.play('land', true, 1, 0.05), done: true };
        this.onLand?.('jump');
      }
    }
    // the loop: idle, walk or run, timed to the ground speed
    const B = this.act;
    if (!this.air && (!B || B.loop) && !(B && B.loop && !want)) {
      if (this.speed < 0.6 && !B) this.play('idle', false, 1, 0.25);
      else if (!B) { const k = this.speed > (walkV + runV) / 2 ? 'run' : 'walk', v = k === 'run' ? runV : walkV; this.play(k, false, Math.max(0.35, Math.min(1.4, this.speed / v)), 0.25); }
    }
    M.mixer.update(dt);
    // footfalls: walk and run each put 6-8 quick steps in their 0.72 s, alternating feet (measured off the leg bones)
    { const c = this.cur, F = c && FEET[c.getClip().name]; if (F && !this.air) { const ph = Math.floor((((c.time - F[0]) % 0.72) + 0.72) % 0.72 / F[1]); if (ph !== this.stepPh) { if (this.stepPh !== undefined) this.onStep?.(ph % 2 ? 'Leg_R' : 'Leg_L'); this.stepPh = ph; } } else this.stepPh = undefined; }
    if (this.queued && /^smash/.test(this.act?.key) && this.act.a.time >= COMBO_AT) this.smash(this.queued, COMBO_TS);
    else if (this.queued && !/^smash/.test(this.act?.key)) this.queued = null;
    if (B && !B.done && B.a && IMPACT[B.key] !== undefined && B.a.time >= IMPACT[B.key]) { B.done = true; this.onHit?.(B.key, B); }
    // a one-off clip has run out: in the air, back to the air clip; else the loop comes back
    const cur = this.cur;
    if (cur && cur.loop === THREE.LoopOnce && cur.time >= cur.getClip().duration - 1e-4 && !(this.act?.phase === 'crouch')) {
      if (this.act?.a === cur) this.act = null;
      if (this.air) this.act = { key: 'jump', name: 'jump', a: this.play('jump', false, 1, 0.1), phase: 'air', done: false };
      else this.play('idle', false, 1, 0.2);
      M.mixer.update(0);
    }
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face;
    // the body spheres, and how fast each moves (the city and the kaiju meet him through these)
    this.root.updateMatrixWorld(true);
    for (const S of this.sph) { S.q.copy(S.p); S.b.localToWorld(S.p.copy(S.o)); if (!S.init) { S.q.copy(S.p); S.init = true; } S.v.copy(S.p).sub(S.q).divideScalar(Math.max(dt, 1e-3)); }
  }
}

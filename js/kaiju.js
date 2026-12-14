// kaiju.js: Crestback, the first kaiju (assets/crestback.json + 3 jpg textures: 74 m tall, skinned, 12 animations).
// rise(x, z, yaw) plays its first appearance: the water boils, the crest breaks the surface bent forward, the ships
// rock, it straightens streaming water and roars, then idles in the basin. The water sheet is opaque, so whatever
// is still below WATER_Y is simply hidden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WATER_Y, groundHeight, isWater } from './world.js';
import { waterRipple } from './materials.js';

const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const HEIGHT = 74, DEPTH = 95; // (how far under the floor it starts)
const JUMP = 45; // (jump height: its shoulders)
const WADE = WATER_Y - 30; // (its feet, standing in open water: about half of it under)
const SPH = [['Ankle_L', 7], ['Ankle_R', 7], ['Knee_L', 9], ['Knee_R', 9], ['Hip_L', 11], ['Hip_R', 11], ['Pelvis', 15], ['Chest', 16], ['Neck', 11], ['Skull', 10],
  ['Elbow_L', 7], ['Elbow_R', 7], ['Wrist_L', 7], ['Wrist_R', 7], ['Tail_02', 10], ['Tail_05', 8], ['Tail_08', 7], ['Tail_10', 6]];
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const STRIDE = 1.3; // long legs: fore-aft stretch of the clip's foot motion
const WALK = 72, RUN = 105; // m/s (buildings slow it down: see main.js kSphereHits)

export class Kaiju {
  constructor(scene, fx, port, audio) {
    this.scene = scene; this.fx = fx; this.port = port; this.audio = audio;
    this.state = 'hidden'; this.t = 0; this.cine = false; this.ready = false; this.longLegs = true;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
  }
  // fetch the model only when it is first needed (it is ~4 MB)
  load() {
    if (this.loading) return this.loading;
    // (the geometry buffer ships as base64 text, since the artifact host serves no raw binary; it is decoded here
    // and handed to the loader in place of crestback.bin)
    return (this.loading = fetch('assets/crestback-buf.txt').then((r) => r.text()).then((t) => {
      const s = atob(t.replace(/\s+/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager();
      mgr.setURLModifier((url) => (url.endsWith('crestback.bin') ? blob : url));
      return new GLTFLoader(mgr).loadAsync('assets/crestback.json');
    }).then((g) => {
      const m = g.scene;
      this.bone = {}; this.rest = {}; m.traverse((o) => { if (o.isBone) this.rest[o.name] = o.position.clone(); if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } if (o.isBone) this.bone[o.name] = o; }); this.skull = this.bone.Skull;
      // the body as spheres on bones (radius in metres): what it hits the city, the port and the traffic with
      this.sph = SPH.filter(([n]) => this.bone[n]).map(([n, r]) => ({ n, r, b: this.bone[n], p: new THREE.Vector3(), q: new THREE.Vector3(), v: new THREE.Vector3(), cd: 0, init: false }));
      this.root.add(m); this.mixer = new THREE.AnimationMixer(m);
      this.acts = {}; for (const c of g.animations) this.acts[c.name] = this.mixer.clipAction(c);
      this.acts.roar.setLoop(THREE.LoopOnce, 1); this.acts.roar.clampWhenFinished = true;
      this.ready = true;
    }).catch((e) => { this.loading = null; throw e; }));
  }
  stride() { return this.longLegs ? STRIDE : 1; } // (a longer step covers more ground: the clip runs slower for the same speed)
  play(name, fade = 0.4, speed = 1, force = false) {
    const a = this.acts?.[name]; if (!a) return;
    if (a === this.cur && !force) { a.timeScale = speed; return; }
    if (a === this.cur) { a.stop(); }
    a.reset(); a.timeScale = speed; a.play(); if (this.cur && this.cur !== a) a.crossFadeFrom(this.cur, fade, false); this.cur = a;
  }
  // world position of a bone, or of a point in the kaiju's own frame (x right, y up, z forward)
  bonePos(name, out = _v) { this.root.updateMatrixWorld(); return this.bone[name].getWorldPosition(out); }
  local(x, y, z, out = _v) { const c = Math.cos(this.face), s = Math.sin(this.face); return out.set(this.x + x * c + z * s, this.root.position.y + y, this.z - x * s + z * c); }
  fwd(out = _w) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }

  // ---------- playable ----------
  // WASD steer it (relative to the camera), Shift runs. It is heavy: it turns slowly and takes a while to get going.
  enter() { this.tailOn = false; this.turnW = 0; this.legYaw = 0; this.legBack = false; this.bank = 0; this.state = 'play'; this.cine = false; this.face = this.mdir = this.yaw; this.speed = 0; this.act = null; this.stepPh = 0; this.play('idle', 0.4); }
  exit() { this.legYaw = 0; this.tailOn = false; this.root.rotation.y = this.face; this.state = 'stand'; this.yaw = this.face; this.act = null; this.speed = 0; this.play('idle', 0.5); }
  // a one-shot move. hits: [[animTime, fn], ...] fire once as the clip passes them; holdAt: the clip pauses there
  // while this.act.holding is true (the charged punch's wind-up)
  move(name, hits = [], speed = 1, holdAt = 0) {
    if (this.state !== 'play' || this.act) return false;
    const a = this.acts[name]; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.play(name, 0.15, speed, true);
    this.act = { name, a, D: a.getClip().duration, hits: hits.map(([t, fn]) => ({ t, fn, done: false })), holdAt, holding: !!holdAt, speed };
    return true;
  }
  release() { if (this.act?.holding) { this.act.holding = false; const a = this.act.a; a.timeScale = this.act.speed; if (a.time < this.act.holdAt) a.time = this.act.holdAt; } }
  control(dt, mx, mz, run, faceYaw = this.face) {
    const A = this.act;
    if (A) {
      const a = A.a; if (A.holding && a.time >= A.holdAt) { a.time = A.holdAt; a.timeScale = 0; A.charge = (A.charge || 0) + dt; }
      for (const h of A.hits) if (!h.done && a.time >= h.t) { h.done = true; h.fn(this, A); }
      if (!A.holding && a.time >= A.D - 0.02) this.act = null;
    }
    // steering: the body turns (slowly) to the camera's heading; W/S walk along it, A/D strafe across it. The path
    // swings round faster than the body, so a strafe does not have to wait for a turn
    const want = Math.hypot(mx, mz) > 0.1, slow = A && !A.free ? 0.55 : 1, f0 = this.face;
    if (want) {
      let d = faceYaw - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); const tr = (run ? 2.0 : 2.8) * dt * Math.max(0.6, slow); this.face += Math.max(-tr, Math.min(tr, d));
      let m = Math.atan2(mx, mz) - this.mdir; m = Math.atan2(Math.sin(m), Math.cos(m)); const mr = 6 * dt; this.mdir += Math.max(-mr, Math.min(mr, m));
    } else this.mdir = this.speed < 1 ? this.face : this.mdir;
    const side = Math.abs(Math.sin(this.mdir - this.face)), back = Math.cos(this.mdir - this.face) < -0.3;
    const top = want ? (run && !back ? RUN : WALK) * slow * (1 - 0.4 * side) * (back ? 0.5 : 1) : 0;
    this.speed += Math.max(-70 * dt, Math.min((run ? 75 : 60) * dt, top - this.speed));
    // legs: the hips turn toward the way it is actually going (up to 75 deg); going backward, they face ahead and the
    // walk runs in reverse. update() twists the chest back round to the camera's heading.
    { const a = Math.atan2(Math.sin(this.mdir - this.face), Math.cos(this.mdir - this.face)); this.legBack = this.speed > 3 && Math.abs(a) > 1.9;
      const tgt = this.speed < 3 ? 0 : Math.max(-1.3, Math.min(1.3, this.legBack ? Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)) : a));
      this.legYaw += (tgt - this.legYaw) * Math.min(1, dt * 6); }
    this.turnW += ((Math.atan2(Math.sin(this.face - f0), Math.cos(this.face - f0)) / Math.max(dt, 1e-3)) - this.turnW) * Math.min(1, dt * 6);
    this.x += Math.sin(this.mdir) * this.speed * dt; this.z += Math.cos(this.mdir) * this.speed * dt;
    this.root.position.x = this.x; this.root.position.z = this.z; this.root.rotation.y = this.face;
    if (!this.act) {
      if (this.speed < 0.8) this.play('idle', 0.4);
      else if (this.speed < WALK + 4 || this.legBack) this.play('walk', 0.25, Math.min(2.5, Math.max(0.8, this.speed / (26 * this.stride()))) * (this.legBack ? -1 : 1));
      else this.play('run', 0.25, Math.min(2.7, this.speed / (38 * this.stride())));
      // footfalls: two per cycle
      const c = this.cur, D = c.getClip().duration;
      if (c !== this.acts.idle) { const ph = Math.floor(c.time / (D / 2)); if (ph !== this.stepPh) { this.stepPh = ph; this.onStep?.(this, ph % 2 ? 'Ankle_R' : 'Ankle_L'); } }
    }
  }
  // the strafe: the whole body turns legYaw toward the path (so the legs step along it), then the spine and chest
  // turn back by half of it each, about the world's up axis, so the chest and head keep facing ahead
  twist() {
    this.root.rotation.y = this.face + this.legYaw; this.root.updateMatrixWorld();
    for (const n of ['Spine', 'Chest']) {
      const b = this.bone[n]; if (!b) continue; (this.tw ||= []).push([b, b.quaternion.clone()]);
      b.parent.getWorldQuaternion(_q1); _q2.setFromAxisAngle(_up, -this.legYaw * 0.5);
      b.quaternion.premultiply(_q3.copy(_q1).invert().multiply(_q2).multiply(_q1)); b.updateMatrixWorld(true);
    }
  }
  // long legs (L toggles, for comparison with the model as made). The rig moves knee, hock and ankle by translation
  // (a deep zig-zag: hip at 22 m, knee 8 m forward, hock 11 m back). After the clip poses them, each joint's rest
  // offset is made longer and straighter (vertical x1.4, fore-aft x0.65) and the clip's motion about it is stretched
  // fore-aft by STRIDE (a longer reach per step); the pelvis rises by what the legs gained, so the feet still land.
  stretchLegs() {
    const P = this.bone.Pelvis; if (!P) return;
    if (!this.legRest) { this.legRest = []; for (const s of ['L', 'R']) for (const n of ['Knee_', 'Hock_', 'Ankle_']) { const b = this.bone[n + s]; if (b) this.legRest.push([b, this.rest[b.name]]); } }
    this.lg = [[P, P.position.clone()]];
    let rise = 0;
    for (const [b, r] of this.legRest) {
      this.lg.push([b, b.position.clone()]);
      const dx = b.position.x - r.x, dy = b.position.y - r.y, dz = b.position.z - r.z;
      b.position.set(r.x + dx, r.y * 1.4 + dy * 1.15, r.z * 0.65 + dz * STRIDE);
      rise -= r.y * 0.4;
    }
    P.position.y += rise / 2; // (two legs, one pelvis)
  }
  wet() { return isWater(this.x, this.z) && !this.port.inQuay(this.x, this.z) && groundHeight(this.x, this.z) < WATER_Y - 1; }
  head(out = _v) { if (!this.skull) return out.set(this.x, HEIGHT, this.z); this.root.updateMatrixWorld(); return this.skull.getWorldPosition(out); }
  async rise(x, z, yaw = 0) {
    await this.load();
    this.x = x; this.z = z; this.yaw = yaw; this.floor = this.wet() ? WADE : groundHeight(x, z);
    this.state = 'rise'; this.t = 0; this.cine = true; this.root.visible = true; this.surged = 0; this.roared = false;
    this.root.position.set(x, this.floor - DEPTH, z); this.root.rotation.set(0, yaw, 0);
    this.cur = null; this.play('idle', 0);
  }
  skip() { if (this.state === 'rise') this.t = Math.max(this.t, 6.3); this.cine = false; }
  // water running off it as it comes up: white drops from random heights round the body, falling to the surface
  stream(n) {
    const f = this.fx.dust, top = this.root.position.y + HEIGHT;
    for (let k = 0; k < n; k++) {
      const h = WATER_Y + Math.random() * Math.max(0, top - WATER_Y), a = Math.random() * 6.28, r = 12 + Math.random() * 12;
      f.spawn(this.x + Math.cos(a) * r, h, this.z + Math.sin(a) * r, Math.cos(a) * 2, -2 - Math.random() * 4, Math.sin(a) * 2, 2.5 + Math.random() * 3, 2, 0.6, 1.2 + Math.random(), 0.88, 0.92, 0.94, 9.8);
    }
  }
  spray(n, R, up) {
    const f = this.fx.dust;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, r = Math.random() * R, sp = 4 + Math.random() * 10;
      f.spawn(this.x + Math.cos(a) * r, WATER_Y + 1, this.z + Math.sin(a) * r, Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp, 4 + Math.random() * 5, 5, 0.7, 1.5 + Math.random() * 1.5, 0.9, 0.94, 0.96, 9.8);
    }
  }
  update(dt, listener) {
    if (this.state === 'hidden' || !this.ready) return;
    this.t += dt; const t = this.t;
    this.dist = listener ? listener.distanceTo(_w.set(this.x, 30, this.z)) : 300;
    let y = this.floor, lean = 0;
    if (this.state === 'rise') {
      // 0-1 s the water boils; 0.7-3.3 s it comes up bent forward, crest first, a wave shed every 0.4 s;
      // 3.4 s it straightens and roars; 7.2 s done
      const r = sstep((t - 0.7) / 2.6), str = sstep((t - 2.3) / 1.2);
      y = this.floor - DEPTH * (1 - r); lean = 0.5 * (1 - str);
      if (t < 1 && Math.random() < dt * 30) this.spray(2, 30, 4); // (the boil)
      if (t < 1 && Math.random() < dt * 4) waterRipple(this.x + (Math.random() - 0.5) * 50, this.z + (Math.random() - 0.5) * 50, 0.6 + t * 0.5);
      if (t > 1.3 && t < 3.2 && (this.wv = (this.wv || 0) - dt) <= 0) { this.wv = 0.4; waterRipple(this.x + (Math.random() - 0.5) * 20, this.z + (Math.random() - 0.5) * 20, 1.4 + Math.random() * 0.6); }
      if (this.surged < 1 && t > 0.2) { this.surged = 1; this.port.surge(this.x, this.z, 0.3); this.onRumble?.(this); }
      if (this.surged < 2 && t > 1) { this.surged = 2; this.port.surge(this.x, this.z, 1.3); this.spray(45, 28, 22); waterRipple(this.x, this.z, 3); waterRipple(this.x, this.z, 2, 0.7); waterRipple(this.x + 15, this.z - 10, 1.5, 1.6); this.onBreach?.(this); }
      if (t > 1 && t < 6) this.stream(Math.round(dt * 90));
      if (!this.roared && t > 3.4) { this.roared = true; this.play('roar', 0.5, 0.8); this.onRoar?.(this); this.port.surge(this.x, this.z, 0.5); waterRipple(this.x, this.z, 1.2); }
      if (this.roared && t > 6.4) this.play('idle', 0.8);
      if (t > 7.2) { this.state = 'stand'; this.cine = false; this.onRisen?.(this); }
    } else if (this.state === 'play') {
      // in open water it wades chest-deep (the sea floor is far too shallow for it otherwise); on land, its feet
      const g = groundHeight(this.x, this.z), quay = this.port.inQuay(this.x, this.z), fl = quay ? Math.max(g, 0) : this.wet() ? WADE : g;
      this.floor += (fl - this.floor) * Math.min(1, dt * (fl < this.floor ? 1.2 : 3)); y = this.floor;
      // the jump (Space): the stomp clip, slowed, carried up to shoulder height on an arc and slammed down at 1.4 s
      const A = this.act; this.jumpY = 0;
      if (A?.name === 'powerJumpStomp') { const u = (A.a.time - 0.5) / 0.9; if (u > 0 && u < 1) this.jumpY = JUMP * Math.sin(Math.PI * u) ** 0.8; }
      y += this.jumpY;
    }
    // at speed it hunches forward like a thing hunting, banks into turns and bobs on each footfall (a predator, not a waddle)
    if (this.state === 'play') { const v = Math.min(1, this.speed / RUN), c = this.cur?.time ?? 0, D = this.cur?.getClip().duration || 1; lean = 0.2 * v * v; this.bank += ((-this.turnW * 0.09 * v) - this.bank) * Math.min(1, dt * 5); y -= Math.abs(Math.sin(c / D * Math.PI * 2)) * 1.6 * v; }
    this.root.rotation.order = 'YXZ'; this.root.position.y = y; this.root.rotation.x = lean; this.root.rotation.z = this.state === 'play' ? this.bank : 0;
    if (this.tw) { for (const [b, q] of this.tw) b.quaternion.copy(q); this.tw = null; } // (undo last frame's twist: a clip may not key these bones)
    if (this.lg) { for (const [b, v] of this.lg) b.position.copy(v); this.lg = null; } // (and last frame's leg stretch)
    this.mixer.update(dt);
    if (this.longLegs) this.stretchLegs();
    if (this.state === 'play' && Math.abs(this.legYaw) > 0.01) this.twist();
    if (this.state === 'play') {
      this.root.updateMatrixWorld();
      for (const S of this.sph) { S.q.copy(S.p); S.b.getWorldPosition(S.p); if (!S.init) { S.q.copy(S.p); S.init = true; } S.v.copy(S.p).sub(S.q).divideScalar(Math.max(dt, 1e-3)); }
      // a wake: while it wades, rings shed from its legs, closer together the faster it goes
      this.wakeT = (this.wakeT || 0) - dt;
      if (this.wakeT <= 0 && this.speed > 2 && this.wet()) { this.wakeT = Math.max(0.12, 0.5 - this.speed / 120); const c = Math.cos(this.face), sn = Math.sin(this.face), side = (this.wk = -(this.wk || 1)) * 9; waterRipple(this.x + side * c + sn * 8, this.z - side * sn + c * 8, 0.35 + this.speed / 70); }
    }
  }
  // camera for the rise: low on the water off its front quarter, a slow push in, looking up at it
  camera(cam) {
    const t = this.t, h = this.head(_w), a = this.yaw - 0.6 + t * 0.024, d = 240 - t * 9.5;
    cam.position.set(this.x + Math.sin(a) * d, WATER_Y + 16 + t * 2.5, this.z + Math.cos(a) * d);
    cam.lookAt(_v.set(this.x, Math.max(WATER_Y + 12, h.y - 14), this.z));
  }
}

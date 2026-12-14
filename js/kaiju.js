// kaiju.js: Crestback, the first kaiju (assets/crestback.json + 3 jpg textures: 74 m tall, skinned, 14 animations incl. walk, gallop, strafe L/R).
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
const WALK = 27.8, RUN = 83.3, STRAFE = 16, BACK = 13; // m/s: walk 100 km/h, gallop 300 km/h (the clips' own paces: 26.6 and 80) // m/s (buildings slow it down: see main.js kSphereHits)

export class Kaiju {
  constructor(scene, fx, port, audio) {
    this.scene = scene; this.fx = fx; this.port = port; this.audio = audio;
    this.state = 'hidden'; this.t = 0; this.cine = false; this.ready = false; this.jumpT = -1;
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
  enter() { this.jumpT = -1; this.tailOn = false; this.state = 'play'; this.cine = false; this.face = this.mdir = this.yaw; this.speed = 0; this.act = null; this.stepPh = 0; this.play('idle', 0.4); }
  exit() { this.jumpT = -1; this.tailOn = false; this.root.rotation.y = this.face; this.state = 'stand'; this.yaw = this.face; this.act = null; this.speed = 0; this.play('idle', 0.5); }
  // a one-shot move. hits: [[animTime, fn], ...] fire once as the clip passes them; holdAt: the clip pauses there
  // while this.act.holding is true (the charged punch's wind-up)
  move(name, hits = [], speed = 1, holdAt = 0) {
    if (this.state !== 'play' || this.act) return false;
    const a = this.acts[name]; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.play(name, 0.15, speed, true);
    this.act = { name, a, D: a.getClip().duration, hits: hits.map(([t, fn]) => ({ t, fn, done: false })), holdAt, holding: !!holdAt, speed };
    return true;
  }
  release() { if (this.act?.holding) { this.act.holding = false; const a = this.act.a; a.timeScale = this.act.relSpeed ?? this.act.speed; if (a.time < this.act.holdAt) a.time = this.act.holdAt; } }
  control(dt, mx, mz, run, faceYaw = this.face) {
    const A = this.act;
    if (A) {
      const a = A.a; if (A.holding) { A.charge = (A.charge || 0) + dt / (this.bTime || 1); if (a.time >= A.holdAt) { a.time = A.holdAt; a.timeScale = 0; } } // (charge counts from the press, in real time even in bullet time)
      for (const h of A.hits) if (!h.done && a.time >= h.t) { h.done = true; h.fn(this, A); }
      if (!A.holding && a.time >= A.D - 0.02) this.act = null;
    }
    // steering: the body turns to the camera's heading; the path (mdir) swings round faster, so a strafe starts at once
    const want = Math.hypot(mx, mz) > 0.1, slow = A && !A.free ? 0.55 : 1;
    if (want) {
      let d = faceYaw - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); const tr = (run ? 2.0 : 2.8) * dt * Math.max(0.6, slow); this.face += Math.max(-tr, Math.min(tr, d));
      let m = Math.atan2(mx, mz) - this.mdir; m = Math.atan2(Math.sin(m), Math.cos(m)); const mr = 6 * dt; this.mdir += Math.max(-mr, Math.min(mr, m));
    } else this.mdir = this.speed < 1 ? this.face : this.mdir;
    // gait from the path's angle to the facing: ahead (walk / gallop), sideways (the strafe clips) or back (walk reversed)
    const a = Math.atan2(Math.sin(this.mdir - this.face), Math.cos(this.mdir - this.face)), ca = Math.cos(a);
    const mode = Math.abs(Math.sin(a)) > 0.75 ? 'side' : ca < 0 ? 'back' : 'fwd';
    const top = !want ? 0 : (mode === 'side' ? STRAFE : mode === 'back' ? BACK : run ? RUN : WALK) * slow;
    const acc = top > WALK + 1 ? 75 : 40;
    this.speed += Math.max(-70 * dt, Math.min(acc * dt, top - this.speed));
    this.x += Math.sin(this.mdir) * this.speed * dt; this.z += Math.cos(this.mdir) * this.speed * dt;
    this.root.position.x = this.x; this.root.position.z = this.z; this.root.rotation.y = this.face;
    if (!this.act) {
      // each clip plays at the rate that keeps its planted foot still on the ground (natural speeds measured from the
      // clips: walk 26.6, gallop 80, strafe 10.7 m/s); the gallop takes over from the walk above 45 m/s
      const v = this.speed, cl = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
      if (v < 0.8) this.play('idle', 0.4);
      else if (mode === 'side') this.play(a > 0 ? 'strafeLeft' : 'strafeRight', 0.25, cl(v / 10.7, 0.6, 1.8));
      else if (mode === 'back') this.play('walk', 0.3, -cl(v / 26.6, 0.5, 1.6));
      else {
        // a gallop slowed by a building keeps galloping, slower and slower, for up to 1.5 s before it stands up to a walk
        if (v >= 46) this.gHold = 1.5; else this.gHold = Math.max(0, (this.gHold || 0) - dt);
        if (v >= 46 || (this.cur === this.acts.run && this.gHold > 0 && v > 4)) this.play('run', 0.3, cl(v / 80, 0.3, 1.5));
        else this.play('walk', 0.4, cl(v / 26.6, 0.5, 1.8));
      }
      // footfalls: two per cycle
      const c = this.cur, D = c.getClip().duration;
      if (c !== this.acts.idle) { const ph = Math.floor(c.time / (D / 2)); if (ph !== this.stepPh) { this.stepPh = ph; this.onStep?.(this, ph % 2 ? 'Ankle_R' : 'Ankle_L'); } }
    }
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
      // the jump arc runs on its own clock (jumpT, in stomp-clip seconds), so a move started in the air (the charged
      // push) carries on along it. While a charge is held it rises on to the top and hangs there until released.
      const A = this.act; this.jumpY = 0;
      if (this.jumpT >= 0) {
        if (A?.name === 'powerJumpStomp') this.jumpT = A.a.time;
        else this.jumpT += dt * (A?.holding ? (this.jumpT < 0.95 ? 0.6 : 0) : 1); // (a held charge stalls the fall at the top)
        const u = (this.jumpT - 0.5) / 0.9;
        if (u >= 1) { this.jumpT = -1; if (A?.name !== 'powerJumpStomp') this.onLand?.(this); }
        else if (u > 0) this.jumpY = JUMP * Math.sin(Math.PI * u) ** 0.8;
      }
      y += this.jumpY;
    }
    this.root.rotation.order = 'YXZ'; this.root.position.y = y; this.root.rotation.x = lean; this.root.rotation.z = 0;
    this.mixer.update(dt);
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

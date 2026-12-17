// kaiju.js: Crestback, the first kaiju (assets/crestback.json + 3 jpg textures: 74 m tall, skinned, 14 animations incl. walk, gallop, strafe L/R).
// rise(x, z, yaw) plays its first appearance: the water boils, the crest breaks the surface bent forward, the ships
// rock, it straightens streaming water and roars, then idles in the basin. The water sheet is opaque, so whatever
// is still below WATER_Y is simply hidden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WATER_Y, groundHeight, isWater } from './world.js';
import { waterRipple, U } from './materials.js';
// at night the city lights them (faked: no light reaches only the kaiju): a warm sodium uplight from the streets,
// strongest on what faces down, and a cool rim on the silhouette against the sky. Scaled by U.night.
export const cityGlow = (mats) => { for (const m of [mats].flat()) { if (!m || m.userData.glow) continue; m.userData.glow = true;
  m.onBeforeCompile = (sh) => { sh.uniforms.uNight = U.night;
    sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      { vec3 nw = inverseTransformDirection(normal, viewMatrix); float up = 0.55 + 0.45 * max(0.0, -nw.y) + 0.15 * (1.0 - abs(nw.y));
        float rim = pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 2.5);
        outgoingLight += uNight * (diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * up * 0.055 + vec3(0.30, 0.42, 0.75) * rim * 0.022); }
      #include <opaque_fragment>`); }; m.needsUpdate = true; } };

const G = 110; // the climber's gravity (m/s²): well over real, so a 45 m jump takes ~1.8 s, not 6
// the size of the kaiju whose move is landing right now (main.js scales the move's reach and blast by it)
export const ACT = { k: 1 };
const REACH0 = 27.4; // root to wall while clinging, at full size: where Cinder's hands and feet sit in the wall clips (times its k)
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _M1 = new THREE.Matrix4(), _M2 = new THREE.Matrix4(), _ca = new THREE.Vector3(), _cp = new THREE.Vector3();
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sq = new THREE.Quaternion(), _sr = new THREE.Quaternion(), _sp = new THREE.Quaternion(), _se = new THREE.Euler();
const HEIGHT = 74, DEPTH = 95; // (how far under the floor it starts)
const JUMP = 45; // (jump height: its shoulders)
const WADE = WATER_Y - 30; // (its feet, standing in open water: about half of it under)
const CREST_SPH = [['Ankle_L', 7], ['Ankle_R', 7], ['Knee_L', 9], ['Knee_R', 9], ['Hip_L', 11], ['Hip_R', 11], ['Pelvis', 15], ['Chest', 16], ['Neck', 11], ['Skull', 10],
  ['Elbow_L', 7], ['Elbow_R', 7], ['Wrist_L', 7], ['Wrist_R', 7], ['Tail_02', 10], ['Tail_05', 8], ['Tail_08', 7], ['Tail_10', 6]];
// each character: its files, body spheres, bone names main.js asks for, speeds (m/s) and its clips' natural paces
// (the planted foot's speed, measured). Crestback: walk 100 km/h, gallop 300 (paces 26.6 and 80).
export const CREST = { name: 'Crestback', label: 'Stompa', file: 'crestback', sph: CREST_SPH, B: { WL: 'Wrist_L', WR: 'Wrist_R', JAW: 'Jaw', HEAD: 'Skull', AL: 'Ankle_L', AR: 'Ankle_R', LEG: ['Ankle', 'Knee'], TRUNK: ['Pelvis', 'Chest', 'Hip_L', 'Hip_R'], TAIL: { Tail_05: 8, Tail_08: 7.5, Tail_10: 6.5 } },
  walk: 27.8, run: 83.3, strafe: 16, back: 13, pace: { walk: 26.6, run: 80, strafe: 10.7 }, gallopAt: 46,
  // swagger on the walk (radians, added over the clip): the hip over the planted foot rides up, the shoulders roll against the stride, chest out, tail swings
  swag: { hip: 0.11, hipYaw: 0.07, chest: 0.1, chestYaw: 0.12, back: 0.07, head: 0.06, tail: 0.12 },
  // move timings (clip seconds): fist furthest forward, charge wind-up top and strike, headbutt, bite, fling; held item offset (ahead, up) from the jaw
  body: { g: 110, P: [['Pelvis', 12, 10], ['Chest', 12, 10], ['Skull', 8, 6], ['Shoulder_L', 6, 5], ['Shoulder_R', 6, 5], ['Elbow_L', 5, 1.5], ['Elbow_R', 5, 1.5], ['Wrist_L', 4, 1], ['Wrist_R', 4, 1],
    ['Hip_L', 8, 10], ['Hip_R', 8, 10], ['Knee_L', 6, 2], ['Knee_R', 6, 2], ['Ankle_L', 4, 1.5], ['Ankle_R', 4, 1.5], ['Tail_03', 8, 4], ['Tail_06', 6, 2.5], ['Tail_10', 4, 1.5]],
    D: [['Pelvis', 'Chest', 'Hip_L', 'Hip_R'], ['Chest', 'Skull', 'Shoulder_L', 'Shoulder_R'], ['Shoulder_L', 'Elbow_L'], ['Shoulder_R', 'Elbow_R'], ['Elbow_L', 'Wrist_L'], ['Elbow_R', 'Wrist_R'],
      ['Hip_L', 'Knee_L'], ['Hip_R', 'Knee_R'], ['Knee_L', 'Ankle_L'], ['Knee_R', 'Ankle_R'], ['Tail_00', 'Tail_03'], ['Tail_03', 'Tail_06'], ['Tail_06', 'Tail_10']] },
  T: { punch: 0.5, punchSpeed: 1.3, holdAt: 2.3, strike: 2.85, windSpeed: 3.2, relSpeed: 1.2, head: 0.65, bite: 0.55, fling: 0.45, hold: [13, -2] } };
// Cinder, the gecko (assets/cinder.*: 74 m to the casque, upright, 20 clips incl. wall catch/hold/climb 4 ways/wall jump):
// walk 80 km/h, run 250, climb 100 any way. No strafe clips: it turns to face where it goes.
// (shrunk by a third to 49 m, k = 0.66: the model, its spheres, ragdoll, reach, climbing and stride all scale by k;
// its speeds, jump (60 m), launch and blow power do not)
const CK = 0.66;
export const CINDER = { name: 'Cinder', label: 'Klimba', file: 'cinder', climber: true, turnToMove: true, turn: 5, k: CK, jumpV: Math.sqrt(2 * 110 * 60),
  sph: [['FootL', 3.96], ['FootR', 3.96], ['KneeL', 5.28], ['KneeR', 5.28], ['ThighL', 5.94], ['ThighR', 5.94], ['Pelvis', 7.92], ['Spine', 7.92], ['ShoulderL', 5.94], ['ShoulderR', 5.94], ['Casque', 6.6],
    ['ElbowL', 3.96], ['ElbowR', 3.96], ['WristL', 3.96], ['WristR', 3.96], ['Tail02', 5.94], ['Tail05', 4.62], ['Tail08', 3.96], ['Tail11', 3.3]],
  B: { WL: 'WristL', WR: 'WristR', JAW: 'Casque', HEAD: 'Casque', AL: 'FootL', AR: 'FootR', LEG: ['Foot', 'Knee'], TRUNK: ['Pelvis', 'Spine', 'ThighL', 'ThighR'], TAIL: { Tail05: 4.6, Tail08: 4.3, Tail11: 3.6 } },
  walk: 22.2, run: 69.4, strafe: 22.2, back: 22.2, climb: 27.8, pace: { walk: 11.2 * CK, run: 31.4 * CK, strafe: 11.2 * CK, climb: 29.7 * CK, climbSide: 16.9 * CK }, gallopAt: 38, hiRate: 3.8, walkRate: 2, gHold: 0, alwaysRun: true,
  body: { g: 110, P: [['Pelvis', 6.6, 9], ['Spine', 6.6, 9], ['Casque', 4.62, 5], ['ShoulderL', 3.3, 4], ['ShoulderR', 3.3, 4], ['ElbowL', 2.64, 1], ['ElbowR', 2.64, 1], ['WristL', 1.98, 0.7], ['WristR', 1.98, 0.7],
    ['ThighL', 3.96, 9], ['ThighR', 3.96, 9], ['KneeL', 3.3, 1.5], ['KneeR', 3.3, 1.5], ['FootL', 2.64, 1], ['FootR', 2.64, 1], ['Tail03', 3.96, 3], ['Tail07', 3.3, 2], ['Tail12', 1.98, 1]],
    D: [['Pelvis', 'Spine', 'ThighL', 'ThighR'], ['Spine', 'Casque', 'ShoulderL', 'ShoulderR'], ['ShoulderL', 'ElbowL'], ['ShoulderR', 'ElbowR'], ['ElbowL', 'WristL'], ['ElbowR', 'WristR'],
      ['ThighL', 'KneeL'], ['ThighR', 'KneeR'], ['KneeL', 'FootL'], ['KneeR', 'FootR'], ['Tail00', 'Tail03'], ['Tail03', 'Tail07'], ['Tail07', 'Tail12']] }, // (thinner limbs: slacker than Crestback's)
  T: { punch: 0.26, punchSpeed: 1, holdAt: 0.36, strike: 0.73, windSpeed: 1.6, relSpeed: 1.2, head: 0.39, bite: 0.39, fling: 0.3, hold: [12 * CK, -8 * CK] } };

export class Kaiju {
  constructor(scene, fx, port, audio, cfg = CREST) {
    this.cfg = cfg; this.scene = scene; this.fx = fx; this.port = port; this.audio = audio;
    this.state = 'hidden'; this.t = 0; this.cine = false; this.ready = false; this.jumpT = -1;
    this.kb = new THREE.Vector3(); this.tiltX = this.tiltZ = this.roll = this.lift = this.kbY = this.spin = this.tumble = 0; this.hitsTaken = 0; this.flungT = 0; this.tailCool = 0;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
  }
  // fetch the model only when it is first needed (it is ~4 MB)
  load() {
    if (this.loading) return this.loading;
    // (the geometry buffer ships as base64 text, since the artifact host serves no raw binary; it is decoded here
    // and handed to the loader in place of crestback.bin)
    const F = this.cfg.file;
    return (this.loading = fetch(`assets/${F}-buf.txt`).then((r) => r.text()).then((t) => {
      const s = atob(t.replace(/\s+/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager();
      mgr.setURLModifier((url) => (url.endsWith(F + '.bin') ? blob : url));
      return new GLTFLoader(mgr).loadAsync(`assets/${F}.json`);
    }).then((g) => {
      const m = g.scene;
      this.bone = {}; this.rest = {}; m.traverse((o) => { if (o.isBone) this.rest[o.name] = o.position.clone(); if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; cityGlow(o.material); } if (o.isBone) this.bone[o.name] = o; }); this.skull = this.bone[this.cfg.B.HEAD];
      // the body as spheres on bones (radius in metres): what it hits the city, the port and the traffic with
      this.ragInit();
      this.sph = this.cfg.sph.filter(([n]) => this.bone[n]).map(([n, r]) => ({ n, r, b: this.bone[n], p: new THREE.Vector3(), q: new THREE.Vector3(), v: new THREE.Vector3(), cd: 0, init: false }));
      m.scale.setScalar(this.cfg.k || 1); this.root.add(m); this.mixer = new THREE.AnimationMixer(m);
      this.acts = {}; for (const c of g.animations) this.acts[c.name] = this.mixer.clipAction(c);
      if (this.acts.roar) { this.acts.roar.setLoop(THREE.LoopOnce, 1); this.acts.roar.clampWhenFinished = true; }
      this.ready = true;
    }).catch((e) => { this.loading = null; throw e; }));
  }
  play(name, fade = 0.4, speed = 1, force = false) {
    const a = this.acts?.[name]; if (!a) return;
    if (a === this.cur && !force) { a.timeScale = speed; return; }
    if (a === this.cur) { a.stop(); }
    a.reset(); a.timeScale = speed; a.play(); if (this.cur && this.cur !== a) a.crossFadeFrom(this.cur, fade, false); this.cur = a;
  }
  // swagger: on the walk clip only, eased in and out; the feet say which side is planted and which is ahead
  swagger(dt) {
    const W = this.acts?.walk, on = this.state === 'play' && this.cur === W && W.timeScale > 0 && !this.act && this.jumpT < 0 && !this.lift && this.mode2 !== 'air' && this.mode2 !== 'wall';
    this.swW = (this.swW || 0) + ((on ? 1 : 0) - (this.swW || 0)) * Math.min(1, dt * 4); const w = this.swW; if (w < 0.01) return;
    const S = this.cfg.swag, b = this.bone, r = this.root; r.updateMatrixWorld();
    const aL = r.worldToLocal(b.Ankle_L.getWorldPosition(_sa)), aR = r.worldToLocal(b.Ankle_R.getWorldPosition(_sb));
    const up = Math.tanh((aL.y - aR.y) / 4), ahead = Math.tanh((aL.z - aR.z) / 12); // (left foot raised; left foot ahead)
    this.swUp = (this.swUp || 0) + (up - (this.swUp || 0)) * Math.min(1, dt * 10); this.swAh = (this.swAh || 0) + (ahead - (this.swAh || 0)) * Math.min(1, dt * 10);
    const u = -this.swUp * w, a = -this.swAh * w;
    // (the model's left is +x, so the signs flip: +roll lifts its right side, +yaw turns it right)
    this.swTurn('Pelvis', u * S.hip, a * S.hipYaw, 0);
    this.swTurn('Chest', -u * (S.hip + S.chest), -a * S.chestYaw, -w * S.back);
    this.swTurn('Skull', u * (S.chest + S.head), a * S.head * 0.5, w * S.back * 0.6);
    if (b.Tail_03) this.swTurn('Tail_03', 0, -a * S.tail, 0); if (b.Tail_06) this.swTurn('Tail_06', 0, -a * S.tail * 0.8, 0);
  }
  // turn a bone by roll (about forward), yaw (about up) and pitch (about right; + noses down), in the kaiju's frame
  swTurn(n, roll, yaw, pitch) {
    const B = this.bone[n]; if (!B) return; const r = this.root;
    _sq.setFromEuler(_se.set(pitch, yaw, roll, 'YXZ')); r.getWorldQuaternion(_sr); _sq.premultiply(_sr).multiply(_sr.invert()); // (the turn, in world space)
    B.parent.getWorldQuaternion(_sp); B.quaternion.premultiply(_sp).premultiply(_sq).premultiply(_sp.invert()); B.updateMatrixWorld(true);
  }
  // world position of a bone, or of a point in the kaiju's own frame (x right, y up, z forward)
  bonePos(name, out = _v) { this.root.updateMatrixWorld(); return this.bone[name].getWorldPosition(out); }
  // (offsets are given at Crestback's size: a smaller kaiju's are scaled by its k, so its reach shrinks with it)
  local(x, y, z, out = _v) { const k = this.cfg.k || 1, c = Math.cos(this.face), s = Math.sin(this.face); x *= k; y *= k; z *= k; return out.set(this.x + x * c + z * s, this.root.position.y + y, this.z - x * s + z * c); }
  fwd(out = _w) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }

  // ---------- playable ----------
  // WASD steer it (relative to the camera), Shift runs. It is heavy: it turns slowly and takes a while to get going.
  enter() { this.jumpT = -1; this.tailOn = false; this.state = 'play'; this.cine = false; this.face = this.mdir = this.yaw; this.speed = 0; this.act = null; this.stepPh = 0; this.dive = false; if (this.mode2 !== 'wall') this.play('idle', 0.4); }
  exit() { this.sleepT = 0; this.wakeTo = null; this.jumpT = -1; this.tailOn = false; this.root.rotation.y = this.face; this.state = 'stand'; this.yaw = this.face; this.act = null; this.speed = 0; if (this.mode2 === 'wall') this.play('wallHold', 0.3); else this.play('idle', 0.5); }
  // ---- the body in hit mode -------------------------------------------------------------------------------
  // Off until a blow lands; off again once it's back on its feet. While on, ~18 weighted points on the skeleton
  // (pelvis, chest, head, shoulders, elbows, wrists, hips, knees, ankles, three along the tail) are simulated:
  // velocity, gravity, rods of fixed length between them, ground contact with friction. The bones are then
  // turned to follow the points. The body's path (knockback, launch arc, slide) is still the old code: in the
  // air the pelvis is pinned to it, on the ground the body is carried along it; only how the body looks changes.
  //   flinch (a punch): the points are pulled back to the animated pose, so it bends where it's hit and recovers
  //   limp (launched, or down): the core keeps its shape (shape-matched), limbs and tail sag and fold under gravity
  //   getting up: pulled back into the animated pose, gently at first; then it hands back to the animation
  ragInit() {
    const B = this.cfg.body; if (!B) return;
    const P = B.P.filter(([n]) => this.bone[n]).map(([n, r, s]) => ({ n, b: this.bone[n], r, s, p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), o: new THREE.Vector3(), m: s >= 9 ? 0.25 : 1, core: s >= 4 })); // (the core is heavy; softer than before so the torso bends)
    const ix = {}; P.forEach((q, i) => (ix[q.n] = i));
    const rods = [];
    for (const [i, q] of P.entries()) { let b = q.b.parent; while (b && !(b.name in ix)) b = b.parent; if (b) rods.push([ix[b.name], i, 0]); }
    const D = B.D.filter(([n, t]) => this.bone[n] && t in ix).map(([n, t, l, r]) => ({ b: this.bone[n], tb: this.bone[t], t: ix[t], l: ix[l], r: ix[r], q: new THREE.Quaternion() }));
    for (const d of D) if (d.l != null && d.r != null) rods.push([d.l, d.r, 0]);
    this.R = { P, D, rods, on: false, out: false, dirty: false, w: 0, big: false, t: 0, up: 0, pp: new THREE.Vector3(), pa: new THREE.Vector3(), Q: new THREE.Quaternion() };
  }
  // a blow (main.js): k ~0.45 a punch, 1 a launch. The push itself comes from kb, read on the next step.
  // a blow that spins it (main.js: the small Boulder at its feet): at hit point p, along D (unit, flat), at w rad/s.
  // The spin goes into the ragdoll's points from the first frame, so it pinwheels limp, head over heels, as it flies.
  ragSpin(p, D, w) { this.spinQ = { p: p.clone(), D: D.clone(), w }; this.ragKick(1); }
  ragKick(k = 1) { if (!this.R) return; this.hitK = Math.max(this.hitK || 0, Math.min(1, k)); if (k >= 0.7) { this.R.big = true; this.R.woke = false; } }
  // undo last frame's bone changes before the mixer runs (it only rewrites what its clip animates)
  ragRestore() { const R = this.R; R.dirty = false; this.bone[R.P[0].n].position.copy(R.pp); for (const d of R.D) d.b.quaternion.copy(d.q); }
  ragStep(dt, gy) {
    const R = this.R, P = R.P, hk = this.hitK || 0; this.hitK = 0;
    // (out cold is always limp: whatever state the ragdoll was in, asleep it lies down floppy)
    const zz = this.state === 'sleep'; if (zz) { R.big = true; R.woke = false; R.out = false; }
    if (!R.on && !hk && !zz) return;
    this.root.updateMatrixWorld(true);
    for (const q of P) q.b.getWorldPosition(q.a); // (the animated pose, this frame)
    if (!R.on) { R.on = true; R.w = 1; R.t = R.up = 0; for (const q of P) { q.p.copy(q.a); q.v.set(0, 0, 0); } R.pa.copy(P[0].a); for (const r of R.rods) r[2] = P[r[0]].a.distanceTo(P[r[1]].a); }
    if (hk) {
      // pushed the way the knockback goes, the top of the body more than the feet: it bends and topples, not slides
      let dx = this.kb.x, dz = this.kb.z; const m = Math.hypot(dx, dz);
      if (m < 1) { dx = -Math.sin(this.face); dz = -Math.cos(this.face); } else { dx /= m; dz /= m; }
      let top = 1; for (const q of P) top = Math.max(top, q.p.y - gy);
      const big = hk >= 0.7, lo = big ? 0 : 0.2, mag = big ? 70 : 20; // (a big blow takes the top of the body over its feet)
      let fm = 0; for (const q of P) { q.f = lo + (1 - lo) * Math.min(1, Math.max(0, (q.p.y - gy) / top)); fm += q.f; } fm /= P.length;
      // (minus the average: the knockback already moves the body, so the blow here only turns and bends it)
      if (!this.spinQ) for (const q of P) { const f = q.f - fm; q.v.x += dx * mag * hk * f; q.v.z += dz * mag * hk * f; }
      R.t = R.up = 0; R.out = false;
    }
    if (this.spinQ) {
      // spin about the body's middle: the hit point is driven along D (low hit: feet forward, head back), the more the
      // further it is from the middle
      const S = this.spinQ; this.spinQ = null;
      _ca.set(0, 0, 0); for (const q of P) _ca.add(q.p); _ca.divideScalar(P.length);
      let span = 1; for (const q of P) span = Math.max(span, Math.abs(q.p.y - _ca.y));
      _v.subVectors(S.p, _ca); _w.crossVectors(_v, S.D); const l = _w.length() || 1; _w.multiplyScalar((S.w * Math.min(1, Math.max(0.5, l / span))) / l);
      for (const q of P) { _v.subVectors(q.p, _ca); q.v.add(_u.crossVectors(_w, _v)); }
    }
    R.t += dt;
    const air = this.lift > 0 || this.mode2 === 'air' || this.jumpT >= 0;
    // (a big blow's limp flight ends once it is up and on its feet: its own leaps after that are not limp)
    if (R.big && !R.woke && this.state === 'play' && !air && R.t > 0.5) R.woke = true;
    const limp = this.state === 'sleep' || (air && R.big && !R.woke);
    if (!limp) R.up += dt;
    const pull = limp ? 0 : R.big ? Math.min(5, R.up * 3) : 6; // (getting up: gently at first)
    // limp: where the core's shape says each point should be (the animated pose, turned to the core's current lie)
    const Q = R.Q, p0 = P[0], d0 = R.D[0];
    if (limp) {
      const basis = (o, c, l, r, M) => { _v.subVectors(c, o).normalize(); _w.subVectors(r, l); _w.addScaledVector(_v, -_w.dot(_v)).normalize(); _u.crossVectors(_v, _w); return M.makeBasis(_v, _w, _u); };
      basis(p0.a, P[d0.t].a, P[d0.l].a, P[d0.r].a, _M1); basis(p0.p, P[d0.t].p, P[d0.l].p, P[d0.r].p, _M2);
      Q.setFromRotationMatrix(_M2.multiply(_M1.transpose()));
      _ca.set(0, 0, 0); _cp.set(0, 0, 0); let n = 0; for (const q of P) if (q.core) { _ca.add(q.a); _cp.add(q.p); n++; } _ca.divideScalar(n); _cp.divideScalar(n); // (about the core's centroid: the shape pull never moves the body as a whole)
      // asleep, never upright. The core is held to its shape, and that hold also smothers any turn, so a body that lands
      // balanced on its pelvis (a straight drop, or its first sleep, which starts from the standing pose at rest) stays
      // propped up, one lying down can be levered back up, and one knocked out into the air flies stiff as a statue.
      // While the trunk stands more than ~15 degrees off flat, the shape it is held to is tipped a little further over, the
      // way it leans (backwards if it doesn't): it tumbles in flight and goes down on the ground
      if (zz) {
        _v.subVectors(P[d0.t].p, p0.p); const L = _v.length() || 1, upY = _v.y / L;
        if (upY > 0.25) {
          let hx = _v.x, hz = _v.z; const hm = Math.hypot(hx, hz);
          if (hm < 0.1 * L) { hx = -Math.sin(this.face); hz = -Math.cos(this.face); } else { hx /= hm; hz /= hm; }
          _q.setFromAxisAngle(_w.set(hz, 0, -hx), 0.2 * Math.min(1, 0.5 + (upY - 0.25) * 2)); Q.premultiply(_q);
        }
      }
    }
    const G = air ? 0 : this.cfg.body.g, damp = Math.exp(-(air ? 0.3 : 1.2) * dt);
    for (const q of P) {
      q.o.copy(q.p); q.v.y -= G * dt; q.v.multiplyScalar(damp); q.p.addScaledVector(q.v, dt);
      const s = limp ? (q.core ? q.s : 0) : pull; if (!s) continue; // (limp, only the core keeps its shape: limbs and tail just hang and fold)
      if (limp) _v.subVectors(q.a, _ca).applyQuaternion(Q).add(_cp); else _v.copy(q.a);
      if (_v.y < gy + q.r) _v.y = gy + q.r; // (a goal under the ground would only lever the body up off it)
      q.p.lerp(_v, 1 - Math.exp(-s * dt));
    }
    for (let it = 0; it < 3; it++) for (const [i, j, L] of R.rods) {
      const A = P[i], B = P[j]; _v.subVectors(B.p, A.p); const d = _v.length() || 1, k = (d - L) / d / (A.m + B.m);
      A.p.addScaledVector(_v, k * A.m); B.p.addScaledVector(_v, -k * B.m);
    }
    const fr = Math.exp(-6 * dt);
    for (const q of P) {
      const hit = q.p.y < gy + q.r;
      if (hit) { q.p.y = gy + q.r; q.p.x = q.o.x + (q.p.x - q.o.x) * fr; q.p.z = q.o.z + (q.p.z - q.o.z) * fr; } // (on the ground: it drags)
      q.v.subVectors(q.p, q.o).divideScalar(dt); if ((hit || (limp && !air)) && q.v.y > 2) q.v.y = 2; // (the ground stops it; a limp body never springs off it)
      const sp = q.v.length(); if (sp > 150) q.v.multiplyScalar(150 / sp);
    }
    // the pelvis rides the body's path (all of it in the air; across the ground only, so it can drop onto it)
    // (on the ground it is carried by the slide, not held to it: it topples and falls where it falls)
    if (air) _v.subVectors(p0.a, p0.p); else _v.subVectors(p0.a, R.pa);
    R.pa.copy(p0.a); for (const q of P) q.p.add(_v);
    // and tethered: its middle never wanders far from where the animated body would be (no drifting off and back)
    if (!air) {
      _w.set(0, 0, 0); _v.set(0, 0, 0); for (const q of P) { _w.add(q.p); _v.add(q.a); } _v.sub(_w).divideScalar(P.length); _v.y = 0;
      const m = _v.length(), k = m > 25 ? 1 - 25 / m : 1 - Math.exp(-1.5 * dt); _v.multiplyScalar(k);
      for (const q of P) q.p.add(_v);
    }
    // hand back to the animation once it's back in its pose
    // (within 3 m everywhere: a thin tail tip, held by its rods, can sit ~2.5 m off its pose and never get closer)
    if (!limp && R.t > 0.4) { let dev = 0; for (const q of P) dev = Math.max(dev, q.p.distanceToSquared(q.a)); if (dev < 9 || R.up > 3) R.out = true; }
    R.w += ((R.out ? 0 : 1) - R.w) * Math.min(1, dt * 7);
    if (R.out && R.w < 0.02) { R.on = R.big = R.out = false; return; }
    // turn the bones to follow the points (parents first), blended by w over the animated pose
    const pb = p0.b; R.pp.copy(pb.position); for (const d of R.D) d.q.copy(d.b.quaternion); R.dirty = true;
    pb.parent.updateWorldMatrix(true, false); pb.position.copy(pb.parent.worldToLocal(_v.copy(p0.a).lerp(p0.p, R.w)));
    for (const d of R.D) {
      const bw = d.b.getWorldPosition(_v1), from = d.tb.getWorldPosition(_v2).sub(bw).normalize(), to = _v3.copy(P[d.t].p).sub(bw).normalize();
      _q.setFromUnitVectors(from, to);
      if (d.l != null && d.r != null) {
        // and the roll about it: hips (or shoulders) across the way the points lie
        const sa = P[d.r].b.getWorldPosition(_v4).sub(P[d.l].b.getWorldPosition(_v5)).applyQuaternion(_q), st = _v5.copy(P[d.r].p).sub(P[d.l].p);
        sa.addScaledVector(to, -sa.dot(to)); st.addScaledVector(to, -st.dot(to));
        if (sa.lengthSq() > 1e-4 && st.lengthSq() > 1e-4) _q.premultiply(_q2.setFromAxisAngle(to, Math.atan2(_v6.crossVectors(sa, st).dot(to), sa.dot(st))));
      }
      if (R.w < 1) _q.slerpQuaternions(_q0, _q, R.w);
      const pq = d.b.parent.getWorldQuaternion(_q2); d.b.quaternion.premultiply(_q3.copy(pq).invert().multiply(_q).multiply(pq));
    }
  }
  get airborne() { return this.jumpT >= 0 || this.mode2 === 'air'; }
  // (the climber, standing idle somewhere when the other kaiju appears)
  async appear(x, z, yaw = 0) {
    await this.load();
    this.x = x; this.z = z; this.yaw = this.face = yaw; this.y = this.floor = groundHeight(x, z); this.mode2 = 'ground';
    this.state = 'stand'; this.root.visible = true; this.root.position.set(x, this.floor, z); this.root.rotation.set(0, yaw, 0); this.cur = null; this.play('idle', 0);
  }
  // a one-shot move. hits: [[animTime, fn], ...] fire once as the clip passes them; holdAt: the clip pauses there
  // while this.act.holding is true (the charged punch's wind-up)
  move(name, hits = [], speed = 1, holdAt = 0) {
    if (this.state !== 'play' || this.act || this.mode2 === 'wall') return false;
    const a = this.acts[name]; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.play(name, 0.15, speed, true);
    this.act = { name, a, D: a.getClip().duration, hits: hits.map(([t, fn]) => ({ t, fn: (K, A) => { ACT.k = K.cfg.k || 1; try { return fn(K, A); } finally { ACT.k = 1; } }, done: false })), holdAt, holding: !!holdAt, speed };
    return true;
  }
  release() { if (this.act?.holding) { this.act.holding = false; const a = this.act.a; a.timeScale = this.act.relSpeed ?? this.act.speed; if (a.time < this.act.holdAt) a.time = this.act.holdAt; } }
  control(dt, mx, mz, run, faceYaw = this.face, f = 0, r = 0) {
    if (this.lift > 0 || this.flungT > 0) { mx = mz = 0; } // (flung: no steering till it lands)
    if (this.cfg.climber && this.mode2 !== 'ground') return this.mode2 === 'wall' ? this.ctlWall(dt, f, r) : this.ctlAir(dt, mx, mz);
    const A = this.act;
    if (A) {
      const a = A.a; if (A.holding) { A.charge = (A.charge || 0) + dt / (this.bTime || 1); if (a.time >= A.holdAt) { a.time = A.holdAt; a.timeScale = 0; } } // (charge counts from the press, in real time even in bullet time)
      for (const h of A.hits) if (!h.done && a.time >= h.t) { h.done = true; h.fn(this, A); }
      if (!A.holding && a.time >= A.D - 0.02) this.act = null;
    }
    // steering: the body turns to the camera's heading; the path (mdir) swings round faster, so a strafe starts at once
    const want = Math.hypot(mx, mz) > 0.1, slow = A && !A.free ? 0.55 : 1;
    const C = this.cfg; if (C.alwaysRun && !this.roaming) run = true; // (roaming, it strolls)
    if (C.turnToMove && want) faceYaw = Math.atan2(mx, mz); // (the gecko turns to where it goes: no strafe clips)
    if (want) {
      let d = faceYaw - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); const tr = (C.turn || (run ? 2.0 : 2.8)) * dt * Math.max(0.6, slow) * (this.roaming ? 0.3 : 1); this.face += Math.max(-tr, Math.min(tr, d)); // (roaming near the banana: turns slowly, so it can be hit side-on)
      let m = Math.atan2(mx, mz) - this.mdir; m = Math.atan2(Math.sin(m), Math.cos(m)); const mr = 6 * dt; this.mdir += Math.max(-mr, Math.min(mr, m));
    } else this.mdir = this.speed < 1 ? this.face : this.mdir;
    // gait from the path's angle to the facing: ahead (walk / gallop), sideways (the strafe clips) or back (walk reversed)
    const a = Math.atan2(Math.sin(this.mdir - this.face), Math.cos(this.mdir - this.face)), ca = Math.cos(a);
    const mode = Math.abs(Math.sin(a)) > 0.75 ? 'side' : ca < 0 ? 'back' : 'fwd';
    const top = !want ? 0 : (mode === 'side' ? C.strafe : mode === 'back' ? C.back : run ? C.run : C.walk) * slow * (this.roaming ? 0.55 : 1); // (roaming near the banana: an amble)
    const acc = top > C.walk + 1 ? 75 : 40;
    this.speed += Math.max(-70 * dt, Math.min(acc * dt, top - this.speed));
    this.x += Math.sin(this.mdir) * this.speed * dt; this.z += Math.cos(this.mdir) * this.speed * dt;
    this.root.position.x = this.x; this.root.position.z = this.z; this.root.rotation.y = this.face;
    this.landT = (this.landT || 0) - dt; this.graceT = (this.graceT || 0) - dt; // (graceT: just landed or mounted, its body settling doesn't smash)
    if (!this.act && this.landT <= 0) {
      // each clip plays at the rate that keeps its planted foot still on the ground (natural speeds measured from the
      // clips: walk 26.6, gallop 80, strafe 10.7 m/s); the gallop takes over from the walk above 45 m/s
      const v = this.speed, cl = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
      if (v < 0.8) this.play('idle', 0.4);
      else if (mode === 'side') this.play(a > 0 ? 'strafeLeft' : 'strafeRight', 0.25, cl(v / C.pace.strafe, 0.6, 1.8));
      else if (mode === 'back') this.play('walk', 0.3, -cl(v / C.pace.walk, 0.5, 1.6));
      else {
        // a gallop slowed by a building keeps galloping, slower and slower, for up to 1.5 s before it stands up to a walk
        if (v >= C.gallopAt) this.gHold = C.gHold ?? 1.5; else this.gHold = Math.max(0, (this.gHold || 0) - dt);
        if (v >= C.gallopAt || (this.cur === this.acts.run && this.gHold > 0 && v > 4)) this.play('run', 0.3, cl(v / C.pace.run, 0.3, C.hiRate || 1.5));
        else this.play('walk', 0.4, cl(v / C.pace.walk, 0.5, C.walkRate || 1.8)); // (Cinder's walk capped at 1.3x: any faster and it reads as a run, so its feet glide a little at 80 km/h)
      }
      // footfalls: two per cycle
      const c = this.cur, D = c.getClip().duration;
      if (c !== this.acts.idle) { const ph = Math.floor(c.time / (D / 2)); if (ph !== this.stepPh) { this.stepPh = ph; this.onStep?.(this, ph % 2 ? C.B.AR : C.B.AL); } }
    }
  }
  // ---------- the climber (Cinder) ----------
  // the top of whatever stands under (x, z) at or below height y: a roof, a ledge, or the ground
  topBelow(x, z, y) {
    const c = this.city, g = groundHeight(x, z);
    for (let h = y; h > g + 1; h -= 2) if (c.cellAt(x, h, z)) { while (h < y + 2 && c.cellAt(x, h + 0.5, z)) h += 0.5; return h + 0.5; }
    return g;
  }
  fall() { this.mode2 = 'air'; this.vy = 0; this.held = false; this.diveAtTop = false; this.airT = 1; this.vel = (this.vel || new THREE.Vector3()).set(Math.sin(this.mdir) * this.speed, 0, Math.cos(this.mdir) * this.speed); this.jumpPose(); }
  jumpPose() { const a = this.acts.jump; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; this.play('jump', 0.12, 1.6, true); }
  // Space: from the ground a jump (keeps its run speed), off a wall a leap away from it (or along the camera's
  // heading, if that points away). Keep Space held and it lands softly (or grips a wall); let go and it dives
  // for a ground pound (let go in the first 0.3 s: a full jump, then the dive from the top of it)
  jumpPress(camYaw) {
    if (this.state !== 'play' || this.act || this.lift > 0 || this.flungT > 0) return false;
    this.vel = this.vel || new THREE.Vector3();
    if (this.mode2 === 'ground') {
      const sp = this.speed > 2 ? this.speed + 30 : 0; this.vel.set(Math.sin(this.mdir) * sp, 0, Math.cos(this.mdir) * sp); this.vy = this.cfg.jumpV || 100; // (apex 60 m; a moving take-off adds 30 m/s ahead)
    } else if (this.mode2 === 'wall') {
      const n = this.wall.n, cx = Math.sin(camYaw), cz = Math.cos(camYaw), d = cx * n.x + cz * n.z;
      if (d <= 0.3) { if (!(this.hopV > 0)) this.hopV = this.cfg.jumpV || 100; return true; } // (camera on the wall: a hop ~60 m straight up it, gripping again at the top)
      const dx = d > 0.3 ? cx : n.x, dz = d > 0.3 ? cz : n.z; // (aim with the camera when it looks away from the wall)
      this.vel.set(dx * 100, 0, dz * 100); this.vy = 65; this.x += n.x * 3; this.z += n.z * 3; this.wall = null; this.noGrip = 0.35;
      const w = this.acts.wallJump; w.setLoop(THREE.LoopOnce, 1); w.clampWhenFinished = true; this.play('wallJump', 0.1, 1.6, true); this.wjT = 0.3;
    } else return false;
    this.mode2 = 'air'; this.dive = false; this.held = true; this.airT = 0; this.diveAtTop = false; if (!this.wjT) this.jumpPose();
    return true;
  }
  startDive() { if (this.dive || this.mode2 !== 'air' || this.act) return; this.dive = true; this.diveAtTop = false; this.vy = Math.min(this.vy, -60); const a = this.acts.powerJumpStomp; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; this.play('powerJumpStomp', 0.1, 0, true); a.time = 0.9; }
  jumpRelease() { if (!this.held) return; this.held = false; if (this.mode2 !== 'air' || this.dive) return; if (this.airT >= 0.3) this.startDive(); else this.diveAtTop = true; }
  ctlAir(dt, mx, mz) {
    const A = this.act; this.airT = (this.airT || 0) + dt; if (this.diveAtTop && this.vy < 0) this.startDive();
    if (A) { const a = A.a; if (A.holding) { A.charge = (A.charge || 0) + dt / (this.bTime || 1); if (a.time >= A.holdAt) { a.time = A.holdAt; a.timeScale = 0; } }
      for (const h of A.hits) if (!h.done && a.time >= h.t) { h.done = true; h.fn(this, A); }
      if (!A.holding && a.time >= A.D - 0.02) { this.act = null; this.jumpPose(); this.acts.jump.time = 0.8; } }
    // a held charge hangs it in the air (the bullet time is in main.js); otherwise it falls, a dive three times as hard
    if (A?.holding) { this.vy *= Math.exp(-5 * dt); this.vel.multiplyScalar(Math.exp(-3 * dt)); } else this.vy -= G * dt * (this.dive ? 3 : 1);
    this.vel.x += mx * 30 * dt; this.vel.z += mz * 30 * dt; // (a little steering in the air)
    this.x += this.vel.x * dt; this.z += this.vel.z * dt; this.y += this.vy * dt;
    const hs = Math.hypot(this.vel.x, this.vel.z); this.speed = hs;
    if (hs > 3) { this.mdir = Math.atan2(this.vel.x, this.vel.z); if (!A) { let d = this.mdir - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); const tr = 5 * dt; this.face += Math.max(-tr, Math.min(tr, d)); } }
    this.root.position.x = this.x; this.root.position.z = this.z; this.root.rotation.y = this.face;
    if (this.wjT > 0 && (this.wjT -= dt) <= 0) this.jumpPose();
    if (this.cur === this.acts.jump && this.cur.time > 0.75 && this.vy > -10) this.cur.timeScale = 0; else if (this.cur === this.acts.jump) this.cur.timeScale = 1.6; // (tucked until it drops)
    this.noGrip = Math.max(0, (this.noGrip || 0) - dt);
    if (!A && !this.dive && this.noGrip <= 0 && this.flungT <= 0 && this.state === 'play' && this.catchWall(hs > 3 ? this.mdir : this.face)) return;
    // landing: on a roof or the ground
    const top = this.topBelow(this.x, this.z, this.y + 2);
    if (this.y <= top) {
      const hard = -this.vy; this.y = this.floor = top; this.mode2 = 'ground'; this.vy = 0; this.graceT = 0.6;
      if (this.act) { this.act = null; }
      this.speed = this.dive ? 0 : Math.min(hs, this.cfg.run);
      const l = this.acts.land; l.setLoop(THREE.LoopOnce, 1); l.clampWhenFinished = false; this.play('land', 0.08, 1, true); this.landT = 0.35;
      if (this.dive) { this.dive = false; this.onPound?.(this, hard); } else if (this.tumble) this.onThud?.(this); else if (hard > 25) this.onLand?.(this);
    }
  }
  // in the air, a wall ahead within reach: grip it (the building takes no damage). The face it grips is the side
  // of the building's footprint most squarely in its way.
  catchWall(dir) {
    const c = this.city, F = _v.set(Math.sin(dir), 0, Math.cos(dir)), k = this.cfg.k || 1, REACH = REACH0 * k, H1 = 25 * k, H2 = 45 * k;
    let b = null;
    for (const d of [REACH - 8 * k, REACH, REACH + 5 * k]) for (const h of [H1, H2]) if (!b && c.cellAt(this.x + F.x * d, this.y + h, this.z + F.z * d)) b = c.hitB;
    if (!b) return false;
    const ax = _w.set(b.c, 0, -b.s), dx = F.dot(ax), dz = F.x * b.s + F.z * b.c; // (its local x and z axes, in the world)
    const n = Math.abs(dx) > Math.abs(dz) ? new THREE.Vector3(-Math.sign(dx) * b.c, 0, Math.sign(dx) * b.s) : new THREE.Vector3(-Math.sign(dz) * b.s, 0, -Math.sign(dz) * b.c);
    // how far the surface is, straight in along -n
    let s = -1; for (let d = 0; d <= REACH + 14 * k && s < 0; d += 1) for (const h of [H1, H2]) if (s < 0 && c.cellAt(this.x - n.x * d, this.y + h, this.z - n.z * d)) s = d;
    if (s < 0) return false;
    this.x -= n.x * (s - REACH); this.z -= n.z * (s - REACH);
    this.mode2 = 'wall'; this.wall = { b, n }; this.vy = 0; this.diveAtTop = false; this.vel.set(0, 0, 0); this.speed = 0; this.dive = false;
    this.face = this.mdir = Math.atan2(-n.x, -n.z); this.root.rotation.y = this.face; this.root.position.x = this.x; this.root.position.z = this.z;
    const a = this.acts.wallCatch; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; this.play('wallCatch', 0.08, 1, true); this.catchT = 0.38;
    this.onCatch?.(this);
    return true;
  }
  // on a wall: W/S climb, A/D sideways, round corners; over the top onto the roof, down to the street
  ctlWall(dt, f, r) {
    const c = this.city, n = this.wall.n, v = this.cfg.climb, k = this.cfg.k || 1, REACH = REACH0 * k;
    const lx = Math.cos(this.face), lz = -Math.sin(this.face); // (its left)
    const grip = (x, y, z, h) => c.cellAt(x - n.x * (REACH + 2 * k), y + h * k, z - n.z * (REACH + 2 * k)); // (h at Crestback's size)
    let up = f, side = r; const m = Math.hypot(up, side); if (m > 1) { up /= m; side /= m; }
    if (this.catchT > 0) { this.catchT -= dt; up = side = 0; }
    let hop = 0; if (this.hopV > 0) { hop = this.hopV * dt; this.hopV -= G * dt; up = 1; }
    const ny = this.y + (hop || up * v * dt), nx = this.x + lx * side * v * dt, nz = this.z + lz * side * v * dt, g = groundHeight(nx, nz);
    const lo = grip(nx, ny, nz, 10), mid = grip(nx, ny, nz, 35), hi = grip(nx, ny, nz, 58);
    let moved = false;
    if (up < -0.1 && ny <= g + 0.5) { // (down to the street)
      this.mode2 = 'ground'; this.y = this.floor = g; this.x += n.x * 4; this.z += n.z * 4; this.wall = null; this.speed = 0; this.play('idle', 0.3); return;
    }
    if (up > 0.1 && !hi && (mid || lo)) { // (hands over the parapet: up onto the roof)
      // the ledge: the top of the face just in from its edge
      const ex = this.x - n.x * (REACH + 3 * k), ez = this.z - n.z * (REACH + 3 * k), top = this.topBelow(ex, ez, this.y + 64 * k);
      // a taller part set back behind it: step up onto the ledge and grip that face instead
      let s = -1; for (let d = REACH + 3 * k; d <= REACH + 60 * k && s < 0; d += 1) if (c.cellAt(this.x - n.x * d, top + 30 * k, this.z - n.z * d) || c.cellAt(this.x - n.x * d, top + 50 * k, this.z - n.z * d)) s = d;
      if (s >= 0) { this.y = top; this.x -= n.x * (s - REACH); this.z -= n.z * (s - REACH); this.speed = v; this.onMount?.(this); return; }
      const ix = this.x - n.x * (REACH + 14 * k), iz = this.z - n.z * (REACH + 14 * k);
      this.hopV = 0; this.mode2 = 'ground'; this.x = ix; this.z = iz; this.y = this.floor = this.topBelow(ix, iz, top + 2); this.wall = null; this.speed = 0; this.graceT = 0.8; this.onMount?.(this);
      const l = this.acts.land; l.setLoop(THREE.LoopOnce, 1); this.play('land', 0.15, 1.2, true); this.landT = 0.3; return;
    }
    if (lo || mid || hi) { this.x = nx; this.y = ny; this.z = nz; moved = up || side; }
    else if (Math.abs(side) > 0.1) {
      // past a corner: swing round onto the next face (its normal is the way it was heading)
      const sd = Math.sign(side), nn = new THREE.Vector3(lx * sd, 0, lz * sd);
      const wx = this.x - n.x * (REACH + 4 * k), wz = this.z - n.z * (REACH + 4 * k); // (just inside the old face, at the corner)
      const rx = wx + nn.x * REACH, rz = wz + nn.z * REACH;
      if (c.cellAt(rx - nn.x * (REACH + 2 * k), this.y + 35 * k, rz - nn.z * (REACH + 2 * k)) || c.cellAt(rx - nn.x * (REACH + 2 * k), this.y + 10 * k, rz - nn.z * (REACH + 2 * k))) {
        this.x = rx; this.z = rz; this.wall.n = nn; this.face = this.mdir = Math.atan2(-nn.x, -nn.z); moved = true;
      }
    }
    // the wall gone from under its hands (smashed, or the building fell): it drops
    if (!grip(this.x, this.y, this.z, 10) && !grip(this.x, this.y, this.z, 35) && !grip(this.x, this.y, this.z, 58)) { this.hopV = 0; this.wall = null; this.speed = 0; this.mdir = this.face; this.fall(); return; }
    this.speed = moved ? v : 0;
    this.root.position.x = this.x; this.root.position.z = this.z; this.root.rotation.y = this.face;
    if (this.catchT <= 0) {
      const P = this.cfg.pace, cl = (x) => Math.max(0.5, Math.min(2, x));
      if (!moved) this.play('wallHold', 0.25);
      else if (Math.abs(up) >= Math.abs(side)) this.play(up > 0 ? 'climb' : 'climbDown', 0.2, cl(Math.abs(up) * v / P.climb));
      else this.play(side > 0 ? 'climbLeft' : 'climbRight', 0.2, cl(Math.abs(side) * v / P.climbSide));
      if (moved) { const C = this.cur, D = C.getClip().duration, ph = Math.floor(C.time / (D / 2)); if (ph !== this.stepPh) { this.stepPh = ph; this.onGrip?.(this); } }
    }
  }
  wet() { return isWater(this.x, this.z) && !this.port.inQuay(this.x, this.z) && groundHeight(this.x, this.z) < WATER_Y - 1; }
  head(out = _v) { if (!this.skull) return out.set(this.x, HEIGHT * (this.cfg.k || 1), this.z); this.root.updateMatrixWorld(); return this.skull.getWorldPosition(out); }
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
    } else if (this.cfg.climber && this.mode2 !== 'ground') {
      y = this.y; if (this.state !== 'play' && this.mode2 === 'air') this.ctlAir(dt, 0, 0); // (left mid-air: it still falls)
    } else if (this.state === 'play') {
      // in open water it wades chest-deep (the sea floor is far too shallow for it otherwise); on land, its feet
      const g = groundHeight(this.x, this.z), quay = this.port.inQuay(this.x, this.z), fl = quay ? Math.max(g, 0) : this.wet() ? WADE : g;
      if (this.cfg.climber && this.floor > g + 10) {
        // on a roof: it walks on whatever is under it; walk off the edge (or smash the roof away) and it falls
        const top = this.topBelow(this.x, this.z, this.floor + 3);
        if (top < this.floor - 4) { this.fall(); } else this.floor = top;
      } else this.floor += (fl - this.floor) * Math.min(1, dt * (fl < this.floor ? 1.2 : 3));
      y = this.floor; this.y = y;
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
    // kaiju vs kaiju (main.js kStruck): a blow's knockback carries it along the ground (in the air, the climber's
    // own flight carries it); it leans away from the blow and springs back; asleep, it lies on its side
    if (this.state === 'play' || this.state === 'sleep') {
      // knocked into the air (kbY): it flies on its arc, barely slowing, and thuds down
      if (this.kbY || this.lift > 0) { this.lift += this.kbY * dt; this.kbY -= G * dt; if (this.lift <= 0) { this.lift = 0; this.kb.multiplyScalar(0.6); if (this.kbY < -20) this.onThud?.(this); this.kbY = 0; } }
      const k = this.kb; if (k.lengthSq() > 0.01) { if (!(this.cfg.climber && this.mode2 !== 'ground')) { this.x += k.x * dt; this.z += k.z * dt; this.root.position.x = this.x; this.root.position.z = this.z; } k.multiplyScalar(Math.exp(-(this.lift > 0 ? 0.05 : 1.6) * dt)); }
      const e = Math.exp(-2.5 * dt); this.tiltX *= e; this.tiltZ *= e; this.flungT -= dt;
      if (this.tumble && this.lift <= 0 && this.mode2 !== 'air') this.tumble = 0; // (only a flag now: it landed from a launch)
      if (this.state === 'sleep' && this.kb.lengthSq() > 64 && (this.dragT = (this.dragT || 0) - dt) <= 0) { this.dragT = 0.1; this.onDrag?.(this); }
      if (this.state === 'sleep' && (this.sleepT -= dt) <= 0) { this.state = this.wakeTo || 'play'; if (!this.wakeTo) { this.hitsTaken = 0; this.onWake?.(this); } this.wakeTo = null; }
    }
    this.root.rotation.order = 'YXZ'; this.root.position.y = y + this.lift;
    this.root.rotation.x = lean + this.tiltX; this.root.rotation.z = this.tiltZ;
    if (this.R?.dirty) this.ragRestore();
    this.mixer.update(dt);
    if (this.cfg.swag) this.swagger(dt);
    if (this.R) this.ragStep(Math.min(dt, 1 / 30), this.mode2 === 'wall' ? -1e9 : y);
    // (out cold or standing by, its spheres still follow the body, so a blow lands where it lies; they carry no speed)
    if ((this.state === 'sleep' || this.state === 'stand') && this.sph) { this.root.updateMatrixWorld(); for (const S of this.sph) { S.b.getWorldPosition(S.p); S.q.copy(S.p); S.v.set(0, 0, 0); S.init = true; } }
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

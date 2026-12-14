// wrecks.js: parked cars that get hit. A car in a car park is part of the building's furniture until it is
// struck; then its boxes vanish and one crumpled wreck takes its place and flies, tumbles and settles.
// Nothing here runs until the first hit, and a settled wreck costs only its share of one instanced draw.
import * as THREE from 'three';
import { groundHeight } from './world.js';

const MAX = 96, CARVE = 14, CARVE_R = 1.8, R = 1.1, RB = 0.62, G = 9.8, LIFE = 90, SINK = 2.5; // wrecks clear away after about a minute and a half

// one crumpled car, a handful of boxes with their corners pushed about (fixed seed, so all wrecks share it;
// each instance gets its own squash and stretch). Vertex colour: white takes the paint, dark stays dark.
function wreckGeometry() {
  let h = 7;
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296 - 0.5; };
  const parts = [
    [1.8, 0.62, 4.1, 0, 0.36, 0, 1, 0.12], // body, roof caved, nose and tail bent
    [1.45, 0.34, 1.8, 0.05, 0.82, -0.25, 0.12, 0.18], // flattened cabin
    [1.86, 0.46, 0.58, 0, 0.23, 1.35, 0.06, 0.06], // wheels
    [1.86, 0.46, 0.58, 0.04, 0.23, -1.38, 0.06, 0.06],
  ];
  const geos = [];
  for (const [w, hh, d, x, y, z, shade, jit] of parts) {
    // few faces: the body gets one split along its length so it can kink; everything else is a plain box
    const g = new THREE.BoxGeometry(w, hh, d, 1, 1, shade === 1 ? 2 : 1).toNonIndexed();
    const P = g.attributes.position;
    for (let k = 0; k < P.count; k++) {
      let px = P.getX(k), py = P.getY(k), pz = P.getZ(k);
      // squash the top down towards the middle, kink the ends, then rough everything up
      if (py > 0) py -= Math.abs(pz) < d * 0.3 ? hh * 0.25 : 0;
      if (Math.abs(pz) > d * 0.4) py += (pz > 0 ? 0.12 : -0.05), px *= 0.9;
      px += rnd() * jit; py += rnd() * jit; pz += rnd() * jit;
      P.setXYZ(k, px + x, py + y, pz + z);
    }
    const C = new Float32Array(P.count * 3).fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.computeVertexNormals();
    geos.push(g);
  }
  // merge by hand (no addons needed)
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); col.set(g.attributes.color.array, o); o += g.attributes.position.array.length; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.translate(0, -0.55, 0); // origin near the middle, so it tumbles about its centre
  return out;
}

// the same car before it is crushed: plain boxes, about 48 triangles (used for street cars and for a car in hand or
// in flight until its first hard knock)
export function carGeometry() {
  const parts = [[1.8, 0.75, 4.3, 0, 0.625, 0, 1], [1.6, 0.55, 2.2, 0, 1.275, -0.2, 0.12], [1.85, 0.5, 0.6, 0, 0.25, 1.4, 0.06], [1.85, 0.5, 0.6, 0, 0.25, -1.4, 0.06]];
  const pos = [], nor = [], col = [];
  for (const [w, h, d, x, y, z, shade] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.translate(x, y - 0.55, z);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let k = 0; k < g.attributes.position.count; k++) col.push(shade, shade, shade);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _a = new THREE.Vector3(), _up = new THREE.Vector3(), _c = new THREE.Color();
const UPV = new THREE.Vector3(0, 1, 0), _z = new THREE.Matrix4().makeScale(0, 0, 0);

export class Wrecks {
  constructor(scene, city) {
    this.city = city; this.velScale = 1; // kaiju mode sets 1/3: cars knocked at kaiju scale should tumble, not fly off
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.5, vertexColors: true });
    this.mat = mat;
    this.mesh = new THREE.InstancedMesh(wreckGeometry(), mat, MAX);
    this.whole = new THREE.InstancedMesh(carGeometry(), mat, MAX); // the same slot, uncrushed
    for (const m of [this.mesh, this.whole]) {
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, _c.setRGB(1, 1, 1));
      scene.add(m);
    }
    this.onCarve = null; // street traffic listens, so a flying wreck can hit cars on the road
    this.list = []; this.next = 0; this.active = 0;
  }
  slot() {
    let w = this.list.find((x) => x.dead);
    if (w) return w;
    if (this.list.length < MAX) { w = { i: this.list.length, pos: new THREE.Vector3(), vel: new THREE.Vector3(), ang: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() }; this.list.push(w); this.mesh.count = this.whole.count = this.list.length; return w; }
    for (let k = 0; k < MAX; k++) { w = this.list[this.next]; this.next = (this.next + 1) % MAX; if (!w.held) return w; } // oldest makes way
    return w;
  }
  paint(w, r, g, b) {
    for (const m of [this.mesh, this.whole]) { m.setColorAt(w.i, _c.setRGB(r, g, b)); m.instanceColor.needsUpdate = true; }
  }
  spawn(p, yaw, r, g, b, dir, intact = false) {
    const w = this.slot();
    w.intact = intact; w.held = false;
    w.pos.copy(p).y += 0.2;
    w.quat.setFromAxisAngle(UPV, yaw);
    w.scale.set(0.92 + Math.random() * 0.14, 0.75 + Math.random() * 0.25, 0.86 + Math.random() * 0.16);
    w.vel.set((Math.random() - 0.5) * 4, 3 + Math.random() * 5, (Math.random() - 0.5) * 4);
    w.vel.y += 2;
    if (dir) w.vel.addScaledVector(dir, 0.5);
    if (w.vel.length() > 55) w.vel.setLength(55);
    w.ang.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6);
    w.awake = true; w.still = 0; w.check = 0; w.age = 0; w.dead = false;
    this.paint(w, r, g, b);
    this.write(w);
    return w;
  }
  // grab & throw: a car in the hero's hands, intact until it hits something hard
  hold(r, g, b, p) {
    const w = this.spawn(p, 0, r, g, b, null, true);
    w.held = true; w.vel.set(0, 0, 0); w.ang.set(0, 0, 0); w.scale.set(1, 1, 1);
    return w;
  }
  grabNearest(p, rad) {
    let best = null, bd = rad;
    for (const w of this.list) { if (w.dead || w.held || w.age > LIFE) continue; const d = w.pos.distanceTo(p); if (d < bd) { bd = d; best = w; } }
    if (best) { best.held = true; best.age = 0; best.vel.set(0, 0, 0); best.ang.set(0, 0, 0); }
    return best;
  }
  throw(w, v) {
    w.held = false; w.awake = true; w.still = 0; w.age = 0;
    w.vel.copy(v); if (w.vel.length() > 120) w.vel.setLength(120);
    w.ang.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3);
  }
  // a later hit kicks settled wrecks again
  hit(p, rad, dir) {
    for (const w of this.list) {
      if (w.dead || w.held || w.age > LIFE || w.age < 0.15) continue; // a fresh wreck already took this blow
      const d = w.pos.distanceTo(p);
      if (d > rad + R) continue;
      _p.copy(w.pos).sub(p).normalize();
      const k = this.velScale;
      w.vel.addScaledVector(_p, (16 + 12 * (1 - d / (rad + R))) * k).y += 7 * k;
      if (dir) w.vel.addScaledVector(dir, 0.45 * k);
      if (w.vel.length() > 55 * k) w.vel.setLength(55 * k);
      w.ang.x += (Math.random() - 0.5) * 6; w.ang.z += (Math.random() - 0.5) * 6;
      w.awake = true; w.still = 0;
    }
  }
  write(w) {
    _m.compose(w.pos, w.quat, w.scale);
    const on = w.intact ? this.whole : this.mesh, off = w.intact ? this.mesh : this.whole;
    on.setMatrixAt(w.i, _m); off.setMatrixAt(w.i, _z);
    on.instanceMatrix.needsUpdate = true; off.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    if (!this.list.length) return;
    const city = this.city;
    for (const w of this.list) {
      if (w.dead) continue;
      if (w.held) { this.write(w); continue; } // the hero carries it; main.js sets its pose
      w.age += dt;
      if (w.age > LIFE) {
        // time's up: settle into the ground and go
        w.pos.y -= dt * 1.2;
        if (w.age > LIFE + SINK) { w.dead = true; for (const m of [this.mesh, this.whole]) { m.setMatrixAt(w.i, _z); m.instanceMatrix.needsUpdate = true; } }
        else this.write(w);
        continue;
      }
      if (!w.awake) {
        // sleeping wrecks check now and then that something still holds them up (the floor may have gone)
        if ((w.check -= dt) > 0) continue;
        w.check = 0.5;
        const gh = groundHeight(w.pos.x, w.pos.z);
        if (w.pos.y - gh < 0.9) continue;
        _p.copy(w.pos).y -= 0.4;
        if (city.collideSphere(_p, RB, _a)) continue;
        w.awake = true;
      }
      const steps = Math.max(1, Math.ceil(w.vel.length() * dt / 0.8));
      const h = dt / steps;
      let touch = false;
      for (let s = 0; s < steps; s++) {
        w.vel.y -= G * h;
        w.pos.addScaledVector(w.vel, h);
        // a fast wreck carves through what it hits, like a thrown tram, and loses speed doing it
        // (parked cars it hits break loose only half the time, to keep chain reactions in check)
        if (w.vel.lengthSq() > CARVE * CARVE) {
          city.fx.carKeep = 0.5; city.fx.carSeed = Math.random() * 1e6;
          const n = city.smash(w.pos, CARVE_R, w.vel, 1);
          city.fx.carKeep = 0;
          if (this.onCarve) this.onCarve(w.pos, CARVE_R, w.vel);
          if (n) { w.vel.multiplyScalar(Math.pow(0.93, n)); w.intact = false; }
        }
        // ground
        const gh = groundHeight(w.pos.x, w.pos.z);
        if (w.pos.y < gh + 0.6) { w.pos.y = gh + 0.6; if (w.vel.y < -8) w.intact = false; if (w.vel.y < 0) w.vel.y *= w.vel.y < -4 ? -0.22 : 0; touch = true; }
        // building floors, walls and rubble that is still standing
        if (city.collideSphere(w.pos, RB, _a)) {
          w.pos.add(_a);
          const l = _a.length();
          if (l > 1e-5) { _a.divideScalar(l); const vn = w.vel.dot(_a); if (vn < -8) w.intact = false; if (vn < 0) w.vel.addScaledVector(_a, -vn * (vn < -4 ? 1.25 : 1)); } // heavy: a hard hit bounces a little, a soft one just lands
          touch = true;
        }
      }
      if (touch && w.intact && w.vel.lengthSq() > 225) w.intact = false; // a thrown car crumples on its first hard landing
      if (touch) {
        // scrape and settle: lose speed and spin, and roll towards lying flat (wheels down or roof down)
        const f = Math.exp(-dt * 6);
        w.vel.x *= f; w.vel.z *= f; w.ang.multiplyScalar(Math.exp(-dt * 5));
        _up.set(0, 1, 0).applyQuaternion(w.quat);
        const want = _up.y >= 0 ? 1 : -1;
        _a.crossVectors(_up, _s.set(0, want, 0));
        w.ang.addScaledVector(_a, dt * 30);
      }
      const al = w.ang.length();
      if (al > 1e-4) { _q.setFromAxisAngle(_a.copy(w.ang).divideScalar(al), al * dt); w.quat.premultiply(_q).normalize(); }
      if (touch && w.vel.lengthSq() < 0.4 && al < 0.3) { if ((w.still += dt) > 0.6) { w.awake = false; w.check = 0.5; w.ang.set(0, 0, 0); w.vel.set(0, 0, 0); } }
      else w.still = 0;
      this.write(w);
    }
  }
}

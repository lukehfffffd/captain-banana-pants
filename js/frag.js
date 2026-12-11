// frag.js: rigid floor-plate fragments. Boxes with real inertia, 8-corner contacts against the ground,
// standing slabs and each other; they snap in two on hard impacts, sleep, then sink away.
// They reuse the shell facade material, so a plate keeps the exact strip of facade it came from.
import * as THREE from 'three';
import { groundHeight } from './world.js';

const MAX = 200, G = 9.8 * 0.8, E = 0.12, MU = 0.6, SPLIT_J = 10;
const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _iq = new THREE.Quaternion();
const SG = [-1, 1];

// a broken slab: irregular outline (chipped corners, notched edges) in the unit box, extruded in y
function jaggedGeo(seed) {
  let a = seed; const R = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  const pts = [];
  const edge = (x0, z0, x1, z1, nx, nz) => {
    for (let k = 0; k < 4; k++) {
      const t = k / 4, d = k === 0 ? 0.04 + R() * 0.16 : R() * 0.14;
      pts.push([x0 + (x1 - x0) * t + nx * d, z0 + (z1 - z0) * t + nz * d]);
    }
  };
  edge(-0.5, -0.5, 0.5, -0.5, 0, 1); edge(0.5, -0.5, 0.5, 0.5, -1, 0); edge(0.5, 0.5, -0.5, 0.5, 0, -1); edge(-0.5, 0.5, -0.5, -0.5, 1, 0);
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -0.5); g.rotateX(Math.PI / 2); // shape xy -> xz, extrusion -> y
  g.computeVertexNormals();
  return g;
}

class Frag {
  constructor() { this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3(); this.h = new THREE.Vector3(); this.iI = new THREE.Vector3(); }
}

export class Frags {
  constructor(scene, mat, city) {
    this.city = city;
    const g = jaggedGeo(1234567);
    this.sa = new Float32Array(MAX * 4); this.sb = new Float32Array(MAX * 4); this.dm = new Float32Array(MAX * 3); this.of = new Float32Array(MAX * 4);
    this.attrs = [['aSA', this.sa, 4], ['aSB', this.sb, 4], ['aDim', this.dm, 3], ['aOff', this.of, 4]].map(([k, a, n]) => { const at = new THREE.InstancedBufferAttribute(a, n); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); return at; });
    this.mesh = new THREE.InstancedMesh(g, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.list = []; this.hash = new Map(); this.onImpact = null;
  }
  get count() { return this.list.length; }
  setAttrs(k, f) {
    this.sa.set(f.sa, k * 4); this.sb.set(f.sb, k * 4); this.dm.set([f.h.x * 2, f.h.y * 2, f.h.z * 2], k * 3); this.of.set(f.of, k * 4);
    for (const a of this.attrs) a.needsUpdate = true;
  }
  spawn(pos, quat, sx, sy, sz, vel, ang, ch, st, lx0, ly0, lz0, H, gen = 0, src = null) {
    let f;
    if (this.list.length >= MAX) {
      // recycle the oldest
      let k = 0; for (let j = 1; j < this.list.length; j++) if (this.list[j].age > this.list[k].age) k = j;
      f = this.list[k]; f.k = k;
    } else { f = new Frag(); f.k = this.list.length; this.list.push(f); this.mesh.count = this.list.length; }
    f.pos.copy(pos); f.quat.copy(quat); f.vel.copy(vel); f.ang.copy(ang);
    f.h.set(sx / 2, sy / 2, sz / 2);
    const m = sx * sy * sz;
    f.m = m; f.im = 1 / m;
    f.iI.set(12 / (m * (sy * sy + sz * sz)), 12 / (m * (sx * sx + sz * sz)), 12 / (m * (sx * sx + sy * sy)));
    f.sa = [ch, st.bw, st.ww, st.wh]; f.sb = [st.seed, st.style, st.glass, st.frame]; f.of = [lx0, ly0, lz0, H];
    f.st = st; f.ch = ch; f.gen = gen; f.grounded = false; f.src = src; f.gone = false; f.age = 0; f.life = 14 + Math.random() * 10; f.still = 0; f.sleep = false; f.scale = 1;
    this.setAttrs(f.k, f);
    return true;
  }
  remove(k) {
    const last = this.list.length - 1, f = this.list[last];
    if (k !== last) { this.list[k] = f; f.k = k; this.setAttrs(k, f); }
    this.list.pop(); this.mesh.count = this.list.length;
  }
  // push frags near a blast outward
  blast(p, R, power) {
    for (const f of this.list) {
      _v.copy(f.pos).sub(p); const d = _v.length();
      if (d > R) continue;
      const k = power * (1 - d / R) / Math.max(1, Math.sqrt(f.m) * 0.25);
      f.vel.addScaledVector(_v.normalize(), k).y += k * 0.6;
      f.ang.x += (Math.random() - 0.5) * k * 0.2; f.ang.z += (Math.random() - 0.5) * k * 0.2;
      f.sleep = false; f.still = 0;
    }
  }
  // world-space inverse inertia applied to a vector
  invI(f, v, out) {
    _iq.copy(f.quat).invert();
    out.copy(v).applyQuaternion(_iq);
    out.x *= f.iI.x; out.y *= f.iI.y; out.z *= f.iI.z;
    return out.applyQuaternion(f.quat);
  }
  // impulse at world point c with normal n (pointing into f) against static world
  contact(f, c, n, pen, dt) {
    _r.copy(c).sub(f.pos);
    _v.crossVectors(f.ang, _r).add(f.vel);
    const vn = _v.dot(n);
    if (vn >= 0) return 0;
    _a.crossVectors(_r, n); this.invI(f, _a, _a); _t.crossVectors(_a, _r);
    const k = f.im + _t.dot(n);
    const j = (-(1 + (vn < -3 ? E : 0)) * vn) / k;
    f.vel.addScaledVector(n, j * f.im);
    _a.crossVectors(_r, n).multiplyScalar(j); f.ang.add(this.invI(f, _a, _a));
    // friction
    _v.crossVectors(f.ang, _r).add(f.vel);
    _t.copy(_v).addScaledVector(n, -_v.dot(n));
    const vt = _t.length();
    if (vt > 1e-4) {
      _t.divideScalar(vt);
      _a.crossVectors(_r, _t); this.invI(f, _a, _a); const kt = f.im + _n.crossVectors(_a, _r).dot(_t);
      const jt = Math.min(vt / kt, MU * j);
      f.vel.addScaledVector(_t, -jt * f.im);
      _a.crossVectors(_r, _t).multiplyScalar(-jt); f.ang.add(this.invI(f, _a, _a));
    }
    return j;
  }
  split(f) {
    if (f.gen >= 2 || this.list.length >= MAX - 2) return;
    if (this.onCrack) this.onCrack(f.pos, f);
    const h = f.h;
    const ax = h.x >= h.z ? 0 : 2, L = ax === 0 ? h.x * 2 : h.z * 2;
    if (L < 2.4) return;
    const cut = 0.35 + Math.random() * 0.3; // fraction for part A
    const la = L * cut, lb = L - la;
    const dirL = ax === 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const dirW = dirL.clone().applyQuaternion(f.quat);
    const sx = f.h.x * 2, sy = f.h.y * 2, sz = f.h.z * 2;
    const of = f.of.slice();
    // part B: the far end
    const pb = f.pos.clone().addScaledVector(dirW, L / 2 - lb / 2);
    const ofb = of.slice(); if (ax === 0) ofb[0] += la; else ofb[2] += la;
    const vb = f.vel.clone().addScaledVector(dirW, 1.2).add(new THREE.Vector3(0, 1, 0));
    const wb = f.ang.clone().add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5)));
    const gen = f.gen + 1;
    this.spawn(pb, f.quat, ax === 0 ? lb : sx, sy, ax === 2 ? lb : sz, vb, wb, f.ch, f.st, ofb[0], ofb[1], ofb[2], ofb[3], gen, f.src);
    // shrink f into part A
    f.pos.addScaledVector(dirW, -(L / 2 - la / 2));
    if (ax === 0) f.h.x = la / 2; else f.h.z = la / 2;
    const m = f.h.x * f.h.y * f.h.z * 8; f.m = m; f.im = 1 / m;
    const X = f.h.x * 2, Y = f.h.y * 2, Z = f.h.z * 2;
    f.iI.set(12 / (m * (Y * Y + Z * Z)), 12 / (m * (X * X + Z * Z)), 12 / (m * (X * X + Y * Y)));
    f.vel.addScaledVector(dirW, -1.2); f.gen = gen;
    f.ang.x += (Math.random() - 0.5); f.ang.z += (Math.random() - 0.5);
    this.setAttrs(f.k, f);
    if (this.onSplit) this.onSplit(f.pos, dirW);
  }
  update(dt) {
    dt = Math.min(dt, 1 / 30);
    const city = this.city, list = this.list;
    // broadphase hash for frag-frag contacts
    const hash = this.hash; hash.clear();
    for (const f of list) {
      const k = (Math.floor(f.pos.x / 8) * 73856093) ^ (Math.floor(f.pos.z / 8) * 19349663);
      let a = hash.get(k); if (!a) hash.set(k, (a = [])); a.push(f);
    }
    for (let idx = list.length - 1; idx >= 0; idx--) {
      const f = list[idx];
      f.age += dt;
      // once a plate leaves its building's footprint it disintegrates in flight
      if (!f.gone && f.src && f.age > 0.1) {
        f.src.toLocal(f.pos.x, f.pos.y, f.pos.z, _v);
        if (_v.x < -1.5 || _v.z < -1.5 || _v.x > f.src.W + 1.5 || _v.z > f.src.D + 1.5) { f.gone = true; f.life = Math.min(f.life, f.age); }
      }
      if (f.age > f.life) { if (f.scale === 1 && this.onCrumble) this.onCrumble(f); f.scale -= dt * (f.gone ? 1.6 : 1.1); if (this.onCrumbleTick) this.onCrumbleTick(f, dt); if (f.scale <= 0.02) { this.remove(idx); continue; } }
      if (f.sleep) continue;
      f.vel.y -= G * dt;
      // slabs are heavy: no rocket launches, no long flat arcs across the street
      if (f.vel.y > 8) f.vel.y = 8;
      const hv = Math.hypot(f.vel.x, f.vel.z);
      if (hv > 20) { f.vel.x *= 20 / hv; f.vel.z *= 20 / hv; }
      f.ang.multiplyScalar(Math.exp(-dt * 0.15));
      f.pos.addScaledVector(f.vel, dt);
      const w = f.ang.length();
      if (w > 1e-5) { _q.setFromAxisAngle(_v.copy(f.ang).divideScalar(w), Math.min(w, 8) * dt); f.quat.premultiply(_q).normalize(); }
      // standing structure: fast plates crash through slabs, slow ones land on them
      const gY = groundHeight(f.pos.x, f.pos.z);
      let floorY = gY;
      const spd = f.vel.length();
      if (city.cellAt(f.pos.x, f.pos.y, f.pos.z)) {
        if (spd > 11 && f.h.x * f.h.z > 6) { city.smash(f.pos, Math.min(3.5, 1 + f.h.y * 2), f.vel, 0, 1 | 2 | 16); f.vel.multiplyScalar(0.7); }
        else {
          const sh = city.supportHeight(f.pos.x, f.pos.y + f.h.y + 0.6, f.pos.z);
          if (sh > -1e9 && sh > f.pos.y - f.h.y - 1.5) floorY = Math.max(floorY, sh);
          else { _v.set(f.pos.x - (city.hitB.aabb[0] + city.hitB.aabb[1]) / 2, 0, f.pos.z - (city.hitB.aabb[2] + city.hitB.aabb[3]) / 2).normalize(); f.vel.addScaledVector(_v, 8 * dt); f.pos.addScaledVector(_v, 2 * dt); }
        }
      } else {
        const sh = city.supportHeight(f.pos.x, f.pos.y, f.pos.z);
        if (sh > -1e9 && sh > f.pos.y - f.h.y - 1.2) floorY = Math.max(floorY, sh);
      }
      // 8 corners vs floor
      _n.set(0, 1, 0);
      let maxPen = 0, jsum = 0;
      for (const sx of SG) for (const sy of SG) for (const sz of SG) {
        _s.set(sx * f.h.x, sy * f.h.y, sz * f.h.z).applyQuaternion(f.quat).add(f.pos);
        const pen = floorY - _s.y;
        if (pen > 0) { maxPen = Math.max(maxPen, pen); jsum += this.contact(f, _s, _n, pen, dt); }
      }
      if (maxPen > 0) f.pos.y += maxPen * 0.85;
      // out of the building and on the street: it breaks up and crumbles to dust within a couple of seconds
      if (maxPen > 0 && floorY === gY && !f.grounded) { f.grounded = true; f.life = Math.min(f.life, f.age + 0.6 + Math.random() * 1.4); }
      // frag vs frag: corners of f inside g
      const hk = (Math.floor(f.pos.x / 8) * 73856093) ^ (Math.floor(f.pos.z / 8) * 19349663);
      const near = hash.get(hk);
      if (near) for (const g of near) {
        if (g === f) continue;
        const rr = f.h.length() + g.h.length();
        if (f.pos.distanceToSquared(g.pos) > rr * rr) continue;
        _iq.copy(g.quat).invert();
        for (const sx of SG) for (const sy of SG) for (const sz of SG) {
          _s.set(sx * f.h.x, sy * f.h.y, sz * f.h.z).applyQuaternion(f.quat).add(f.pos);
          _v.copy(_s).sub(g.pos).applyQuaternion(_iq);
          const px = g.h.x - Math.abs(_v.x), py = g.h.y - Math.abs(_v.y), pz = g.h.z - Math.abs(_v.z);
          if (px <= 0 || py <= 0 || pz <= 0) continue;
          let pen;
          if (py <= px && py <= pz) { _n.set(0, Math.sign(_v.y), 0); pen = py; }
          else if (px <= pz) { _n.set(Math.sign(_v.x), 0, 0); pen = px; }
          else { _n.set(0, 0, Math.sign(_v.z)); pen = pz; }
          _n.applyQuaternion(g.quat);
          // treat g as heavy-ish: f takes most of the response
          const share = g.m / (f.m + g.m);
          jsum += this.contact(f, _s, _n, pen, dt) * share;
          f.pos.addScaledVector(_n, pen * 0.5 * share);
          if (g.sleep && share < 0.7) { g.sleep = false; g.still = 0; }
          g.vel.addScaledVector(_n, -0.15 * (1 - share));
        }
      }
      // hard hit: snap
      // a knock sets it spinning: tumble about a random horizontal axis, more for harder hits
      const dv = jsum * f.im;
      if (dv > 1.5) { const k = Math.min(3, dv * 0.35); f.ang.x += (Math.random() - 0.5) * k; f.ang.y += (Math.random() - 0.5) * k * 0.6; f.ang.z += (Math.random() - 0.5) * k; }
      if (jsum * f.im > SPLIT_J && f.age > 0.15) { this.split(f); if (this.onImpact) this.onImpact(f.pos, jsum * f.im, f); }
      else if (jsum * f.im > 5 && this.onImpact) this.onImpact(f.pos, jsum * f.im, f);
      if (spd < 0.4 && f.ang.length() < 0.4 && maxPen > 0) { if ((f.still += dt) > 0.8) { f.sleep = true; f.vel.set(0, 0, 0); f.ang.set(0, 0, 0); } } else f.still = 0;
      if (f.pos.y < -60) f.age = f.life + 100;
    }
    // write matrices
    const arr = this.mesh.instanceMatrix.array;
    for (let k = 0; k < list.length; k++) {
      const f = list[k];
      _s.set(f.h.x * 2, f.h.y * 2, f.h.z * 2).multiplyScalar(f.scale);
      _m.compose(f.pos, f.quat, _s);
      _m.toArray(arr, k * 16);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

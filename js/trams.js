// trams.js: E-class-ish trams on Melbourne tram streets. Each tram is three solid cars joined by springy
// couplings: on the rails they move as one; thrown, each car is its own rigid body and the couplings
// pull, bend and jerk them along behind each other.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tramLanes, groundHeight } from './world.js';
import { U } from './materials.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3();
const _q = new THREE.Quaternion(), _iq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const FLIP = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
export const CAR = new THREE.Vector3(1.35, 1.7, 5.15); // half extents; car origin sits at rail level
const CAR_Z = [10.4, 0, -10.4];
const IINV = new THREE.Vector3(1 / 9.8, 1 / 9.4, 1 / 1.6); // inverse inertia (unit mass), local axes
const K_LIN = 160, C_LIN = 14, K_BEND = 45, C_BEND = 7, MAX_BEND = 0.6, G = 9.8;

function carGeo(cab) {
  const parts = [];
  const box = (w, h, d, x, y, z, c, em = 0) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => c), 3));
    g.setAttribute('aEm', new THREE.Float32BufferAttribute(new Array(n).fill(em), 1));
    parts.push(g);
  };
  const white = [0.92, 0.93, 0.92], green = [0.0, 0.62, 0.48], glass = [0.12, 0.16, 0.2], grey = [0.45, 0.46, 0.47], dark = [0.1, 0.1, 0.1];
  box(2.65, 2.5, 9.8, 0, 1.65, 0, white);
  box(2.68, 1.0, 9.2, 0, 2.2, 0, glass, 1);
  box(2.68, 0.45, 9.8, 0, 0.75, 0, green);
  box(2.3, 0.3, 9.2, 0, 3.05, 0, grey);
  box(2.4, 0.4, 9.6, 0, 0.3, 0, dark);
  box(2.2, 2.2, 0.6, 0, 1.6, -5.0, dark); // bellows toward the next car
  if (cab) {
    box(2.5, 1.2, 0.4, 0, 2.0, 5.0, glass, 1);
    box(0.3, 0.2, 0.1, -0.8, 1.1, 5.2, [1, 0.95, 0.8], 4); box(0.3, 0.2, 0.1, 0.8, 1.1, 5.2, [1, 0.95, 0.8], 4);
  } else {
    box(2.2, 2.2, 0.6, 0, 1.6, 5.0, dark);
    box(0.08, 0.9, 1.6, 0, 3.6, 0, dark); box(1.6, 0.06, 0.3, 0, 4.05, 0, dark); // pantograph
  }
  return mergeGeometries(parts);
}

function newCar() { return { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), ang: new THREE.Vector3() }; }

export class Trams {
  constructor(scene) {
    this.lanes = tramLanes();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uNight = U.night;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEm; varying float vEm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEm = aEm;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEm; uniform float uNight;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vEm * (vEm > 1.5 ? 1. : uNight) * (vEm > 1.5 ? 1.5 : 3.);');
    };
    this.max = 40;
    this.ends = new THREE.InstancedMesh(carGeo(true), mat, this.max * 2);
    this.mids = new THREE.InstancedMesh(carGeo(false), mat, this.max);
    for (const m of [this.ends, this.mids]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.array.fill(0); scene.add(m); }
    this.list = [];
    let id = 0;
    for (let L = 0; L < this.lanes.length; L++) {
      const lane = this.lanes[L];
      const n = Math.max(1, Math.floor(lane.len / 560));
      for (let k = 0; k < n && id < this.max; k++) this.list.push(this.makeOnRoute(id++, L, (k + Math.random() * 0.4) * (lane.len / n)));
    }
    this.count = id;
  }
  makeOnRoute(id, L, s) {
    return { id, lane: L, s, speed: 9 + Math.random() * 4, v: 0, state: 'route', pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), ang: new THREE.Vector3(), t: 0, still: 0, cars: [newCar(), newCar(), newCar()] };
  }
  // place the cars rigidly from the tram's own frame (on the rails or held overhead)
  rigid(tr, vel) {
    for (let k = 0; k < 3; k++) {
      const c = tr.cars[k];
      c.pos.set(0, 0, CAR_Z[k]).applyQuaternion(tr.quat).add(tr.pos);
      c.quat.copy(tr.quat);
      if (vel) c.vel.copy(vel); c.ang.set(0, 0, 0);
    }
  }
  fling(tr, v) {
    if (tr.state === 'held') return;
    if (tr.state !== 'fly' && tr.state !== 'wreck') this.rigid(tr, tr.state === 'route' ? this.routeVel(tr, _w) : _w.set(0, 0, 0));
    tr.state = 'fly'; tr.t = 0; tr.still = 0;
    // the whole tram spins as one body; the couplings only flex afterwards
    const w = new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.4);
    const ctr = tr.cars[1].pos;
    for (const c of tr.cars) {
      c.vel.add(v).add(_a.crossVectors(w, _r.copy(c.pos).sub(ctr)));
      c.ang.add(w);
    }
  }
  nearest(p, r) {
    let best = null, bd = r * r;
    for (const tr of this.list) {
      if (tr.state === 'dead') continue;
      for (const c of tr.cars) { const d = c.pos.distanceToSquared(p); if (d < bd) { bd = d; best = tr; } }
    }
    return best;
  }
  hitCar(c, p, r) {
    _v.copy(p).sub(c.pos).applyQuaternion(_iq.copy(c.quat).invert());
    const dx = Math.max(Math.abs(_v.x) - CAR.x, 0), dy = Math.max(Math.abs(_v.y - CAR.y) - CAR.y, 0), dz = Math.max(Math.abs(_v.z) - CAR.z, 0);
    return dx * dx + dy * dy + dz * dz < r * r;
  }
  hits(tr, p, r) {
    if (tr.state === 'route' || tr.state === 'held') this.rigid(tr);
    for (const c of tr.cars) if (this.hitCar(c, p, r)) return true;
    return false;
  }
  routeVel(tr, out) { const ln = this.lanes[tr.lane]; return out.set(ln.dx * tr.v, 0, ln.dz * tr.v); }
  invI(c, v, out) {
    _iq.copy(c.quat).invert();
    out.copy(v).applyQuaternion(_iq);
    out.x *= IINV.x; out.y *= IINV.y; out.z *= IINV.z;
    return out.applyQuaternion(c.quat);
  }
  // impulse J at world point p on car c (unit mass)
  impulse(c, p, J) {
    c.vel.add(J);
    _r.copy(p).sub(c.pos);
    c.ang.add(this.invI(c, _a.crossVectors(_r, J), _a));
  }
  pointVel(c, p, out) { _r.copy(p).sub(c.pos); return out.crossVectors(c.ang, _r).add(c.vel); }
  // trams keep their distance: brake for the tram ahead and for any wreck on the tracks
  headway(tr) {
    const ln = this.lanes[tr.lane];
    let gap = 1e9;
    for (const o of this.list) {
      if (o === tr || o.state === 'dead' || o.state === 'held') continue;
      if (o.state === 'route' && o.lane === tr.lane) { const d = o.s - tr.s; if (d > 0 && d - 34 < gap) gap = d - 34; continue; }
      if (o.state === 'route') continue;
      for (const c of o.cars) {
        const rx = c.pos.x - tr.pos.x, rz = c.pos.z - tr.pos.z;
        const along = rx * ln.dx + rz * ln.dz, across = Math.abs(rx * ln.dz - rz * ln.dx);
        if (along > 0 && across < 6 && along - 22 < gap) gap = along - 22;
      }
    }
    return gap;
  }
  // couplings: a stiff-ish spring between the end points of neighbouring cars, plus a bending spring
  couple(tr, dt) {
    for (let k = 0; k < 2; k++) {
      const A = tr.cars[k], B = tr.cars[k + 1];
      const pa = _v.set(0, 1.1, -5.4).applyQuaternion(A.quat).add(A.pos);
      const pb = _w.set(0, 1.1, 5.4).applyQuaternion(B.quat).add(B.pos);
      const x = _n.copy(pb).sub(pa);
      const va = this.pointVel(A, pa, new THREE.Vector3()), vb = this.pointVel(B, pb, new THREE.Vector3());
      const F = _t.copy(x).multiplyScalar(K_LIN).addScaledVector(vb.sub(va), C_LIN).multiplyScalar(dt);
      this.impulse(A, pa, F); this.impulse(B, pb, F.negate());
      const d = x.length();
      if (d > 1.6) { const corr = x.multiplyScalar((d - 1.6) / d * 0.5); A.pos.add(corr); B.pos.sub(corr); }
      // bending and twist: torque pulling the two cars' frames back into line, damped on relative spin
      const fa = _v.set(0, 0, 1).applyQuaternion(A.quat), fb = _w.set(0, 0, 1).applyQuaternion(B.quat);
      const ua = new THREE.Vector3(0, 1, 0).applyQuaternion(A.quat), ub = new THREE.Vector3(0, 1, 0).applyQuaternion(B.quat);
      const tq = _a.crossVectors(fa, fb).add(ua.cross(ub));
      const bend = Math.acos(Math.min(1, fa.dot(fb)));
      const kb = K_BEND * (bend > MAX_BEND ? 3 : 1);
      tq.multiplyScalar(kb).addScaledVector(_r.copy(B.ang).sub(A.ang), C_BEND).multiplyScalar(dt);
      A.ang.add(this.invI(A, tq, new THREE.Vector3()));
      B.ang.sub(this.invI(B, tq, new THREE.Vector3()));
    }
  }
  // front and rear cars must not pass through each other (or the middle one) when the tram folds
  selfCollide(tr) {
    const C = tr.cars;
    for (const [a, b] of [[0, 2], [0, 1], [1, 2]]) for (const sa of [-3.4, 0, 3.4]) for (const sb of [-3.4, 0, 3.4]) {
      if (b === a + 1 && (sa < 0 && sb > 0)) continue; // the coupled ends touch by design
      const pa = _v.set(0, 1.7, sa).applyQuaternion(C[a].quat).add(C[a].pos);
      const pb = _w.set(0, 1.7, sb).applyQuaternion(C[b].quat).add(C[b].pos);
      const n = _n.copy(pb).sub(pa), d = n.length();
      if (d >= 2.8 || d < 1e-4) continue;
      n.divideScalar(d);
      const pen = (2.8 - d) * 0.5;
      C[a].pos.addScaledVector(n, -pen); C[b].pos.addScaledVector(n, pen);
      const rel = _t.copy(C[b].vel).sub(C[a].vel).dot(n);
      if (rel < 0) { C[a].vel.addScaledVector(n, rel * 0.5); C[b].vel.addScaledVector(n, -rel * 0.5); }
    }
  }
  ground(c, onHit, fx) {
    let maxPen = 0, jsum = 0;
    for (let k = 0; k < 8; k++) {
      _v.set(k & 1 ? CAR.x : -CAR.x, k & 2 ? CAR.y * 2 : 0, k & 4 ? CAR.z : -CAR.z).applyQuaternion(c.quat).add(c.pos);
      const pen = Math.max(groundHeight(_v.x, _v.z), -6) - _v.y;
      if (pen <= 0) continue;
      maxPen = Math.max(maxPen, pen);
      const pv = this.pointVel(c, _v, _w);
      if (pv.y >= 0) continue;
      _r.copy(_v).sub(c.pos);
      const ra = _a.crossVectors(_r, UP); this.invI(c, ra, ra);
      const kk = 1 + _t.crossVectors(ra, _r).y;
      const j = (-(pv.y < -4 ? 1.2 : 1) * pv.y) / kk;
      jsum += j;
      this.impulse(c, _v, _n.set(0, j, 0));
      // friction
      const pv2 = this.pointVel(c, _v, _w); pv2.y = 0;
      const vt = pv2.length();
      if (vt > 1e-3) this.impulse(c, _v, pv2.multiplyScalar(-Math.min(1, (0.55 * j) / vt) * 0.25));
    }
    if (maxPen > 0) c.pos.y += maxPen * 0.8;
    if (jsum > 6 && onHit) { onHit(c.pos, Math.min(4, jsum / 8)); if (fx && Math.random() < 0.5) fx.burstDust(c.pos, 3, 1, 4); }
    return maxPen > 0;
  }
  // tram vs tram: two spheres per car; equal masses, momentum is shared
  collide(fx, onHit) {
    const L = this.list, R = 2.3;
    for (let i = 0; i < L.length; i++) {
      const A = L[i];
      if (A.state === 'dead' || A.state === 'held') continue;
      for (let j = i + 1; j < L.length; j++) {
        const B = L[j];
        if (B.state === 'dead' || B.state === 'held') continue;
        if (A.state === 'route' && B.state === 'route') continue;
        if (A.pos.distanceToSquared(B.pos) > 40 * 40) continue;
        if (A.state === 'route') this.rigid(A, this.routeVel(A, _w));
        if (B.state === 'route') this.rigid(B, this.routeVel(B, _w));
        for (const ca of A.cars) for (const cb of B.cars) for (const sa of [-2.6, 2.6]) for (const sb of [-2.6, 2.6]) {
          const pa = _v.set(0, 1.7, sa).applyQuaternion(ca.quat).add(ca.pos);
          const pb = _w.set(0, 1.7, sb).applyQuaternion(cb.quat).add(cb.pos);
          const n = _n.copy(pb).sub(pa), d = n.length();
          if (d >= R * 2 || d < 1e-4) continue;
          n.divideScalar(d);
          const rel = new THREE.Vector3().copy(this.pointVel(cb, pb, new THREE.Vector3())).sub(this.pointVel(ca, pa, new THREE.Vector3())).dot(n);
          if (rel < 0) {
            const jn = -rel * 0.6;
            for (const T of [A, B]) if (T.state === 'route' || T.state === 'wreck') { T.state = 'fly'; T.t = 0; T.still = 0; }
            this.impulse(ca, pa, n.clone().multiplyScalar(-jn * 0.5));
            this.impulse(cb, pb, n.clone().multiplyScalar(jn * 0.5));
            ca.vel.y += jn * 0.05; cb.vel.y += jn * 0.05;
            if (jn > 4) { fx.sparks(pa.clone().addScaledVector(n, R), 6, 1, 0.8, 0.5, 10, 0.4); onHit && onHit(pa, Math.min(4, jn / 4)); }
          }
          const pen = (R * 2 - d) * 0.5;
          if (A.state !== 'route') ca.pos.addScaledVector(n, -pen);
          if (B.state !== 'route') cb.pos.addScaledVector(n, pen);
        }
      }
    }
  }
  update(dt, city, fx, onHit) {
    this.collide(fx, onHit);
    for (const tr of this.list) {
      if (tr.state === 'route') {
        const gap = this.headway(tr);
        const want = Math.max(0, Math.min(tr.speed, gap * 0.35));
        tr.v += Math.max(-6 * dt, Math.min(1.5 * dt, want - tr.v));
        tr.s += tr.v * dt;
        const lane = this.lanes[tr.lane];
        if (tr.s > lane.len) { tr.lane ^= 1; tr.s -= lane.len; }
        const ln = this.lanes[tr.lane];
        tr.pos.set(ln.ax + ln.dx * tr.s, 0, ln.az + ln.dz * tr.s);
        tr.pos.y = Math.max(0, groundHeight(tr.pos.x, tr.pos.z));
        tr.quat.setFromAxisAngle(UP, Math.atan2(ln.dx, ln.dz));
        this.rigid(tr);
      } else if (tr.state === 'held') {
        this.rigid(tr);
      } else if (tr.state === 'fly' || tr.state === 'wreck') {
        tr.t += dt;
        if (tr.state === 'fly') {
          const sub = Math.max(2, Math.ceil(dt / 0.0056)), h = dt / sub;
          let slow = true;
          for (let s = 0; s < sub; s++) {
            this.couple(tr, h);
            this.selfCollide(tr);
            for (const c of tr.cars) {
              c.vel.y -= G * h;
              if (c.ang.lengthSq() > 25) c.ang.setLength(5);
              if (c.vel.lengthSq() > 150 * 150) c.vel.setLength(150);
              c.pos.addScaledVector(c.vel, h);
              const w = c.ang.length();
              if (w > 1e-5) { _q.setFromAxisAngle(_v.copy(c.ang).divideScalar(w), w * h); c.quat.premultiply(_q).normalize(); }
              if (this.ground(c, s === 0 ? onHit : null, fx)) { c.vel.x *= Math.pow(0.35, h); c.vel.z *= Math.pow(0.35, h); c.ang.multiplyScalar(Math.pow(0.3, h)); }
            }
          }
          for (const c of tr.cars) {
            if (c.vel.lengthSq() > 1 || c.ang.lengthSq() > 0.15) slow = false;
            // carve through buildings
            const sp = c.vel.length();
            if (sp > 14) {
              _w.set(0, 1.7, 0).applyQuaternion(c.quat).add(c.pos);
              const n = city.smash(_w, 2.7, c.vel, 1);
              if (n) { c.vel.multiplyScalar(Math.pow(0.95, n)); onHit && onHit(c.pos, Math.min(4, n / 3)); }
            }
          }
          tr.still = slow ? tr.still + dt : 0;
          if (tr.still > 0.6) { tr.state = 'wreck'; tr.t = 0; }
        } else if (tr.t > 45) { tr.state = 'dead'; tr.t = 0; }
        tr.pos.copy(tr.cars[1].pos); tr.quat.copy(tr.cars[1].quat); tr.vel.copy(tr.cars[1].vel);
      } else if (tr.state === 'dead') {
        tr.t += dt;
        if (tr.t > 5) Object.assign(tr, this.makeOnRoute(tr.id, (Math.random() * this.lanes.length) | 0, 0));
      }
    }
    // draw
    const ea = this.ends.instanceMatrix.array, ma = this.mids.instanceMatrix.array;
    for (const tr of this.list) {
      const id = tr.id;
      if (tr.state === 'dead') { ea.fill(0, id * 32, id * 32 + 32); ma.fill(0, id * 16, id * 16 + 16); continue; }
      const [c0, c1, c2] = tr.cars;
      _m.compose(c0.pos, c0.quat, _s).toArray(ea, id * 32);
      _m.compose(c2.pos, _q.copy(c2.quat).multiply(FLIP), _s).toArray(ea, id * 32 + 16);
      _m.compose(c1.pos, c1.quat, _s).toArray(ma, id * 16);
    }
    this.ends.instanceMatrix.needsUpdate = true; this.mids.instanceMatrix.needsUpdate = true;
  }
}

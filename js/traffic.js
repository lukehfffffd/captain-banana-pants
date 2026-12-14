// traffic.js: cars driving the CBD grid. Each one is a single instance of the plain car body, sliding along a
// lane at a steady speed and wrapping at the lane's end. A hit hands the car to Wrecks (crumpled, flying)
// and the car drives back in from the lane's start some time later.
import * as THREE from 'three';
import { NS_X, EW_Z, groundHeight } from './world.js';
import { carGeometry } from './wrecks.js';

const COUNT = 80, OFF = 5.5, RESPAWN = 30, HIT_R = 2.4;
const COLS = [[0.75, 0.08, 0.07], [0.9, 0.9, 0.88], [0.08, 0.09, 0.1], [0.55, 0.57, 0.6], [0.1, 0.22, 0.5], [0.85, 0.65, 0.1], [0.2, 0.4, 0.25], [0.35, 0.36, 0.38]];
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Matrix4().makeScale(0, 0, 0), _c = new THREE.Color(), _d = new THREE.Vector3();

function lanes() {
  const out = [];
  const street = (ax, az, bx, bz) => {
    for (const rev of [false, true]) {
      const A = rev ? [bx, bz] : [ax, az], B = rev ? [ax, az] : [bx, bz];
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / len, dz = (B[1] - A[1]) / len;
      out.push({ ax: A[0] + dz * OFF, az: A[1] - dx * OFF, dx, dz, len, speed: 11 + Math.random() * 4 }); // keep left
    }
  };
  for (const x of NS_X) street(x, -420, x, 420);
  for (const z of EW_Z) street(-820, z, 820, z);
  return out;
}

export class Traffic {
  constructor(scene, mat, wrecks) {
    this.wrecks = wrecks;
    this.lanes = lanes();
    this.mesh = new THREE.InstancedMesh(carGeometry(), mat, COUNT);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    // spread the cars over the lanes by length, evenly spaced along each one
    const total = this.lanes.reduce((a, l) => a + l.len, 0);
    this.list = [];
    let k = 0;
    for (const L of this.lanes) {
      const n = Math.max(1, Math.ceil(COUNT * L.len / total));
      for (let j = 0; j < n && k < COUNT; j++, k++) {
        const c = COLS[(Math.random() * COLS.length) | 0];
        this.list.push({ i: k, lane: L, s: (j + Math.random() * 0.6) * L.len / n, col: c, gone: 0, pos: new THREE.Vector3(), yaw: Math.atan2(L.dx, L.dz) });
        this.mesh.setColorAt(k, _c.setRGB(c[0], c[1], c[2]));
      }
    }
    this.mesh.count = this.list.length;
    this.mesh.instanceColor.needsUpdate = true;
    this.update(0);
  }

  update(dt) {
    for (const c of this.list) {
      if (c.gone > 0) {
        c.gone -= dt;
        if (c.gone > 0) continue;
        c.s = 0; // drives back in from the edge of the grid
      }
      const L = c.lane;
      c.s = (c.s + L.speed * dt) % L.len;
      const x = L.ax + L.dx * c.s, z = L.az + L.dz * c.s;
      c.pos.set(x, Math.max(0, groundHeight(x, z)) + 0.6, z);
      _q.setFromAxisAngle(UP, c.yaw);
      this.mesh.setMatrixAt(c.i, _m.compose(c.pos, _q, _s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  remove(c) { c.gone = RESPAWN; this.mesh.setMatrixAt(c.i, _z); this.mesh.instanceMatrix.needsUpdate = true; }

  // a blow at p: cars within reach are crumpled into flying wrecks. keep = the chance each one shrugs it off
  hit(p, r, dir, keep = 0) {
    let n = 0;
    const rr = (r + HIT_R) ** 2;
    for (const c of this.list) {
      if (c.gone > 0 || c.pos.distanceToSquared(p) > rr) continue;
      if (keep && Math.random() < keep) continue;
      this.remove(c);
      const w = this.wrecks.spawn(c.pos, c.yaw, c.col[0], c.col[1], c.col[2], dir);
      if (!dir) { w.vel.x += (c.pos.x - p.x) * 2; w.vel.z += (c.pos.z - p.z) * 2; w.vel.y += 8; }
      w.vel.addScaledVector(_d.set(c.lane.dx, 0, c.lane.dz), c.lane.speed * 0.5); // keeps some of its own way
      w.vel.multiplyScalar(this.wrecks.velScale); // (softer in kaiju mode)
      n++;
    }
    return n;
  }

  nearest(p, r) {
    let best = null, bd = r * r;
    for (const c of this.list) { if (c.gone > 0) continue; const d = c.pos.distanceToSquared(p); if (d < bd) { bd = d; best = c; } }
    return best ? { car: best, d: Math.sqrt(bd) } : null;
  }

  // the hero lifts it off the road: it becomes an intact car held by Wrecks
  take(c) { this.remove(c); return this.wrecks.hold(c.col[0], c.col[1], c.col[2], c.pos); }
}

// port.js: the container port on the harbour by the stadium. Quay walls, a container yard, ship-to-shore gantry
// cranes and moored container ships that roll. Knock a ship hard enough (or let something big come up out of the
// water under it: surge()) and containers slide off the low side, splash, float a while, then sink.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HARBOUR, WATER_Y, groundHeight, isWater } from './world.js';
import { waterRipple } from './materials.js';

const CL = 12.2, CH = 2.6, CW = 2.44; // a 40 ft box
const COLS = [0xa8382c, 0x2f5d8a, 0x2f7a4a, 0xc9792c, 0x8a8f94, 0xd8cfbd, 0x7a3e2b, 0x1f6f78, 0xc9a227, 0x5a3f7a];
const QN = HARBOUR[2], QW = HARBOUR[0], QE = HARBOUR[1]; // north quay line, west and east quay lines
const OVER = 10; // the wharf deck stands out over the water on piles this far
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const CRANE_PTS = [[0, 79, -12], [0, 50, 70], [0, 50, -54], [0, 48, 30], [0, 48, 0]].map((a) => new THREE.Vector3(...a)); // (crane top, boom tip, back, mid-boom, over the legs)
const ONE = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Vector3(0, 0, 0);

function ribTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  for (let x = 0; x < 256; x++) { const v = 205 + 38 * Math.sin((x / 256) * Math.PI * 2 * 30); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, 64); }
  g.fillStyle = 'rgb(130,130,130)'; g.fillRect(0, 0, 256, 4); g.fillRect(0, 60, 256, 4); g.fillRect(0, 0, 5, 64); g.fillRect(251, 0, 5, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function bar(A, B, w) { const g = new THREE.BoxGeometry(w, w, A.distanceTo(B)); _m.lookAt(A, B, new THREE.Vector3(0, 1, 0)); _m.setPosition(_v.copy(A).add(B).multiplyScalar(0.5)); return g.applyMatrix4(_m); }

export class Port {
  constructor(scene, fx) {
    this.velScale = 1;
    this.scene = scene; this.fx = fx; this.onSplash = null;
    const tex = ribTexture();
    this.cMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.25 });
    this.cGeo = new THREE.BoxGeometry(CL, CH, CW);
    this.quays();
    this.yard();
    this.cranes();
    this.ships = [
      this.ship(-1722, QN + OVER + 2 + 16, 0, 190, 0x1d2a3a, 0xd8d4cc, 1),
      this.ship(-1478, QN + OVER + 2 + 16, Math.PI, 175, 0x7a2a22, 0xe6e2da, 2),
      this.ship(QE - OVER - 2 - 16, 430, Math.PI / 2, 165, 0x22303a, 0xd8d4cc, 3),
      this.ship(-1625, 520, 0.35, 205, 0x2b2b2b, 0xe6e2da, 4, true), // at anchor in the middle of the basin
    ];
    this.loose(); this.t = 0;
  }
  // wharf decks on piles along the three quays: a concrete slab, a dark fender line, bollards
  quays() {
    const parts = [], dark = [];
    const deck = (x0, x1, z0, z1) => { parts.push(box(x1 - x0, 9.5, z1 - z0, (x0 + x1) / 2, -4.7, (z0 + z1) / 2)); };
    const wEnd = 760, eEnd = 668;
    deck(QW - 4, QE + 4, QN - 4, QN + OVER); dark.push(box(QE - QW - OVER * 2, 1.2, 0.8, (QW + QE) / 2, -0.9, QN + OVER + 0.2));
    deck(QW - 4, QW + OVER, QN, wEnd); dark.push(box(0.8, 1.2, wEnd - QN - OVER, QW + OVER + 0.2, -0.9, (QN + OVER + wEnd) / 2));
    deck(QE - OVER, QE + 4, QN, eEnd); dark.push(box(0.8, 1.2, eEnd - QN - OVER, QE - OVER - 0.2, -0.9, (QN + OVER + eEnd) / 2));
    for (let x = QW + 20; x < QE - 10; x += 24) dark.push(new THREE.CylinderGeometry(0.45, 0.55, 0.9, 6).translate(x, 0.45, QN + OVER - 1));
    const m1 = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.9 }));
    const m2 = new THREE.Mesh(mergeGeometries(dark), new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.6 }));
    m1.receiveShadow = true; m2.castShadow = true; this.scene.add(m1, m2);
  }
  inQuay(x, z) {
    return (z > QN - 4 && z < QN + OVER && x > QW - 4 && x < QE + 4) || (x > QW - 4 && x < QW + OVER && z > QN && z < 760) || (x > QE - OVER && x < QE + 4 && z > QN && z < 668);
  }
  // the stacking yard behind the north quay: blocks of 5 x 6 stacks, 0-5 high, lanes between for the straddle carriers
  yard() {
    const R = (() => { let s = 4242; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const slots = []; let n = 0;
    for (let bx = QW + 30; bx + 5 * 12.8 < -1395; bx += 5 * 12.8 + 12) for (let bz = -200; bz + 6 * 2.75 < 64; bz += 6 * 2.75 + 7) {
      if (R() < 0.08) continue; const fill = 0.35 + R() * 0.65, base = 1 + R() * 4;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
        const h = R() < fill ? Math.max(1, Math.min(5, Math.round(base + (R() - 0.5) * 2.5))) : 0;
        slots.push({ x: bx + i * 12.8 + CL / 2, z: bz + j * 2.75 + CW / 2, h, ids: [] }); n += h;
      }
    }
    const im = new THREE.InstancedMesh(this.cGeo, this.cMat, n); let k = 0;
    for (const s of slots) for (let t = 0; t < s.h; t++) {
      _m.compose(_v.set(s.x, groundHeight(s.x, s.z) + CH / 2 + t * CH, s.z), _q.identity(), ONE); im.setMatrixAt(k, _m);
      im.setColorAt(k, _c.setHex(COLS[(R() * COLS.length) | 0]).multiplyScalar(0.85 + R() * 0.3)); s.ids.push(k++);
    }
    im.castShadow = im.receiveShadow = true; this.scene.add(im);
    this.yardMesh = im; this.slots = slots;
    this.grid = new Map(); for (const s of slots) { const key = Math.floor(s.x / 20) + ',' + Math.floor(s.z / 20); if (!this.grid.has(key)) this.grid.set(key, []); this.grid.get(key).push(s); }
  }
  slotsNear(x, z, r) {
    const out = [];
    const rx = r + CL / 2, rz = r + CW / 2; // (a slot is filed under its centre: look as far out as a box reaches)
    for (let i = Math.floor((x - rx) / 20); i <= Math.floor((x + rx) / 20); i++) for (let j = Math.floor((z - rz) / 20); j <= Math.floor((z + rz) / 20); j++) {
      const l = this.grid.get(i + ',' + j); if (l) for (const s of l) if (Math.abs(s.x - x) < r + CL / 2 && Math.abs(s.z - z) < r + CW / 2) out.push(s);
    }
    return out;
  }
  // ship-to-shore gantry cranes on the north quay: legs on rails, a boom reaching out over the ships. Each has its
  // own finely cut frame so a hit can dent and kink it; enough damage leans it, then brings it down
  cranes() {
    const A = (x, y, z) => new THREE.Vector3(x, y, z), seg = (v) => Math.max(1, Math.min(32, Math.round(v / 4)));
    const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d)).translate(x, y, z);
    const br = (P, Q, w) => { const g = new THREE.BoxGeometry(w, w, P.distanceTo(Q), 1, 1, seg(P.distanceTo(Q))); _m.lookAt(P, Q, new THREE.Vector3(0, 1, 0)); _m.setPosition(_v.copy(P).add(Q).multiplyScalar(0.5)); return g.applyMatrix4(_m); };
    const steel = [], white = [], hit = []; // hit: the solid parts, as local boxes [x0, y0, z0, x1, y1, z1]
    const solid = (w, h, d, x, y, z) => { hit.push([x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2]); return bx(w, h, d, x, y, z); };
    for (const sx of [-9, 9]) {
      steel.push(solid(2, 46, 2, sx, 23, 0), solid(2, 46, 2, sx, 23, -30), bx(1.6, 2, 32, sx, 1.5, -15), bx(1.2, 1.2, 30, sx, 22, -15), br(A(sx, 2, 0), A(sx, 44, -30), 0.8));
      steel.push(solid(1.4, 3, 128, sx * 0.75, 48.5, 8), solid(1.5, 30, 1.5, sx * 0.75, 64, -12));
      steel.push(br(A(sx * 0.6, 79, -12), A(sx * 0.7, 50, 70), 0.5), br(A(sx * 0.6, 79, -12), A(sx * 0.7, 50, -54), 0.5));
    }
    steel.push(solid(20, 2.5, 2, 0, 46, 0), solid(20, 2.5, 2, 0, 46, -30), bx(15, 1.5, 1.5, 0, 79, -12), bx(14, 1.2, 1.2, 0, 50, 70));
    white.push(solid(12, 7, 12, 0, 53.5, -42), bx(8, 3, 6, 0, 45.5, 34), bx(3, 3, 3, 3, 43, 30));
    const sg = mergeGeometries(steel), wg = mergeGeometries(white);
    const red = new THREE.MeshStandardMaterial({ color: 0xb8342a, roughness: 0.6, metalness: 0.4 }), blue = red.clone(); blue.color.setHex(0x2d5f9c);
    const wm = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6 });
    this.cranesL = [-1800, -1735, -1670, -1545, -1480, -1415].map((x, i) => {
      const g = new THREE.Group(), a = new THREE.Mesh(sg.clone(), i < 3 ? red : blue), b = new THREE.Mesh(wg.clone(), wm);
      a.castShadow = b.castShadow = true; g.add(a, b); g.position.set(x, 0, QN - 6); this.scene.add(g);
      return { g, geos: [a.geometry, b.geometry], hit, base: g.position.clone(), dmg: 0, hitT: 0, lean: new THREE.Vector3(), th: 0, thV: 0, fall: null, down: false };
    });
  }
  // a dent: every vertex near the hit moves with it, most at the middle (a long girder kinks rather than shifts)
  dent(C, lp, ldir, depth, R) {
    for (const g of C.geos) {
      const P = g.attributes.position, a = P.array;
      for (let i = 0; i < a.length; i += 3) {
        const dx = a[i] - lp.x, dy = a[i + 1] - lp.y, dz = a[i + 2] - lp.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > R * R) continue;
        const f = (1 - Math.sqrt(d2) / R) ** 2 * depth * (0.85 + Math.random() * 0.3);
        a[i] += ldir.x * f; a[i + 1] += ldir.y * f; a[i + 2] += ldir.z * f;
      }
      P.needsUpdate = true; g.computeVertexNormals();
    }
  }
  // something hits the cranes at p (radius r) with vel: dents where it touches, and it leans further with each blow.
  // It almost never goes over: only a crane already bent past ~3000 of damage, struck very hard (>150)
  craneHit(p, r, vel, k = 1) {
    const sp = vel.length() * k; if (sp < 6) return 0; let n = 0;
    for (const C of this.cranesL) {
      if (C.fall || C.hitT > this.t) continue;
      _v.copy(p).sub(C.g.position); if (_v.x * _v.x + _v.z * _v.z > 140 * 140 || _v.y > 90) continue;
      _v.applyQuaternion(_q.copy(C.g.quaternion).invert());
      const touch = C.hit.some((h) => { const dx = Math.max(h[0] - _v.x, 0, _v.x - h[3]), dy = Math.max(h[1] - _v.y, 0, _v.y - h[4]), dz = Math.max(h[2] - _v.z, 0, _v.z - h[5]); return dx * dx + dy * dy + dz * dz < r * r; });
      if (!touch) continue;
      C.hitT = this.t + 0.15; n++;
      const ld = _s.copy(vel).normalize().applyQuaternion(_q), lp = _v.clone();
      this.dent(C, lp, ld, Math.min(6, sp * 0.05), 5 + Math.min(10, sp * 0.06));
      C.dmg += sp; const h = _s.copy(vel).setY(0); if (h.lengthSq() > 1e-4) C.lean.addScaledVector(h.normalize(), sp);
      this.onCraneHit?.(p, sp);
      if (C.dmg > 3000 && sp > 150) this.topple(C);
    }
    return n;
  }
  topple(C) {
    const d = C.lean.lengthSq() > 1e-4 ? C.lean.clone().setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    // it goes over on the edge of its footprint on that side, about a level axis across the fall
    const ld = d.clone().applyQuaternion(_q.copy(C.g.quaternion).invert());
    C.fall = { dir: d, axis: new THREE.Vector3(0, 1, 0).cross(d).normalize(), piv: new THREE.Vector3(Math.max(-9, Math.min(9, ld.x * 12)), 0, -15 + Math.max(-15, Math.min(15, ld.z * 20))), q0: C.g.quaternion.clone(), landed: false };
    C.th = 0.05; C.thV = 0.05;
  }
  craneUpdate(dt) {
    for (const C of this.cranesL) {
      if (!C.fall) { // damage shows as a lean: 4 degrees at 250, growing towards ~17
        if (C.dmg > 0) { const L = 0.3 * (1 - Math.exp(-C.dmg / 1200)), ax = _v.set(0, 1, 0).cross(_s.copy(C.lean).setY(0).normalize()); if (ax.lengthSq() > 1e-6) C.g.quaternion.setFromAxisAngle(ax.normalize(), L); }
        continue;
      }
      if (C.down) continue;
      const F = C.fall; C.thV += 0.42 * Math.sin(C.th + 0.08) * dt; C.th += C.thV * dt;
      if (C.th > 1.42) { C.th = 1.42; if (!F.landed) { F.landed = true; this.craneLand(C); } C.thV *= -0.18; if (Math.abs(C.thV) < 0.03) { C.thV = 0; C.down = true; } } // (one heavy bounce, then still)
      // turn about the pivot: position = base + piv - R*piv
      _q.setFromAxisAngle(F.axis, C.th).multiply(F.q0);
      const pw = _v.copy(F.piv).applyQuaternion(F.q0); C.g.quaternion.copy(_q);
      C.g.position.copy(C.base).add(pw).sub(_s.copy(F.piv).applyQuaternion(_q));
      // on the way down, its top, boom tip and back end hit any other crane in the way, at the speed they are moving;
      // a crane it strikes leans its weight on it (and may go over in turn)
      C.g.updateMatrixWorld(); F.prev = F.prev || CRANE_PTS.map((q) => q.clone().applyMatrix4(C.g.matrixWorld));
      CRANE_PTS.forEach((q, k) => {
        const w = q.clone().applyMatrix4(C.g.matrixWorld), v = w.clone().sub(F.prev[k]).divideScalar(Math.max(dt, 1e-3)); F.prev[k] = w;
        if (v.lengthSq() > 25 && this.craneHit(w, 5, v)) { C.thV *= 0.55; this.onCraneHit?.(w, v.length()); }
      });
    }
  }
  // the crane hits the ground (or a ship, or the water) along its length: boxes scatter, ships it lands on roll
  craneLand(C) {
    const d = C.fall.dir, P = new THREE.Vector3(), down = new THREE.Vector3();
    for (let s = 0; s < 100; s += 7) {
      P.copy(C.base).addScaledVector(d, s + 6); P.y = 4; down.copy(d).multiplyScalar(8).setY(-22);
      this.shove(P, 7, down, 1, true, true); // (and a crane it falls across takes the hit too)
      for (const S of this.ships) { _v.copy(P).sub(S.g.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw); if (Math.abs(_v.x) < S.L / 2 && Math.abs(_v.z) < S.B / 2) this.push(S, P, _s.set(0, -60, 0)); }
      if (isWater(P.x, P.z) && !this.inQuay(P.x, P.z) && s % 14 === 0) this.splash(P, true);
      else if (s % 14 === 0) this.fx.burstDust(P, 10, 3, 8);
    }
    this.onCraneFall?.(_v.copy(C.base).addScaledVector(d, 40));
  }
  // a container ship: a boxy hull with a sharp bow, the bridge house aft, its deck stacked in bays
  ship(x, z, yaw, L, hullCol, houseCol, seed, anchored = false) {
    let s = seed * 7919; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const B = 32, D = 18, draft = 10, deckY = D - draft;
    const sh = new THREE.Shape(), hb = B / 2;
    sh.moveTo(-L / 2, -hb + 3); sh.quadraticCurveTo(-L / 2, -hb, -L / 2 + 3, -hb); sh.lineTo(L / 2 - 40, -hb);
    sh.bezierCurveTo(L / 2 - 14, -hb, L / 2, -5, L / 2, 0); sh.bezierCurveTo(L / 2, 5, L / 2 - 14, hb, L / 2 - 40, hb);
    sh.lineTo(-L / 2 + 3, hb); sh.quadraticCurveTo(-L / 2, hb, -L / 2, hb - 3); sh.closePath();
    const hg = new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, -draft, 0);
    const g = new THREE.Group();
    const hull = new THREE.Mesh(hg, [new THREE.MeshStandardMaterial({ color: 0x5d665e, roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: hullCol, roughness: 0.55, metalness: 0.2 })]);
    const band = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, 0.25, 0), new THREE.MeshStandardMaterial({ color: 0x8e2a22, roughness: 0.6 }));
    band.scale.set(1.004, 1, 1.01);
    const hx = -L / 2 + 14, houseM = new THREE.MeshStandardMaterial({ color: houseCol, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.25, metalness: 0.5 });
    const house = new THREE.Mesh(mergeGeometries([box(14, 26, 24, hx, deckY + 13, 0), box(9, 3, B + 2, hx + 2, deckY + 24.5, 0), box(6, 12, 6, hx - 9, deckY + 6, 0)]), houseM);
    const win = new THREE.Mesh(mergeGeometries([box(14.3, 1.6, 24.3, hx, deckY + 21.5, 0), box(9.2, 1.3, B + 2.2, hx + 2, deckY + 24.5, 0), box(14.3, 0.9, 24.3, hx, deckY + 16, 0), box(14.3, 0.9, 24.3, hx, deckY + 11, 0)]), dark);
    const funnel = new THREE.Mesh(box(7, 9, 6, hx - 6, deckY + 30.5, 0), new THREE.MeshStandardMaterial({ color: [0xc9a227, 0x2f5d8a, 0xa8382c, 0xd8cfbd][seed % 4], roughness: 0.5 }));
    // cargo: bays of 40 ft boxes across 12 rows, stacked 2-7 high, lower at the bow and at the outer rows
    const x0 = hx + 12, nb = Math.floor((L / 2 - 30 - x0) / 13.2), rows = 12, H = [];
    for (let b = 0; b < nb; b++) { const top = 3 + R() * 4 - (b === nb - 1 ? 2 : 0);
      for (let r = 0; r < rows; r++) H.push(R() < 0.06 ? 0 : Math.max(1, Math.min(7, Math.round(top - (r === 0 || r === rows - 1 ? R() * 2 : 0) + (R() - 0.5))))); }
    const n = H.reduce((a, b) => a + b, 0), im = new THREE.InstancedMesh(this.cGeo, this.cMat, n), stacks = []; let k = 0;
    for (let b = 0; b < nb; b++) for (let r = 0; r < rows; r++) {
      const ids = [], lx = x0 + 6.6 + b * 13.2, lz = (r - (rows - 1) / 2) * 2.55;
      for (let t = 0; t < H[b * rows + r]; t++) { _m.makeTranslation(lx, deckY + CH / 2 + t * CH, lz); im.setMatrixAt(k, _m); im.setColorAt(k, _c.setHex(COLS[(R() * COLS.length) | 0]).multiplyScalar(0.85 + R() * 0.3)); ids.push(k++); }
      stacks.push({ lx, lz, ids });
    }
    for (const o of [hull, house, win, funnel, im]) { o.castShadow = true; o.receiveShadow = true; }
    g.add(hull, band, house, win, funnel, im); g.position.set(x, WATER_Y, z); g.rotation.y = yaw; this.scene.add(g);
    const solid = [[hx - 7, deckY, -12, hx + 7, deckY + 26, 12], [hx - 2.5, deckY + 23, -B / 2 - 1, hx + 6.5, deckY + 26, B / 2 + 1], [hx - 9.5, deckY + 26, -3, hx - 2.5, deckY + 35, 3]]; // bridge house, bridge wings, funnel
    return { g, im, stacks, solid, L, B, deckY, x0, x: x, z: z, yaw, anchored, roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0, drift: new THREE.Vector3(), ph: R() * 6 };
  }
  loose() {
    const N = 300, im = new THREE.InstancedMesh(this.cGeo, this.cMat, N);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = true;
    for (let i = 0; i < N; i++) { im.setMatrixAt(i, _m.compose(ZERO, _q.identity(), ZERO)); im.setColorAt(i, _c.setHex(0xffffff)); }
    this.scene.add(im); this.lm = im;
    this.L = Array.from({ length: N }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), st: 0, t: 0, life: 0, sinkV: 0, born: 0 }));
  }
  // a container leaves its stack: hidden there, a loose copy carries on with this velocity
  free(mesh, id, world, vel, spin = 1) {
    let o = this.L.find((c) => !c.on); if (!o) o = this.L.reduce((a, c) => (c.st !== 5 && (a.st === 5 || c.born < a.born) ? c : a)); // (pool full: the oldest goes)
    const i = this.L.indexOf(o);
    world.decompose(o.p, o.q, _s); o.v.copy(vel); o.w.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2).multiplyScalar(spin);
    o.on = true; o.st = 0; o.t = 0; o.life = 15 + Math.random() * 35; o.sinkV = 0.05; o.born = this.t; o.tilt = (Math.random() - 0.5) * 0.25; o.end = Math.random() < 0.5 ? 1 : -1;
    mesh.getColorAt(id, _c); this.lm.setColorAt(i, _c); this.lm.instanceColor.needsUpdate = true;
    mesh.setMatrixAt(id, _m.compose(ZERO, _q.identity(), ZERO)); mesh.instanceMatrix.needsUpdate = true;
    return o;
  }
  // the top of whatever you could stand on here: wharf decks, ship decks and their stacks, yard stacks. Only what
  // is no more than a step above feet at y counts, so walking into a stack pushes it instead of popping you on top
  floorAt(x, z, y = Infinity) {
    let f = this.inQuay(x, z) ? 0.05 : -999;
    for (const S of this.ships) {
      _v.set(x, 0, z).sub(S.g.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw);
      if (Math.abs(_v.x) > S.L / 2 || Math.abs(_v.z) > S.B / 2) continue;
      const base = S.g.position.y - _v.z * Math.sin(S.roll) + _v.x * Math.sin(S.pitch), st = this.stackAt(S, _v.x, _v.z);
      let top = base + S.deckY + (st ? st.ids.filter((id) => id >= 0).length * CH : 0);
      for (const h of S.solid) if (_v.x > h[0] && _v.x < h[3] && _v.z > h[2] && _v.z < h[5]) top = Math.max(top, base + h[4]); // (the bridge roof, the wings)
      if (top > y + 1.5) top = base + S.deckY; if (top <= y + 1.5) f = Math.max(f, top);
    }
    if (x < -1390 && z < 70) for (const s of this.slotsNear(x, z, 0)) { const top = groundHeight(s.x, s.z) + s.ids.filter((id) => id >= 0).length * CH; if (top <= y + 1.5) f = Math.max(f, top); }
    return f;
  }
  stackAt(S, lx, lz) {
    const b = Math.floor((lx - S.x0) / 13.2), r = Math.round(lz / 2.55 + 5.5); if (b < 0 || r < 0 || r > 11) return null;
    const st = S.stacks[b * 12 + r]; return st && Math.abs(st.lx - lx) < CL / 2 ? st : null;
  }
  // knock a ship: an impulse (m/s, scaled by how heavy a ship is) at a world point rolls, pitches and heaves it
  push(S, P, J) {
    _v.copy(P).sub(S.g.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw); const lx = _v.x, ly = _v.y, lz = _v.z;
    _s.copy(J).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw);
    S.rollV += (_s.z * Math.max(2, ly) * 0.0003 - _s.y * lz * 0.0003) / (S.L / 180);
    S.pitchV += (_s.y * lx * 0.00003 - _s.x * ly * 0.00003) / (S.L / 180) ** 2;
    S.heaveV += _s.y * 0.05;
    if (S.anchored) S.drift.addScaledVector(J.setY(0), 0.03);
  }
  // a container off the top of a stack at the low side, sliding away over the edge
  shed(S, side) {
    const cand = S.stacks.filter((st) => st.ids.some((id) => id >= 0) && st.lz * side > 2); if (!cand.length) return;
    cand.sort((a, b) => b.lz * side - a.lz * side); const st = cand[Math.floor(Math.random() * Math.min(cand.length, 8))];
    const t = st.ids.findLastIndex((id) => id >= 0), id = st.ids[t]; st.ids[t] = -1;
    S.im.getMatrixAt(id, _m); _m.premultiply(S.g.matrixWorld);
    const dir = new THREE.Vector3(0, 0, side).applyQuaternion(S.g.quaternion);
    this.free(S.im, id, _m, dir.multiplyScalar(4 + Math.random() * 5).setY(1 + Math.random() * 2), 0.6);
  }
  shedBow(S) {
    const cand = S.stacks.filter((st) => st.ids.some((id) => id >= 0)); if (!cand.length) return;
    const mx = Math.max(...cand.map((st) => st.lx)), front = cand.filter((st) => st.lx > mx - 14), st = front[(Math.random() * front.length) | 0];
    const t = st.ids.findLastIndex((id) => id >= 0), id = st.ids[t]; st.ids[t] = -1;
    S.im.getMatrixAt(id, _m); _m.premultiply(S.g.matrixWorld);
    this.free(S.im, id, _m, new THREE.Vector3(5 + Math.random() * 5, 0.5, (Math.random() - 0.5) * 2).applyQuaternion(S.g.quaternion), 0.6);
  }
  // knock loose every box in stacks near a point (and all above it), flung with this velocity
  burst(stacks, test, worldOf, vel, spread) {
    let n = 0;
    for (const st of stacks) {
      const t0 = st.ids.findIndex((id, t) => id >= 0 && test(st, t)); if (t0 < 0) continue;
      for (let t = t0; t < st.ids.length; t++) { const id = st.ids[t]; if (id < 0) continue; st.ids[t] = -1;
        const { mesh, m } = worldOf(st, id); _v.set((Math.random() - 0.5) * spread, Math.random() * spread * 0.6, (Math.random() - 0.5) * spread).add(vel).multiplyScalar(t === t0 ? 1 : 0.6);
        this.free(mesh, id, m, _v.clone(), 1.5); n++; }
    }
    return n;
  }
  // the push a box gets from something moving into it at vel, from p (heavy: it takes about half the speed)
  kick(out, p, c, vel, k) {
    const sp = vel.length(); _s.set(c.x - p.x, 0, c.z - p.z); if (_s.lengthSq() < 1e-4) _s.set(vel.x, 0, vel.z); _s.normalize();
    out.copy(vel).multiplyScalar(0.55 * k).addScaledVector(_s, (3 + sp * 0.08) * k); out.y = Math.max(out.y, (1.5 + sp * 0.05) * k);
    if (out.length() > 45) out.setLength(45); return out.multiplyScalar(this.velScale); // (kaiju mode: 0.5, a box kicked at kaiju scale should tumble, not fly off)
  }
  // anything moving through the port (the hero, a thrown box, a tail swat) shoves the boxes it touches: the box
  // hit goes with it, the boxes stacked above it drop; loose boxes get shoved again; a ship it meets rocks.
  // Returns how many boxes took a new hit
  shove(p, r, vel, k = 1, loose = true, cranes = true) {
    if (vel.length() * k < 3) return 0; let n = cranes ? this.craneHit(p, r, vel, k) * 2 : 0; const kv = new THREE.Vector3(), c = new THREE.Vector3();
    const stackHit = (st, tierY, worldOf) => { // tierY(t) = centre height of tier t, in the frame p was measured in
      const t0 = st.ids.findIndex((id, t) => id >= 0 && Math.abs(tierY(t) - this._ly) < CH / 2 + r); if (t0 < 0) return;
      for (let t = t0; t < st.ids.length; t++) { const id = st.ids[t]; if (id < 0) continue; st.ids[t] = -1;
        const m = worldOf(id); c.setFromMatrixPosition(m);
        if (t === t0) this.kick(kv, p, c, vel, k); else kv.copy(vel).multiplyScalar(0.12 * k).setY(0); // (the ones above just drop)
        this.free(this._mesh, id, m, kv, t === t0 ? Math.min(1, vel.length() / 30) : 0.3); n++; }
    };
    for (const S of this.ships) {
      _v.copy(p).sub(S.g.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw);
      if (Math.abs(_v.x) > S.L / 2 + r || Math.abs(_v.z) > S.B / 2 + r || _v.y > S.deckY + 7 * CH + r || _v.y < -12) continue;
      const lx = _v.x, lz = _v.z; this._ly = _v.y; this._mesh = S.im;
      S.g.updateMatrixWorld(); const n0 = n;
      for (const st of S.stacks) if (Math.abs(st.lx - lx) < CL / 2 + r && Math.abs(st.lz - lz) < CW / 2 + r)
        stackHit(st, (t) => S.deckY + CH / 2 + t * CH, (id) => { S.im.getMatrixAt(id, _m); return _m.premultiply(S.g.matrixWorld); });
      if (n > n0 && (S.hitT || 0) < this.t) { this.push(S, p, vel.clone().multiplyScalar(0.5 * k)); S.hitT = this.t + 0.3; } // (only boxes actually hit rock it)
    }
    if (p.x < -1380 && p.z < 75 && p.y < 16) { this._ly = p.y; this._mesh = this.yardMesh;
      for (const sl of this.slotsNear(p.x, p.z, r)) stackHit(sl, (t) => groundHeight(sl.x, sl.z) + CH / 2 + t * CH, (id) => { this.yardMesh.getMatrixAt(id, _m); return _m; }); }
    if (loose) for (const o of this.L) {
      if (!o.on || o.st === 2 || o.st === 5 || o.p.distanceToSquared(p) > (r + 6.5) ** 2) continue;
      _v.copy(p).sub(o.p).applyQuaternion(_q.copy(o.q).invert()); // p in the box's own frame
      const dx = Math.max(0, Math.abs(_v.x) - CL / 2), dy = Math.max(0, Math.abs(_v.y) - CH / 2), dz = Math.max(0, Math.abs(_v.z) - CW / 2);
      if (dx * dx + dy * dy + dz * dz > r * r) continue;
      this.kick(kv, p, o.p, vel, k);
      if (o.st === 1) kv.y = 0; // (afloat: it is shoved along the water)
      if (o.v.lengthSq() < kv.lengthSq()) o.v.copy(kv); else o.v.addScaledVector(kv, 0.2);
      if (o.st === 3) { o.st = 0; o.w.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(Math.min(2, vel.length() / 20)); }
      if ((o.hitT || 0) < this.t) { o.hitT = this.t + 0.3; n++; }
    }
    return n;
  }
  halfBeam(S, lx) { const b = S.L / 2 - 40; if (lx <= b) return S.B / 2; const t = Math.min(1, (lx - b) / 40); return S.B / 2 * Math.sqrt(1 - t * t); }
  // a body of radius r against the hulls: pushed back out, and the ship takes what it took off you (it rolls, heaves,
  // the anchored one drifts). Returns the speed it hit at (0 if no contact). p and vel are changed in place
  hullHit(p, vel, r = 1.2) {
    let best = 0; const iq = new THREE.Quaternion();
    for (const S of this.ships) {
      if (S.g.position.distanceToSquared(p) > (S.L / 2 + 40) ** 2) continue;
      iq.copy(S.g.quaternion).invert(); _v.copy(p).sub(S.g.position).applyQuaternion(iq); // (in the ship's own frame, tilt and all)
      const lx = _v.x, ly = _v.y, lz = _v.z; let nl = null, pen = 0;
      // the hull: sides, ends (the bow narrows), coming down onto the deck is the floor's business
      if (Math.abs(lx) < S.L / 2 + r && ly < S.deckY && ly > -10) {
        const hb = this.halfBeam(S, lx); if (Math.abs(lz) < hb + r) {
          const side = hb + r - Math.abs(lz), end = S.L / 2 + r - Math.abs(lx), top = S.deckY + r - ly;
          if (!(top < Math.min(side, end) && top < 3)) { nl = side <= end ? _s.set(0, 0, Math.sign(lz) || 1) : _s.set(Math.sign(lx) || 1, 0, 0); pen = Math.min(side, end); }
        }
      }
      // the bridge house, its wings, the funnel: solid boxes; landing on the roof is the floor's business too
      if (!nl) for (const h of S.solid) {
        const cx = Math.max(h[0], Math.min(h[3], lx)), cy = Math.max(h[1], Math.min(h[4], ly)), cz = Math.max(h[2], Math.min(h[5], lz));
        const dx = lx - cx, dy = ly - cy, dz = lz - cz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
        if (d2 > 1e-6) { const d = Math.sqrt(d2); if (dy > 0 && dy >= Math.abs(dx) && dy >= Math.abs(dz)) continue; nl = _s.set(dx / d, dy / d, dz / d); pen = r - d; }
        else { const o = [[lx - h[0], -1, 0, 0], [h[3] - lx, 1, 0, 0], [h[4] - ly, 0, 1, 0], [lz - h[2], 0, 0, -1], [h[5] - lz, 0, 0, 1]].sort((a, b) => a[0] - b[0])[0]; nl = _s.set(o[1], o[2], o[3]); pen = o[0] + r; }
        break;
      }
      if (!nl) continue;
      const n = nl.applyQuaternion(S.g.quaternion).clone();
      p.addScaledVector(n, pen); const vn = vel.dot(n); if (vn >= 0) continue;
      if ((S.hullT || 0) < this.t) {
        S.hullT = this.t + 0.25; const into = -vn, sc = 180 / S.L;
        // the shove, at the point you hit: sideways heels it (more the higher up), along it pitches a little
        const ln = _v.copy(n).applyQuaternion(iq); // (normal back in the ship's frame)
        S.rollV += -ln.z * into * (0.0025 + Math.max(0, ly) * 0.00006) * sc;
        S.pitchV += (-ln.x * into * 0.0006 + ln.z * 0) * sc * sc; S.heaveV -= into * 0.01;
        if (S.anchored) S.drift.addScaledVector(n, -into * 0.04);
        best = Math.max(best, into);
      }
      vel.addScaledVector(n, -vn * 1.3); // (a bounce off steel)
    }
    return best;
  }
  // grab: the nearest box within reach whose top you could lift off (a loose one, or the top of a stack)
  nearestBox(p, maxD) {
    let best = null; const c = new THREE.Vector3();
    const offer = (d, take) => { if (d < maxD && (!best || d < best.d)) best = { d, take }; };
    for (const o of this.L) if (o.on && o.st !== 2 && o.st !== 5) offer(o.p.distanceTo(p) - 3, () => o);
    const fromStack = (st, mesh, world) => { const t = st.ids.findLastIndex((id) => id >= 0); if (t < 0) return; const id = st.ids[t];
      mesh.getMatrixAt(id, _m); if (world) _m.premultiply(world); c.setFromMatrixPosition(_m);
      offer(c.distanceTo(p) - 3, () => { st.ids[t] = -1; mesh.getMatrixAt(id, _m); if (world) _m.premultiply(world); return this.free(mesh, id, _m, ZERO, 0); }); };
    if (p.x < -1370 && p.z < 90) for (const sl of this.slotsNear(p.x, p.z, maxD)) fromStack(sl, this.yardMesh, null);
    for (const S of this.ships) { if (S.g.position.distanceTo(p) > S.L / 2 + maxD + 20) continue; S.g.updateMatrixWorld();
      for (const st of S.stacks) fromStack(st, S.im, S.g.matrixWorld); }
    return best;
  }
  take(b) { const o = b.take(); o.st = 5; o.v.set(0, 0, 0); o.w.set(0, 0, 0); o.kind = 'box'; o.pos = o.p; o.quat = o.q; return o; }
  throwBox(o, v) { o.st = 0; o.t = 0; o.born = this.t; o.v.copy(v); o.w.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6); }
  heroHit(p, vel, r = 2) { return this.shove(p, r, vel); }
  // a ground pound or a meteor: ships near it heave and roll, boxes near it fly
  blast(p, R, power) {
    for (const C of this.cranesL) { const d = _v.copy(C.g.position).sub(p).setY(0); if (d.length() < R + 40) this.craneHit(p, R * 0.7, d.normalize().multiplyScalar(45 * power).setY(10)); }
    // a pound presses DOWN on the ship where it lands (or the nearest part of it): that end or side dips, the far
    // end rises, and the boxes on the rising end are flicked into the air
    for (const S of this.ships) {
      _v.copy(p).sub(S.g.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw); const lx = _v.x, lz = _v.z;
      const cx = Math.max(-S.L / 2, Math.min(S.L / 2, lx)), hb = this.halfBeam(S, cx), cz = Math.max(-hb, Math.min(hb, lz));
      const k = power * Math.max(0, 1 - Math.hypot(lx - cx, lz - cz) / (R * 2)); if (k <= 0) continue;
      const sc = 180 / S.L, dP = -(cx / (S.L / 2)) * 0.45 * k * sc;
      S.pitchV += dP; S.rollV += (cz / (S.B / 2)) * 0.22 * k; S.heaveV -= 1.6 * k;
      S.g.updateMatrixWorld();
      // the rising end: the top boxes of the end bays leave the deck at the speed the deck comes up
      const far = -Math.sign(cx || 1), lift = Math.abs(dP) * S.L / 2;
      if (lift > 4) for (const st of S.stacks) { if (st.lx * far < S.L / 2 - 60 || Math.random() > 0.45) continue;
        const t = st.ids.findLastIndex((id) => id >= 0); if (t < 0) continue; const id = st.ids[t]; st.ids[t] = -1;
        S.im.getMatrixAt(id, _m); _m.premultiply(S.g.matrixWorld);
        this.free(S.im, id, _m, _s.set((Math.random() - 0.5) * 4, lift * (0.5 + Math.random() * 0.5) * Math.abs(st.lx) / (S.L / 2), (Math.random() - 0.5) * 4), 1.2); }
      this.burst(S.stacks.filter((st) => Math.hypot(st.lx - lx, st.lz - lz) < R * 0.5), () => true, (st, id) => { S.im.getMatrixAt(id, _m); return { mesh: S.im, m: _m.premultiply(S.g.matrixWorld) }; }, _s.set(0, 12 * power, 0), 14 * power);
    }
    if (p.x < -1350 && p.z < 100) this.burst(this.slotsNear(p.x, p.z, R * 0.5), () => true, (s, id) => { this.yardMesh.getMatrixAt(id, _m); return { mesh: this.yardMesh, m: _m }; }, _s.set(0, 12 * power, 0), 14 * power);
  }
  // something huge rising out of the water at (x, z): a swell rolls outward and hits every ship side-on
  surge(x, z, strength = 1) {
    const P = new THREE.Vector3(x, WATER_Y, z);
    for (const S of this.ships) {
      const d = Math.hypot(S.g.position.x - x, S.g.position.z - z), k = strength * Math.max(0.1, 1 - d / 700);
      // the swell lifts the near side first: a hard roll away from the rise, a heave, a shove
      _v.set(S.g.position.x - x, 0, S.g.position.z - z).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, -S.yaw);
      S.rollV += 0.55 * k * Math.sign(_v.z || 1) * (0.4 + 0.6 * Math.abs(_v.z)); S.pitchV += 0.12 * k * _v.x; S.heaveV += 2.5 * k;
      if (S.anchored) S.drift.add(_v.set(S.g.position.x - x, 0, S.g.position.z - z).normalize().multiplyScalar(4 * k));
    }
    waterRipple(x, z, Math.min(3, strength * 1.5));
  }
  splash(p, big) {
    const f = this.fx.dust;
    for (let k = 0; k < (big ? 14 : 8); k++) { const a = Math.random() * 6.28, sp = 3 + Math.random() * 6;
      f.spawn(p.x + Math.cos(a) * 3, WATER_Y + 0.5, p.z + Math.sin(a) * 3, Math.cos(a) * sp, 8 + Math.random() * 10, Math.sin(a) * sp, 3 + Math.random() * 3, 4, 0.75, 1.4 + Math.random(), 0.86, 0.9, 0.92, 9.8); }
    this.onSplash?.(p, big);
  }
  // half the box's height as it is turned now (how far its lowest corner is below its centre)
  halfY(q) { const e = _m.makeRotationFromQuaternion(q).elements; return Math.abs(e[1]) * CL / 2 + Math.abs(e[5]) * CH / 2 + Math.abs(e[9]) * CW / 2; }
  // the nearest way to lie still: on its base or on a side (never stood on end); afloat, a little list
  flat(q, afloat) {
    const e = _m.makeRotationFromQuaternion(q).elements, ay = Math.abs(e[5]), az = Math.abs(e[9]);
    const ax = ay >= az ? new THREE.Vector3(e[4], e[5], e[6]) : new THREE.Vector3(e[8], e[9], e[10]); // (the box's y or z axis, as it points now)
    const up = new THREE.Vector3(0, Math.sign(ax.y) || 1, 0), t = new THREE.Quaternion().setFromUnitVectors(ax.normalize(), up).multiply(q);
    if (afloat) t.premultiply(_q.setFromEuler(_e.set((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.15)));
    return t;
  }
  update(dt) {
    this.t += dt; this.craneUpdate(dt); const t = this.t;
    for (const S of this.ships) {
      // a slow swell keeps every ship breathing; knocks ring on and die away (roll ~9 s, pitch ~6 s, heave ~4 s)
      S.rollV += (-0.5 * S.roll - 0.2 * S.rollV) * dt; S.roll += S.rollV * dt; S.roll = Math.max(-0.75, Math.min(0.75, S.roll));
      S.pitchV += (-1.1 * S.pitch - 0.3 * S.pitchV) * dt; S.pitch += S.pitchV * dt; S.pitch = Math.max(-0.3, Math.min(0.3, S.pitch));
      S.heaveV += (-2.4 * S.heave - 0.8 * S.heaveV) * dt; S.heave += S.heaveV * dt;
      if (S.anchored) { S.g.position.addScaledVector(S.drift, dt); S.drift.multiplyScalar(Math.exp(-0.15 * dt)); }
      const sw = Math.sin(t * 0.55 + S.ph) * 0.012, sp = Math.sin(t * 0.8 + S.ph * 2) * 0.004;
      S.g.position.y = WATER_Y + S.heave + Math.sin(t * 1.1 + S.ph) * 0.15;
      _e.set(sw + S.roll, S.yaw, sp + S.pitch, 'YXZ'); S.g.quaternion.setFromEuler(_e); S.g.updateMatrixWorld();
      // listing past ~8 degrees, boxes on the low side start to go, faster the further it lists
      const a = Math.abs(S.roll) - 0.14;
      if (a > 0 && Math.random() < a * 14 * dt) this.shed(S, Math.sign(S.roll));
      if (S.pitch < -0.1 && Math.random() < (-S.pitch - 0.1) * 25 * dt) this.shedBow(S); // (bow down: the front bays slide off)
    }
    // loose boxes: through the air, a splash, floating low (a corner or a roof just showing), then down
    let moved = false;
    for (let i = 0; i < this.L.length; i++) {
      const o = this.L[i]; if (!o.on) continue; moved = true; o.t += dt;
      if (o.st === 5) { this.lm.setMatrixAt(i, _m.compose(o.p, o.q, ONE)); continue; } // (in the hero's hands)
      if (o.st === 0) { // moving: flying, or skidding and tumbling along the ground until it comes to rest
        o.v.y -= 9.8 * dt; o.p.addScaledVector(o.v, dt);
        _q.setFromEuler(_e.set(o.w.x * dt, o.w.y * dt, o.w.z * dt)); o.q.multiply(_q);
        const hy = this.halfY(o.q), quay = this.inQuay(o.p.x, o.p.z), wet = isWater(o.p.x, o.p.z) && !quay, fl = wet ? WATER_Y : Math.max(groundHeight(o.p.x, o.p.z), quay ? 0.05 : -99);
        const sp2 = o.v.x * o.v.x + o.v.z * o.v.z;
        if (o.p.y - hy < fl) {
          if (wet) { this.splash(o.p, o.v.y < -12); o.st = 1; o.t = 0; o.v.multiplyScalar(0.3).setY(0); o.tq = this.flat(o.q, true); }
          else {
            o.p.y = fl + hy;
            if (o.v.y < -4) { o.v.y *= -0.22; o.w.multiplyScalar(0.55); o.w.x += (Math.random() - 0.5) * Math.sqrt(sp2) * 0.05; if (o.v.y > 1.5) this.onSplash?.(o.p, false, true); } else o.v.y = 0;
            const fr = Math.exp(-2.2 * dt); o.v.x *= fr; o.v.z *= fr; o.w.multiplyScalar(Math.exp(-2.5 * dt)); // (steel on concrete: a skid)
            if (sp2 < 1 && o.w.lengthSq() < 0.6) { o.st = 3; o.t = 0; o.v.set(0, 0, 0); o.tq = this.flat(o.q, false); }
          }
        }
        // a box going fast knocks over the stacks it runs into, and breaks into buildings, slowing as it does
        if (sp2 > 64 && (o.cT || 0) < this.t) { o.cT = this.t + 0.1;
          const m = this.shove(o.p, 2.5, o.v, 0.75, false); if (m) o.v.multiplyScalar(Math.pow(0.8, m));
          if (sp2 > 196 && this.onCarve) { const c = this.onCarve(o.p, 2.6, o.v); if (c) o.v.multiplyScalar(Math.pow(0.93, c)); } }
      } else if (o.st === 3) { // at rest: easing flat onto whichever face it came down on
        o.q.slerp(o.tq, Math.min(1, dt * 6)); const quay = this.inQuay(o.p.x, o.p.z); o.p.y = Math.max(groundHeight(o.p.x, o.p.z), quay ? 0.05 : -99) + this.halfY(o.q);
        if (o.t > 120) { o.on = false; this.lm.setMatrixAt(i, _m.compose(ZERO, _q.identity(), ZERO)); continue; }
      } else if (o.st === 1) { // floating: mostly under, bobbing, drifting to a stop, settling to its list
        o.p.y += (WATER_Y - this.halfY(o.q) + 0.45 + Math.sin(o.t * 1.3 + i) * 0.12 - o.p.y) * Math.min(1, dt * 2.5);
        o.v.multiplyScalar(Math.exp(-0.4 * dt)); o.p.addScaledVector(o.v, dt); o.q.slerp(o.tq, Math.min(1, dt * 1.5));
        if (o.t > o.life) { o.st = 2; o.t = 0; }
      } else if (o.st === 2) { // sinking: water gets in, one end goes first
        o.sinkV = Math.min(1.4, o.sinkV + dt * 0.08); o.p.y -= o.sinkV * dt;
        o.q.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), o.end * dt * 0.12 * Math.min(1, o.t / 3)));
        if (o.p.y < WATER_Y - 14) { o.on = false; this.lm.setMatrixAt(i, _m.compose(ZERO, _q.identity(), ZERO)); continue; }
      }
      this.lm.setMatrixAt(i, _m.compose(o.p, o.q, ONE));
    }
    if (moved) this.lm.instanceMatrix.needsUpdate = true;
  }
}

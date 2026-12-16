// structure.js: buildings as cell grids of real structural elements.
// Each cell holds: 3x3 slab tiles, roof tiles, up to 4 columns, walls (by plan), facade panels (3 per face), beams.
// Load paths run through columns and walls; failure is judged per level from what is left,
// with a probabilistic "creak" so a badly weakened level can give way a few seconds later.
import * as THREE from 'three';
import { groundHeight } from './world.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _CR0 = new THREE.Vector3(); // (a crumble has no blow direction)
const _iq = new THREE.Quaternion(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _t4 = new THREE.Vector3(), _t5 = new THREE.Vector3(), _t6 = new THREE.Vector3();
let _evB = new Uint8Array(0), _evQ = new Int32Array(0), _evS = new Uint8Array(0);
const _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3(), _a3 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _contacts = [], _cOther = [], _cStat = [];
const UP = new THREE.Vector3(0, 1, 0);
export const T = { OFFICE: 1, APT: 2, CORE: 3, HERIT: 4, PARK: 5, CORR: 6 };
const FLOOR = { 1: [0.42, 0.45, 0.5], 2: [0.64, 0.48, 0.32], 3: [0.62, 0.61, 0.58], 4: [0.5, 0.35, 0.22], 5: [0.6, 0.6, 0.58], 6: [0.56, 0.53, 0.48] };
const WALLC = { 1: [0.72, 0.84, 0.92], 2: [0.9, 0.87, 0.8], 3: [0.66, 0.65, 0.62], 4: [0.62, 0.36, 0.28], 5: [0.6, 0.6, 0.6], 6: [0.9, 0.87, 0.8] };
const pc = (m) => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
const rank = (orig, bit) => pc(orig & ((1 << bit) - 1));
const MESH_OF = [0, 0, 1, 2, 3, 1]; // part -> mesh: slab, roof, col, wall, facade, beam
const KEYS = ['slab', 'roof', 'cols', 'wall', 'fac', 'beam'];

// Enumerate a cell's live elements as local boxes (parent-building metres).
// parts: 0 slab tile, 1 roof tile, 2 column, 3 wall, 4 facade panel, 5 beam
export function elems(o, i, fn) {
  const nx = o.nx, nz = o.nz, cw = o.cw, ch = o.ch, cd = o.cd;
  const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
  const X0 = (x + o.ox) * cw, Y0 = (y + o.oy) * ch, Z0 = (z + o.oz) * cd, X1 = X0 + cw, Z1 = Z0 + cd, tw = cw / 3, td = cd / 3;
  let m = o.slab[i];
  if (m) for (let k = 0; k < 9; k++) if ((m >> k) & 1) { const kx = k % 3, kz = (k / 3) | 0; fn(0, k, X0 + kx * tw, X0 + kx * tw + tw, Y0, Y0 + 0.3, Z0 + kz * td, Z0 + kz * td + td); }
  m = o.roof[i];
  if (m) for (let k = 0; k < 9; k++) if ((m >> k) & 1) { const kx = k % 3, kz = (k / 3) | 0; fn(1, k, X0 + kx * tw, X0 + kx * tw + tw, Y0 + ch - 0.4, Y0 + ch, Z0 + kz * td, Z0 + kz * td + td); }
  m = o.cols[i];
  if (m) {
    const fo = o.facO[i], hw = o.colW / 2, hd = o.colD / 2, top = Y0 + ch - (o.roofO[i] ? 0.4 : 0);
    for (let b = 0; b < 4; b++) if ((m >> b) & 1) {
      let cx = b & 1 ? X1 : X0, cz = b & 2 ? Z1 : Z0;
      if (!(b & 1) && fo & 7) cx += hw + 0.2; if (b & 1 && fo & 56) cx -= hw + 0.2;
      if (!(b & 2) && fo & 448) cz += hd + 0.2; if (b & 2 && fo & 3584) cz -= hd + 0.2;
      fn(2, b, cx - hw, cx + hw, Y0 + 0.3, top, cz - hd, cz + hd);
    }
  }
  m = o.wall[i];
  if (m) {
    const t = o.cells[i], y0 = Y0 + 0.3, y1 = Y0 + ch;
    if (t === T.CORE) fn(3, 0, X0 + 0.2, X1 - 0.2, y0, y1, Z0 + 0.2, Z1 - 0.2);
    else if (t === T.APT) {
      if (m & 1) fn(3, 0, X1 - 0.08, X1 + 0.08, y0, y1, Z0 + 0.25, Z1 - 0.25);
      if (m & 2) fn(3, 1, X0 + 0.2, X1 - 0.2, y0, y1, Z0 - 0.08, Z0 + 0.08);
      if (m & 4) fn(3, 2, X0 + 0.2, X1 - 0.2, y0, y1, Z1 - 0.08, Z1 + 0.08);
      if (m & 8) fn(3, 3, X0 + cw * 0.5 - 0.06, X0 + cw * 0.5 + 0.06, y0, y1, Z0 + cd * 0.4, Z1 - 0.2);
    } else if (t === T.HERIT) {
      if (m & 1) fn(3, 0, X1 - 0.18, X1 + 0.18, y0, y1, Z0, Z1);
      if (m & 2) fn(3, 1, X0, X1, y0, y1, Z1 - 0.18, Z1 + 0.18);
    } else if (t === T.OFFICE) {
      if (m & 1) fn(3, 0, X1 - 0.05, X1 + 0.05, y0, y1 - 0.5, Z0 + 0.2, Z1 - 0.2);
      if (m & 2) fn(3, 1, X0 + 0.2, X1 - 0.2, y0, y1 - 0.5, Z1 - 0.05, Z1 + 0.05);
    }
    // perimeter rooms (any plan): a back wall parallel to the facade and a divider between rooms,
    // matching the rooms the shell's interior mapping showed from outside
    if (m & 48) {
      const fo = o.facO[i], f = fo & 7 ? 0 : fo & 56 ? 1 : fo & 448 ? 2 : 3;
      const dp = Math.min(4.2, (f < 2 ? cw : cd) * 0.62), y2 = y1 - 0.4;
      if (f === 0) { if (m & 16) fn(3, 4, X0 + dp - 0.06, X0 + dp + 0.06, y0, y2, Z0, Z1); if (m & 32) fn(3, 5, X0 + 0.35, X0 + dp, y0, y2, Z0 + cd / 2 - 0.06, Z0 + cd / 2 + 0.06); }
      else if (f === 1) { if (m & 16) fn(3, 4, X1 - dp - 0.06, X1 - dp + 0.06, y0, y2, Z0, Z1); if (m & 32) fn(3, 5, X1 - dp, X1 - 0.35, y0, y2, Z0 + cd / 2 - 0.06, Z0 + cd / 2 + 0.06); }
      else if (f === 2) { if (m & 16) fn(3, 4, X0, X1, y0, y2, Z0 + dp - 0.06, Z0 + dp + 0.06); if (m & 32) fn(3, 5, X0 + cw / 2 - 0.06, X0 + cw / 2 + 0.06, y0, y2, Z0 + 0.35, Z0 + dp); }
      else { if (m & 16) fn(3, 4, X0, X1, y0, y2, Z1 - dp - 0.06, Z1 - dp + 0.06); if (m & 32) fn(3, 5, X0 + cw / 2 - 0.06, X0 + cw / 2 + 0.06, y0, y2, Z1 - dp, Z1 - 0.35); }
    }
  }
  m = o.fac[i];
  if (m) for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) {
    const bit = f * 3 + k;
    if (!((m >> bit) & 1)) continue;
    if (f === 0) fn(4, bit, X0 - 0.1, X0 + 0.1, Y0, Y0 + ch, Z0 + k * td, Z0 + k * td + td);
    else if (f === 1) fn(4, bit, X1 - 0.1, X1 + 0.1, Y0, Y0 + ch, Z0 + k * td, Z0 + k * td + td);
    else if (f === 2) fn(4, bit, X0 + k * tw, X0 + k * tw + tw, Y0, Y0 + ch, Z0 - 0.1, Z0 + 0.1);
    else fn(4, bit, X0 + k * tw, X0 + k * tw + tw, Y0, Y0 + ch, Z1 - 0.1, Z1 + 0.1);
  }
  m = o.beam[i];
  if (m) {
    if (m & 1) fn(5, 0, X0, X1, Y0 + ch - 0.6, Y0 + ch, Z0 - 0.2, Z0 + 0.2);
    if (m & 2) fn(5, 1, X0 - 0.2, X0 + 0.2, Y0 + ch - 0.6, Y0 + ch, Z0, Z1);
  }
}

// Furniture, generated per cell only when a building is opened up. Items are boxes in building-local
// metres with a colour and the slab tile they stand on (so they drop when the floor under them goes).
const CARS = [[0.75, 0.08, 0.08], [0.1, 0.12, 0.16], [0.85, 0.86, 0.88], [0.2, 0.32, 0.6], [0.5, 0.52, 0.55], [0.85, 0.7, 0.2]];
// furniture colours wander: a share of a mid-century palette plus brightness jitter. Dark items
// (monitors, screens, tyres, glass) keep their colour so they still read as what they are.
const FPAL = [[0.36, 0.22, 0.14], [0.7, 0.55, 0.36], [0.2, 0.45, 0.48], [0.82, 0.62, 0.2], [0.72, 0.36, 0.24], [0.5, 0.58, 0.42], [0.2, 0.26, 0.42], [0.85, 0.66, 0.62], [0.55, 0.55, 0.57], [0.92, 0.9, 0.84]];
function furnTint(col, seed) {
  if (Math.max(col[0], col[1], col[2]) < 0.25) return col;
  let h = seed >>> 0;
  const R = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  const p = FPAL[(R() * FPAL.length) | 0], m = R() * 0.55, v = 0.85 + R() * 0.3;
  return [Math.min(1, (col[0] + (p[0] - col[0]) * m) * v), Math.min(1, (col[1] + (p[1] - col[1]) * m) * v), Math.min(1, (col[2] + (p[2] - col[2]) * m) * v)];
}
function furnish(o, i, t, fn) {
  const nx = o.nx, nz = o.nz, cw = o.cw, ch = o.ch, cd = o.cd;
  const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
  if (!o.slab[i]) return;
  const X0 = x * cw, F = y * ch + 0.3, Z0 = z * cd;
  let h = (i * 2654435761 + o.id * 97) >>> 0;
  const R = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  const box = (cx, cz, w, hh, d, col, lift = 0) => {
    const k = Math.min(2, Math.max(0, Math.floor((cx - X0) / (cw / 3)))) + 3 * Math.min(2, Math.max(0, Math.floor((cz - Z0) / (cd / 3))));
    fn(cx - w / 2, cx + w / 2, F + lift, F + lift + hh, cz - d / 2, cz + d / 2, col, k, car);
  };
  const mx = X0 + cw / 2, mz = Z0 + cd / 2;
  let car = -1; // parked cars: every box of one car carries the same id, so a hit takes the car away whole
  if (t === T.OFFICE && y > 0) {
    if (R() < 0.25) return;
    const desk = R() < 0.5 ? [0.92, 0.92, 0.9] : [0.62, 0.46, 0.3], chair = R() < 0.5 ? [0.15, 0.16, 0.18] : [0.2, 0.3, 0.55];
    for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) {
      if (R() < 0.2) continue;
      const cx = X0 + cw * (0.28 + a * 0.44), cz = Z0 + cd * (0.3 + c * 0.4);
      box(cx, cz, 1.6, 0.74, 0.8, desk);
      box(cx, cz - 0.15, 0.6, 0.38, 0.06, [0.05, 0.05, 0.06], 0.74);
      box(cx + (R() - 0.5) * 0.4, cz + 0.7, 0.55, 0.95, 0.55, chair);
    }
    if (R() < 0.3) box(X0 + 0.6, Z0 + 0.6, 0.6, 1.3, 0.6, [0.2, 0.45, 0.2]); // plant
  } else if (t === T.APT && y > 0) {
    const room = R();
    if (room < 0.33) { // bedroom
      box(mx, mz, 1.6, 0.55, 2.0, [0.86, 0.84, 0.8]); box(mx, mz - 0.85, 1.5, 0.2, 0.35, [0.95, 0.95, 0.95], 0.55);
      box(mx + 1.2, mz - 0.8, 0.45, 0.5, 0.45, [0.5, 0.38, 0.26]); box(X0 + 0.5, mz, 0.6, 2.0, 1.6, [0.55, 0.42, 0.3]);
    } else if (room < 0.7) { // living
      const sofa = [[0.35, 0.38, 0.45], [0.55, 0.32, 0.25], [0.7, 0.66, 0.6]][(R() * 3) | 0];
      box(mx, mz + 1.1, 2.2, 0.85, 0.9, sofa); box(mx, mz, 1.0, 0.4, 0.6, [0.45, 0.33, 0.22]);
      box(mx, mz - 1.4, 1.6, 0.5, 0.45, [0.2, 0.2, 0.22]); box(mx, mz - 1.45, 1.3, 0.75, 0.06, [0.04, 0.04, 0.05], 0.5);
    } else { // kitchen
      box(X0 + 0.4, mz, 0.6, 0.9, 2.6, [0.9, 0.9, 0.88]); box(mx + 0.5, mz, 1.0, 0.9, 1.8, [0.3, 0.3, 0.32]);
      box(mx + 1.6, mz - 0.5, 0.45, 0.75, 0.45, [0.5, 0.38, 0.26]); box(mx + 1.6, mz + 0.5, 0.45, 0.75, 0.45, [0.5, 0.38, 0.26]);
    }
  } else if (t === T.HERIT && y > 0) {
    box(X0 + 0.4, mz - 0.9, 0.35, 2.1, 1.2, [0.42, 0.28, 0.18]); box(X0 + 0.4, mz + 0.5, 0.35, 2.1, 1.2, [0.42, 0.28, 0.18]);
    box(mx + 0.4, mz, 2.0, 0.76, 1.0, [0.5, 0.33, 0.2]);
    box(mx + 0.4, mz - 0.8, 0.45, 0.9, 0.45, [0.35, 0.2, 0.15]); box(mx + 0.4, mz + 0.8, 0.45, 0.9, 0.45, [0.35, 0.2, 0.15]);
  } else if (t === T.PARK && o.styles[0].style !== 5) {
    for (let a = 0; a < 2; a++) {
      if (R() < 0.3) continue;
      const cx = X0 + cw * (0.27 + a * 0.46), col = CARS[(R() * CARS.length) | 0];
      car = i * 2 + a;
      box(cx, mz, 1.8, 0.75, 4.3, col, 0.25); box(cx, mz - 0.2, 1.6, 0.55, 2.2, [0.12, 0.15, 0.18], 1.0);
      for (const wz of [-1.4, 1.4]) box(cx, mz + wz, 1.85, 0.5, 0.6, [0.05, 0.05, 0.05]);
    }
    car = -1;
  }
}

function facadeAttrs(g, list, o) {
  const n = list.length;
  const sa = new Float32Array(n * 4), sb = new Float32Array(n * 4), dm = new Float32Array(n * 3), of = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const st = o.styles[list[k]] || o.styles[0];
    sa.set([o.ch, st.bw, st.ww, st.wh], k * 4); sb.set([st.seed, st.style, st.glass, st.frame], k * 4);
    dm.set(o.dim, k * 3); of.set([0, 0, 0, o.H], k * 4);
  }
  g.setAttribute('aSA', new THREE.InstancedBufferAttribute(sa, 4));
  g.setAttribute('aSB', new THREE.InstancedBufferAttribute(sb, 4));
  g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dm, 3));
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(of, 4));
}

export function buildDetail(o, mats, opts) {
  const N = o.cells.length;
  const P = [0, 1, 2, 3, 4].map(() => ({ arr: [], col: [], sty: [], tc: [], tr: [], start: new Uint32Array(N), cnt: new Uint8Array(N) }));
  const furn = !!(opts && opts.furniture) && o.b === o, ftile = [], fpos = [], fkey = [], fcar = [];
  const orig = { s: o.slab.slice(), r: o.roof.slice(), c: o.cols.slice(), w: o.wall.slice(), f: o.fac.slice(), b: o.beam.slice() };
  const tcand = tornCandidates(o);
  for (let i = 0; i < N; i++) {
    const t = o.cells[i];
    for (const p of P) p.start[i] = p.arr.length / 16;
    if (!t) continue;
    elems(o, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
      const p = P[MESH_OF[part]];
      p.arr.push(x1 - x0, 0, 0, 0, 0, y1 - y0, 0, 0, 0, 0, z1 - z0, 0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 1);
      tornPush(o, p, tcand && tcand.get(i), x0, x1, y0, y1, z0, z1);
      if (part <= 1) p.col.push(...FLOOR[t]); else if (part === 3) p.col.push(...(bit >= 4 ? (t === T.HERIT ? [0.86, 0.79, 0.68] : (o.sty[i] * 7 + t) % 3 ? [0.88, 0.86, 0.82] : [0.7, 0.8, 0.86]) : WALLC[t])); else if (part === 4) p.sty.push(o.sty[i]); else p.col.push(0.7, 0.69, 0.66);
    });
    let fj = 0;
    if (furn) furnish(o, i, t, (x0, x1, y0, y1, z0, z1, col, k, car) => {
      const key = i * 32 + fj++;
      if (!((o.slab[i] >> k) & 1) || (o.fgone && o.fgone.has(key))) { if (o.fgone) o.fgone.add(key); return; }
      P[4].arr.push(x1 - x0, 0, 0, 0, 0, y1 - y0, 0, 0, 0, 0, z1 - z0, 0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 1);
      P[4].col.push(...furnTint(col, key * 2654435761 + o.b.id * 40503)); ftile.push(k); fkey.push(key); fcar.push(car); fpos.push((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    });
    for (const p of P) p.cnt[i] = p.arr.length / 16 - p.start[i];
  }
  const group = new THREE.Group();
  const see = o.b.seeThrough || !mats.panelFake;
  const mm = [mats.slab, mats.col, mats.wall, see ? mats.panel : mats.panelFake, mats.furn];
  const mt = [mats.slabT, null, mats.wallT, see ? mats.panelT : mats.panelFakeT]; // columns and beams stay square: no torn mesh, no cost
  const parts = P.map((p, k) => {
    const n = p.arr.length / 16;
    if (!n) return { mesh: null, start: p.start, cnt: p.cnt };
    let geo = BOX;
    if (k === 3) { geo = new THREE.BoxGeometry(1, 1, 1); facadeAttrs(geo, p.sty, o); }
    const mesh = new THREE.InstancedMesh(geo, mm[k], n);
    mesh.instanceMatrix.array.set(p.arr);
    if (k !== 3) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(p.col), 3);
    mesh.castShadow = k !== 3 && k !== 4; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    const part = { mesh, start: p.start, cnt: p.cnt, k, tmat: mt[k] || null, torn: null, group };
    // pieces already next to a hole go straight into the torn mesh
    if (part.tmat) for (let j = 0; j < n; j++) if (p.tr[j] > 0) tornSet(part, j, p.tc[j * 4], p.tc[j * 4 + 1], p.tc[j * 4 + 2], p.tc[j * 4 + 3], p.tr[j]);
    return part;
  });
  return { group, parts, orig, ftile, fpos, fkey, fcar };
}

function disposeDetail(det) {
  for (const p of det.parts) {
    if (p.mesh) { if (p.mesh.geometry !== BOX) p.mesh.geometry.dispose(); p.mesh.dispose(); }
    if (p.torn) { p.torn.mesh.geometry.dispose(); p.torn.mesh.dispose(); }
  }
  det.group.removeFromParent();
}
function elemSlot(det, part, i, bit) {
  const o = det.orig;
  let idx;
  switch (part) {
    case 0: idx = rank(o.s[i], bit); break;
    case 1: idx = pc(o.s[i]) + rank(o.r[i], bit); break;
    case 2: idx = rank(o.c[i], bit); break;
    case 5: idx = pc(o.c[i]) + rank(o.b[i], bit); break;
    case 3: idx = rank(o.w[i], bit); break;
    default: idx = rank(o.f[i], bit);
  }
  const p = det.parts[MESH_OF[part]];
  if (!p.mesh || idx >= p.cnt[i]) return null;
  return { p, j: p.start[i] + idx };
}
// Torn edges, visual only. Each hero blast is remembered per building ([x, y, z, r, ry] in building metres);
// every surviving piece near one carries the nearest blast to its shader, which eats its edge back by up to
// about a third of the blast radius in a noisy line and sooties it. The load model never sees any of this.
const TORN_REACH = 1.5, TORN_MAX = 200;
function tornBest(L, ks, ox, oy, oz, x0, x1, y0, y1, z0, z1) {
  let best = -1, bq = TORN_REACH * TORN_REACH;
  for (const k of ks) {
    const cx = L[k] - ox, cy = L[k + 1] - oy, cz = L[k + 2] - oz, r = L[k + 3], ry = L[k + 4];
    const dx = Math.max(x0 - cx, 0, cx - x1), dy = Math.max(y0 - cy, 0, cy - y1), dz = Math.max(z0 - cz, 0, cz - z1);
    const q = (dx * dx + dz * dz) / (r * r) + (dy * dy) / (ry * ry);
    if (q < bq) { bq = q; best = k; }
  }
  return best;
}
// which remembered blasts can reach each cell (so a rebuild tests a handful per piece, not all of them)
function tornCandidates(o) {
  const L = o.b.torn;
  if (!L || !L.length) return null;
  const M = new Map(), ox = o.ox * o.cw, oy = o.oy * o.ch, oz = o.oz * o.cd;
  for (let k = 0; k < L.length; k += 5) {
    const R = Math.max(L[k + 3], L[k + 4]) * TORN_REACH, cx = L[k] - ox, cy = L[k + 1] - oy, cz = L[k + 2] - oz;
    const ax = Math.max(0, Math.floor((cx - R) / o.cw)), bx = Math.min(o.nx - 1, Math.floor((cx + R) / o.cw));
    const ay = Math.max(0, Math.floor((cy - R) / o.ch)), by = Math.min(o.ny - 1, Math.floor((cy + R) / o.ch));
    const az = Math.max(0, Math.floor((cz - R) / o.cd)), bz = Math.min(o.nz - 1, Math.floor((cz + R) / o.cd));
    for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
      const i = (y * o.nz + z) * o.nx + x;
      const a = M.get(i); if (a) a.push(k); else M.set(i, [k]);
    }
  }
  return M;
}
function tornPush(o, p, ks, x0, x1, y0, y1, z0, z1) {
  const L = o.b.torn;
  const k = ks ? tornBest(L, ks, o.ox * o.cw, o.oy * o.ch, o.oz * o.cd, x0, x1, y0, y1, z0, z1) : -1;
  if (k < 0) { p.tc.push(0, 0, 0, 1); p.tr.push(0); return; }
  p.tc.push(L[k] - o.ox * o.cw, L[k + 1] - o.oy * o.ch, L[k + 2] - o.oz * o.cd, L[k + 3] / L[k + 4]); p.tr.push(L[k + 3]);
}
// The torn mesh of a part: a second, small instanced mesh holding only the pieces next to a hole, drawn with the
// cut-out shader. A piece moves there (hidden in the main mesh) the first time a blast lands near it.
const TORN_CAP = 1536;
function tornMesh(part) {
  if (part.torn) return part.torn;
  const src = part.mesh, n = src.count, cap = Math.min(n, TORN_CAP);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (const name in src.geometry.attributes) {
    const a = src.geometry.attributes[name];
    if (a.isInstancedBufferAttribute) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * a.itemSize), a.itemSize));
  }
  geo.setAttribute('aTorn', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aTornR', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, part.tmat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (src.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  // (its pieces are the source's pieces, so the source's bounds serve: off screen, it isn't drawn)
  if (!src.boundingSphere) src.computeBoundingSphere();
  mesh.count = 0; mesh.castShadow = src.castShadow; mesh.receiveShadow = true; mesh.boundingSphere = src.boundingSphere;
  part.group.add(mesh);
  part.torn = { mesh, slot: new Int32Array(n).fill(-1), cap };
  return part.torn;
}
function tornSet(part, j, cx, cy, cz, k, r) {
  const t = tornMesh(part), m = t.mesh, src = part.mesh;
  let q = t.slot[j];
  if (q < 0) {
    const A = src.instanceMatrix.array;
    if (A[j * 16 + 15] === 0 || m.count >= t.cap) return; // gone already, or the torn mesh is full: stays square
    q = t.slot[j] = m.count++;
    m.instanceMatrix.array.set(A.subarray(j * 16, j * 16 + 16), q * 16);
    A.fill(0, j * 16, j * 16 + 16); src.instanceMatrix.needsUpdate = true;
    for (const name in src.geometry.attributes) {
      const a = src.geometry.attributes[name];
      if (!a.isInstancedBufferAttribute) continue;
      const s = a.itemSize; m.geometry.attributes[name].array.set(a.array.subarray(j * s, j * s + s), q * s); m.geometry.attributes[name].needsUpdate = true;
    }
    if (src.instanceColor) { m.instanceColor.array.set(src.instanceColor.array.subarray(j * 3, j * 3 + 3), q * 3); m.instanceColor.needsUpdate = true; }
    m.instanceMatrix.needsUpdate = true;
  }
  const T4 = m.geometry.attributes.aTorn, TR = m.geometry.attributes.aTornR;
  T4.array[q * 4] = cx; T4.array[q * 4 + 1] = cy; T4.array[q * 4 + 2] = cz; T4.array[q * 4 + 3] = k; TR.array[q] = r;
  T4.needsUpdate = true; TR.needsUpdate = true;
}
function tornHide(part, j) {
  const q = part.torn.slot[j];
  if (q < 0) return;
  part.torn.mesh.instanceMatrix.array.fill(0, q * 16, q * 16 + 16);
  part.torn.mesh.instanceMatrix.needsUpdate = true;
}
function hideElem(det, part, i, bit) {
  const sl = elemSlot(det, part, i, bit);
  if (!sl) return;
  sl.p.mesh.instanceMatrix.array.fill(0, sl.j * 16, sl.j * 16 + 16);
  sl.p.mesh.instanceMatrix.needsUpdate = true;
  if (sl.p.torn) tornHide(sl.p, sl.j);
}
// furniture of cell i: either all items on slab tile `tile`, or those inside an ellipsoid (local coords)
function dropFurn(det, i, test, fx, b, dir) {
  const p = det.parts[4];
  if (!p || !p.mesh || !p.cnt[i]) return 0;
  let n = 0;
  for (let j = p.start[i]; j < p.start[i] + p.cnt[i]; j++) {
    const s = j * 16, a = p.mesh.instanceMatrix.array;
    if (a[s + 15] === 0) continue;
    if (!test(det.ftile[j], det.fpos[j * 3], det.fpos[j * 3 + 1], det.fpos[j * 3 + 2])) continue;
    const car = det.fcar[j];
    // a wreck flying through only knocks some cars loose (fx.carKeep): the same decision for every box of one car
    if (car >= 0 && fx && fx.carKeep) { const h = Math.sin((car + (b.id || 0) * 7919) * 12.9898 + fx.carSeed) * 43758.5453; if (h - Math.floor(h) < fx.carKeep) continue; }
    if (car >= 0) {
      // a parked car goes as one crumpled wreck, not a spray of chips
      let body = -1;
      for (let q = p.start[i]; q < p.start[i] + p.cnt[i]; q++) {
        if (det.fcar[q] !== car || a[q * 16 + 15] === 0) continue;
        if (body < 0) body = q;
        a.fill(0, q * 16, q * 16 + 16); if (b.fgone) b.fgone.add(det.fkey[q]);
      }
      p.mesh.instanceMatrix.needsUpdate = true; n++;
      if (body >= 0 && fx && fx.carWreck) {
        b.toWorld(det.fpos[body * 3], det.fpos[body * 3 + 1], det.fpos[body * 3 + 2], _v);
        const c = p.mesh.instanceColor.array;
        fx.carWreck(_v, b.yaw, c[body * 3], c[body * 3 + 1], c[body * 3 + 2], dir);
      }
      continue;
    }
    a.fill(0, s, s + 16); p.mesh.instanceMatrix.needsUpdate = true; n++;
    if (b.fgone) b.fgone.add(det.fkey[j]);
    if (fx && fx.budget > 0) {
      fx.budget--;
      b.toWorld(det.fpos[j * 3], det.fpos[j * 3 + 1], det.fpos[j * 3 + 2], _v);
      const c = p.mesh.instanceColor.array, sz = 0.5 + Math.random() * 0.2;
      fx.debris.spawn(_v.x, _v.y, _v.z, (dir ? dir.x * 0.35 : 0) + (Math.random() - 0.5) * 6, (dir ? dir.y * 0.2 : 0) + Math.random() * 4, (dir ? dir.z * 0.35 : 0) + (Math.random() - 0.5) * 6, sz, _c.setRGB(c[j * 3], c[j * 3 + 1], c[j * 3 + 2]), 10);
    }
  }
  return n;
}
const _c = new THREE.Color();
function hideCell(det, i) {
  for (const p of det.parts) {
    if (!p.mesh || !p.cnt[i]) continue;
    const s = p.start[i] * 16;
    p.mesh.instanceMatrix.array.fill(0, s, s + p.cnt[i] * 16);
    p.mesh.instanceMatrix.needsUpdate = true;
    if (p.torn) for (let j = p.start[i]; j < p.start[i] + p.cnt[i]; j++) tornHide(p, j);
  }
}
const cellEmpty = (o, i) => !(o.slab[i] | o.roof[i] | o.cols[i] | o.wall[i] | o.fac[i] | o.beam[i]);
// structural view of a cell: laser cuts (cutC/cutW) count as missing even though they still render
const colsOf = (o, i) => (o.cutC ? o.cols[i] & ~o.cutC[i] : o.cols[i]);
const wallOf = (o, i) => (o.cutW ? o.wall[i] & ~o.cutW[i] : o.wall[i]);
const vsup = (o, i) => { const w = wallOf(o, i); return colsOf(o, i) || (w && (o.cells[i] === T.CORE || (o.cells[i] === T.HERIT && w & 3) || (o.cells[i] === T.APT && w & 1))); };
function supportOf(o, i) {
  const t = o.cells[i], w = wallOf(o, i);
  let s = pc(colsOf(o, i)) * (t === T.PARK ? 1.4 : 1);
  if (w) { if (t === T.CORE) s += 5; else if (t === T.HERIT) s += 1.5 * pc(w & 3); else if (t === T.APT && w & 1) s += 0.5; }
  return s;
}
const loadOf = (o, i) => pc(o.slab[i]) + pc(o.roof[i]) + (o.cells[i] === T.CORE && o.wall[i] ? 6 : 0) + (o.cells[i] ? 1 : 0);

export class Building {
  constructor(s, id) {
    Object.assign(this, { id, tough: s.tough || 1, pancake: s.pancake || 0, dust: s.dust || 1, rubble: s.rubble || 1, roundBoxes: s.roundBoxes, x0: s.x0, z0: s.z0, yaw: s.yaw, nx: s.nx, ny: s.ny, nz: s.nz, cw: s.cw, ch: s.ch, cd: s.cd, plan: s.plan, styles: s.styles, boxes: s.boxes, colW: s.colW, colD: s.colD });
    this.c = Math.cos(s.yaw); this.s = Math.sin(s.yaw);
    this.ox = this.oy = this.oz = 0;
    this.W = s.nx * s.cw; this.H = s.ny * s.ch; this.D = s.nz * s.cd; this.dim = [this.W, this.H, this.D];
    const { nx, ny, nz } = s, N = nx * ny * nz, L = nx * nz;
    this.N = N;
    const A = (C) => new C(N);
    this.cells = A(Uint8Array); this.sty = A(Uint8Array); this.slab = A(Uint16Array); this.roof = A(Uint16Array); this.cols = A(Uint8Array);
    this.wall = A(Uint8Array); this.fac = A(Uint16Array); this.beam = A(Uint8Array);
    for (const bx of s.boxes) for (let y = bx[2]; y < bx[3]; y++) for (let z = bx[4]; z < bx[5]; z++) for (let x = bx[0]; x < bx[1]; x++) { const i = (y * nz + z) * nx + x; this.cells[i] = 1; this.sty[i] = bx[6]; }
    const occ = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && this.cells[(y * nz + z) * nx + x] > 0;
    const top = s.boxes[s.coreBox ?? s.boxes.length - 1];
    const tcx = (top[0] + top[1] - 1) >> 1, tcz = (top[4] + top[5] - 1) >> 1;
    const wide = top[1] - top[0] >= 5, deep = top[5] - top[4] >= 5;
    const isCore = (x, z) => {
      if (s.plan === 'core') return x >= tcx && x <= tcx + (wide ? 1 : 0) && z >= tcz && z <= tcz + (deep ? 1 : 0);
      if (s.plan === 'side') return x === top[0] && z >= tcz && z <= tcz + (deep ? 1 : 0);
      return false;
    };
    const corrZ = tcz, rnd = s.rand || Math.random;
    const meeting = s.plan === 'core' && rnd() < 0.6;
    const cellular = s.plan !== 'park' && s.plan !== 'corr' && rnd() < 0.65;
    const bigTop = top[1] - top[0] >= 3 && top[5] - top[4] >= 3;
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const i = (y * nz + z) * nx + x;
      if (!this.cells[i]) continue;
      const podium = this.sty[i] === 1 && s.podiumPark;
      let t;
      if (s.plan === 'herit') t = T.HERIT;
      else if (s.plan === 'park' || podium) t = T.PARK;
      else if ((s.plan === 'core' || s.plan === 'side') && isCore(x, z) && ny >= 5 && bigTop) t = T.CORE;
      else if (s.plan === 'corr') t = z === corrZ && nz >= 3 ? T.CORR : T.APT;
      else t = T.OFFICE;
      if (y === 0 && t !== T.CORE && t !== T.HERIT && t !== T.PARK) t = T.OFFICE;
      this.cells[i] = t;
      this.slab[i] = 511;
      if (!occ(x, y + 1, z)) this.roof[i] = 511;
      let f = 0;
      if (!occ(x - 1, y, z)) f |= 7; if (!occ(x + 1, y, z)) f |= 56; if (!occ(x, y, z - 1)) f |= 448; if (!occ(x, y, z + 1)) f |= 3584;
      this.fac[i] = f;
      if (t !== T.HERIT) {
        let c = 1;
        const ex = !occ(x + 1, y, z), ez = !occ(x, y, z + 1);
        if (ex) c |= 2; if (ez) c |= 4; if (ex && ez) c |= 8;
        if (t === T.PARK && (x + z) & 1 && !ex && !ez) c &= ~1;
        this.cols[i] = c;
      }
      let w = 0;
      if (t === T.CORE) w = 1;
      else if (t === T.APT) {
        if (occ(x + 1, y, z)) w |= 1;
        if (z - 1 === corrZ) w |= 2; if (z + 1 === corrZ) w |= 4;
        if ((x * 7 + z * 3 + y) % 3 === 0) w |= 8;
      } else if (t === T.HERIT) { if (x & 1 && occ(x + 1, y, z)) w |= 1; if (z & 1 && occ(x, y, z + 1)) w |= 2; }
      else if (t === T.OFFICE && meeting && y > 0) {
        if (isCore(x - 1, z) && occ(x + 1, y, z)) w |= 1;
        if (isCore(x, z - 1) && occ(x, y, z + 1)) w |= 2;
      }
      // rooms around the perimeter: cellular offices, heritage rooms; open-plan floors get the odd meeting pod
      if (y > 0 && f && t !== T.CORE && t !== T.PARK && t !== T.APT && t !== T.CORR) {
        if (cellular || t === T.HERIT) w |= 16 | 32;
        else if ((x * 5 + z * 3 + y * 7) % 4 === 0) w |= 32;
      } else if (y > 0 && t === T.OFFICE && cellular && (x * 3 + z + y) % 3 === 0) w |= (x + y) & 1 ? 1 : 2;
      this.wall[i] = w;
      if (s.beams && t !== T.HERIT) this.beam[i] = (z > 0 ? 1 : 0) | (x > 0 ? 2 : 0);
    }
    this.facO = this.fac.slice(); this.roofO = this.roof.slice();
    let alive = 0; for (let i = 0; i < N; i++) if (this.cells[i]) alive++;
    this.alive = alive; this.N0 = alive; this.chunkCells = 0; this.levelled = false; this.creaks = 0;
    this.S0 = new Float32Array(ny); this.M0 = new Float32Array(ny);
    const ld = new Float32Array(ny);
    for (let y = 0; y < ny; y++) for (let k = 0; k < L; k++) { const i = y * L + k; if (!this.cells[i]) continue; this.S0[y] += supportOf(this, i); ld[y] += loadOf(this, i); }
    let acc = 0; for (let y = ny - 1; y >= 0; y--) { this.M0[y] = acc; acc += ld[y]; }
    this.detail = null; this.fgone = new Set(); this.decor = []; this.evalAt = -1; this.stamp = 0; this.removed = false; this.decorKind = s.decor;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const lx of [0, this.W]) for (const lz of [0, this.D]) { this.toWorld(lx, 0, lz, _v); a = Math.min(a, _v.x); b = Math.max(b, _v.x); c = Math.min(c, _v.z); d = Math.max(d, _v.z); }
    this.aabb = [a, b, c, d];
    this.b = this;
  }
  toLocal(x, y, z, out) { const dx = x - this.x0, dz = z - this.z0; out.x = this.c * dx - this.s * dz; out.y = y; out.z = this.s * dx + this.c * dz; return out; }
  toWorld(lx, ly, lz, out) { out.x = this.x0 + this.c * lx + this.s * lz; out.y = ly; out.z = this.z0 - this.s * lx + this.c * lz; return out; }
  localToWorld(L, out) { return this.toWorld(L.x, L.y, L.z, out); }
  worldQuat(out) { return out.setFromAxisAngle(UP, this.yaw); }
  cellCenterWorld(i, out) {
    const x = i % this.nx, r = (i / this.nx) | 0, z = r % this.nz, y = (r / this.nz) | 0;
    return this.toWorld((x + 0.5) * this.cw, (y + 0.5) * this.ch, (z + 0.5) * this.cd, out);
  }
}

class SpatialIndex {
  constructor() { this.S = 64; this.off = 2560; this.n = 80; this.grid = Array.from({ length: this.n * this.n }, () => []); }
  range(a, b) { return [Math.max(0, Math.floor((a + this.off) / this.S)), Math.min(this.n - 1, Math.floor((b + this.off) / this.S))]; }
  add(b) { const [x0, x1] = this.range(b.aabb[0], b.aabb[1]), [z0, z1] = this.range(b.aabb[2], b.aabb[3]); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.grid[z * this.n + x].push(b); }
  at(x, z) { const ix = Math.floor((x + this.off) / this.S), iz = Math.floor((z + this.off) / this.S); if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) return null; return this.grid[iz * this.n + ix]; }
}

// A large falling section: rigid until it hits something, then sheds floors as plates where it crushes.
const _ZM = new THREE.Matrix4().makeScale(0, 0, 0);
// decoration on one cell, from a per-cell index (built lazily, rebuilt if the list has grown): a crushed cell
// no longer scans every piece on a big building (a Burj wing carries ~240)
const NONE = [];
function decorAt(o, i, key = 'decor') {
  const list = o[key]; if (!list || !list.length) return NONE;
  let ix = o['_ix_' + key];
  if (!ix || ix.n !== list.length) {
    ix = new Map(); ix.n = list.length;
    for (const d of list) { let a = ix.get(d.cell); if (!a) ix.set(d.cell, a = []); a.push(d); }
    o['_ix_' + key] = ix;
  }
  return ix.get(i) || NONE;
}
export class Block {
  constructor(city, src, list, mode, pivot, axis) {
    const b = src.b;
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1, mxy = -1, mxz = -1;
    const dec = (i) => { const x = i % src.nx, r = (i / src.nx) | 0; return [x + src.ox, ((r / src.nz) | 0) + src.oy, (r % src.nz) + src.oz]; };
    for (const i of list) { const [x, y, z] = dec(i); mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mny = Math.min(mny, y); mxy = Math.max(mxy, y); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); }
    Object.assign(this, { nx: mxx - mnx + 1, ny: mxy - mny + 1, nz: mxz - mnz + 1, ox: mnx, oy: mny, oz: mnz, cw: b.cw, ch: b.ch, cd: b.cd, styles: b.styles, dim: b.dim, H: b.H, colW: b.colW, colD: b.colD, b });
    const N = this.nx * this.ny * this.nz;
    for (const k of ['cells', 'sty', 'cols', 'wall', 'beam']) this[k] = new Uint8Array(N);
    for (const k of ['slab', 'roof', 'fac', 'facO', 'roofO']) this[k] = new Uint16Array(N);
    let cx = 0, cy = 0, cz = 0;
    const moved = []; // pairs: source cell index, this block's cell index (for decoration that rides along)
    for (const i of list) {
      const [x, y, z] = dec(i);
      const j = ((y - mny) * this.nz + (z - mnz)) * this.nx + (x - mnx);
      moved.push(i, j);
      for (const k of ['cells', 'sty', 'cols', 'wall', 'beam', 'slab', 'roof', 'fac', 'facO', 'roofO']) this[k][j] = src[k][i];
      src.cells[i] = 0; src.slab[i] = src.roof[i] = src.cols[i] = src.wall[i] = src.fac[i] = src.beam[i] = 0;
      if (src === b) { b.alive--; b.chunkCells++; } else src.count--;
      cx += (x + 0.5) * b.cw; cy += (y + 0.5) * b.ch; cz += (z + 0.5) * b.cd;
    }
    this.count = this.n0 = list.length;
    this.com = new THREE.Vector3(cx / list.length, cy / list.length, cz / list.length);
    this.pos = src.localToWorld(this.com, new THREE.Vector3());
    this.quat = src.worldQuat(new THREE.Quaternion());
    this.vel = new THREE.Vector3(); this.angVel = new THREE.Vector3();
    if (src !== b) { this.vel.copy(src.vel).add(_w.crossVectors(src.angVel, _v.copy(this.pos).sub(src.pos))); this.angVel.copy(src.angVel).multiplyScalar(0.7 + Math.random() * 0.6).add(_v.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(0.25)); }
    if (mode === 'tip' || mode === 'free') mode = 'body';
    this.mode = mode; this.pivot = pivot; this.axis = axis; this.w = 0.05; this.theta = 0; this.age = 0; this.hold = 0; this.beats = 0; this.split = src !== b;
    this.groan = src === b ? 0.8 + Math.min(1.8, list.length / 900) : 0;
    this.uBk = { value: new THREE.Vector4(0, 0, 1, 0) };
    const ba = Math.random() * Math.PI * 2; this.bka = ba; this.uBk.value.z = Math.cos(ba); this.uBk.value.w = Math.sin(ba);
    this.bk = 0;
    this.ownMats = !!city.mats.block;
    this.mats = this.ownMats ? city.mats.block(this.uBk) : city.mats;
    this.det = buildDetail(this, this.mats);
    this.outer = new THREE.Group();
    this.det.group.position.copy(this.com).negate();
    this.outer.add(this.det.group);
    this.outer.position.copy(this.pos); this.outer.quaternion.copy(this.quat);
    city.scene.add(this.outer);
    this.dead = false; this.rest = 0;
    this.inertia();
    if (city.onCellsMoved) city.onCellsMoved(src, moved, this);
  }
  // decoration riding on this block (city.onCellsMoved): it goes when the cell it hangs on goes
  dropRider(i) { if (this.riders) for (const r of decorAt(this, i, 'riders')) if (r.alive) { r.alive = false; r.mesh.setMatrixAt(r.inst, _ZM); r.mesh.instanceMatrix.needsUpdate = true; } }
  localToWorld(L, out) { return out.copy(L).sub(this.com).applyQuaternion(this.quat).add(this.pos); }
  worldQuat(out) { return out.copy(this.quat); }
  update(dt, city) {
    this.age += dt;
    const G = 9.8 * 0.6;
    if (this.groan > 0) {
      this.groan -= dt;
      const j = 0.16 * Math.min(1, this.age / 0.6) * Math.min(1, this.count / 300);
      this.outer.position.set(this.pos.x + (Math.random() - 0.5) * j, this.pos.y + (Math.random() - 0.5) * j * 0.4, this.pos.z + (Math.random() - 0.5) * j);
      city.rumble += dt * 25;
      return;
    }
    if (this.hinged) { this.outer.position.copy(this.pos); this.outer.quaternion.copy(this.quat); city.rumble += dt * 20; return; } // (a whole topple's first phase: City.stepHinges moves it)
    if (this.hold > 0) { this.hold -= dt; city.rumble += dt * 15; this.dropFx(dt, city, 0); return; }
    if (this.mode === 'body') { this.bodyContacts(dt, city); return; }
    this.vel.y = Math.max(-16 - 16 * (1 - Math.exp(-this.beats / 10)), this.vel.y - G * dt);
    this.pos.addScaledVector(this.vel, dt);
    const pk = this.noPk ? 0 : this.b.pancake;
    if (pk && this.beats > 0 && !this.flowRolled && (this.flowT = (this.flowT || 0) + dt) > 5) {
      // a pancake well under way (5 s of flow) may give up and go over: 60% of the time, toward the
      // same side as any other Burj section doing the same
      this.flowRolled = true;
      if (this.count > 120 && Math.random() < 0.6) {
        const G = this.b.group || {};
        if (!G.tipAx || city.time - G.tipT > 20) { const a = Math.random() * Math.PI * 2; G.tipAx = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); G.tipT = city.time; }
        this.noPk = true; this.wcap /= 1 - 0.6 * this.b.pancake; this.tipping = true;
        this.angVel.copy(G.tipAx).multiplyScalar(0.22);
      }
    }
    if (pk) {
      // a pancake-prone section (the Burj) sinks into itself: its spin bleeds away and it rights itself a little
      this.angVel.multiplyScalar(Math.exp(-dt * 4 * pk));
      _w.set(0, 1, 0).applyQuaternion(this.quat); _w.crossVectors(_w, UP);
      this.angVel.addScaledVector(_w, dt * 1.5 * pk);
    }
    let av = this.angVel.length();
    if (av > this.wcap) { this.angVel.multiplyScalar(this.wcap / av); av = this.wcap; }
    if (av > 1e-4) { _q.setFromAxisAngle(_w.copy(this.angVel).divideScalar(av), av * dt); this.quat.premultiply(_q); }
    this.outer.position.copy(this.pos); this.outer.quaternion.copy(this.quat);
    _m.compose(this.pos, this.quat, _w.set(1, 1, 1));
    const e = _m.elements, { nx, ny, nz, ox, oy, oz, cw, ch, cd, cells, com } = this;
    let crushed = 0, front = -1, rxs = 0, rzs = 0; const cap = 40;
    for (let y = 0; y < ny && crushed < cap; y++) for (let z = 0; z < nz && crushed < cap; z++) for (let x = 0; x < nx; x++) {
      const i = (y * nz + z) * nx + x;
      if (!cells[i]) continue;
      if (front < 0) front = y;
      const lx = (x + ox + 0.5) * cw - com.x, ly = (y + oy + 0.5) * ch - com.y, lz = (z + oz + 0.5) * cd - com.z;
      const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12], wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13], wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      let hit = wy < groundHeight(wx, wz) + ch * 0.45;
      if (hit) { if (this.b.dust > 1 && !this.b.mounded) this.mound(city); } // (the Burj: its heap starts as soon as the first floors reach the street)
      else if (city.cellAt(wx, wy, wz) && city.hitB !== this.b) { if (Math.random() < 0.89) city.crushStatic(city.hitB, city.hitI, this.vel); hit = true; }
      else if (city.hitB === this.b && city.cellAt(wx, wy, wz)) { city.crushStatic(city.hitB, city.hitI, this.vel); hit = true; }
      if (hit) {
        city.queuePlate(this, i, this.vel);
        cells[i] = 0; this.count--; hideCell(this.det, i); this.b.chunkCells--; this.dropRider(i);
        this.slab[i] = this.roof[i] = this.cols[i] = this.wall[i] = this.fac[i] = this.beam[i] = 0;
        city.onCrush(wx, wy, wz, this); city.tonnes += this.b.cw * this.b.cd * 0.9; // (a falling section's own floors count as they crush)
        rxs += wx - this.pos.x; rzs += wz - this.pos.z;
        if (++crushed >= cap) break;
      }
    }
    if (front >= 0) this.uBk.value.y = (front + oy) * ch;
    if (this.mode === 'drop') this.dropFx(dt, city, crushed);
    if (crushed) {
      // momentum builds: each floor that gives way resists the next one less
      const resist = this.mode === 'drop' ? 0.2 + 0.8 * Math.exp(-this.beats / 9) : 1;
      const f = this.count / (this.count + crushed * 2.2 * resist);
      this.vel.multiplyScalar(f); this.angVel.multiplyScalar(this.mode === 'drop' ? 0.85 + 0.15 * f : 0.92 + 0.08 * f); this.w *= 0.5 + 0.5 * f;
      // whatever it lands on pushes up where it touches: an off-centre landing tips the section,
      // and once it leans it stops pancaking and becomes a rigid body (a chain if it is tall)
      const pkc = this.noPk ? 0 : this.b.pancake || 0, k = 0.105 * (1 - 0.95 * pkc) * (crushed / Math.max(30, this.count + crushed)) / crushed;
      this.angVel.x += -rzs * k; this.angVel.z += rxs * k;
      if (this.angVel.length() > this.wcap) this.angVel.setLength(this.wcap);
      const upY = _v.set(0, 1, 0).applyQuaternion(this.quat).y;
      if (pkc) {
        // a pancake-prone section (the Burj) fights its lean: each crush bleeds off spin, and only a section
        // that is already well over (past ~60 degrees) gives up pancaking and goes rigid
        if (upY < 0.97) this.angVel.multiplyScalar(1 - 0.85 * pkc);
        if (upY < 0.5) { this.toBody(city); return; }
      } else if (upY < 0.87) { this.toBody(city); return; }
      this.floorAcc = (this.floorAcc || 0) + crushed;
      if (this.mode === 'drop' && this.floorAcc >= Math.max(4, nx * nz * 0.5)) {
        this.floorAcc = 0;
        // bang... bang.. bang. bang-bang-whoosh: the pause per floor shrinks to nothing
        // no pause at all while it is going over: a toppling section keeps moving
        const tipping = this.tipping || this.angVel.lengthSq() > 0.0025;
        this.hold = tipping ? 0 : 0.1 * Math.exp(-this.beats / 7) * (0.85 + Math.random() * 0.3); if (this.hold < 0.02) this.hold = 0;
        this.beats++;
        if (this.hold > 0.03 && city.onFloorBeat) city.onFloorBeat(this);
      }
      city.rumble += crushed;
      if (this.mode === 'drop' && this.beats > 2) city.flow += crushed * Math.min(1, (this.beats - 2) / 7) * (this.hold <= 0 ? 1 : 0.5); // (builds as the bangs speed up; full once there is no pause between floors)
      city.checkEmpty(this.b);
    }
    // the big cloud starts about a second before the last floors hit the street
    this.crushRate = (this.crushRate || 0) + ((crushed / Math.max(dt, 1e-3)) - (this.crushRate || 0)) * Math.min(1, dt * 1.5);
    this.maybeCloud(city, false);
    if (this.count <= 0 && !this.pancaked && this.mode === 'drop' && this.y0 - this.pos.y > this.ch * 8) { this.pancaked = true; city.onPancake?.(this); } // (crushed itself flat all the way down: a pancake)
    if (this.count <= 0 && !this.clouded && this.mode === 'drop' && this.y0 - this.pos.y > this.ch * 2 && city.fx.endCloud) { city.fx.endCloud(this.pos.x, groundHeight(this.pos.x, this.pos.z), this.pos.z, Math.max(this.nx * this.cw, this.nz * this.cd) * 0.5, (this.b.dust || 1) > 1); this.mound(city); }
    if (this.count <= 0 || this.pos.y < -400) { this.b.chunkCells -= Math.max(0, this.count); city.tonnes += Math.max(0, this.count) * this.b.cw * this.b.cd * 0.9; this.count = 0; city.checkEmpty(this.b); this.dispose(); }
  }
  // the big cloud at the end of a collapse, started about a second before the last of it reaches the street.
  // One per building at a time; a chain that started as a pancake counts too.
  maybeCloud(city, body) {
    if (this.clouded || !city.fx.endCloud || this.y0 - this.pos.y < this.ch * 2) return;
    if (body && !this.fromDrop) return;
    const gh = groundHeight(this.pos.x, this.pos.z);
    const top = body ? this.pos.y + this.ch : this.pos.y + ((this.oy + this.ny) * this.ch - this.com.y);
    // time left: from the rate floors are being eaten (or plain distance and speed, whichever says sooner)
    const left = this.count / Math.max(1, this.crushRate || 0);
    if (left > 1.1 && top - gh > Math.max(this.ch * 1.5, -this.vel.y * 1.0 + this.ch)) return;
    this.clouded = true;
    if (city.time - (this.b.cloudT || -99) < 6) return;
    this.b.cloudT = city.time;
    city.fx.endCloud(this.pos.x, gh, this.pos.z, Math.max(this.b.W, this.b.D) * 0.5, (this.b.dust || 1) > 1);
    if (!body || this.fromDrop) this.mound(city); // a pancake, even one that broke up near the end
  }
  // a pancake that reached the street leaves a heap of rubble on the footprint (visual only, once per building)
  mound(city) {
    const b = this.b;
    if (b.mounded || !city.fx.mound || this.n0 < 12) return; // (a small scrap finishing first doesn't make the heap)
    b.mounded = true;
    // (rubble > 1: a bigger heap, spread a little wider; the Burj's four parts make a Y of heaps)
    const k = b.rubble || 1, sp = 1 + 0.625 * (k - 1);
    city.fx.mound(b.toWorld(b.W / 2, 0, b.D / 2, _v), b.W / 2 * sp, b.D / 2 * sp, Math.min(11, 0.75 + b.H * 0.06) * k, b.yaw, k > 1 ? 1 : 0);
  }
  // pancaking: the structure loses its sideways stiffness (a slow sway wave up the section plus kinks at
  // the crush front) and a band of dust sits on the crush line, hiding the gap between falling and standing floors
  dropFx(dt, city, crushed) {
    const going = this.groan <= 0 && (crushed || this.hold > 0 || this.beats > 0);
    const tgt = going ? Math.min(0.8, 0.32 + crushed * 0.03 + Math.min(8, this.beats) * 0.02) : 0;
    this.bk += (tgt - this.bk) * Math.min(1, dt * (tgt > this.bk ? 5 : 1.5));
    const a = this.bka + 0.7 * Math.sin(this.age * 0.85);
    this.uBk.value.z = Math.cos(a); this.uBk.value.w = Math.sin(a);
    this.uBk.value.x = this.bk * (0.7 + 0.4 * Math.sin(this.age * 2.4));
    if (!going || !city.fx.band) return;
    const { nx, nz, ox, oz, cw, ch, cd } = this;
    if (this.b.group && this.vel.y < -4) this.tearSeam(city);
    const fy = this.uBk.value.y - ch * 0.35;
    const n = Math.min(6, 2 + Math.ceil(nx * nz / 12));
    if ((this.b.dust || 1) > 1 && city.fx.groundRoll) { const B = this.b; B.toWorld(B.W / 2, 0, B.D / 2, _t4); city.fx.groundRoll(_t4.x, groundHeight(_t4.x, _t4.z), _t4.z, 70); } // (the Burj: extra dust at the bottom only)
    for (let k = 0; k < n; k++) {
      // mostly round the edge of the footprint, some inside
      let x = ox + Math.random() * nx, z = oz + Math.random() * nz;
      if (Math.random() < 0.7) { if (Math.random() < 0.5) x = ox + (Math.random() < 0.5 ? 0 : nx); else z = oz + (Math.random() < 0.5 ? 0 : nz); }
      _t3.set(x * cw, fy, z * cd); this.localToWorld(_t3, _t4);
      city.fx.band(_t4, this.pos, this.vel.y, Math.max(cw, cd));
    }
  }
  // the Burj: a section sliding down rips the face of the part beside it, so the seam between the four
  // parts tears ragged instead of shearing clean, and the torn part is weakened (it may follow)
  tearSeam(city) {
    const { nx, ny, nz, ox, oy, oz, cw, ch, cd, cells } = this;
    for (let k = 0; k < 4; k++) {
      const i = (Math.random() * cells.length) | 0;
      if (!cells[i]) continue;
      const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
      const d = Math.random() * 4 | 0, sx = d === 0 ? 1.1 : d === 1 ? -1.1 : 0, sz = d === 2 ? 1.1 : d === 3 ? -1.1 : 0;
      _t3.set((x + ox + 0.5 + sx) * cw, (y + oy + 0.5) * ch, (z + oz + 0.5 + sz) * cd); this.localToWorld(_t3, _t4);
      if (city.cellAt(_t4.x, _t4.y, _t4.z) && city.hitB !== this.b && this.b.group.includes(city.hitB) && Math.random() < 0.5) city.crushStatic(city.hitB, city.hitI, this.vel);
    }
  }
  // ---- articulated rigid body -------------------------------------------------------------
  toBody(city) {
    if (this.ny >= 10 && this.count > 120) {
      const list = [];
      for (let i = 0; i < this.cells.length; i++) if (this.cells[i]) list.push(i);
      const segs = city.spawnChain(this, list, null, 0);
      if (this.noPk && segs) for (const g of segs) { g.noPk = true; g.wcap /= 1 - 0.6 * this.b.pancake; } // (gone over: it turns at full speed)
      this.dispose();
    } else this.mode = 'body';
  }
  inertia() {
    const m = Math.max(1, this.count), X = this.nx * this.cw, Y = this.ny * this.ch, Z = this.nz * this.cd;
    this.m = m;
    this.wcap = Math.min(1.5, 2.2 * Math.sqrt(9.8 / Math.max(4, X, Y, Z)));
    if (this.b.pancake && !this.noPk) this.wcap *= 1 - 0.6 * this.b.pancake; // Burj pieces turn slowly: they sink, not swing
    if (this.y0 === undefined) this.y0 = this.pos.y;
    this.iI = [12 / (m * (Y * Y + Z * Z) + 1), 12 / (m * (X * X + Z * Z) + 1), 12 / (m * (X * X + Y * Y) + 1)];
  }
  // world-space inverse inertia applied to a vector, in place
  invI(v) {
    _iq.copy(this.quat).invert(); v.applyQuaternion(_iq);
    v.x *= this.iI[0]; v.y *= this.iI[1]; v.z *= this.iI[2];
    return v.applyQuaternion(this.quat);
  }
  cellIndexAt(wx, wy, wz) {
    _a3.set(wx - this.pos.x, wy - this.pos.y, wz - this.pos.z).applyQuaternion(this._iq).add(this.com);
    const x = Math.floor(_a3.x / this.cw) - this.ox, y = Math.floor(_a3.y / this.ch) - this.oy, z = Math.floor(_a3.z / this.cd) - this.oz;
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return -1;
    const i = (y * this.nz + z) * this.nx + x;
    return this.cells[i] ? i : -1;
  }
  impulse(r, J) { this.vel.addScaledVector(J, 1 / this.m); this.angVel.add(this.invI(_t1.crossVectors(r, J))); }
  // effective inverse mass along n at offset r
  kAlong(r, n) { _t1.crossVectors(r, n); this.invI(_t1); _t2.crossVectors(_t1, r); return 1 / this.m + n.dot(_t2); }
  integrate(h, G) {
    this.vel.y -= G * h;
    // big masses turn slowly: spin limited by size (about what a falling slab of that length can reach)
    const al = this.angVel.length(), wc = this.wcap || 1.5;
    if (al > wc) this.angVel.multiplyScalar(wc / al);
    // no free energy: never faster than a straight fall from where this piece started
    const vmax2 = 2 * G * Math.max(0, this.y0 - this.pos.y) + 16;
    if (this.vel.lengthSq() > vmax2) this.vel.setLength(Math.sqrt(vmax2));
    if (this.vel.y > 4) this.vel.y = 4;
    this.pos.addScaledVector(this.vel, h);
    const av = this.angVel.length();
    if (av > 1e-5) { _q.setFromAxisAngle(_w.copy(this.angVel).divideScalar(av), av * h); this.quat.premultiply(_q).normalize(); }
  }
  crushOwn(i, wx, wy, wz, city, spread) {
    if (!this.cells[i]) return 0;
    city.queuePlate(this, i, this.vel);
    this.cells[i] = 0; this.count--; hideCell(this.det, i); this.b.chunkCells--; this.dropRider(i);
    this.slab[i] = this.roof[i] = this.cols[i] = this.wall[i] = this.fac[i] = this.beam[i] = 0;
    city.onCrush(wx, wy, wz, this); city.tonnes += this.b.cw * this.b.cd * 0.9;
    if (!spread) return 1;
    // damage spreads: a neighbouring cell often goes with it, so impacts leave ragged bites
    let n = 1;
    const { nx, nz } = this, L = nx * nz, x = i % nx, z = ((i / nx) | 0) % nz, y = (i / L) | 0;
    for (let t = 0; t < 2; t++) {
      if (Math.random() > 0.45) continue;
      const r = (Math.random() * 6) | 0;
      const j = r === 0 && x > 0 ? i - 1 : r === 1 && x < nx - 1 ? i + 1 : r === 2 && z > 0 ? i - nx : r === 3 && z < nz - 1 ? i + nx : r === 4 && y > 0 ? i - L : r === 5 && y < this.ny - 1 ? i + L : -1;
      if (j >= 0 && this.cells[j]) n += this.crushOwn(j, wx, wy, wz, city, false);
    }
    return n;
  }
  // contacts against the ground and standing buildings, one probe per cell (its lowest corner).
  // Fast or overloaded contacts crush; slow ones push back with friction, so the section pivots,
  // slides and grinds on whatever it lands on instead of following a scripted hinge.
  bodyContacts(dt, city) {
    this.outer.position.copy(this.pos); this.outer.quaternion.copy(this.quat);
    _m.compose(this.pos, this.quat, _w.set(1, 1, 1));
    const e = _m.elements, { nx, ny, nz, ox, oy, oz, cw, ch, cd, cells, com } = this;
    const hx = -(Math.sign(e[1]) || 1) * cw / 2, hy = -(Math.sign(e[5]) || 1) * ch / 2, hz = -(Math.sign(e[9]) || 1) * cd / 2;
    const C = _contacts, CO = _cOther, CS = _cStat; C.length = 0; CO.length = 0; CS.length = 0;
    let crushed = 0, maxPen = 0, ground = 0;
    // other falling bodies near enough to touch
    const rad = 0.5 * Math.hypot(nx * cw, ny * ch, nz * cd), near = [];
    for (const o of city.blocks) if (o !== this && !o.dead && o.mode === 'body' && o.count > 0 && !(this.ties && this.ties.has(o))) { // (pieces still tied together don't collide)
      const ro = 0.5 * Math.hypot(o.nx * o.cw, o.ny * o.ch, o.nz * o.cd);
      if (o.pos.distanceToSquared(this.pos) < (rad + ro) * (rad + ro)) { o._iq = (o._iq || new THREE.Quaternion()).copy(o.quat).invert(); near.push(o); }
    }
    const VC = 4.5;
    for (let i = 0; i < cells.length && crushed < 40; i++) {
      if (!cells[i]) continue;
      const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
      const lx = (x + ox + 0.5) * cw - com.x + hx, ly = (y + oy + 0.5) * ch - com.y + hy, lz = (z + oz + 0.5) * cd - com.z + hz;
      const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12], wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13], wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      let pen = 0, sb = null, si = -1, ob = null, oi = -1;
      const gh = groundHeight(wx, wz);
      for (const o of near) { oi = o.cellIndexAt(wx, wy, wz); if (oi >= 0) { ob = o; break; } }
      if (ob) {
        // falling onto (or into) another falling piece: push both apart, grind if fast
        _t3.set(wx - this.pos.x, wy - this.pos.y, wz - this.pos.z);
        _t4.crossVectors(this.angVel, _t3).add(this.vel);
        _t5.set(wx - ob.pos.x, wy - ob.pos.y, wz - ob.pos.z);
        _t6.crossVectors(ob.angVel, _t5).add(ob.vel);
        const vr = _t4.y - _t6.y;
        // pieces of a collapsing building chew into each other instead of bouncing off
        if (vr < -1.5 && Math.random() < Math.min(0.9, -vr / 7)) {
          crushed += this.crushOwn(i, wx, wy, wz, city, true);
          if (Math.random() < 0.7) { ob.crushOwn(oi, wx, wy, wz, city, true); ob.inertia(); }
          C.push(wx, wy, wz, 0.3, 0); CO.push(ob); continue;
        }
        C.push(wx, wy, wz, 0.55, i); CO.push(ob); maxPen = Math.max(maxPen, 0.05);
        continue;
      }
      if (wy < gh) { pen = gh - wy; ground++; }
      else if (city.cellAt(wx, wy, wz)) {
        sb = city.hitB; si = city.hitI;
        pen = (((si / (sb.nx * sb.nz)) | 0) + 1) * sb.ch - wy;
      } else continue;
      // point velocity
      _t3.set(wx - this.pos.x, wy - this.pos.y, wz - this.pos.z);
      _t4.crossVectors(this.angVel, _t3).add(this.vel);
      const vn = _t4.y;
      if (sb) {
        // standing structure: solid columns/walls under a slow, mostly vertical contact carry it;
        // anything else gives way (and a fast hit takes our cell with it)
        const other = sb !== this.b, tough = other ? 1.1 : 1;
        const solid = vsup(sb, si) && pen < ch * 0.6 * tough && -vn < VC * 1.6 * tough;
        if (!solid) {
          // a neighbour that isn't already falling holds about 15% more often; our piece breaks on it instead
          if (!other || Math.random() < 0.89) city.crushStatic(sb, si, this.vel);
          if (Math.random() < (other ? 0.68 : 0.6)) crushed += this.crushOwn(i, wx, wy, wz, city, true);
          // a neighbour's side: sticky friction (code -1), never a push upward; our own stub: crush through it
          C.push(wx, wy, wz, other ? -1 : 0.25, 0); CO.push(null); CS[C.length / 5 - 1] = other ? sb : null;
          continue;
        }
      } else if (-vn > VC || (-vn > 1.2 && Math.random() < -vn / 6)) { crushed += this.crushOwn(i, wx, wy, wz, city, true); C.push(wx, wy, wz, 0.4, 0); CO.push(null); continue; }
      maxPen = Math.max(maxPen, Math.min(pen, ch * 0.5));
      C.push(wx, wy, wz, 1, i); CO.push(null);
    }
    const nC = C.length / 5;
    if (nC) {
      // sequential impulses; crushing contacts only take part of the approach speed out
      const n = _up;
      let nSide = 0;
      for (let c = 0; c < C.length; c += 5) if (C[c + 3] < 0) nSide++;
      const stick = nSide ? Math.min(0.25, 1.5 / nSide) : 0;
      for (let it = 0; it < 2; it++) for (let c = 0; c < C.length; c += 5) {
        const o = CO[c / 5];
        _t3.set(C[c] - this.pos.x, C[c + 1] - this.pos.y, C[c + 2] - this.pos.z);
        _t4.crossVectors(this.angVel, _t3).add(this.vel);
        if (C[c + 3] < 0) {
          // sticky side contact: soak up part of the sideways motion and any upward motion; leave the fall alone
          if (it) continue;
          _t5.set(-_t4.x * stick, -Math.max(0, _t4.y), -_t4.z * stick);
          const dv = _t5.length();
          if (dv < 1e-4) continue;
          _t6.copy(_t5).divideScalar(dv);
          const J = _t5.copy(_t6).multiplyScalar(dv / this.kAlong(_t3, _t6));
          // what the piece loses goes into the building it hit: a sideways shove (the would-be bounce included)
          const sbh = CS[c / 5];
          if (sbh) {
            const hv = Math.hypot(_t4.x, _t4.z) || 1, up = Math.max(0, -J.y);
            sbh.shoveX = (sbh.shoveX || 0) - J.x + (_t4.x / hv) * up * 0.5;
            sbh.shoveZ = (sbh.shoveZ || 0) - J.z + (_t4.z / hv) * up * 0.5;
            const lvl = Math.floor(C[c + 1] / sbh.ch);
            sbh.shoveY = Math.max(sbh.shoveY || 0, lvl);
            if (!sbh._shoveMark) { sbh._shoveMark = true; city.markDirty(sbh, 0.15); }
          }
          this.impulse(_t3, J);
          continue;
        }
        if (o) { _a1.set(C[c] - o.pos.x, C[c + 1] - o.pos.y, C[c + 2] - o.pos.z); _t4.sub(_t5.crossVectors(o.angVel, _a1).add(o.vel)); }
        const vn = _t4.y;
        if (vn >= 0) continue;
        const k = this.kAlong(_t3, n) + (o ? o.kAlong(_a1, n) : 0);
        const j = -vn * C[c + 3] * 1.02 / k;
        _t5.set(0, j, 0);
        // friction, tangential, capped by the normal impulse
        const vt = Math.hypot(_t4.x, _t4.z);
        if (vt > 1e-3 && C[c + 3] > 0.5) {
          _t6.set(_t4.x / vt, 0, _t4.z / vt);
          const kt = this.kAlong(_t3, _t6) + (o ? o.kAlong(_a1, _t6) : 0);
          const jt = Math.min(vt / kt, 0.6 * j);
          _t5.addScaledVector(_t6, -jt);
        }
        this.impulse(_t3, _t5);
        if (o) o.impulse(_a1, _t5.negate());
      }
      if (maxPen > 0) this.pos.y += Math.min(maxPen * 0.2, 0.25);
      // overloaded supports crumble: a heavy section resting on a few corners grinds its edge away.
      // A section that has gone over past ~45° grinds fast, floor by floor from wherever it touches:
      // the old pancake, run along the tower's length.
      const sup = [];
      for (let c = 0; c < C.length; c += 5) if (C[c + 3] === 1) sup.push(c);
      const over = this.lying ? 1 : 0;
      if (sup.length && (over || this.count / sup.length > 30)) {
        const p = Math.min(0.9, over ? dt * 6 : dt * 1.5 * (this.count / sup.length / 30));
        for (const c of sup) if (Math.random() < p && crushed < 40) { const i = C[c + 4]; if (cells[i]) { this.crushOwn(i, C[c], C[c + 1], C[c + 2], city); crushed++; } }
      }
    }
    // a falling section keeps losing integrity: bits flake off, faster when it spins or has been hit
    if (this.age > 0.5) {
      this.flake = (this.flake || 0) + dt * this.count * (0.035 + Math.min(0.1, this.angVel.length() * 0.08) + Math.min(0.08, crushed * 0.005));
      for (let tries = 0; this.flake >= 1 && tries < 40; tries++) {
        const i = (Math.random() * cells.length) | 0;
        if (!cells[i]) continue;
        const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
        if (x > 0 && x < nx - 1 && z > 0 && z < nz - 1 && y > 0 && y < ny - 1 && cells[i - 1] && cells[i + 1] && cells[i - nx] && cells[i + nx]) continue; // outside only
        _t3.set((x + ox + 0.5) * cw, (y + oy + 0.5) * ch, (z + oz + 0.5) * cd); this.localToWorld(_t3, _t4);
        this.crushOwn(i, _t4.x, _t4.y, _t4.z, city); this.flake--; crushed++;
      }
    }
    if (nC > 2 && e[5] > 0.8) {
      const f = 1 - Math.min(0.6, dt * 6 * (e[5] - 0.8) / 0.2);
      this.vel.x *= f; this.vel.z *= f; this.angVel.multiplyScalar(1 - (1 - f) * 0.5);
    }
    // pancake as it tumbles: the weight keeps crushing the floors at the low end of the section
    // (only while it bears on something: the ground, a building, or the section it is still tied to)
    const bears = nC > 0 || city.joints.some((j) => (e[5] > 0 ? j.B === this && !j.A.dead : j.A === this && !j.B.dead) && j.an.some((a) => a.ok));
    if (this.age > 0.4 && Math.abs(e[5]) > 0.3 && bears) {
      const L = nx * nz, upr = e[5] > 0;
      this.pk = (this.pk || 0) + dt * L * (0.55 + 0.45 * Math.min(1, this.age / 4));
      for (let guard = 0; this.pk >= 1 && guard < 60; guard++) {
        let ly = -1;
        for (let t = 0; t < ny && ly < 0; t++) { const y = upr ? t : ny - 1 - t; for (let k = 0; k < L; k++) if (cells[y * L + k]) { ly = y; break; } }
        if (ly < 0) break;
        const k0 = (Math.random() * L) | 0;
        for (let k = 0; k < L; k++) {
          const i = ly * L + ((k0 + k) % L);
          if (!cells[i]) continue;
          const x = i % nx, z = ((i / nx) | 0) % nz;
          _t3.set((x + ox + 0.5) * cw, (ly + oy + 0.5) * ch, (z + oz + 0.5) * cd); this.localToWorld(_t3, _t4);
          this.crushOwn(i, _t4.x, _t4.y, _t4.z, city); crushed++; this.pk--;
          break;
        }
        let empty = true; for (let k = 0; k < L; k++) if (cells[ly * L + k]) { empty = false; break; }
        if (empty) for (const j of city.joints) if ((upr && j.B === this) || (!upr && j.A === this)) j.slack += ch;
      }
    }
    this.maybeCloud(city, true);
    this.lying = e[5] < 0.72;
    // slight flex: the floors near the grinding end kink and sag as it goes
    let front = -1;
    for (let i = 0; i < cells.length; i++) if (cells[i]) { front = ((i / nx) | 0) / nz | 0; break; }
    const tgt = crushed && (this.lying || nC > 3) ? Math.min(0.7, 0.2 + crushed * 0.04) : 0;
    this.bk += (tgt - this.bk) * Math.min(1, dt * (tgt > this.bk ? 5 : 1));
    this.uBk.value.x = this.bk;
    if (front >= 0) this.uBk.value.y = (front + oy) * ch;
    // weight: whatever it rests on soaks up spin and slide, so it slumps rather than bounces
    if (nC > 0) { const f = 1 - Math.min(0.5, dt * 3 * Math.min(1, nC / 6)); this.angVel.multiplyScalar(f); this.vel.x *= f; this.vel.z *= f; if (this.vel.y > 0) this.vel.y *= f * f; }
    // on the street (or settled anywhere): break up and blow away over a couple of seconds
    const still = this.vel.lengthSq() < 0.5 && this.angVel.lengthSq() < 0.01 && nC > 0;
    this.rest = still ? (this.rest || 0) + dt : Math.max(0, (this.rest || 0) - dt);
    if (this.rest > 0.5 || ground > 2 || (ground && this.age > 12)) {
      let n = Math.max(2, Math.ceil(this.count * dt * (ground > 2 ? 0.6 : 0.5)));
      for (let i = cells.length - 1; i >= 0 && n > 0; i--) if (cells[i] && Math.random() < 0.3) {
        const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
        _t3.set((x + ox + 0.5) * cw, (y + oy + 0.5) * ch, (z + oz + 0.5) * cd); this.localToWorld(_t3, _t4);
        this.crushOwn(i, _t4.x, _t4.y, _t4.z, city); n--; crushed++;
      }
    }
    if (crushed) { city.rumble += crushed; city.checkEmpty(this.b); this.inertia(); }
    if (this.count <= 0 || this.pos.y < -400) { this.b.chunkCells -= Math.max(0, this.count); city.tonnes += Math.max(0, this.count) * this.b.cw * this.b.cd * 0.9; this.count = 0; city.checkEmpty(this.b); this.dispose(); }
  }
  snap(city) {
    this.split = true;
    const segs = Math.min(5, Math.ceil(this.ny / 10)), per = Math.ceil(this.ny / segs), L = this.nx * this.nz;
    for (let s = 1; s < segs; s++) {
      const list = [];
      for (let y = s * per; y < Math.min(this.ny, (s + 1) * per); y++) for (let k = 0; k < L; k++) if (this.cells[y * L + k]) list.push(y * L + k);
      if (list.length > 8) city.spawnBlock(this, list, 'free');
    }
    this.rebuild(city);
  }
  rebuild(city) {
    disposeDetail(this.det);
    if (this.count <= 0) return;
    this.det = buildDetail(this, this.mats);
    this.det.group.position.copy(this.com).negate();
    this.outer.add(this.det.group);
  }
  dispose() {
    if (this.dead) return; this.dead = true; disposeDetail(this.det); this.outer.removeFromParent();
    this.outer.traverse(o => { if (o.userData.ownGeo) { o.geometry.dispose(); o.dispose(); } });
    if (this.ownMats) for (const k in this.mats) this.mats[k].dispose();
  }
}

export class City {
  constructor(scene, mats, fx, specs) {
    this.scene = scene; this.mats = mats; this.fx = fx;
    this.buildings = specs.map((s, i) => new Building(s, i));
    this.index = new SpatialIndex();
    for (const b of this.buildings) this.index.add(b);
    this.blocks = []; this.joints = []; this.dirty = new Set(); this.detailed = [];
    this.time = 0; this.stamp = 0; this.uid = 0; this.tonnes = 0; this.cells = 0; this.levelled = 0; this.rumble = 0; this.flow = 0;
    this.hitB = null; this.hitI = -1; this.onChunk = null; this.onDecor = null; this.onCreak = null; this.frags = null;
    this.totalCells = this.buildings.reduce((a, b) => a + b.N0, 0);
    this.plateQ = new Map();
    this.makeShell();
  }
  makeShell() {
    let n = 0; for (const b of this.buildings) n += b.boxes.length;
    const g = new THREE.BoxGeometry(1, 1, 1);
    const sa = new Float32Array(n * 4), sb = new Float32Array(n * 4), dm = new Float32Array(n * 3), of = new Float32Array(n * 4);
    const mesh = new THREE.InstancedMesh(g, this.mats.shell, n);
    let k = 0;
    for (const b of this.buildings) {
      b.shellIdx = [];
      for (const bx of b.boxes) {
        const st = b.styles[bx[6]];
        const w = (bx[1] - bx[0]) * b.cw, h = (bx[3] - bx[2]) * b.ch, d = (bx[5] - bx[4]) * b.cd;
        const ox = bx[0] * b.cw, oy = bx[2] * b.ch, oz = bx[4] * b.cd;
        sa.set([b.ch, st.bw, st.ww, st.wh], k * 4); sb.set([st.seed, st.style, st.glass, st.frame], k * 4);
        dm.set([w, h, d], k * 3); of.set([ox, oy, oz, b.H], k * 4);
        b.toWorld(ox + w / 2, oy + h / 2, oz + d / 2, _v);
        _m.compose(_v, _q.setFromAxisAngle(UP, b.yaw), _w.set(w, h, d));
        mesh.setMatrixAt(k, _m);
        b.shellIdx.push(k); k++;
      }
    }
    g.setAttribute('aSA', new THREE.InstancedBufferAttribute(sa, 4));
    g.setAttribute('aSB', new THREE.InstancedBufferAttribute(sb, 4));
    g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dm, 3));
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(of, 4));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    this.shell = mesh; this.scene.add(mesh);
  }
  hideShell(b) { _m.makeScale(0, 0, 0); for (const k of b.shellIdx) this.shell.setMatrixAt(k, _m); this.shell.instanceMatrix.needsUpdate = true; }
  ensureDetail(b) {
    if (b.detail) return;
    b.detail = buildDetail(b, this.mats, { furniture: this.furniture });
    b.detail.group.position.set(b.x0, 0, b.z0); b.detail.group.rotation.y = b.yaw;
    this.scene.add(b.detail.group);
    this.hideShell(b);
    if (!b.inDetailed) { b.inDetailed = true; this.detailed.push(b); }
  }
  // Laser: slice supports without a mark (apart from the glowing scar). Cuts only change the load path;
  // what was cut vanishes when the building actually goes.
  laserCut(p, r, ry) {
    let n = 0;
    const ir2 = 1 / (r * r), iry2 = 1 / (ry * ry), hit = new Set();
    this.forCells(p, Math.max(r, ry), (b, i, lx, ly, lz) => {
      elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
        if (part !== 2 && part !== 3 && part !== 5) return;
        const dx = Math.max(x0 - lx, 0, lx - x1), dy = Math.max(y0 - ly, 0, ly - y1), dz = Math.max(z0 - lz, 0, lz - z1);
        if ((dx * dx + dz * dz) * ir2 + dy * dy * iry2 > 1) return;
        if (part === 5) return; // beams carry nothing in the load model; nothing to record
        const arr = part === 2 ? (b.cutC || (b.cutC = new Uint8Array(b.N))) : (b.cutW || (b.cutW = new Uint8Array(b.N)));
        if (arr[i] & (1 << bit)) return;
        arr[i] |= 1 << bit; n++; hit.add(b);
      });
    });
    for (const b of hit) { b.cut = true; this.markDirty(b, 0.25); }
    return n;
  }
  // when a cut building fails, the cut parts are really gone
  applyCuts(b) {
    if (this.fx.clearScars) this.fx.clearScars(b);
    if (!b.cut) return;
    for (let i = 0; i < b.N; i++) {
      if (b.cutC && b.cutC[i]) { b.cols[i] &= ~b.cutC[i]; b.cutC[i] = 0; }
      if (b.cutW && b.cutW[i]) { b.wall[i] &= ~b.cutW[i]; b.cutW[i] = 0; }
    }
    b.cut = false;
  }
  // the hero has broken in: this building's glass turns real (see-through) from now on
  reveal(b) {
    b.seeThrough = true;
    const p3 = b.detail && b.detail.parts[3];
    if (p3 && p3.mesh) { p3.mesh.material = this.mats.panel; p3.tmat = this.mats.panelT; if (p3.torn) p3.torn.mesh.material = this.mats.panelT; }
  }
  rebuildDetail(b) { if (b.detail) { disposeDetail(b.detail); b.detail = null; } if (b.alive > 0) this.ensureDetail(b); }
  idx(b, x, y, z) { return (y * b.nz + z) * b.nx + x; }

  cellAt(x, y, z) {
    this.hitB = null;
    const list = this.index.at(x, z);
    if (!list) return false;
    for (const b of list) {
      if (y > b.H || y < 0 || b.removed) continue;
      b.toLocal(x, y, z, _v);
      if (_v.x < 0 || _v.z < 0 || _v.x >= b.W || _v.z >= b.D) continue;
      const i = this.idx(b, (_v.x / b.cw) | 0, Math.min(b.ny - 1, (_v.y / b.ch) | 0), (_v.z / b.cd) | 0);
      if (b.cells[i] && (b.slab[i] || b.cols[i] || b.wall[i])) { this.hitB = b; this.hitI = i; return true; }
    }
    return false;
  }
  supportHeight(x, y, z) {
    const list = this.index.at(x, z);
    if (!list) return -Infinity;
    for (const b of list) {
      if (y > b.H + 1 || y < 0 || b.removed) continue;
      b.toLocal(x, y, z, _v);
      if (_v.x < 0 || _v.z < 0 || _v.x >= b.W || _v.z >= b.D) continue;
      const ix = (_v.x / b.cw) | 0, iz = (_v.z / b.cd) | 0, iy = Math.floor(_v.y / b.ch), fr = _v.y - iy * b.ch;
      const k = Math.min(2, ((_v.x - ix * b.cw) / (b.cw / 3)) | 0) + 3 * Math.min(2, ((_v.z - iz * b.cd) / (b.cd / 3)) | 0);
      if (iy < b.ny && fr < 0.55 && (b.slab[this.idx(b, ix, iy, iz)] >> k) & 1) return iy * b.ch + 0.3;
      if (iy > 0 && iy <= b.ny && fr < 0.7 && (b.roof[this.idx(b, ix, iy - 1, iz)] >> k) & 1) return iy * b.ch;
    }
    return -Infinity;
  }
  forCells(p, r, fn) {
    const st = ++this.stamp;
    const [x0, x1] = this.index.range(p.x - r, p.x + r), [z0, z1] = this.index.range(p.z - r, p.z + r);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      for (const b of this.index.grid[gz * this.index.n + gx]) {
        if (b.stamp === st || b.removed) continue;
        b.stamp = st;
        b.toLocal(p.x, p.y, p.z, _w);
        const lx = _w.x, ly = _w.y, lz = _w.z;
        if (lx < -r || lz < -r || ly < -r || lx > b.W + r || lz > b.D + r || ly > b.H + r) continue;
        const ax = Math.max(0, Math.floor((lx - r) / b.cw)), bx = Math.min(b.nx - 1, Math.floor((lx + r) / b.cw));
        const ay = Math.max(0, Math.floor((ly - r) / b.ch)), by = Math.min(b.ny - 1, Math.floor((ly + r) / b.ch));
        const az = Math.max(0, Math.floor((lz - r) / b.cd)), bz = Math.min(b.nz - 1, Math.floor((lz + r) / b.cd));
        for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
          const i = this.idx(b, x, y, z);
          if (b.cells[i]) fn(b, i, lx, ly, lz);
        }
      }
    }
  }
  // remove every element the sphere touches; returns the count and sets this.lastGlass
  // ellipsoid hit volume: r across, ry up and down
  smash(p, r, dir, fxLevel = 2, parts = 63, ry = r) {
    let n = 0; this.lastGlass = false;
    const ir2 = 1 / (r * r), iry2 = 1 / (ry * ry), hits = [];
    this.forCells(p, Math.max(r, ry), (b, i, lx, ly, lz) => {
      if (this.heroActing && !b.seeThrough) this.reveal(b);
      elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
        if (!((parts >> part) & 1)) return;
        const dx = Math.max(x0 - lx, 0, lx - x1), dy = Math.max(y0 - ly, 0, ly - y1), dz = Math.max(z0 - lz, 0, lz - z1);
        if ((dx * dx + dz * dz) * ir2 + dy * dy * iry2 <= 1) hits.push(b, i, part, bit, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, y1 - y0, z1 - z0));
      });
    });
    // remember the blast on every building it reaches (before removal, so a first-time detail build sees it)
    const tornB = fxLevel >= 0 ? this.tornRecord(p, r, ry) : null;
    for (let k = 0; k < hits.length; k += 8) if (this.removeElem(hits[k], hits[k + 1], hits[k + 2], hits[k + 3], fxLevel, dir, hits[k + 4], hits[k + 5], hits[k + 6], hits[k + 7])) n++;
    if (tornB) this.tornRefresh(p, r, ry, tornB);
    // (when it was hit, and whether by the Boulder: a Boulder wreck crumbles once left alone)
    for (let k = 0; k < hits.length; k += 8) { hits[k].hitT = this.time; if (this.smashTag) hits[k].boulder = true; }
    // furniture in the way goes flying (a little wider than the structural hit)
    if (this.furniture && fxLevel >= 0) this.forCells(p, Math.max(r, ry) + 1, (b, i, lx, ly, lz) => {
      if (!b.detail) return;
      const fr2 = (r + 1) * (r + 1), fry2 = (ry + 0.5) * (ry + 0.5);
      n += dropFurn(b.detail, i, (k, x, y, z) => ((x - lx) ** 2 + (z - lz) ** 2) / fr2 + (y - ly) ** 2 / fry2 <= 1, this.fx, b, dir) * 0.2;
    });
    return n;
  }
  tornRecord(p, r, ry) {
    const R = Math.max(r, ry) * TORN_REACH, seen = [];
    const [x0, x1] = this.index.range(p.x - R, p.x + R), [z0, z1] = this.index.range(p.z - R, p.z + R);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) for (const b of this.index.grid[gz * this.index.n + gx]) {
      if (b.removed || seen.includes(b)) continue;
      b.toLocal(p.x, p.y, p.z, _w);
      if (_w.x < -R || _w.z < -R || _w.y < -R || _w.x > b.W + R || _w.z > b.D + R || _w.y > b.H + R) continue;
      seen.push(b);
      const L = b.torn || (b.torn = []), n = L.length;
      // a flight path smashes every metre or so: skip blasts that sit almost on top of the last one
      if (n && Math.hypot(L[n - 5] - _w.x, L[n - 4] - _w.y, L[n - 3] - _w.z) < 0.2 * r && Math.abs(L[n - 2] - r) < 0.5) continue; // only true repeats: a redraw rebuilds bites from this list
      L.push(_w.x, _w.y, _w.z, r, ry);
      if (L.length > TORN_MAX * 5) L.splice(0, 5);
    }
    return seen;
  }
  tornRefresh(p, r, ry, list) {
    const R = Math.max(r, ry) * TORN_REACH, ir2 = 1 / (r * r), iry2 = 1 / (ry * ry);
    this.forCells(p, R, (b, i, lx, ly, lz) => {
      const det = b.detail;
      if (!det || !list.includes(b)) return;
      elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
        const dx = Math.max(x0 - lx, 0, lx - x1), dy = Math.max(y0 - ly, 0, ly - y1), dz = Math.max(z0 - lz, 0, lz - z1);
        const q = (dx * dx + dz * dz) * ir2 + dy * dy * iry2;
        if (q >= TORN_REACH * TORN_REACH) return;
        const sl = elemSlot(det, part, i, bit);
        if (!sl || !sl.p.tmat) return;
        const j = sl.j, t = sl.p.torn, q0 = t ? t.slot[j] : -1;
        if (q0 >= 0) { // keep the old blast if this piece sits closer to it
          const A = t.mesh.geometry.attributes.aTorn.array, or = t.mesh.geometry.attributes.aTornR.array[q0];
          const ox = A[q0 * 4], oy = A[q0 * 4 + 1], oz = A[q0 * 4 + 2], ory = or / A[q0 * 4 + 3];
          const ex = Math.max(x0 - ox, 0, ox - x1), ey = Math.max(y0 - oy, 0, oy - y1), ez = Math.max(z0 - oz, 0, oz - z1);
          if ((ex * ex + ez * ez) / (or * or) + (ey * ey) / (ory * ory) <= q) return;
        }
        tornSet(sl.p, j, lx, ly, lz, r / ry, r);
      });
    });
  }
  removeElem(b, i, part, bit, fxLevel, dir, lx, ly, lz, size) {
    const key = KEYS[part];
    if (!((b[key][i] >> bit) & 1)) return false;
    this.ensureDetail(b);
    b[key][i] &= ~(1 << bit);
    hideElem(b.detail, part, i, bit);
    if (part === 0) dropFurn(b.detail, i, (k) => k === bit, this.fx, b, dir);
    const t = b.cells[i];
    const mass = part <= 1 ? b.cw * b.cd * 0.08 : part === 2 ? b.ch * 0.9 : part === 3 ? (t === T.CORE ? b.cw * b.cd * b.ch * 0.25 : b.cw * b.ch * 0.15) : part === 5 ? b.cw * 0.6 : 0.4;
    this.tonnes += mass;
    b.toWorld(lx, ly, lz, _v);
    if (fxLevel < 0) {
      b.laserT = this.time; // (cut by the laser: a section that falls soon after counts as the laser's)
      // laser cut: the element is sliced out, no blast; just molten sparks where the beam bites
      this.fx.sparks(_v, 3, 1, 0.55, 0.2, 6, 0.35);
      if (part === 4) this.lastGlass = true;
    } else if (part === 4) { this.lastGlass = true; this.fx.glass(_v, dir, fxLevel); }
    else this.fx.chunk(_v, dir, size, fxLevel, part === 3 && t === T.HERIT);
    if (cellEmpty(b, i)) { b.cells[i] = 0; b.alive--; this.cells++; }
    if (part === 2 || part === 3 || part === 0) this.markDirty(b);
    for (const d of decorAt(b, i)) if (d.alive && !b.roof[i] && this.onDecor) this.onDecor(d, b);
    this.checkEmpty(b);
    return true;
  }
  // a ground impact shakes the foundations of the buildings along the street: ground-floor columns and walls
  // near the impact give way at random, weighted by distance; the load-path check decides what happens next
  foundation(p, R, strength) {
    const hits = [];
    this.forCells(p, R, (b, i, lx, ly, lz) => {
      const r = (i / b.nx) | 0, y = (r / b.nz) | 0;
      if (y > 1) return;
      elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
        if (part !== 2 && part !== 3 && part !== 4) return;
        const cx = (x0 + x1) / 2 - lx, cz = (z0 + z1) / 2 - lz, d = Math.hypot(cx, cz);
        if (d > R) return;
        const pr = strength * (1 - d / R) * (y === 0 ? 1 : 0.5) * (part === 4 ? 1.4 : 1);
        if (Math.random() < pr) hits.push(b, i, part, bit, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0));
      });
    });
    for (let k = 0; k < hits.length; k += 8) this.removeElem(hits[k], hits[k + 1], hits[k + 2], hits[k + 3], 1, null, hits[k + 4], hits[k + 5], hits[k + 6], hits[k + 7]);
    return hits.length / 8;
  }
  // knock out windows only (no structure)
  shatter(p, r, dir, chance = 0.7) {
    const hits = [];
    this.forCells(p, r, (b, i, lx, ly, lz) => {
      if (!b.fac[i] || !b.detail) return; // never open up a building you haven't touched
      elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
        if (part !== 4 || Math.random() > chance) return;
        const cx = (x0 + x1) / 2 - lx, cy = (y0 + y1) / 2 - ly, cz = (z0 + z1) / 2 - lz;
        if (cx * cx + cy * cy + cz * cz < r * r) hits.push(b, i, bit, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      });
    });
    for (let k = 0; k < hits.length; k += 6) this.removeElem(hits[k], hits[k + 1], 4, hits[k + 2], 1, dir, hits[k + 3], hits[k + 4], hits[k + 5], 1);
    return hits.length / 6;
  }
  crushStatic(b, i, vel) {
    if (!b.cells[i]) return;
    this.ensureDetail(b);
    this.queuePlate(b, i, vel);
    hideCell(b.detail, i);
    b.slab[i] = b.roof[i] = b.cols[i] = b.wall[i] = b.fac[i] = b.beam[i] = 0;
    b.cells[i] = 0; b.alive--; this.cells++;
    this.tonnes += b.cw * b.cd * 0.9;
    this.markDirty(b);
    for (const d of decorAt(b, i)) if (d.alive && this.onDecor) this.onDecor(d, b);
    this.checkEmpty(b);
  }
  // group crushed cells per object and level; flushed each frame into falling floor plates
  queuePlate(o, i, vel) {
    const x = i % o.nx, r = (i / o.nx) | 0, z = r % o.nz, y = (r / o.nz) | 0;
    const gx = x + o.ox, gy = y + o.oy, gz = z + o.oz;
    const key = (o === o.b ? 'b' + o.id : 'k' + o.uid) + ':' + gy;
    let g = this.plateQ.get(key);
    if (!g) { g = { o, gy, x0: gx, x1: gx, z0: gz, z1: gz, n: 0, sty: o.sty[i], vx: vel ? vel.x : 0, vy: vel ? vel.y : 0, vz: vel ? vel.z : 0, slab: 0 }; this.plateQ.set(key, g); }
    g.x0 = Math.min(g.x0, gx); g.x1 = Math.max(g.x1, gx); g.z0 = Math.min(g.z0, gz); g.z1 = Math.max(g.z1, gz); g.n++;
    g.slab += pc(o.slab[i]);
  }
  flushPlates() {
    if (!this.plateQ.size) return;
    for (const g of this.plateQ.values()) {
      if (g.slab < 3) continue;
      const o = g.o, b = o.b;
      const W = (g.x1 - g.x0 + 1) * b.cw, D = (g.z1 - g.z0 + 1) * b.cd;
      const nxp = Math.max(1, Math.round(W / 7)), nzp = Math.max(1, Math.round(D / 7));
      const th = Math.max(0.45, b.ch * 0.22);
      const cen = new THREE.Vector3();
      if (o === b) b.toWorld(b.W / 2, g.gy * b.ch, b.D / 2, cen); else cen.copy(o.pos);
      const q = o.worldQuat(new THREE.Quaternion());
      const fill = Math.min(1, g.n / ((g.x1 - g.x0 + 1) * (g.z1 - g.z0 + 1)));
      for (let a = 0; a < nxp; a++) for (let c = 0; c < nzp; c++) {
        if (Math.random() > fill * 0.35) continue; // most of a crushed floor goes to dust; a few slabs fly
        const pw = W / nxp, pd = D / nzp;
        const lx0 = g.x0 * b.cw + a * pw, lz0 = g.z0 * b.cd + c * pd, ly0 = g.gy * b.ch;
        const pos = o.localToWorld(_v.set(lx0 + pw / 2, ly0 + th / 2, lz0 + pd / 2), new THREE.Vector3());
        const out = new THREE.Vector3(pos.x - cen.x, 0, pos.z - cen.z);
        if (out.lengthSq() < 0.01) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        out.normalize();
        const vel = new THREE.Vector3(g.vx * 0.7, Math.min(0, g.vy * 0.5), g.vz * 0.7).addScaledVector(out, 2 + Math.random() * 4);
        const ang = new THREE.Vector3().crossVectors(UP, out).multiplyScalar(0.5 + Math.random() * 1.1).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4));
        const st = b.styles[g.sty] || b.styles[0];
        if (!this.frags || !this.frags.spawn(pos, q, pw * 0.96, th, pd * 0.96, vel, ang, b.ch, st, lx0, ly0, lz0, b.H, 0, b)) this.fx.chunk(pos, vel, 2, 0, false);
      }
    }
    this.plateQ.clear();
  }
  // sphere vs live elements: push out; returns true on contact, out = push vector
  collideSphere(p, r, out) {
    out.set(0, 0, 0);
    let any = false;
    const list = this.index.at(p.x, p.z);
    if (!list) return false;
    for (const b of list) {
      if (b.removed) continue;
      b.toLocal(p.x, p.y, p.z, _w);
      const lx = _w.x, ly = _w.y, lz = _w.z;
      if (lx < -r || lz < -r || ly < -r || lx > b.W + r || lz > b.D + r || ly > b.H + r) continue;
      let px = 0, py = 0, pz = 0;
      const ax = Math.max(0, Math.floor((lx - r) / b.cw)), bx = Math.min(b.nx - 1, Math.floor((lx + r) / b.cw));
      const ay = Math.max(0, Math.floor((ly - r) / b.ch)), by = Math.min(b.ny - 1, Math.floor((ly + r) / b.ch));
      const az = Math.max(0, Math.floor((lz - r) / b.cd)), bz = Math.min(b.nz - 1, Math.floor((lz + r) / b.cd));
      for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
        const i = this.idx(b, x, y, z);
        if (!b.cells[i]) continue;
        elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => {
          const qx = lx + px, qy = ly + py, qz = lz + pz;
          const cx = Math.min(Math.max(qx, x0), x1), cy = Math.min(Math.max(qy, y0), y1), cz = Math.min(Math.max(qz, z0), z1);
          const dx = qx - cx, dy = qy - cy, dz = qz - cz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r * r) return;
          any = true;
          if (d2 < 1e-8) {
            const pen = [qx - x0, x1 - qx, qy - y0, y1 - qy, qz - z0, z1 - qz];
            let k = 0; for (let j = 1; j < 6; j++) if (pen[j] < pen[k]) k = j;
            const s = pen[k] + r;
            if (k === 0) px -= s; else if (k === 1) px += s; else if (k === 2) py -= s; else if (k === 3) py += s; else if (k === 4) pz -= s; else pz += s;
          } else { const d = Math.sqrt(d2), s = (r - d) / d; px += dx * s; py += dy * s; pz += dz * s; }
        });
      }
      out.x += b.c * px + b.s * pz; out.y += py; out.z += -b.s * px + b.c * pz;
    }
    return any;
  }
  raycast(o, d, maxD, res) {
    for (let t = 1; t < maxD; t += 0.8) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y > 340 && d.y >= 0) break;
      if (y < groundHeight(x, z)) { res.kind = 'ground'; res.p.set(x, y, z); res.t = t; return true; }
      if (this.cellAt(x, y, z)) { res.kind = 'cell'; res.b = this.hitB; res.i = this.hitI; res.p.set(x, y, z); res.t = t; return true; }
    }
    res.kind = null; return false;
  }
  checkEmpty(b) {
    if (!b.levelled && b.alive + b.chunkCells < b.N0 * 0.15) { b.levelled = true; this.levelled++; this.fx.stampRect(b, 0.8); }
    if (b.alive <= 0 && !b.removed) {
      b.removed = true;
      if (b.detail) { disposeDetail(b.detail); b.detail = null; }
      for (const d of b.decor) if (d.alive && this.onDecor) this.onDecor(d, b);
    }
  }
  markDirty(b, delay = 0.15) { if (b.evalAt < 0 || this.time + delay < b.evalAt) b.evalAt = this.time + delay; this.dirty.add(b); }
  onCrush(x, y, z, blk) { this.fx.crushBurst(x, y, z, blk.pos, blk.vel); }

  spawnBlock(src, list, mode, pivot, axis) {
    const blk = new Block(this, src, list, mode, pivot, axis);
    blk.uid = ++this.uid;
    this.blocks.push(blk);
    return blk;
  }
  // A tall falling section becomes a chain of ~7-floor rigid segments held by four springy corner
  // ties each. Ties stretch and snap one by one, so the tower bends, kneels and breaks as it goes over.
  spawnChain(src, list, axis, w0, pivot) {
    const L = src.nx * src.nz, byY = new Map();
    for (const i of list) { const y = (i / L) | 0; if (!byY.has(y)) byY.set(y, []); byY.get(y).push(i); }
    const ys = [...byY.keys()].sort((a, b) => a - b), nyT = ys.length;
    const nseg = nyT < 9 ? 1 : Math.min(8, Math.round(nyT / (5 + Math.random() * 2)));
    const per = Math.ceil(nyT / nseg), segs = [];
    const groan = src === src.b ? 0.8 + Math.min(1.8, list.length / 900) : 0;
    const v0 = src.vel ? src.vel.clone() : new THREE.Vector3(), a0 = src.angVel ? src.angVel.clone() : new THREE.Vector3(), p0 = src.pos ? src.pos.clone() : null;
    for (let k = 0; k < nseg; k++) {
      const sub = [];
      for (let j = k * per; j < Math.min(nyT, (k + 1) * per); j++) sub.push(...byY.get(ys[j]));
      if (sub.length < 6) { for (const i of sub) if (src === src.b) this.crushStatic(src, i, null); continue; }
      const blk = this.spawnBlock(src, sub, 'body');
      blk.groan = groan;
      if (src !== src.b && src.mode === 'drop') blk.fromDrop = true;
      if (p0) {
        // inherit the parent's motion, but only as much spin as something this big can have
        blk.angVel.copy(a0); if (a0.length() > src.wcap) blk.angVel.setLength(src.wcap);
        blk.vel.copy(v0).add(_w.crossVectors(blk.angVel, _v.copy(blk.pos).sub(p0)));
        blk.y0 = Math.max(blk.pos.y, src.y0 !== undefined ? src.y0 - (src.pos.y - blk.pos.y) : blk.pos.y);
        const vm = Math.sqrt(2 * 9.8 * Math.max(0, blk.y0 - blk.pos.y) + 16);
        if (blk.vel.length() > vm) blk.vel.setLength(vm);
      }
      if (axis && pivot) { blk.angVel.copy(axis).multiplyScalar(w0); blk.vel.crossVectors(blk.angVel, _v.copy(blk.pos).sub(pivot)); }
      segs.push(blk);
    }
    for (let k = 1; k < segs.length; k++) {
      const A = segs[k - 1], B = segs[k];
      // tie plane: the interface between the two segments, in the building's local frame
      const yI = B.oy * B.ch;
      const x0 = Math.max(A.ox, B.ox) * A.cw, x1 = Math.min(A.ox + A.nx, B.ox + B.nx) * A.cw;
      const z0 = Math.max(A.oz, B.oz) * A.cd, z1 = Math.min(A.oz + A.nz, B.oz + B.nz) * A.cd;
      if (x1 <= x0 || z1 <= z0) continue;
      const ins = 0.8, an = [];
      for (const ax of [x0 + ins, x1 - ins]) for (const az of [z0 + ins, z1 - ins]) an.push({ L: new THREE.Vector3(ax, yI, az), brk: 0.45 + Math.random() * 0.7, ok: true });
      this.joints.push({ A, B, an, m: A.count * B.count / (A.count + B.count), slack: 0 });
    }
    return segs;
  }
  // A landmark built of several buildings (the Burj: core + three wings) topples as one: every part breaks at
  // the failed height and goes over as a chain of segments turning about the same pivot, and the parts are tied
  // to each other where they meet (core to each wing, two heights x two points per overlapping pair). The ties
  // are a bit stronger than a chain's own; past their stretch they snap and the pieces part company.
  // is part P badly cut within a few floors of height h? (support under 60% of what it was)
  weakAt(P, h) {
    const ys = Math.round(h / P.ch), L = P.nx * P.nz;
    for (let y = Math.max(0, ys - 3); y <= Math.min(P.ny - 2, ys + 3); y++) {
      if (!P.S0[y]) continue;
      let S = 0; for (let i = y * L; i < (y + 1) * L; i++) if (P.cells[i]) S += supportOf(P, i);
      if (S < 0.6 * P.S0[y]) return true;
    }
    return false;
  }
  // a kaiju shoving at p along dir: force builds up on that building; past what it can take (its mass) it goes
  // over whole, levering on its far base edge like a felled tree (the same hinge the Burj uses), and lands on
  // whatever stands beyond it. Low sheds just cave in. Returns the building's state: 'over', 'cave', or its share
  // of the way there (0-1); null if nothing is there.
  push(p, dir, force) {
    if (!this.cellAt(p.x, p.y, p.z)) return null;
    const b = this.hitB;
    if (b.ny < 4 || b.decorKind === 'burjspire') { this.heroActing = true; this.smash(p, 9, dir, 2); this.heroActing = false; return 'cave'; }
    const need = 20 + b.alive * b.cw * b.ch * b.cd * 0.05; // (by volume: a 110 m tower takes a full charged punch, or ~6 s of leaning)
    b.pushAcc = (b.pushAcc || 0) + force;
    if (b.pushAcc < need) return b.pushAcc / need;
    // the push, in the building's own frame: it tips over the edge it is pushed toward
    const lx = b.c * dir.x - b.s * dir.z, lz = b.s * dir.x + b.c * dir.z;
    let ox = 0, oz = 0, pivX, pivZ;
    if (Math.abs(lx) >= Math.abs(lz)) { ox = Math.sign(lx); pivX = ox > 0 ? b.W : 0; pivZ = b.D / 2; } else { oz = Math.sign(lz); pivZ = oz > 0 ? b.D : 0; pivX = b.W / 2; }
    const out = new THREE.Vector3(b.c * ox + b.s * oz, 0, -b.s * ox + b.c * oz), axis = new THREE.Vector3().crossVectors(UP, out).normalize();
    const n0 = this.hinges ? this.hinges.length : 0;
    this.toppleGroup({ group: [b], ch: b.ch }, 0, axis, b.toWorld(pivX, b.ch, pivZ, new THREE.Vector3()));
    const Hh = this.hinges && this.hinges.length > n0 ? this.hinges[this.hinges.length - 1] : null;
    if (Hh) { Hh.w = 0.1 + Math.min(0.25, (b.pushAcc - need) / need * 0.2); for (const { g } of Hh.segs) g.groan = Math.min(g.groan, 0.35); } // (shoved, not failing: a short creak, then it goes)
    b.pushAcc = 0; return Hh ? 'over' : 'cave';
  }
  toppleGroup(b0, s, axis, pivot) {
    this.onTopple?.(b0.group[0], pivot); // (a building going over whole)
    const h = (s + 1) * b0.ch, all = [];
    // the side it falls toward gives first: the top two stub floors on that half crush out, so the whole top
    // drops onto that side and levers over instead of pancaking straight down
    const out = new THREE.Vector3(-axis.z, 0, axis.x), cen = new THREE.Vector3(), _c = new THREE.Vector3();
    for (const P of b0.group) if (P.decorKind === 'burjspire') P.toWorld(P.W / 2, 0, P.D / 2, cen);
    for (const P of b0.group) {
      const fs = Math.round(h / P.ch), L = P.nx * P.nz, list = [];
      for (let y = Math.max(0, fs - 2); y < fs; y++) for (let i = y * L; i < (y + 1) * L; i++) if (P.cells[i]) {
        const x = i % P.nx, z = ((i / P.nx) | 0) % P.nz;
        P.toWorld((x + 0.5) * P.cw, 0, (z + 0.5) * P.cd, _c);
        if ((_c.x - cen.x) * out.x + (_c.z - cen.z) * out.z > -2) this.crushStatic(P, i, null);
      }
      for (let i = fs * L; i < P.cells.length; i++) if (P.cells[i]) list.push(i);
      if (list.length < 20) continue;
      const segs = this.spawnChain(P, list, axis, 0.16, pivot);
      if (P.pancake) for (const g of segs) g.wcap /= 1 - 0.6 * P.pancake; // (a whole topple may turn at full speed)
      if (segs.length && this.onChunk) this.onChunk(segs[0]);
      this.rebuildDetail(P); this.markDirty(P, 0.4);
      for (const d of P.decor) if (d.alive && !P.cells[d.cell] && this.onDecor) this.onDecor(d, P);
      this.checkEmpty(P);
      all.push({ P, segs });
    }
    // one shared creak before they go, so no part leaves early
    let gr = 0; for (const { segs } of all) for (const g of segs) gr = Math.max(gr, g.groan);
    for (const { segs } of all) for (const g of segs) g.groan = gr;
    // the first phase is a hinge: everything turns rigidly about the pivot, gathering speed like a felled tree
    const H = { pivot: pivot.clone(), axis: axis.clone().normalize(), th: 0.06, w: 0.03, segs: [] };
    let my = 0, mn = 0;
    for (const { segs } of all) for (const g of segs) {
      g.hinged = true; H.segs.push({ g, r0: g.pos.clone().sub(pivot), q0: g.quat.clone() });
      my += (g.pos.y - pivot.y) * g.count; mn += g.count;
    }
    H.L = Math.max(30, my / Math.max(1, mn)); // height of the centre of mass above the pivot
    (this.hinges || (this.hinges = [])).push(H);
    const core = all.find(e => e.P.decorKind === 'burjspire');
    if (!core) return;
    const _p = new THREE.Vector3();
    for (const { P, segs } of all) if (P !== core.P) for (const W of segs) for (const C of core.segs) {
      const y0 = Math.max(W.oy, C.oy), y1 = Math.min(W.oy + W.ny, C.oy + C.ny);
      if (y1 - y0 < 1) continue;
      const an = [];
      for (const fy of [y0 + 0.5, y1 - 0.5]) for (const lz of [1, P.D - 1]) {
        const LA = new THREE.Vector3(0.4, fy * P.ch, lz), wp = P.toWorld(LA.x, LA.y, LA.z, _p);
        const dx = wp.x - core.P.x0, dz = wp.z - core.P.z0, c = core.P.c, sn = core.P.s;
        an.push({ LA, LB: new THREE.Vector3(c * dx - sn * dz, LA.y, sn * dx + c * dz), brk: 0.8 + Math.random() * 0.9, ok: true });
      }
      this.joints.push({ A: W, B: C, an, m: W.count * C.count / (W.count + C.count), slack: 0, cross: true });
    }
  }
  // hinged topples: an inverted pendulum about the pivot (angular acceleration 1.5 g sin(theta) / L), every
  // segment placed rigidly; past ~26 degrees the pieces are let go with matching velocities and the ties take over
  stepHinges(dt) {
    if (!this.hinges || !this.hinges.length) return;
    const q = new THREE.Quaternion(), v = new THREE.Vector3();
    this.hinges = this.hinges.filter((H) => {
      const live = H.segs.filter(s => !s.g.dead);
      if (!live.length) return false;
      if (live.some(s => s.g.groan > 0)) return true;
      H.w += 1.5 * 9.8 * Math.sin(H.th) / H.L * dt; H.th += H.w * dt;
      q.setFromAxisAngle(H.axis, H.th);
      const done = H.th > 0.45;
      for (const { g, r0, q0 } of live) {
        g.pos.copy(r0).applyQuaternion(q).add(H.pivot); g.quat.copy(q).multiply(q0);
        g.angVel.copy(H.axis).multiplyScalar(H.w); g.vel.crossVectors(g.angVel, v.copy(g.pos).sub(H.pivot));
        g.y0 = Math.max(g.y0 || 0, g.pos.y);
        if (done) { g.hinged = false; g.inertia(); g.wcap = Math.max(g.wcap, H.w * 1.5); }
      }
      return !done;
    });
  }
  // springs between chained segments; substepped with gravity so stiff ties stay stable at low fps
  stepBodies(dt) {
    const bodies = this.blocks.filter((b) => b.mode === 'body' && !b.dead && b.groan <= 0 && b.hold <= 0 && !b.hinged);
    if (!bodies.length) return;
    this.joints = this.joints.filter((j) => !j.A.dead && !j.B.dead && j.an.some((a) => a.ok));
    for (const b of this.blocks) if (b.ties) b.ties.clear();
    for (const j of this.joints) if (j.cross) { (j.A.ties || (j.A.ties = new Set())).add(j.B); (j.B.ties || (j.B.ties = new Set())).add(j.A); }
    const G = 9.8, n = Math.max(2, Math.ceil(dt / 0.007)), h = dt / n;
    const W = 2 * Math.PI * 2.2;
    for (let s = 0; s < n; s++) {
      for (const j of this.joints) {
        const { A, B } = j;
        if (A.groan > 0 || B.groan > 0) continue;
        // tied segments turn together: soak up relative spin so the chain can't crack like a whip
        if (j.an.some((a) => a.ok)) {
          const k = Math.min(1, h * 6), mA = Math.max(1, A.count), mB = Math.max(1, B.count);
          _t2.subVectors(B.angVel, A.angVel).multiplyScalar(k);
          A.angVel.addScaledVector(_t2, mB / (mA + mB)); B.angVel.addScaledVector(_t2, -mA / (mA + mB));
        }
        const m = Math.max(1, Math.min(j.m, A.count, B.count)), K = m * W * W / 4, Cd = m * W * 2 / 4;
        for (const a of j.an) {
          if (!a.ok) continue;
          A.localToWorld(a.LA || a.L, _a1); B.localToWorld(a.LB || a.L, _a2);
          _t1.subVectors(_a2, _a1);
          const d = _t1.length(), ex = d - j.slack;
          if (ex <= 0) continue; // floors between them have pancaked: free play until they close up again
          _t1.multiplyScalar(ex / d);
          if (ex > ((A.lying || B.lying) ? a.brk * 0.4 : a.brk)) { a.ok = false; this.rumble += 8; if (this.onCrack) this.onCrack(_a1, Math.min(A.count, B.count)); continue; }
          const rA = _t3.subVectors(_a1, A.pos), rB = _t4.subVectors(_a2, B.pos);
          _t5.crossVectors(B.angVel, rB).add(B.vel).sub(_t6.crossVectors(A.angVel, rA).add(A.vel));
          _t5.multiplyScalar(Cd).addScaledVector(_t1, K).multiplyScalar(h);
          A.impulse(rA, _t5); B.impulse(rB, _t5.negate());
        }
      }
      for (const b of bodies) b.integrate(h, G);
    }
  }
  // falling cells from a standing building: big sets become rigid blocks, small sets become plates
  spawnFalling(b, list, mode, pivot, axis) {
    if (!list.length) return null;
    let blk = null;
    if (list.length >= 20) {
      blk = this.spawnBlock(b, list, mode, pivot, axis);
      if (this.onChunk) this.onChunk(blk);
    } else for (const i of list) this.crushStatic(b, i, null);
    this.rebuildDetail(b);
    this.markDirty(b, 0.4);
    for (const d of b.decor) if (d.alive && !b.cells[d.cell] && this.onDecor) this.onDecor(d, b);
    this.checkEmpty(b);
    return blk;
  }

  // Load-path evaluation. Deterministic failure for clear cases; a weighted dice roll for weakened
  // levels so damage that is "nearly" a full level still pancakes, and lopsided damage often tips.
  evaluate(b) {
    if (b.removed) return;
    const { nx, ny, nz, cells } = b, N = cells.length, L = nx * nz;
    // 1) grounded search: vertical via columns/walls, sideways via slabs (max 2 cells of cantilever)
    if (_evB.length < N) { _evB = new Uint8Array(N * 1.5 | 0); _evQ = new Int32Array(N * 6 | 0); _evS = new Uint8Array(N * 1.5 | 0); }
    const best = _evB.subarray(0, N).fill(255), q = _evQ.subarray(0, N * 4);
    let h = 0, t = 0;
    for (let i = 0; i < L; i++) if (cells[i]) { best[i] = 0; q[t++] = i; }
    while (h < t) {
      const i = q[h++], bi = best[i], x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
      if (y < ny - 1 && vsup(b, i)) { const j = i + L; if (cells[j] && best[j] > 0) { best[j] = 0; q[t++] = j; } }
      if (bi < 2 && b.slab[i]) {
        const nb = (j) => { if (cells[j] && b.slab[j] && best[j] > bi + 1) { best[j] = bi + 1; q[t++] = j; } };
        if (x > 0) nb(i - 1); if (x < nx - 1) nb(i + 1); if (z > 0) nb(i - nx); if (z < nz - 1) nb(i + nx);
      }
      if (t > q.length - 8) break;
    }
    const lost = [];
    for (let i = 0; i < N; i++) if (cells[i] && best[i] === 255) lost.push(i);
    if (lost.length) {
      this.applyCuts(b);
      const seen = _evS.subarray(0, N).fill(0);
      for (const s of lost) {
        if (seen[s]) continue;
        const grp = [s]; seen[s] = 1;
        for (let k = 0; k < grp.length; k++) {
          const i = grp[k], x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
          const nb = (j) => { if (!seen[j] && cells[j] && best[j] === 255) { seen[j] = 1; grp.push(j); } };
          if (x > 0) nb(i - 1); if (x < nx - 1) nb(i + 1); if (z > 0) nb(i - nx); if (z < nz - 1) nb(i + nx); if (y > 0) nb(i - L); if (y < ny - 1) nb(i + L);
        }
        this.spawnFalling(b, grp, 'drop');
      }
      return;
    }
    // 2) per level: remaining support vs load above; centre of load vs centre and footprint of support
    const S = new Float32Array(ny), Ld = new Float32Array(ny), LX = new Float32Array(ny), LZ = new Float32Array(ny), SX = new Float32Array(ny), SZ = new Float32Array(ny);
    const bx0 = new Float32Array(ny).fill(1e9), bx1 = new Float32Array(ny).fill(-1e9), bz0 = new Float32Array(ny).fill(1e9), bz1 = new Float32Array(ny).fill(-1e9);
    for (let i = 0; i < N; i++) {
      if (!cells[i]) continue;
      const x = i % nx, r = (i / nx) | 0, z = r % nz, y = (r / nz) | 0;
      const s = supportOf(b, i), l = loadOf(b, i), px = (x + 0.5) * b.cw, pz = (z + 0.5) * b.cd;
      S[y] += s; Ld[y] += l; LX[y] += l * px; LZ[y] += l * pz; SX[y] += s * px; SZ[y] += s * pz;
      if (s > 0) { bx0[y] = Math.min(bx0[y], x * b.cw); bx1[y] = Math.max(bx1[y], (x + 1) * b.cw); bz0[y] = Math.min(bz0[y], z * b.cd); bz1[y] = Math.max(bz1[y], (z + 1) * b.cd); }
    }
    let M = 0, MX = 0, MZ = 0, fail = -1, type = null, fcx = 0, fcz = 0, weak = false, lean = null;
    // a shove from falling debris: momentum turned into a sideways lean of everything below the hit
    let shX = 0, shZ = 0, shL = 0, shY = -1;
    if (b.shoveX || b.shoveZ) {
      shX = b.c * b.shoveX - b.s * b.shoveZ; shZ = b.s * b.shoveX + b.c * b.shoveZ; shL = Math.hypot(shX, shZ); shY = b.shoveY;
      b.shoveX *= 0.6; b.shoveZ *= 0.6; if (Math.abs(b.shoveX) + Math.abs(b.shoveZ) < 1) b.shoveX = b.shoveZ = b.shoveY = 0; // pressure builds while debris keeps leaning on it
    }
    b._shoveMark = false;
    for (let s = ny - 2; s >= 0; s--) {
      M += Ld[s + 1]; MX += LX[s + 1]; MZ += LZ[s + 1];
      if (M <= 0 || !b.S0[s]) continue;
      const cap = S[s] / b.S0[s], loadf = M / Math.max(1, b.M0[s]), need = (b.tough || 1) * cap / Math.max(0.05, loadf); // landmarks are tougher: more must go before they fail
      let cx = MX / M, cz = MZ / M, shoved = false;
      if (shL > 0 && s <= shY) {
        const d = Math.min(12 * shL / (M * (b.tough || 1)), 0.6 * Math.min(b.W, b.D)) * (1 - 0.7 * b.pancake);
        cx += (shX / shL) * d; cz += (shZ / shL) * d; shoved = d > 0.5;
      }
      const outside = S[s] > 0 && (cx < bx0[s] || cx > bx1[s] || cz < bz0[s] || cz > bz1[s]);
      // eccentricity: how far the load sits from the centre of what still holds it, relative to the footprint
      let ecc = 0, ex = 0, ez = 0;
      if (S[s] > 0) { ex = cx - SX[s] / S[s]; ez = cz - SZ[s] / S[s]; ecc = Math.max(Math.abs(ex) / Math.max(4, bx1[s] - bx0[s]), Math.abs(ez) / Math.max(4, bz1[s] - bz0[s])); }
      let f = null;
      if (S[s] <= 0 || need < 0.35) f = S[s] > 0 && ecc > 0.43 ? 'tip' : 'crush';
      else if (outside && cap < 0.92 && M > 15) f = 'tip';
      else if (shoved && ecc > 0.28 && Math.random() < 0.5 + ecc) f = 'tip'; // pushed hard enough to go over
      else if (need < 0.85 && M > 8) {
        weak = true;
        // dice: the closer to failure, the likelier; repeated creaks raise the odds
        const p = Math.pow((0.85 - need) / 0.5, 1.3) * (0.5 + 0.2 * b.creaks);
        if (Math.random() < p) f = ecc > 0.193 && Math.random() < 0.42 + ecc * 1.26 ? 'tip' : 'crush';
      }
      if (f === 'tip') {
        // the weight of a tall stack crushes straight down through a weakened level more often than it levers it over
        // (even an overhanging load mostly pancakes, leaning, once there is enough of it)
        const above = ny - s - 1;
        if (above > 5 && Math.random() < Math.min(0.81, (above - 5) / 12.7) * (outside ? 0.5 : 1)) f = 'crush';
      }
      // pancake-prone buildings (the Burj): most would-be topples crush straight down instead
      if (f === 'tip' && b.pancake && Math.random() < b.pancake) f = 'crush';
      if (f) { fail = s; type = f; fcx = cx; fcz = cz; lean = ecc > 0.12 ? [ex, ez, ecc] : null; }
    }
    if (fail < 0) {
      if (weak && b.creaks < 8) { b.creaks++; this.markDirty(b, 0.8 + Math.random() * 1.2); this.rumble += 6; if (this.onCreak) this.onCreak(b); }
      return;
    }
    b.creaks = 0;
    // the Burj: when every part is giving way at about the same height, the tower goes over as one
    if (b.group && fail >= 0 && type === 'crush' && this.time - (b.group.whole || -99) > 15) {
      const h = (fail + 1) * b.ch; let n = 0;
      for (const P of b.group) if (P !== b && this.weakAt(P, h)) n++;
      b.group.whole = this.time; b.group.pan = this.time; // (a lone section pancaking: the rest don't topple as one meanwhile)
      // (the first part to go decides for all four, so the tower either goes over whole or pancakes whole)
      if (fail < ny - 12 && n >= b.group.length - 1 && Math.random() < 0.7) { b.group.pan = -99; type = 'tip'; if (Math.random() < 0.5) fcx = Math.random() < 0.5 ? -1e3 : 1e3; else fcz = Math.random() < 0.5 ? -1e3 : 1e3; }
    }
    this.applyCuts(b);
    const list = [];
    for (let i = (fail + 1) * L; i < N; i++) if (cells[i]) list.push(i);
    if (b.pancake && list.length > 40) {
      // a ragged break (the Burj): each column of cells parts 0-3 floors above the failed level, so the section
      // leaves with a jagged underside and a jagged stub; the stubs it leaves have nothing under them and are
      // crushed by the falling weight. (Never drops below the failed level, so nothing new is undermined.)
      // (0-6 floors, in chunks: neighbouring columns tend to part at the same height, so it tears in steps)
      const up = new Uint8Array(L), z0 = Math.random() * 9;
      for (let c = 0; c < L; c++) { const x = c % nx, z = (c / nx) | 0, v = Math.sin(x * 1.3 + z0) + Math.sin(z * 1.7 - x * 0.6 + z0 * 2.1) + (Math.random() - 0.5) * 1.2; up[c] = Math.max(0, Math.min(6, Math.round(3 + v * 1.8))); }
      const rag = list.filter(i => ((i / L) | 0) - fail - 1 >= up[i % L]);
      if (rag.length > list.length * 0.5) { list.length = 0; list.push(...rag); }
    }
    if (!list.length) return;
    if (type === 'crush') {
      for (let i = fail * L; i < (fail + 1) * L; i++) if (cells[i]) { b.cols[i] = 0; if (b.cells[i] === T.CORE || b.cells[i] === T.HERIT) b.wall[i] = 0; }
      const blk = this.spawnFalling(b, list, 'drop'); // (spawnFalling rebuilds the stub once)
      // lopsided pancake: lean toward the weak side as it drops
      if (blk && lean) {
        const lx = lean[0], lz = lean[1], wx = b.c * lx + b.s * lz, wz = -b.s * lx + b.c * lz, l = Math.hypot(wx, wz) || 1;
        const k = Math.min(0.2, 0.05 + lean[2] * 0.4) * (1 - 0.6 * b.pancake);
        blk.angVel.set(wz / l, 0, -wx / l).multiplyScalar(k);
      }
    } else {
      const s = fail;
      let pivX, pivZ, ox = 0, oz = 0;
      // tip toward the side the load hangs over; pivot on that edge of the remaining support
      const dx = fcx - (bx0[s] + bx1[s]) / 2, dz = fcz - (bz0[s] + bz1[s]) / 2;
      const rx = Math.abs(dx) / Math.max(1, bx1[s] - bx0[s]), rz = Math.abs(dz) / Math.max(1, bz1[s] - bz0[s]);
      if (rx >= rz) { ox = dx >= 0 ? 1 : -1; pivX = ox > 0 ? bx1[s] : bx0[s]; pivZ = (bz0[s] + bz1[s]) / 2; }
      else { oz = dz >= 0 ? 1 : -1; pivZ = oz > 0 ? bz1[s] : bz0[s]; pivX = (bx0[s] + bx1[s]) / 2; }
      // the weak side's columns give: pull the pivot partway in so the tower kneels before it tips
      if (bx1[s] < bx0[s]) { pivX = b.W / 2; pivZ = b.D / 2; }
      const out = new THREE.Vector3(b.c * ox + b.s * oz, 0, -b.s * ox + b.c * oz);
      const axis = new THREE.Vector3().crossVectors(UP, out).normalize();
      // the weak side lets go first: strip the failing level's columns on the side the load hangs over
      for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        const i = s * L + z * nx + x;
        if (cells[i] && ((x + 0.5) * b.cw - pivX) * ox + ((z + 0.5) * b.cd - pivZ) * oz > -b.cw * 0.5) { b.cols[i] = 0; if (b.cells[i] !== T.CORE) b.wall[i] &= ~3; }
      }
      // every collapse starts as a pancake: the section drops onto the floor below, leaning toward
      // the side that gave. If the lean grows while it crushes down (past ~30°) it becomes a tumbling chain.
      if (b.group && !(this.time - (b.group.pan || -99) < 15)) { this.toppleGroup(b, s, axis, b.toWorld(pivX, (s + 1) * b.ch, pivZ, new THREE.Vector3())); return; }
      const blk = this.spawnFalling(b, list, 'drop');
      if (blk) { blk.angVel.copy(axis).multiplyScalar(0.14 * (1 - 0.6 * b.pancake)); blk.tipping = true; } // starts gently; crushing on the weak side grows the lean
    }
  }

  update(dt) {
    this.time += dt;
    let k = 0;
    for (const b of this.dirty) {
      if (this.time < b.evalAt) continue;
      this.dirty.delete(b); b.evalAt = -1;
      this.evaluate(b);
      if (++k >= 3) break;
    }
    this.rumble *= Math.exp(-dt * 3); this.flow *= Math.exp(-dt * 3);
    this.stepHinges(dt);
    this.stepBodies(dt);
    for (let j = 0; j < this.blocks.length; j++) this.blocks[j].update(dt, this);
    // thunderclaps: a big piece whose velocity changes sharply in one step (hitting the ground, another building
    // or another piece). Impulse = speed change x cells; pancake crushing is left to the floor beats.
    if (this.onClap) for (const c of this.blocks) {
      if (c.dead || c.hinged) { c.lv = null; continue; }
      if (c.lv) {
        const dv = Math.hypot(c.vel.x - c.lv.x, c.vel.y - c.lv.y, c.vel.z - c.lv.z), J = dv * c.count;
        if (dv > (c.mode === 'drop' ? 7 : 3) && J > 400 && this.time - (c.clapT || -9) > 0.6 && this.time - (this.clapT || -9) > 0.12) {
          c.clapT = this.clapT = this.time; this.onClap(c.pos, J);
        }
      } else c.lv = new THREE.Vector3();
      c.lv.lerp(c.vel, Math.min(1, dt / 0.15)); // (a reference that lags ~0.15 s: a hit spread over a few steps still counts)
    }
    if (this.blocks.some((c) => c.dead)) this.blocks = this.blocks.filter((c) => !c.dead);
    this.flushPlates();
    this.stepCrumble(dt);
  }
  // a Boulder wreck left alone (60 s; 15 s if little is left) crumbles: one storey a frame, top down, in dust.
  // Once its last piece is gone its detail is freed, and with it the cost of drawing every hidden piece.
  stepCrumble(dt) {
    if ((this.crumbleT = (this.crumbleT || 0) - dt) <= 0) {
      this.crumbleT = 1;
      for (const b of this.detailed) if (b.boulder && !b.removed && b.crumbleY === undefined && this.time - b.hitT > (b.levelled ? 15 : 60)) b.crumbleY = b.ny - 1;
    }
    let k = 0;
    for (const b of this.detailed) {
      if (b.crumbleY === undefined || b.removed) continue;
      if (++k > 2) break;
      const y = b.crumbleY--, list = [];
      for (let z = 0; z < b.nz; z++) for (let x = 0; x < b.nx; x++) {
        const i = (y * b.nz + z) * b.nx + x; if (!b.cells[i]) continue;
        elems(b, i, (part, bit, x0, x1, y0, y1, z0, z1) => list.push(i, part, bit, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, y1 - y0, z1 - z0)));
      }
      for (let j = 0; j < list.length; j += 7) this.removeElem(b, list[j], list[j + 1], list[j + 2], 1, _CR0, list[j + 3], list[j + 4], list[j + 5], list[j + 6]);
      if (list.length) { b.toWorld(b.W / 2, (y + 0.5) * b.ch, b.D / 2, _v); this.fx.burstDust(_v, Math.max(b.W, b.D) * 0.6, 6, Math.max(b.W, b.D) * 0.25); }
      if (b.crumbleY < 0 && !b.removed) { b.toWorld(b.W / 2, 0, b.D / 2, _v); this.fx.endCloud(_v.x, _v.y, _v.z, Math.max(b.W, b.D) * 0.7); this.fx.stampRect(b, 0.8); }
    }
  }
  lod(cam) {
    // (lodNear, lodFurn, shadowFar: tighter while TeMuffy is a Boulder, the mode that leaves the most wrecks)
    const N = this.lodNear || 380, Fu = this.lodFurn || 130, S = this.shadowFar || Infinity;
    for (const b of this.detailed) {
      if (!b.detail) continue;
      const d = Math.hypot(cam.x - (b.aabb[0] + b.aabb[1]) / 2, cam.z - (b.aabb[2] + b.aabb[3]) / 2);
      const near = d < N, ps = b.detail.parts;
      if (ps[1].mesh) ps[1].mesh.visible = near;
      if (ps[2].mesh) { ps[2].mesh.visible = near; if (ps[2].torn) ps[2].torn.mesh.visible = near; }
      if (ps[4] && ps[4].mesh) ps[4].mesh.visible = d < Fu;
      for (let j = 0; j < 3; j++) if (ps[j].mesh) { ps[j].mesh.castShadow = d < S; if (ps[j].torn) ps[j].torn.mesh.castShadow = d < S; }
    }
  }
}

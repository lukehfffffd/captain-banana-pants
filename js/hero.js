// hero.js: Captain Banana Pants. A real banana in blue budgie smugglers, one peel strip down as his cape.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3();

function bananaGeo() {
  const seg = 30, rad = 10, pos = [], col = [], idx = [];
  const prof = (t) => 0.215 * Math.pow(Math.max(0, Math.sin(Math.PI * (0.035 + 0.93 * t))), 0.55);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, y = -0.45 + t * 1.42, zc = 0.1 * Math.sin(Math.PI * t) - 0.06 * t, r = prof(t);
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2, rr = r * (j % 2 ? 0.93 : 1);
      pos.push(Math.sin(a) * rr, y, zc + Math.cos(a) * rr * 0.92);
      let c = [1.0, 0.82, 0.16];
      const green = Math.max(0, 1 - t / 0.1) + Math.max(0, (t - 0.9) / 0.1);
      c = [c[0] * (1 - 0.35 * green), c[1] * (1 - 0.05 * green), c[2] + 0.05 * green];
      const back = Math.cos(a) < -0.78;
      if (back && t > 0.66) c = [1.0, 0.95, 0.78]; // flesh where the peel came off
      const h = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      if (!back && h > 0.94 && t > 0.12 && t < 0.88) c = [0.45, 0.3, 0.12];
      if (t < 0.035 || t > 0.975) c = [0.18, 0.12, 0.07];
      col.push(...c);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = a + rad + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData.prof = prof;
  return g;
}

function smugglers(prof) {
  // a band following the banana's lower profile, slightly inflated
  const pos = [], idx = [], seg = 6, rad = 16;
  for (let i = 0; i <= seg; i++) {
    const t = 0.045 + (i / seg) * 0.13;
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2;
      // briefs cut: higher at the hips, lower front/back
      const cut = 0.13 * (0.55 + 0.45 * Math.abs(Math.cos(a)));
      const tt = Math.min(t, 0.045 + cut);
      const r = prof(tt) * 1.06 + 0.006, yy = -0.45 + tt * 1.42, zz = 0.1 * Math.sin(Math.PI * tt) - 0.06 * tt;
      pos.push(Math.sin(a) * r, yy, zz + Math.cos(a) * r * 0.92);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Hero {
  constructor(scene) {
    this.scene = scene;
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.55 });
    const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x1d4fe0, roughness: 0.35, metalness: 0.05 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x24180e, roughness: 0.7 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    this.pupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3, emissive: 0xff2200, emissiveIntensity: 0 });
    const glove = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.5 });
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    const add = (geo, mat, x, y, z, parent = this.body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    const bg = bananaGeo();
    add(bg, skin, 0, 0, 0);
    add(smugglers(bg.userData.prof), blue, 0, 0, 0);
    const stem = add(new THREE.CylinderGeometry(0.035, 0.055, 0.17, 7), dark, 0, 1.04, -0.09); stem.rotation.x = -0.35;
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 7), dark, 0, 0.93 + 0.2, -0.12);
    // face
    const eyeG = new THREE.SphereGeometry(0.048, 12, 10), pupG = new THREE.SphereGeometry(0.022, 8, 8);
    for (const s of [-1, 1]) {
      add(eyeG, white, s * 0.062, 0.6, 0.18);
      add(pupG, this.pupilMat, s * 0.058, 0.6, 0.222);
    }
    const mask = add(new THREE.TorusGeometry(0.155, 0.022, 6, 20, Math.PI * 0.9), blue, 0, 0.6, 0.03);
    mask.rotation.set(Math.PI / 2, 0, Math.PI * 0.05 + Math.PI); mask.scale.set(1.08, 1.2, 0.6);
    const smile = add(new THREE.TorusGeometry(0.05, 0.008, 5, 12, Math.PI * 0.8), dark, 0, 0.5, 0.193);
    smile.rotation.z = Math.PI * 1.1;
    // limbs
    const limb = (len, r) => { const g = new THREE.CapsuleGeometry(r, len, 4, 8); g.translate(0, -len / 2 - r, 0); return g; };
    this.arms = []; this.legs = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.3, 0.06); this.body.add(sh);
      add(limb(0.24, 0.035), yellow, 0, 0, 0, sh);
      const el = new THREE.Group(); el.position.set(0, -0.31, 0); sh.add(el);
      add(limb(0.22, 0.032), yellow, 0, 0, 0, el);
      add(new THREE.SphereGeometry(0.065, 10, 8), glove, 0, -0.3, 0, el);
      this.arms.push({ sh, el, s });
      const hip = new THREE.Group(); hip.position.set(s * 0.08, -0.4, 0.02); this.body.add(hip);
      add(limb(0.26, 0.04), yellow, 0, 0, 0, hip);
      const kn = new THREE.Group(); kn.position.set(0, -0.33, 0); hip.add(kn);
      add(limb(0.24, 0.036), yellow, 0, 0, 0, kn);
      const boot = add(new THREE.CapsuleGeometry(0.05, 0.1, 4, 8), blue, 0, -0.34, 0.04, kn); boot.rotation.x = Math.PI / 2;
      this.legs.push({ hip, kn, s });
    }
    scene.add(this.root);
    // peel cape: one strip, attached below the head at the back, yellow outside, flesh inside, dark old tip at the end
    this.capeN = 11; this.capeLen = 0.14;
    this.cp = Array.from({ length: this.capeN }, () => new THREE.Vector3());
    this.cpp = Array.from({ length: this.capeN }, () => new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    this.capePos = new Float32Array(this.capeN * 2 * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.capePos, 3));
    const cc = [], idx = [];
    for (let k = 0; k < this.capeN; k++) { const tip = k >= this.capeN - 1 ? 1 : 0; for (let s = 0; s < 2; s++) cc.push(tip ? 0.2 : 1, tip ? 0.14 : 1, tip ? 0.08 : 1); }
    for (let k = 0; k < this.capeN - 1; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); g.setIndex(idx);
    this.capeGeo = g;
    const outer = new THREE.MeshStandardMaterial({ color: 0xffd23f, vertexColors: true, roughness: 0.55, side: THREE.BackSide });
    const inner = new THREE.MeshStandardMaterial({ color: 0xfff1c8, vertexColors: true, roughness: 0.6, side: THREE.FrontSide });
    this.capeMeshes = [outer, inner].map((m) => { const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.castShadow = true; scene.add(me); return me; });
    this.capeInit = false;
    // speed trail
    this.trailN = 26; this.trail = Array.from({ length: this.trailN }, () => new THREE.Vector3());
    const tg = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(this.trailN * 2 * 3); this.trailCol = new Float32Array(this.trailN * 2 * 3);
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    const ti = []; for (let k = 0; k < this.trailN - 1; k++) { const a = k * 2; ti.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } tg.setIndex(ti);
    this.trailMesh = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trailMesh.frustumCulled = false; scene.add(this.trailMesh);
    this.t = 0;
  }
  // hidden while you play a kaiju
  setVisible(v) { this.root.visible = v; for (const m of this.capeMeshes) m.visible = v; this.trailMesh.visible = v; this.capeInit = this.capeInit && v; }
  setPose(dt, s) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 10);
    const lerp = (o, key, v) => { o[key] += (v - o[key]) * k; };
    const fly = s.flyBlend;
    // body lean: 0 upright, PI/2 horizontal (head first), PI head-down
    lerp(this.body.rotation, 'x', s.lean);
    lerp(this.body.rotation, 'z', s.bank);
    const bob = (1 - fly) * Math.sin(this.t * 2.2) * 0.05;
    this.body.position.y = bob;
    const [L, R] = this.arms;
    let rA = -0.15, lA = -0.15, rZ = 0.25, lZ = -0.25, rE = -0.35, lE = -0.35;
    if (fly > 0.5) { rA = -Math.PI * 0.97; rZ = 0.05; rE = 0; lA = s.boost ? -Math.PI * 0.95 : 0.15; lZ = s.boost ? -0.05 : -0.12; lE = s.boost ? 0 : -0.2; }
    if (s.punch > 0) { rA = fly > 0.5 ? -Math.PI * 0.98 : -Math.PI / 2; rZ = 0; rE = 0; }
    if (s.charge > 0) { rA = 0.6; rE = -1.6 * s.charge; rZ = 0.4; }
    if (s.grab) { rA = lA = -Math.PI * 0.95; rZ = 0.25; lZ = -0.25; rE = lE = -0.2; }
    if (s.pound) { rA = lA = -0.4; rE = lE = -1.2; rZ = 0.6; lZ = -0.6; }
    if (s.heat) { lA = -0.2; lE = -1.9; lZ = -0.5; }
    if (s.hip) { rA = 0; rZ = 0.9; rE = 0; lA = -2.75; lZ = -0.35 + Math.sin(this.t * 9) * 0.25; lE = -0.35; } // (the story's hello: hand on hip, a wave)
    lerp(R.sh.rotation, 'x', rA); lerp(R.sh.rotation, 'z', rZ); lerp(R.el.rotation, 'x', rE); lerp(R.el.rotation, 'z', s.hip ? -1.9 : 0);
    lerp(L.sh.rotation, 'x', lA); lerp(L.sh.rotation, 'z', lZ); lerp(L.el.rotation, 'x', lE);
    const kick = (1 - fly) * Math.sin(this.t * 3) * 0.25;
    lerp(this.legs[0].hip.rotation, 'x', fly > 0.5 ? 0.05 : -0.2 + kick + (s.pound ? -1.2 : 0));
    lerp(this.legs[1].hip.rotation, 'x', fly > 0.5 ? 0.12 : -0.1 - kick + (s.pound ? -1.2 : 0));
    lerp(this.legs[0].kn.rotation, 'x', fly > 0.5 ? 0.1 : 0.35 + (s.pound ? 1.6 : 0));
    lerp(this.legs[1].kn.rotation, 'x', fly > 0.5 ? 0.45 : 0.25 + (s.pound ? 1.6 : 0));
    this.pupilMat.emissiveIntensity = s.heat ? 6 : 0;
  }
  update(dt, pos, yaw, s, cam) {
    this.root.position.copy(pos);
    this.root.rotation.y = yaw;
    this.setPose(dt, s);
    this.root.updateMatrixWorld(true);
    this.updateCape(dt, s);
    this.updateTrail(s, cam);
  }
  eyes(out) { return this.body.localToWorld(out.set(0, 0.6, 0.24)); }
  hand(out) { return this.arms[1].el.localToWorld(out.set(0, -0.3, 0)); }
  updateCape(dt, s) {
    const anchor = this.body.localToWorld(_a.set(0, 0.68, -0.2));
    const right = _r.set(1, 0, 0).transformDirection(this.body.matrixWorld);
    const P = this.cp, Q = this.cpp, n = this.capeN, L = this.capeLen;
    if (this.capeInit && P[n - 1].distanceTo(anchor) > n * L * 1.6) this.capeInit = false;
    if (!this.capeInit) { for (let k = 0; k < n; k++) { P[k].copy(anchor).y -= k * L; Q[k].copy(P[k]); } this.capeInit = true; }
    const dt2 = Math.min(dt, 1 / 30) ** 2;
    const back = _d.set(0, 0, -1).transformDirection(this.body.matrixWorld);
    for (let k = 1; k < n; k++) {
      const p = P[k], q = Q[k];
      const vx = (p.x - q.x) * 0.97, vy = (p.y - q.y) * 0.97, vz = (p.z - q.z) * 0.97;
      q.copy(p);
      const flutter = Math.sin(this.t * 22 + k * 0.9) * Math.min(1, s.speed / 60) * 0.6;
      p.x += vx + (back.x * 1.2 + right.x * flutter) * dt2 * 9;
      p.y += vy - 9.8 * dt2 + back.y * 1.2 * dt2 * 9;
      p.z += vz + (back.z * 1.2 + right.z * flutter) * dt2 * 9;
    }
    const c = this.body.localToWorld(_b.set(0, 0.15, 0));
    for (let it = 0; it < 6; it++) {
      P[0].copy(anchor);
      for (let k = 1; k < n; k++) {
        const a = P[k - 1], b = P[k];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-4;
        const f = (d - L) / d;
        if (k === 1) { b.x -= dx * f; b.y -= dy * f; b.z -= dz * f; }
        else { a.x += dx * f * 0.5; a.y += dy * f * 0.5; a.z += dz * f * 0.5; b.x -= dx * f * 0.5; b.y -= dy * f * 0.5; b.z -= dz * f * 0.5; }
        // keep off the body
        const ex = b.x - c.x, ey = b.y - c.y, ez = b.z - c.z, ed = Math.hypot(ex, ey, ez);
        if (ed < 0.3) { const m = (0.3 - ed) / (ed || 1e-4); b.x += ex * m; b.y += ey * m; b.z += ez * m; }
      }
    }
    const pa = this.capePos;
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const w = 0.12 * (1 - 0.75 * t) + 0.015;
      pa[k * 6] = P[k].x - right.x * w; pa[k * 6 + 1] = P[k].y - right.y * w; pa[k * 6 + 2] = P[k].z - right.z * w;
      pa[k * 6 + 3] = P[k].x + right.x * w; pa[k * 6 + 4] = P[k].y + right.y * w; pa[k * 6 + 5] = P[k].z + right.z * w;
    }
    this.capeGeo.attributes.position.needsUpdate = true;
    this.capeGeo.computeVertexNormals();
    this.capeGeo.computeBoundingSphere();
  }
  updateTrail(s, cam) {
    const T = this.trail;
    for (let k = T.length - 1; k > 0; k--) T[k].copy(T[k - 1]);
    T[0].copy(this.root.position);
    const vis = Math.min(1, Math.max(0, (s.speed - 35) / 60));
    const pa = this.trailPos, ca = this.trailCol;
    for (let k = 0; k < T.length; k++) {
      const a = T[k], b = T[Math.min(k + 1, T.length - 1)];
      const dir = _a.copy(b).sub(a); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      const side = _b.copy(cam).sub(a).cross(dir).normalize();
      const w = 0.32 * (1 - k / T.length);
      pa[k * 6] = a.x - side.x * w; pa[k * 6 + 1] = a.y - side.y * w; pa[k * 6 + 2] = a.z - side.z * w;
      pa[k * 6 + 3] = a.x + side.x * w; pa[k * 6 + 4] = a.y + side.y * w; pa[k * 6 + 5] = a.z + side.z * w;
      const f = vis * (1 - k / T.length) * 0.45;
      for (let j = 0; j < 2; j++) { ca[k * 6 + j * 3] = f; ca[k * 6 + j * 3 + 1] = f * 0.85; ca[k * 6 + j * 3 + 2] = f * 0.35; }
    }
    this.trailMesh.geometry.attributes.position.needsUpdate = true;
    this.trailMesh.geometry.attributes.color.needsUpdate = true;
  }
}

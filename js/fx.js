// fx.js: pooled debris, glass shards, dust and glow billboards, shock rings, ground damage map
import * as THREE from 'three';
import { groundHeight, WATER_Y, isWater } from './world.js';
import { U } from './materials.js';

const _c = new THREE.Color();

function rockGeo() {
  const g = new THREE.BoxGeometry(1, 0.42, 0.78);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, [0.6 + Math.random() * 0.6, 0.6 + Math.random() * 0.7, 0.6 + Math.random() * 0.6]);
    const s = seen.get(k);
    p.setXYZ(i, p.getX(i) * s[0], p.getY(i) * s[1], p.getZ(i) * s[2]);
  }
  g.computeVertexNormals();
  return g;
}

class Bodies {
  constructor(scene, max, geo, mat, collide) {
    this.max = max; this.next = 0; this.collide = collide;
    this.P = new Float32Array(max * 3); this.V = new Float32Array(max * 3); this.Q = new Float32Array(max * 4); this.W = new Float32Array(max * 3);
    this.S = new Float32Array(max); this.life = new Float32Array(max); this.sleep = new Float32Array(max); this.on = new Uint8Array(max);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.setColorAt(0, _c.set(0xffffff));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = collide; this.mesh.receiveShadow = collide;
    scene.add(this.mesh);
    this.active = 0;
  }
  spawn(x, y, z, vx, vy, vz, s, col, life) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    if (!this.on[i]) this.active++;
    this.on[i] = 1;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z;
    this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    const a = Math.random() * 6.28, b = Math.random() * 6.28;
    this.Q[i * 4] = Math.sin(a) * Math.cos(b); this.Q[i * 4 + 1] = Math.sin(a) * Math.sin(b); this.Q[i * 4 + 2] = 0; this.Q[i * 4 + 3] = Math.cos(a);
    this.W[i * 3] = (Math.random() - 0.5) * 12; this.W[i * 3 + 1] = (Math.random() - 0.5) * 12; this.W[i * 3 + 2] = (Math.random() - 0.5) * 12;
    this.S[i] = s; this.life[i] = life; this.sleep[i] = 0;
    this.mesh.setColorAt(i, col);
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt, city, tick) {
    const { P, V, Q, W, S, on } = this, a = this.mesh.instanceMatrix.array;
    for (let i = 0; i < this.max; i++) {
      if (!on[i]) continue;
      const i3 = i * 3, i4 = i * 4;
      let s = S[i];
      this.life[i] -= dt;
      if (this.sleep[i] > 0) {
        this.sleep[i] += dt;
        if (this.collide && (i + tick) % 40 === 0 && P[i3 + 1] > groundHeight(P[i3], P[i3 + 2]) + s * 0.6 && city.supportHeight(P[i3], P[i3 + 1] - s * 0.5, P[i3 + 2]) === -Infinity) this.sleep[i] = 0;
      } else {
        V[i3 + 1] -= 9.8 * dt;
        P[i3] += V[i3] * dt; P[i3 + 1] += V[i3 + 1] * dt; P[i3 + 2] += V[i3 + 2] * dt;
        // integrate rotation (small-angle quaternion)
        const wx = W[i3] * dt * 0.5, wy = W[i3 + 1] * dt * 0.5, wz = W[i3 + 2] * dt * 0.5;
        const qx = Q[i4], qy = Q[i4 + 1], qz = Q[i4 + 2], qw = Q[i4 + 3];
        let nx = qx + wx * qw + wy * qz - wz * qy, ny = qy + wy * qw + wz * qx - wx * qz, nz = qz + wz * qw + wx * qy - wy * qx, nw = qw - wx * qx - wy * qy - wz * qz;
        const l = 1 / Math.hypot(nx, ny, nz, nw);
        Q[i4] = nx * l; Q[i4 + 1] = ny * l; Q[i4 + 2] = nz * l; Q[i4 + 3] = nw * l;
        let floor = groundHeight(P[i3], P[i3 + 2]);
        if (isWater(P[i3], P[i3 + 2]) && P[i3 + 1] < WATER_Y) { V[i3] *= 0.9; V[i3 + 1] *= 0.8; V[i3 + 2] *= 0.9; }
        if (this.collide && ((i + tick) & 1) === 0) floor = Math.max(floor, city.supportHeight(P[i3], P[i3 + 1] - s * 0.5, P[i3 + 2]));
        if (P[i3 + 1] - s * 0.35 < floor) {
          P[i3 + 1] = floor + s * 0.35;
          if (V[i3 + 1] < 0) V[i3 + 1] = -V[i3 + 1] * 0.25;
          V[i3] *= 0.6; V[i3 + 2] *= 0.6; W[i3] *= 0.6; W[i3 + 1] *= 0.6; W[i3 + 2] *= 0.6;
          if (V[i3] * V[i3] + V[i3 + 1] * V[i3 + 1] + V[i3 + 2] * V[i3 + 2] < 1.5) this.sleep[i] = 0.001;
        }
      }
      if (this.life[i] < 1) s *= Math.max(0, this.life[i]);
      if (this.life[i] <= 0) { on[i] = 0; this.active--; a.fill(0, i * 16, i * 16 + 16); continue; }
      // compose
      const x = Q[i4], y = Q[i4 + 1], z = Q[i4 + 2], w = Q[i4 + 3];
      const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
      const o = i * 16;
      a[o] = (1 - (yy + zz)) * s; a[o + 1] = (xy + wz) * s; a[o + 2] = (xz - wy) * s; a[o + 3] = 0;
      a[o + 4] = (xy - wz) * s; a[o + 5] = (1 - (xx + zz)) * s; a[o + 6] = (yz + wx) * s; a[o + 7] = 0;
      a[o + 8] = (xz + wy) * s; a[o + 9] = (yz - wx) * s; a[o + 10] = (1 - (xx + yy)) * s; a[o + 11] = 0;
      a[o + 12] = P[i3]; a[o + 13] = P[i3 + 1]; a[o + 14] = P[i3 + 2]; a[o + 15] = 1;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  push(p, r, power) {
    const { P, V, on } = this;
    for (let i = 0; i < this.max; i++) {
      if (!on[i]) continue;
      const dx = P[i * 3] - p.x, dy = P[i * 3 + 1] - p.y, dz = P[i * 3 + 2] - p.z, d = Math.hypot(dx, dy, dz);
      if (d > r || d < 0.01) continue;
      const k = (power * (1 - d / r)) / d;
      V[i * 3] += dx * k; V[i * 3 + 1] += dy * k + power * 0.3 * (1 - d / r); V[i * 3 + 2] += dz * k;
      this.sleep[i] = 0;
    }
  }
}

// camera-facing quads; alpha-blended (dust/smoke) or additive (glow, sparks, fire)
class Billboards {
  constructor(scene, max, additive) {
    this.max = max; this.next = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(max * 3); this.data = new Float32Array(max * 4); this.col = new Float32Array(max * 3);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aData = new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iData', this.aData); g.setAttribute('iCol', this.aCol);
    g.instanceCount = max;
    this.V = new Float32Array(max * 3); this.life = new Float32Array(max); this.life0 = new Float32Array(max); this.grow = new Float32Array(max); this.a0 = new Float32Array(max); this.gr = new Float32Array(max);
    this.uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) }, uSquash: { value: 1 } }]);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, fog: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: additive ? { ADD: '' } : {},
      vertexShader: `
        attribute vec3 iPos; attribute vec4 iData; attribute vec3 iCol; uniform float uSquash;
        varying vec2 vUv; varying float vA; varying vec3 vC; varying float vS;
        #include <fog_pars_vertex>
        void main(){
          vUv = position.xy + .5; vA = iData.y; vC = iCol; vS = iData.z;
          vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.);
          float c = cos(iData.w), s = sin(iData.w);
          vec2 q = mat2(c, -s, s, c) * position.xy;
          mvPosition.xy += q * iData.x * vec2(1., uSquash); // (squash < 1: a low, spreading puff)
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uLight; varying vec2 vUv; varying float vA; varying vec3 vC; varying float vS;
        #include <fog_pars_fragment>
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vUv - .5; float d = length(p)*2.;
          if (d > 1.) discard;
        #ifdef ADD
          float a = pow(1. - d, 2.2) * vA;
          gl_FragColor = vec4(vC * a, 1.);
        #else
          float nn = n(vUv*4. + vS*13.) * .6 + n(vUv*9. - vS*7.) * .4;
          float a = smoothstep(1., .25, d) * vA * (.55 + .6*nn);
          vec3 c = vC * dot(uLight, vec3(.299, .587, .114)) * (.8 + .35*(1.-vUv.y)); // lit by the sky's brightness only, never its tint: dust stays grey
          gl_FragColor = vec4(c, a);
          #include <fog_fragment>
        #endif
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 3 : 2;
    scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size, grow, alpha, life, r, g, b, gravity = 0) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.data[i * 4] = size; this.data[i * 4 + 1] = 0; this.data[i * 4 + 2] = Math.random(); this.data[i * 4 + 3] = Math.random() * 6.28;
    if (this.grey) { const m = (r + g + b) / 3; r += (m - r) * this.grey; g += (m - g) * this.grey; b += (m - b) * this.grey; } // concrete dust reads grey, with a trace of warmth
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.life0[i] = life; this.grow[i] = grow; this.a0[i] = alpha; this.gr[i] = gravity;
    this.idle = Math.max(this.idle || 0, life); // the pool runs until its longest-lived puff is gone
  }
  update(dt) {
    if (!(this.idle > 0)) return; // nothing alive: skip the whole pool
    this.idle -= dt;
    const { pos, data, V } = this;
    const drag = Math.exp(-dt * 0.9);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (data[i * 4]) data[i * 4] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.life0[i];
      V[i * 3] *= drag; V[i * 3 + 1] = V[i * 3 + 1] * drag - this.gr[i] * dt; V[i * 3 + 2] *= drag;
      pos[i * 3] += V[i * 3] * dt; pos[i * 3 + 1] += V[i * 3 + 1] * dt; pos[i * 3 + 2] += V[i * 3 + 2] * dt;
      data[i * 4] += this.grow[i] * dt * (1 - t * 0.7);
      data[i * 4 + 1] = this.a0[i] * Math.min(1, t * 8) * (this.linger ? (t < 0.55 ? 1 : Math.pow((1 - t) / 0.45, 1.4)) : Math.pow(1 - t, 1.4));
      data[i * 4 + 3] += dt * 0.15;
      if (this.life[i] <= 0) data[i * 4] = 0;
    }
    this.aPos.needsUpdate = true; this.aData.needsUpdate = true; this.aCol.needsUpdate = true;
  }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    this.debris = new Bodies(scene, 2600, rockGeo(), rockMat, true);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.5, 0, -0.45, -0.4, 0, 0.5, -0.3, 0.05], 3));
    sg.computeVertexNormals();
    const shardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.9, side: THREE.DoubleSide });
    this.shards = new Bodies(scene, 2200, sg, shardMat, false);
    this.dust = new Billboards(scene, 2200, false); this.dust.grey = 1;
    this.dustScale = 1; // the hero's hits set this below 1 so ordinary smashing stays clean
    // the big end-of-collapse clouds get their own pool, so crush dust never recycles them, and they hold their density before thinning
    this.cloud = new Billboards(scene, 400, false); this.cloud.linger = true; this.cloud.grey = 1;
    // an epic collapse (the Burj) sheds long-lived crush dust: its own pool, so it never recycles anything else
    this.bigDust = new Billboards(scene, 1400, false); this.bigDust.linger = true; this.bigDust.grey = 1; this.bigDust.uni.uSquash.value = 0.45;
    this.glow = new Billboards(scene, 900, true);
    this.scar = new Billboards(scene, 1500, true); // laser cut lines on facades
    this.rings = [];
    const rg = new THREE.RingGeometry(0.86, 1, 64); rg.rotateX(-Math.PI / 2);
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.frustumCulled = false; scene.add(m); this.rings.push({ m, t: 1, r: 1, life: 1 });
    }
    // ground damage map (rubble in R, scorch in G), covers [-1600,1600]
    this.dmgN = 512; this.dmgData = new Uint8Array(this.dmgN * this.dmgN * 4);
    this.dmgTex = new THREE.DataTexture(this.dmgData, this.dmgN, this.dmgN, THREE.RGBAFormat);
    this.dmgTex.magFilter = THREE.LinearFilter; this.dmgTex.minFilter = THREE.LinearFilter; this.dmgTex.needsUpdate = true;
    U.dmg.value = this.dmgTex;
    this.dmgDirty = false; this.dmgTimer = 0;
    this.budget = 0; this.dustBudget = 0; this.tick = 0;
    this.light = new THREE.Color(1, 1, 1);
  }
  frameStart() { this.budget = 170; this.dustBudget = 26; this.bandBudget = 14; this.bandBig = this.slow ? 1 : 2; this.chunkDust = this.noDust > 0 ? 0 : 4; }
  concrete(v) { return _c.setRGB(0.55 + v, 0.54 + v, 0.51 + v); }

  cellBurst(p, b, facade, level, dir) {
    const nD = level === 2 ? 4 : level === 1 ? 2 : Math.random() < 0.55 ? 1 : 0;
    const k = dir ? 0.35 : 0;
    for (let j = 0; j < nD && this.budget > 0; j++, this.budget--) {
      const r0 = Math.random(), s = 0.3 + r0 * r0 * (level ? 1.5 : 2.2);
      this.debris.spawn(p.x + (Math.random() - 0.5) * b.cw * 0.8, p.y + (Math.random() - 0.5) * b.ch * 0.6, p.z + (Math.random() - 0.5) * b.cd * 0.8,
        (Math.random() - 0.5) * 10 + (dir ? dir.x * k : 0), Math.random() * 6 + (dir ? dir.y * k : 0), (Math.random() - 0.5) * 10 + (dir ? dir.z * k : 0),
        s, this.concrete((Math.random() - 0.5) * 0.15), 9 + Math.random() * 6);
    }
    if (facade) {
      const nS = level === 2 ? 6 : level === 1 ? 3 : 1;
      for (let j = 0; j < nS; j++) {
        this.shards.spawn(p.x + (Math.random() - 0.5) * b.cw, p.y + (Math.random() - 0.5) * b.ch, p.z + (Math.random() - 0.5) * b.cd,
          (Math.random() - 0.5) * 14 + (dir ? dir.x * 0.5 : 0), Math.random() * 8, (Math.random() - 0.5) * 14 + (dir ? dir.z * 0.5 : 0),
          0.25 + Math.random() * 0.5, _c.setRGB(0.7, 0.8, 0.9), 2.5 + Math.random() * 2);
      }
    }
    if (this.dustBudget > 0 && Math.random() < this.dustScale && (level > 0 || Math.random() < 0.35)) {
      this.dustBudget--;
      const s = level === 2 ? 6 + Math.random() * 4 : 10 + Math.random() * 12;
      this.dust.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 4 + (dir ? dir.x * 0.08 : 0), 0.5 + Math.random(), (Math.random() - 0.5) * 4 + (dir ? dir.z * 0.08 : 0), s, s * 0.5, 0.6, 4 + Math.random() * 4, 0.66, 0.62, 0.56, -0.15);
    }
  }
  // dust band on a pancake's crush line: puffs born on the line, pushed out a little, dragged down with the fall
  band(p, c, vy, cell, big = false) {
    // an epic collapse (the Burj) has its own budget on top of the shared one, so it never starves the rest
    if ((this.bandBudget = (this.bandBudget ?? 0)) <= 0) return; this.bandBudget--;
    const s = cell * (1.3 + Math.random() * 0.9), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1;
    const out = 1.5 + Math.random() * 2.5;
    this.dust.spawn(p.x, p.y, p.z, (dx / l) * out, vy * 0.6 + Math.random(), (dz / l) * out, s, s * 0.5, 0.55, 1.6 + Math.random() * 1.4, 0.7, 0.65, 0.58, -0.05);
  }
  // laser scar: a thin glowing line between two surface points that cools over ~20 s
  scarLine(a, b, owner) {
    this.scarT = 23;
    const S = this.scar, own = S.owner || (S.owner = new Array(S.max));
    const d = a.distanceTo(b), n = Math.min(30, Math.max(1, Math.ceil(d / 0.2)));
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 1 : k / (n - 1);
      own[S.next] = owner || null;
      S.spawn(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, 0, 0, 0, 0.55, 0, 1, 16 + Math.random() * 6, 1, 0.68, 0.3);
    }
  }
  // a building that goes down takes its scars with it
  clearScars(owner) {
    const S = this.scar, own = S.owner;
    if (!own) return;
    for (let i = 0; i < S.max; i++) if (own[i] === owner) { own[i] = null; S.life[i] = 0; S.data[i * 4] = 0; }
    S.aData.needsUpdate = true;
  }
  // the end of a pancake: a big, slow, billowing cloud rolling out from the base
  // an epic collapse (the Burj): a low, flattened dust cloud rolling out round the base for as long as it comes
  // down; puffs hang 10-14 s. (The falling sections themselves shed only ordinary dust.)
  groundRoll(x, y, z, R) {
    if ((this.bandBig ?? 0) <= 0) return;
    this.bandBig--;
    const a = Math.random() * Math.PI * 2, r = R * (0.6 + Math.random() * 0.9), sp = 2 + Math.random() * 4, s = 30 + Math.random() * 30;
    this.bigDust.spawn(x + Math.cos(a) * r, y + 3 + Math.random() * 8, z + Math.sin(a) * r, Math.cos(a) * sp, 0.2 + Math.random() * 0.6, Math.sin(a) * sp,
      s, s * 0.3, 0.85, 10 + Math.random() * 4, 0.62, 0.57, 0.5, -0.02);
  }
  endCloud(x, y, z, R, big = false) {
    // (big: the Burj, a denser, wider cloud that lasts ~18-24 s and hides its heap as it rises)
    const n = big ? (this.slow ? 30 : 50) : Math.min(40, 14 + Math.round(R * 0.8)), sb = big ? 1.6 : 1; // (thinner when the device is struggling)
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, r = R * (0.15 + Math.random() * 0.45), sp = 1.5 + Math.random() * 3; // kept tight round the footprint
      // puffs swell to about 3.3x their start size over a 14 s life; start them small so the whole cloud stays ~3 building widths across
      const s = (R * (0.5 + Math.random() * 0.4) + 6) * sb;
      (big ? this.bigDust : this.cloud).spawn(x + Math.cos(a) * r, y + 2 + Math.random() * R * (big ? 0.2 : 0.4), z + Math.sin(a) * r, Math.cos(a) * sp, 0.8 + Math.random() * 2.2, Math.sin(a) * sp,
        s, s * 0.25, 0.75, big ? 18 + Math.random() * 6 : 11 + Math.random() * 6, 0.7, 0.66, 0.6, -0.05);
    }
  }
  crushBurst(x, y, z, c, v) {
    if (this.budget > 0 && Math.random() < 0.5) {
      this.budget--;
      this.debris.spawn(x, y, z, (Math.random() - 0.5) * 8, Math.random() * 3, (Math.random() - 0.5) * 8, 0.5 + Math.random() ** 2 * 2.2, this.concrete((Math.random() - 0.5) * 0.15), 7 + Math.random() * 5);
    }
    if (this.dustBudget > 0 && Math.random() < 0.3) {
      this.dustBudget--;
      // dust is born where concrete grinds, and is dragged along by the falling mass
      const s = 4 * (4 + Math.random() * 6), k = v ? 0.55 : 0;
      this.dust.spawn(x + (Math.random() - 0.5) * 3, y, z + (Math.random() - 0.5) * 3,
        (x - c.x) * 0.04 + (v ? v.x * k : 0), (v ? v.y * k : 0) + Math.random() * 1.5, (z - c.z) * 0.04 + (v ? v.z * k : 0),
        s, s * 0.45, 0.6, 5 + Math.random() * 4, 0.68, 0.63, 0.56, -0.08);
    }
    if (y < 6 && Math.random() < 0.2) this.stamp(x, z, 10, 0.5, 0);
  }
  // one window panel breaking: a spray of shards, no dust
  glass(p, dir, level) {
    const n = level >= 2 ? 4 : level === 1 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      this.shards.spawn(p.x + (Math.random() - 0.5) * 2, p.y + (Math.random() - 0.5) * 2.5, p.z + (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 9 + (dir ? dir.x * 0.4 : 0), Math.random() * 5 + (dir ? dir.y * 0.2 : 0), (Math.random() - 0.5) * 9 + (dir ? dir.z * 0.4 : 0),
        0.2 + Math.random() * 0.45, _c.setRGB(0.7, 0.8, 0.9), 2.5 + Math.random() * 2);
    }
  }
  // one structural element breaking: rubble sized to the element, a little dust
  chunk(p, dir, size, level, brick) {
    const n = Math.min(4, 1 + Math.floor(size / 3) + (level >= 2 ? 1 : 0));
    const k = dir ? 0.3 : 0;
    for (let j = 0; j < n && this.budget > 0; j++, this.budget--) {
      const r0 = Math.random(), s = 0.18 + r0 * r0 * Math.min(1.1, size * 0.16);
      this.debris.spawn(p.x + (Math.random() - 0.5) * size * 0.6, p.y + (Math.random() - 0.5) * 1.2, p.z + (Math.random() - 0.5) * size * 0.6,
        (Math.random() - 0.5) * 7 + (dir ? dir.x * k : 0), Math.random() * 4 + (dir ? dir.y * k : 0), (Math.random() - 0.5) * 7 + (dir ? dir.z * k : 0),
        s, brick ? _c.setRGB(0.55 + Math.random() * 0.1, 0.32, 0.24) : this.concrete((Math.random() - 0.5) * 0.15), 8 + Math.random() * 6);
    }
    if (this.dustBudget > 0 && this.chunkDust > 0 && Math.random() < (level >= 2 ? 0.45 : 0.2) * this.dustScale) {
      this.dustBudget--; this.chunkDust--;
      const s = 4 * (3 + Math.random() * 5);
      this.dust.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 3 + (dir ? dir.x * 0.06 : 0), 0.4 + Math.random(), (Math.random() - 0.5) * 3 + (dir ? dir.z * 0.06 : 0), s, s * 0.4, 0.45, 3 + Math.random() * 3, 0.66, 0.62, 0.56, -0.12);
    }
  }
  ring(p, r, life = 0.7, color = 0xfff1c0) {
    const o = this.rings.find((q) => q.t >= q.life) || this.rings[0];
    o.t = 0; o.r = r; o.life = life; o.m.position.set(p.x, p.y + 0.5, p.z); o.m.visible = true; o.m.material.color.set(color);
  }
  burstDust(p, r, n, size) {
    n = Math.max(1, Math.round(n * this.dustScale));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, sp = r * (0.25 + Math.random() * 0.3);
      const s = size * (0.7 + Math.random() * 0.6);
      this.dust.spawn(p.x + Math.cos(a) * 2, p.y + 1 + Math.random() * 3, p.z + Math.sin(a) * 2, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, s, s * 0.4, 0.65, 4 + Math.random() * 4, 0.7, 0.65, 0.58, -0.3);
    }
  }
  sparks(p, n, r, g, b, speed = 12, size = 0.5) {
    for (let k = 0; k < n; k++) {
      this.glow.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed, size * (0.5 + Math.random()), 0, 1.2, 0.4 + Math.random() * 0.6, r, g, b, 9.8);
    }
  }
  flash(p, size, r, g, b, life = 0.25) { this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, size, size * 2, 1, life, r, g, b); }
  stamp(x, z, rad, rubble, scorch) {
    const N = this.dmgN, sc = N / 3200;
    const cx = (x + 1600) * sc, cz = (z + 1600) * sc, rr = Math.max(1, rad * sc);
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(N - 1, Math.ceil(cx + rr)), z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(N - 1, Math.ceil(cz + rr));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i - cx, j - cz) / rr;
      if (d > 1) continue;
      const f = 1 - d * d, o = (j * N + i) * 4;
      this.dmgData[o] = Math.min(255, this.dmgData[o] + rubble * f * 255);
      this.dmgData[o + 1] = Math.min(255, this.dmgData[o + 1] + scorch * f * 255);
    }
    this.dmgDirty = true;
  }
  stampRect(b, rubble) {
    const cx = (b.aabb[0] + b.aabb[1]) / 2, cz = (b.aabb[2] + b.aabb[3]) / 2;
    this.stamp(cx, cz, Math.max(b.aabb[1] - b.aabb[0], b.aabb[3] - b.aabb[2]) * 0.75, rubble, 0);
  }
  update(dt, city) {
    this.tick++;
    if (this.noDust > 0) this.noDust -= dt;
    this.debris.update(dt, city, this.tick);
    this.shards.update(dt, city, this.tick);
    this.dust.uni.uLight.value.copy(this.light); this.cloud.uni.uLight.value.copy(this.light); this.bigDust.uni.uLight.value.copy(this.light);
    this.dust.update(dt); this.cloud.update(dt); this.bigDust.update(dt); this.glow.update(dt);
    if (this.scarT > 0) { this.scarT -= dt; this.scar.update(dt); } // only while scars are alive
    for (const o of this.rings) {
      if (o.t >= o.life) { o.m.visible = false; continue; }
      o.t += dt; const t = Math.min(1, o.t / o.life);
      const s = o.r * (0.15 + 0.85 * (1 - Math.pow(1 - t, 3)));
      o.m.scale.set(s, 1, s); o.m.material.opacity = (1 - t) * 0.9;
    }
    this.dmgTimer -= dt;
    if (this.dmgDirty && this.dmgTimer <= 0) { this.dmgTex.needsUpdate = true; this.dmgDirty = false; this.dmgTimer = 0.25; }
  }
}

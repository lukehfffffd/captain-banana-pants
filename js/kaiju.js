// kaiju.js: Crestback, the first kaiju (assets/crestback.json + 3 jpg textures: 74 m tall, skinned, 12 animations).
// rise(x, z, yaw) plays its first appearance: the water boils, the crest breaks the surface bent forward, the ships
// rock, it straightens streaming water and roars, then idles in the basin. The water sheet is opaque, so whatever
// is still below WATER_Y is simply hidden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WATER_Y, groundHeight } from './world.js';

const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const HEIGHT = 74, DEPTH = 95; // (how far under the floor it starts)

export class Kaiju {
  constructor(scene, fx, port, audio) {
    this.scene = scene; this.fx = fx; this.port = port; this.audio = audio;
    this.state = 'hidden'; this.t = 0; this.cine = false; this.ready = false;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    this.foam = new THREE.Mesh(new THREE.RingGeometry(16, 40, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8f0f0, transparent: true, opacity: 0, depthWrite: false }));
    this.foam.renderOrder = 2; this.foam.visible = false; scene.add(this.foam);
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
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } if (o.name === 'Skull') this.skull = o; });
      this.root.add(m); this.mixer = new THREE.AnimationMixer(m);
      this.acts = {}; for (const c of g.animations) this.acts[c.name] = this.mixer.clipAction(c);
      this.acts.roar.setLoop(THREE.LoopOnce, 1); this.acts.roar.clampWhenFinished = true;
      this.ready = true;
    }));
  }
  play(name, fade = 0.4, speed = 1) {
    const a = this.acts?.[name]; if (!a || a === this.cur) return;
    a.reset(); a.timeScale = speed; a.play(); if (this.cur) a.crossFadeFrom(this.cur, fade, false); this.cur = a;
  }
  head(out = _v) { if (!this.skull) return out.set(this.x, HEIGHT, this.z); this.root.updateMatrixWorld(); return this.skull.getWorldPosition(out); }
  async rise(x, z, yaw = 0) {
    await this.load();
    this.x = x; this.z = z; this.yaw = yaw; this.floor = Math.min(groundHeight(x, z), WATER_Y - 5);
    this.state = 'rise'; this.t = 0; this.cine = true; this.root.visible = true; this.surged = 0; this.roared = false;
    this.root.position.set(x, this.floor - DEPTH, z); this.root.rotation.set(0, yaw, 0);
    this.cur = null; this.play('idle', 0);
  }
  skip() { if (this.state === 'rise') this.t = Math.max(this.t, 12.5); this.cine = false; }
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
      // 0-3 s the water boils; 2.5-11 s it comes up bent forward, crest first; 9 s it straightens and roars; 14 s done
      const r = sstep((t - 2.5) / 8.5), str = sstep((t - 7) / 2.5);
      y = this.floor - DEPTH * (1 - r); lean = 0.5 * (1 - str);
      if (t < 3.5 && Math.random() < dt * 30) this.spray(2, 30, 4); // (the boil)
      if (this.surged < 1 && t > 0.3) { this.surged = 1; this.port.surge(this.x, this.z, 0.3); this.onRumble?.(this); }
      if (this.surged < 2 && t > 4.6) { this.surged = 2; this.port.surge(this.x, this.z, 1.3); this.spray(45, 28, 22); this.fx.ring(_v.set(this.x, WATER_Y, this.z), 170, 2.2, 0xd8e8f0); this.onBreach?.(this); }
      if (t > 4.5 && t < 12) this.stream(Math.round(dt * 90));
      if (!this.roared && t > 9) { this.roared = true; this.play('roar', 0.5, 0.8); this.onRoar?.(this); this.port.surge(this.x, this.z, 0.5); }
      if (this.roared && t > 12.4) this.play('idle', 0.8);
      if (t > 14) { this.state = 'stand'; this.cine = false; }
    }
    this.root.position.y = y; this.root.rotation.x = lean;
    this.mixer.update(dt);
    const fo = Math.max(0, Math.min(1, (t - 4.5) / 2)); this.foam.visible = fo > 0;
    this.foam.position.set(this.x, WATER_Y + 0.15, this.z); this.foam.material.opacity = 0.5 * fo; this.foam.scale.setScalar(1 + Math.sin(t * 1.3) * 0.06);
  }
  // camera for the rise: low on the water off its front quarter, a slow push in, looking up at it
  camera(cam) {
    const t = this.t, h = this.head(_w), a = this.yaw - 0.6 + t * 0.012, d = 240 - t * 5;
    cam.position.set(this.x + Math.sin(a) * d, WATER_Y + 16 + t * 1.3, this.z + Math.cos(a) * d);
    cam.lookAt(_v.set(this.x, Math.max(WATER_Y + 12, h.y - 14), this.z));
  }
}

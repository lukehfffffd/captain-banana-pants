// TeMuffy: the third kaiju. One rig, four forms in one mesh (Normal, Pulse, Boulder, Tempest), each drawn from its
// own slice of the index buffer (drawranges.js, as supplied with the model). Two builds of the model: 2 m and 40 m.
// They differ in clip timing as well as scale (big things move slower), so each ships whole and loads on first use.
// The form logic follows the supplied controller: a switch clip plays between forms; Boulder rolls on movement and
// bounces on jump; every jump's rise is animated inside the rig (root travel stays zero), so none is added here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { drawRanges } from './drawranges.js';
import { cityGlow } from './kaiju.js';

export const FORMS = ['Normal', 'Pulse', 'Boulder', 'Tempest'];
const PRE = ['', 'pulse_', 'ball_', 'tempest_'];
const LOOP = new Set(['idle', 'walk', 'run', 'dance', 'peacock', 'roll']);
// when each strike lands, as a share of its clip
const HIT = { smashLeft: 0.5, smashRight: 0.5, headbutt: 0.5, chargeUpPunch: 0.62 };
const JUMPS = new Set(['jump', 'powerJumpStomp']);

export class Muffy {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    this.state = 'hidden'; this.x = 0; this.z = 0; this.y = 0; this.face = 0; this.speed = 0;
    this.size = '40m'; this.form = 0; this.target = null; this.rolling = false; this.act = null;
    this.models = {}; this.m = null; this.cur = null; this.busy = false; this.smokeT = 0;
    // hooks, set by the game: a strike lands (name, act), a jump comes down (name), Pulse smoke (bone)
    this.onHit = null; this.onLand = null; this.onSmoke = null;
  }
  get ready() { return !!this.m; }
  get ball() { return this.form === 2; }
  // standing height in metres (hat included): 2 or 40, Tempest 2.5 times that; the ball's height is its diameter
  get h() { const M = this.m; if (!M) return 40; return this.ball ? M.ex.rollRadius * 2 : M.ex.baseHeight * M.ex.formScale[this.form]; }
  get rollR() { return this.m ? this.m.ex.rollRadius : 50; }
  get damage() { return this.m ? this.m.ex.damage[this.form] : 1; }
  get switching() { return this.target !== null; }
  load(size) {
    if (this.models[size]) return this.models[size];
    // (the geometry ships as base64 text: the artifact host serves no raw binary)
    const F = 'temuffy' + size;
    return (this.models[size] = fetch(`assets/${F}-buf.txt`).then((r) => { if (!r.ok) throw new Error(F + ' ' + r.status); return r.text(); }).then((t) => {
      const s = atob(t.replace(/\s+/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager();
      mgr.setURLModifier((url) => (url.endsWith(F + '.bin') ? blob : url));
      return new GLTFLoader(mgr).loadAsync(`assets/${F}.json`);
    }).then((g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; cityGlow(o.material); } });
      const M = { scene: g.scene, ex: g.parser.json.extras, use: drawRanges(g), mixer: new THREE.AnimationMixer(g.scene), clips: {}, landT: {}, bones: {} };
      for (const c of g.animations) M.clips[c.name] = c;
      // (each loop's speed, km/h, from the clip extras: the loader keeps no extras on clips)
      M.kmh = {}; for (const a of g.parser.json.animations) if (a.extras?.kmh) M.kmh[a.name] = a.extras.kmh;
      g.scene.traverse((o) => { if (o.isBone || o.type === 'Object3D') M.bones[o.name] = o; });
      // when each jump comes back down: the rise is in the rig, so read it off the track that rises most
      for (const c of g.animations) if (/jump|JumpStomp/i.test(c.name)) {
        let best = null, range = 0;
        for (const tr of c.tracks) if (tr.name.endsWith('.position')) {
          let lo = Infinity, hi = -Infinity; for (let i = 1; i < tr.values.length; i += 3) { lo = Math.min(lo, tr.values[i]); hi = Math.max(hi, tr.values[i]); }
          if (hi - lo > range) { range = hi - lo; best = tr; }
        }
        let t = c.duration * 0.8;
        if (best) {
          const v = best.values, n = best.times.length; let pk = 0, lo = Infinity;
          for (let i = 0; i < n; i++) { if (v[i * 3 + 1] > v[pk * 3 + 1]) pk = i; lo = Math.min(lo, v[i * 3 + 1]); }
          for (let i = pk; i < n; i++) if (v[i * 3 + 1] <= lo + range * 0.06) { t = best.times[i]; break; }
        }
        M.landT[c.name] = t;
      }
      return M;
    }).catch((e) => { delete this.models[size]; throw e; }));
  }
  // show the given build (2m / 40m), keeping place, facing and form
  async setSize(size) {
    if (this.busy) return; this.busy = true;
    try {
      const M = await this.load(size);
      if (this.m !== M) {
        if (this.m) { this.m.mixer.stopAllAction(); this.root.remove(this.m.scene); }
        this.m = M; this.size = size; this.root.add(M.scene); this.cur = null; this.target = null; this.act = null; this.speed = 0;
        this.play(this.ball ? 'ball_idle' : PRE[this.form] + 'idle');
        M.mixer.update(0);
      }
    } finally { this.busy = false; }
  }
  appear(x, z, face, size = this.size) {
    this.x = x; this.z = z; this.face = face; this.state = 'play'; this.root.visible = true;
    return this.setSize(size);
  }
  play(name, once = false, ts = 1, fade = 0) {
    const M = this.m, c = M?.clips[name]; if (!c) return null;
    if (!once && this.cur && this.cur.getClip() === c) { this.cur.timeScale = ts; return this.cur; }
    const prev = this.cur; M.use(name);
    const a = M.mixer.clipAction(c).reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once; a.timeScale = ts; a.setEffectiveWeight(1); a.play();
    // (a cross-fade only inside one form: the switch clips and other forms draw another slice of the mesh)
    const pn = prev?.getClip().name;
    if (prev && prev !== a && fade > 0 && !/^switch/.test(pn) && !/^switch/.test(name) && (PRE.find((p) => p && pn.startsWith(p)) || '') === (PRE.find((p) => p && name.startsWith(p)) || '')) a.crossFadeFrom(prev, fade, false);
    else if (prev && prev !== a) prev.stop();
    this.cur = a; return a;
  }
  // 1-4: the next form, by its switch clip
  setForm(n) {
    if (!this.m || this.switching || n === this.form || !(n >= 0 && n < 4)) return false;
    this.act = null; this.rolling = false; this.target = n; this.speed *= 0.3;
    this.play(`switch${this.form + 1}to${n + 1}`, true);
    return true;
  }
  // a one-off move (smashLeft, headbutt, jump, dance ...). Boulder has only its bounce.
  move(key) {
    if (!this.m || this.switching) return false;
    if (this.act && !LOOP.has(this.act.key) && !(this.act.key === key && LOOP.has(key))) return false;
    if (this.ball) { if (key !== 'jump') return false; this.act = { key: 'jump', name: 'ball_jump', a: this.play('ball_jump', true), done: false }; return true; }
    const name = PRE[this.form] + key, loop = LOOP.has(key);
    const a = this.play(name, !loop, 1, 0.12); if (!a) return false;
    this.act = { key, name, a, done: false, loop };
    return true;
  }
  update(dt, mx = 0, mz = 0, run = false) {
    const M = this.m; if (!M || this.state === 'hidden') return;
    const A = this.act, busy = this.switching || (A && !A.loop && !JUMPS.has(A.key));
    // steering and speed. Speeds are the clips' own (km/h in each clip's extras), so the feet keep their grip.
    const want = Math.hypot(mx, mz) > 0.1;
    let top = 0;
    if (want && !busy) top = this.ball ? 125 : (this.kmh(PRE[this.form] + (run ? 'run' : 'walk')) || 0) / 3.6;
    if (A && A.loop && want) this.act = null;
    // (up to speed in about a second when big, a third of that when small: the fast forms get there as quickly)
    const big = this.h > 10, v = Math.max(top, this.speed, 5), acc = this.ball ? 125 / 1.5 : (top > this.speed ? v / (big ? 1 : 0.35) : v / (big ? 0.7 : 0.25));
    this.speed += Math.max(-acc * dt, Math.min(acc * dt, top - this.speed));
    if (want && !this.switching) {
      const tgt = Math.atan2(mx, mz); let d = tgt - this.face; d = Math.atan2(Math.sin(d), Math.cos(d));
      const turn = this.ball ? 1.6 : big ? 2.6 : 7;
      this.face += Math.max(-turn * dt, Math.min(turn * dt, d));
    }
    this.x += Math.sin(this.face) * this.speed * dt; this.z += Math.cos(this.face) * this.speed * dt;
    // the loop: idle, walk or run (a roll for the ball), timed to the ground speed
    if (!this.switching && (!A || A.loop) && !(A && A.loop && !want)) {
      if (this.ball) { this.rolling = this.speed > 5; this.play(this.rolling ? 'ball_roll' : 'ball_idle', false, this.rolling ? this.speed / 125 : 1, 0.15); }
      else if (this.speed < 0.6 && !A) this.play(PRE[this.form] + 'idle', false, 1, 0.25);
      else if (!A) {
        const walkV = this.kmh(PRE[this.form] + 'walk') / 3.6, runV = this.kmh(PRE[this.form] + 'run') / 3.6, k = this.speed > (walkV + runV) / 2 ? 'run' : 'walk';
        const v = k === 'run' ? runV : walkV; this.play(PRE[this.form] + k, false, Math.max(0.35, Math.min(1.3, this.speed / v)), 0.25);
      }
    }
    M.mixer.update(dt);
    // the move's moment: a strike lands, a jump comes down
    if (A && !A.done && A.a) {
      const t = A.a.time, d = A.a.getClip().duration;
      if (HIT[A.key] !== undefined && t >= HIT[A.key] * d) { A.done = true; this.onHit?.(A.key, A); }
      else if (M.landT[A.name] !== undefined && t >= M.landT[A.name]) { A.done = true; this.onLand?.(A.key, A); }
    }
    // a one-off clip has run out: the next form takes over, or the loop comes back
    const cur = this.cur;
    if (cur && cur.loop === THREE.LoopOnce && cur.time >= cur.getClip().duration - 1e-4) {
      if (this.target !== null) { this.form = this.target; this.target = null; }
      if (this.act?.a === cur) this.act = null;
      this.play(this.ball ? (this.rolling ? 'ball_roll' : 'ball_idle') : PRE[this.form] + 'idle');
      M.mixer.update(0);
    }
    // Pulse smokes from the chest (and its gauntlets)
    if (this.form === 1 && !this.switching && this.onSmoke && (this.smokeT -= dt) <= 0) { this.smokeT = 0.12; this.onSmoke(M.bones.Chest1, M.bones.Hand25, M.bones.Hand32); }
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face;
  }
  kmh(name) { return this.m?.kmh[name] || 0; }
  local(x, y, z, out = new THREE.Vector3()) { const c = Math.cos(this.face), s = Math.sin(this.face); return out.set(this.x + x * c + z * s, this.y + y, this.z - x * s + z * c); }
  fwd(out = new THREE.Vector3()) { return out.set(Math.sin(this.face), 0, Math.cos(this.face)); }
  hide() { this.state = 'hidden'; this.root.visible = false; this.act = null; this.speed = 0; }
}

// main.js: renderer, world assembly, controls, abilities, camera, HUD, upgrades
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { genCity, genScatter, groundHeight, BANANA_STANDS, FITZ_PATH, STADIUM, BURJ_CORNER, riverZ, RIVER_HW, WATER_Y, HARBOUR, isWater, coastX, CARPARKS, LOTPARKS } from './world.js';
import { makeFacadeMaterial, makeConcrete, makeGroundMaterial, makeWaterMaterial, U, waterRipple, setCutout, withCutout } from './materials.js';
import { City } from './structure.js';
import { Frags } from './frag.js';
import { FX } from './fx.js';
import { Hero } from './hero.js';
import { Trams } from './trams.js';
import { Wrecks } from './wrecks.js';
import { Traffic } from './traffic.js';
import { DayNight } from './sky.js';
import { Audio } from './audio.js';
import { Port } from './port.js';
import { Kaiju, CREST, CINDER, ACT } from './kaiju.js';
import { Story, CODES, STORY } from './story.js';
import { Badges } from './badges.js';
import { Muffy, FORMS } from './muffy.js';
import { Cannon, BALL } from './cannon.js';

const $ = (id) => document.getElementById(id);
const setStatus = (t) => { const s = $('status'); if (s) s.textContent = t; };
setStatus('Building Melbourne…');

// ---------- settings & save ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('cavendish.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (store.wiped) return; try { localStorage.setItem('cavendish.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  wiped: false,
};
const settings = Object.assign({ quality: 'high', timeSpeed: 1, sens: 1, volume: 0.7, furniture: 1, drums: false }, store.get('settings', {}));
const DAY_MINUTES = 40; // real minutes per in-game day at 1x

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// sharpness: up to 1.5x on a Retina screen; under load it steps down a quarter at a time, never below 1x there
// (a normal laptop's sharpness: softer, but no blocky pixels), and climbs back once frames are quick again
let maxDPR = settings.quality === 'high' ? Math.min(devicePixelRatio, 1.5) : 1;
const minDPR = maxDPR > 1 ? 1 : 0.7;
let dpr = maxDPR;
renderer.setPixelRatio(dpr);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, 1, 0.3, 12000);
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: settings.quality === 'high' ? (devicePixelRatio >= 2 ? 2 : 4) : 0 }); // (a Retina screen's fine pixels hide jaggies: 2x MSAA there, half the cost)
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr); composer.setSize(w, h);
  bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- world ----------
const sky = new DayNight(scene, renderer);
if (settings.dayMode === 'noon' || settings.dayMode === 'night') { settings.dayMode = '1'; settings.timeSpeed = 1; } // (the always-noon / midnight modes are gone from the menu: back to the cycle)
sky.sun.shadow.mapSize.setScalar(settings.quality === 'high' ? 2048 : 1024);
const mats = {
  shell: makeFacadeMaterial(true), panel: makeFacadeMaterial(false), panelFake: makeFacadeMaterial(false, null, true),
  furn: withCutout(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })),
  slab: makeConcrete(0xffffff, true), col: makeConcrete(0xffffff, false), wall: makeConcrete(0xffffff, false),
  // torn variants, used only by the few pieces next to a hole
  slabT: makeConcrete(0xffffff, true, null, true), wallT: makeConcrete(0xffffff, false, null, true),
  panelT: makeFacadeMaterial(false, null, false, true), panelFakeT: makeFacadeMaterial(false, null, true, true),
  // falling sections get their own set so each can buckle independently (programs are shared)
  block: (uBk) => ({ slab: makeConcrete(0xffffff, true, uBk), col: makeConcrete(0xffffff, false, uBk), wall: makeConcrete(0xffffff, false, uBk), panel: makeFacadeMaterial(false, uBk), panelFake: makeFacadeMaterial(false, uBk, true),
    slabT: makeConcrete(0xffffff, true, uBk, true), wallT: makeConcrete(0xffffff, false, uBk, true), panelT: makeFacadeMaterial(false, uBk, false, true), panelFakeT: makeFacadeMaterial(false, uBk, true, true) }),
};
const fx = new FX(scene);
const { specs } = genCity();
const city = new City(scene, mats, fx, specs);
// shader warm-up: the building materials' rarer variants (torn edges, ceilings, falling sections) would otherwise
// compile at first use, a stall mid-fight. Compiled up front (in the background where the browser can), and again
// each time the kaiju cutout is switched on or off (that switch recompiles the city's materials anyway).
const warmScene = new THREE.Scene();
{ const geo = new THREE.BoxGeometry(1, 1, 1), blk = mats.block({ value: new THREE.Vector4(0, 0, 1, 0) });
  // (as the city uses them: facades and the shell without per-box colours, everything else with them)
  for (const [key, m] of [...Object.entries(mats), ...Object.entries(blk)]) if (m && m.isMaterial) {
    const im = new THREE.InstancedMesh(geo, m, 1); if (!/^(panel|shell)/.test(key)) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    im.castShadow = im.receiveShadow = true; warmScene.add(im);
  } }
// (compiled against the render target the scene is drawn into: its colour space is part of each shader's key)
const warmUp = () => {
  const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt);
  try { (renderer.compileAsync ? renderer.compileAsync(warmScene, camera, scene) : Promise.resolve(renderer.compile(warmScene, camera, scene))).catch(() => {}); } catch (e) { /* (a warm-up only) */ }
  renderer.setRenderTarget(prev);
};
const wrecks = new Wrecks(scene, city);
const traffic = new Traffic(scene, wrecks.mat, wrecks);
wrecks.onCarve = (p, r, v) => traffic.hit(p, r, v, 0.5); // a flying wreck knocks half the cars it meets
let mndK = 0; // rubble mounds are back-dated 1.2 s: already over half grown when the end cloud starts
fx.mound = (c, hw, hd, h, yaw, org = 0) => { const k = mndK++ % 8; U.ma.value[k].set(c.x, c.z, hw, hd); U.mb.value[k].set(h, -yaw, U.time.value - (org ? 0 : 1.2), org); };
fx.carWreck = (p, yaw, r, g, b, dir) => wrecks.spawn(p, yaw, r, g, b, dir);
const frags = new Frags(scene, mats.shell, city);
city.frags = frags;
city.furniture = !!settings.furniture;
// the parking decks in the port district show their cars from the start (their insides are built now, not on the
// first hit; both are low and small, a couple of hundred cells between them)
CARPARKS.forEach(([x, z], k) => {
  const b = city.buildings.find((b) => x > b.aabb[0] && x < b.aabb[1] && z > b.aabb[2] && z < b.aabb[3]); if (!b) return;
  // every third deck is open to the sky: no roof over its top level, so its cars show from above
  if (k % 3 === 1) for (let i = (b.ny - 1) * b.nx * b.nz; i < b.ny * b.nx * b.nz; i++) { b.roof[i] = 0; b.roofO[i] = 0; }
  b.seeThrough = true; city.ensureDetail(b);
});
// plates landing kick up dust where they hit, and the heavy ones thud
const fragDust = (p, s, n, life) => { for (let k = 0; k < n && fx.dustBudget > 0; k++) { fx.dustBudget--; const q = s * (0.7 + Math.random() * 0.6); fx.dust.spawn(p.x + (Math.random() - 0.5) * s, p.y + 0.5, p.z + (Math.random() - 0.5) * s, (Math.random() - 0.5) * 1.5, 0.5 + Math.random(), (Math.random() - 0.5) * 1.5, q, q * 0.5, 0.55, life, 0.68, 0.63, 0.56, -0.05); } };
// cracking throws chips and a puff; at end of life a slab crumbles into dust where it lies
frags.onCrack = (p, f) => { fragDust(p, 2 + f.h.x * 0.5, 1, 4); for (let k = 0; k < 3 && fx.budget > 0; k++, fx.budget--) fx.debris.spawn(p.x, p.y + 0.5, p.z, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.25 + Math.random() * 0.4, fx.concrete((Math.random() - 0.5) * 0.15), 6); };
// crumbling is an emitter: while a slab shrinks, small dense puffs pour off random points on its
// surface, so what disappears turns into dust right where it was
const _fp = new THREE.Vector3();
let crumbleBudget = 0;
frags.onCrumble = (f) => { f.emit = 0; };
frags.onCrumbleTick = (f, dt) => {
  const area = f.h.x * f.h.z * 4;
  f.emit += dt * Math.min(40, 8 + area * 1.2);
  while (f.emit >= 1 && crumbleBudget > 0) {
    f.emit--; crumbleBudget--;
    const sc = Math.max(0.2, f.scale);
    _fp.set((Math.random() - 0.5) * 2 * f.h.x * sc, (Math.random() - 0.5) * 2 * f.h.y * sc, (Math.random() - 0.5) * 2 * f.h.z * sc).applyQuaternion(f.quat).add(f.pos);
    const q = 4 * (0.9 + Math.random() * 1.4 + Math.min(1.5, Math.sqrt(area) * 0.12));
    fx.dust.spawn(_fp.x, _fp.y, _fp.z, f.vel.x * 0.3 + (Math.random() - 0.5) * 0.8, f.vel.y * 0.2 + Math.random() * 0.5, f.vel.z * 0.3 + (Math.random() - 0.5) * 0.8, q, q * 0.35, 0.85, 1.8 + Math.random() * 1.6, 0.66, 0.62, 0.56, 0.4);
    if (Math.random() < 0.15 && fx.budget > 0) { fx.budget--; fx.debris.spawn(_fp.x, _fp.y, _fp.z, f.vel.x * 0.5, f.vel.y * 0.5, f.vel.z * 0.5, 0.12 + Math.random() * 0.2, fx.concrete((Math.random() - 0.5) * 0.15), 3); }
  }
};
frags.onImpact = (p, j, f) => {
  if (fx.dustBudget > 0 && Math.random() < 0.5) { fx.dustBudget--; const s = 3 + f.h.x * 0.6; fx.dust.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, s, s * 0.5, 0.5, 4 + Math.random() * 3, 0.68, 0.63, 0.56, -0.05); }
  if (j > 8 && Math.random() < 0.3) { const d = p.distanceTo(H.pos); if (d < 400) audio.debris(d, panOf(p.x, p.z)); }
};
const trams = new Trams(scene);
const port = new Port(scene, fx); // (the container port by the stadium)
const hero = new Hero(scene);
const audio = new Audio();
let frameN = 0, shardsWithMe = 0, lastSmashMs = -1e9;

// ground: a coarse grid over everything (15 m in the city, opening out to the horizon) plus a fine
// 7.5 m patch that follows the camera, so ripples and craters keep their shape where you are looking
const PATCH = 300, PSTEP = 7.5, groundHole = { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) };
let groundPatch = null;
{
  const coords = [];
  for (let x = 0; x <= 1395; x += 15) coords.push(x);
  for (let x = 1425; x <= 1800; x += 30) coords.push(x);
  let x = 1800, step = 30; while (x < 7000) { step *= 1.15; x += step; coords.push(Math.min(x, 7000)); }
  const axis = [...coords.slice(1).map((v) => -v).reverse(), ...coords];
  const n = axis.length, pos = new Float32Array(n * n * 3), idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; pos[o] = axis[i]; pos[o + 2] = axis[j]; pos[o + 1] = groundHeight(axis[i], axis[j]); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const ground = new THREE.Mesh(g, makeGroundMaterial(groundHole)); ground.receiveShadow = true; scene.add(ground);
  // fine patch
  const m = (2 * PATCH) / PSTEP, pp = new Float32Array((m + 1) * (m + 1) * 3), pi = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const o = (j * (m + 1) + i) * 3; pp[o] = -PATCH + i * PSTEP; pp[o + 2] = -PATCH + j * PSTEP; }
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = j * (m + 1) + i, b = a + m + 1; pi.push(a, b, a + 1, b, b + 1, a + 1); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setIndex(pi);
  groundPatch = new THREE.Mesh(pg, makeGroundMaterial()); groundPatch.receiveShadow = true; groundPatch.frustumCulled = false; scene.add(groundPatch);
  groundPatch.userData.cx = NaN;
}
function updateGroundPatch(cam) {
  // snap to the coarse grid so the patch edges sit on coarse vertices; stay inside the 15 m core
  const cx = Math.max(-1395 + PATCH, Math.min(1395 - PATCH, Math.round(cam.x / 15) * 15));
  const cz = Math.max(-1395 + PATCH, Math.min(1395 - PATCH, Math.round(cam.z / 15) * 15));
  const P = groundPatch;
  if (cx === P.userData.cx && cz === P.userData.cz) return;
  P.userData.cx = cx; P.userData.cz = cz;
  P.position.set(cx, 0, cz);
  const a = P.geometry.attributes.position;
  for (let k = 0; k < a.count; k++) a.array[k * 3 + 1] = groundHeight(cx + a.array[k * 3], cz + a.array[k * 3 + 2]);
  a.needsUpdate = true; P.geometry.computeVertexNormals(); P.geometry.computeBoundingSphere();
  groundHole.value.set(cx - PATCH, cz - PATCH, cx + PATCH, cz + PATCH);
}
// river and harbour water
let wavePatch = null;
{
  const wm = makeWaterMaterial();
  const pts = [], idx = [];
  const xs = []; for (let x = -7000; x <= 7000; x += 20) xs.push(x);
  xs.forEach((x, k) => { const z = riverZ(x); pts.push(x, WATER_Y, z - RIVER_HW - 10, x, WATER_Y, z + RIVER_HW + 10); if (k) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
  const river = new THREE.Mesh(g, wm); river.receiveShadow = true; scene.add(river);
  // the bay, out to the horizon: one sheet west of the coast and south of the city (it only shows where the ground
  // dips under it; kept off the city so a crater there never fills with sea)
  const sh = new THREE.Shape(); sh.moveTo(-40000, -560); sh.lineTo(-700, -560); sh.lineTo(-720, -640); sh.lineTo(coastX(40000), -40000); sh.lineTo(-40000, -40000); sh.closePath();
  const sea = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), wm); sea.position.y = WATER_Y - 0.02; scene.add(sea);
  const hg = new THREE.PlaneGeometry(HARBOUR[1] - HARBOUR[0] + 20, HARBOUR[3] - HARBOUR[2] + 20).rotateX(-Math.PI / 2);
  const h = new THREE.Mesh(hg, wm); h.position.set((HARBOUR[0] + HARBOUR[1]) / 2, WATER_Y + 0.02, (HARBOUR[2] + HARBOUR[3]) / 2); scene.add(h);
  // the wave patch: an 800 m grid that follows the kaiju while it is about, so its waves really rise and fall
  // (the flat water steps aside under it: see makeWaterMaterial)
  wavePatch = new THREE.Mesh(new THREE.PlaneGeometry(800, 800, 190, 190).rotateX(-Math.PI / 2), makeWaterMaterial(true));
  wavePatch.position.y = WATER_Y; wavePatch.visible = false; wavePatch.frustumCulled = false; wavePatch.receiveShadow = true; scene.add(wavePatch);
}
// is there any water under the patch? (sampled every 40 m over its 800 m, re-checked each 50 m the kaiju moves)
function wetNear(x, z) {
  const key = Math.round(x / 50) * 100003 + Math.round(z / 50); if (wetNear.key === key) return wetNear.v;
  let v = false; for (let i = -440; i <= 440 && !v; i += 40) for (let j = -440; j <= 440; j += 40) if (isWater(x + i, z + j)) { v = true; break; }
  wetNear.key = key; return (wetNear.v = v);
}
function updateWavePatch() {
  // (a 72k-triangle grid: on land with no water under it, it would only be drawn for nothing)
  const on = kaiju.state !== 'hidden' && kaiju.ready && wetNear(kaiju.x, kaiju.z);
  wavePatch.visible = on; U.patch.value.w = on ? 1 : 0; if (!on) return;
  const st = 800 / 190, x = Math.round(kaiju.x / st) * st, z = Math.round(kaiju.z / st) * st;
  wavePatch.position.x = x; wavePatch.position.z = z; U.patch.value.set(x, z, 400, 1);
}
// bridges
{
  const m = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.85 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x2d3034, roughness: 0.5, metalness: 0.6 });
  for (const [x, w] of [[200, 34], [-200, 26], [-620, 22], [520, 6]]) {
    const z = riverZ(x), len = RIVER_HW * 2 + 50;
    const d = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, len), m); d.position.set(x, -0.5, z); d.castShadow = d.receiveShadow = true; scene.add(d);
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, len), rail); r.position.set(x + s * (w / 2 - 0.2), 0.6, z); scene.add(r); }
    for (const dz of [-25, 0, 25]) { const p = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 8, 4), m); p.position.set(x, -5, z + dz); scene.add(p); }
  }
}
// lawns on the lots where mid-rise blocks were (see genCity): one mesh of flat quads, a gravel path across each
{
  const P = [], C = [], c = new THREE.Color();
  const quad = (x0, x1, z0, z1, y, col) => { P.push(x0, y, z0, x0, y, z1, x1, y, z0, x1, y, z0, x0, y, z1, x1, y, z1); for (let k = 0; k < 6; k++) C.push(col.r, col.g, col.b); };
  for (const [x0, x1, z0, z1] of LOTPARKS) {
    const y = groundHeight((x0 + x1) / 2, (z0 + z1) / 2) + 0.12, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    quad(x0 + 0.6, x1 - 0.6, z0 + 0.6, z1 - 0.6, y, c.setHSL(0.24 + Math.random() * 0.04, 0.42, 0.24 + Math.random() * 0.05));
    const g = c.setHSL(0.1, 0.18, 0.55);
    if (x1 - x0 > z1 - z0) quad(x0 + 0.6, x1 - 0.6, mz - 1.2, mz + 1.2, y + 0.03, g); else quad(mx - 1.2, mx + 1.2, z0 + 0.6, z1 - 0.6, y + 0.03, g);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.computeVertexNormals();
  const lawn = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  lawn.receiveShadow = true; scene.add(lawn);
}
// the banana stands (Captain Banana Pants touches one: the upgrades open) and the gravel path up to the Fitzroy one.
// The model ships as JSON plus base64 text (the host serves no binary); 2.5x its 4 m, so it reads from the air.
const STAND_S = 2.5, stands = BANANA_STANDS.map((b) => ({ ...b, y: groundHeight(b.x, b.z), root: new THREE.Group(), near: false }));
for (const b of stands) { b.root.position.set(b.x, b.y, b.z); b.root.rotation.y = b.face; b.root.scale.setScalar(STAND_S); scene.add(b.root); }
fetch('assets/bananastand-buf.txt').then((r) => r.text()).then((t) => {
  const st = atob(t.replace(/\s+/g, '')), u = new Uint8Array(st.length); for (let i = 0; i < st.length; i++) u[i] = st.charCodeAt(i);
  const blob = URL.createObjectURL(new Blob([u])), mgr = new THREE.LoadingManager(); mgr.setURLModifier((url) => (url.endsWith('bananastand.bin') ? blob : url));
  return new GLTFLoader(mgr).loadAsync('assets/bananastand.json');
}).then((g) => {
  g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
  stands.forEach((b, i) => b.root.add(i ? g.scene.clone() : g.scene));
}).catch((e) => console.warn('banana stand', e));
{
  // (a 5 m gravel ribbon laid on the ground along the path, a hair above it)
  const P = FITZ_PATH, pos = [], idx = [];
  P.forEach(([x, z], i) => {
    const [ax, az] = P[Math.max(0, i - 1)], [bx, bz] = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * 2.5, nz = (bx - ax) / L * 2.5;
    for (const sd of [-1, 1]) { const px = x + nx * sd, pz = z + nz * sd; pos.push(px, groundHeight(px, pz) + 0.06, pz); }
    if (i) { const a = 2 * i - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; scene.add(m);
}
// touching a stand (as Captain Banana Pants) opens the upgrades; it re-arms once he has stepped away
function standStep() {
  for (const b of stands) {
    const d = Math.hypot(H.pos.x - b.x, H.pos.z - b.z), on = d < 2.2 * STAND_S && H.pos.y < b.y + 4.4 * STAND_S;
    if (on && !b.near && !menuOpen) { toast('Banana stand! Upgrades'); atStand = true; toggleMenu(); }
    if (on) b.near = true; else if (d > 4 * STAND_S) b.near = false;
  }
}
// trees, street lamps, rooftop decor
const scatter = genScatter();
{
  const trunkG = new THREE.CylinderGeometry(0.25, 0.4, 5, 5).translate(0, 2.5, 0);
  const crownG = new THREE.IcosahedronGeometry(3.6, 0).translate(0, 7, 0);
  const n = scatter.trees.length;
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 }), n);
  const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  scatter.trees.forEach(([x, z, s], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6);
    m.compose(new THREE.Vector3(x, groundHeight(x, z), z), q, new THREE.Vector3(s, s * (0.85 + Math.random() * 0.4), s));
    trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m);
    crowns.setColorAt(i, c.setHSL(0.22 + Math.random() * 0.08, 0.45, 0.22 + Math.random() * 0.1));
  });
  for (const o of [trunks, crowns]) { o.castShadow = o === crowns; o.receiveShadow = true; scene.add(o); } // (a trunk's shadow falls under its crown's: not worth drawing)
  // street lamps along grid streets
  const lamps = [];
  for (const x of [-800, -600, -400, -200, 0, 200, 400, 600, 800]) for (let z = -630; z < 410; z += 30) for (const s of [-1, 1]) lamps.push([x + s * 16, z + 15]);
  for (const z of [400, 200, 0, -200, -400]) for (let x = -1380; x < 1240; x += 30) for (const s of [-1, 1]) lamps.push([x + 15, z + s * 16]);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 4).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: 0x33363a, roughness: 0.6, metalness: 0.5 }), lamps.length);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc27a, emissiveIntensity: 0 });
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 0.9).translate(0, 7.05, 0), headMat, lamps.length);
  lamps.forEach(([x, z], i) => { m.makeTranslation(x, 0, z); pole.setMatrixAt(i, m); head.setMatrixAt(i, m); });
  scene.add(pole, head);
  sky.lampMat = headMat;
}
// rooftop plant and landmark decor, tied to cells so they fall when the roof goes
const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
{ const parts = city.buildings.filter(b => b.decorKind === 'burjspire' || b.decorKind === 'burjwing'); for (const b of parts) b.group = parts; } // the Burj topples as one
let match = null; // the footy on the stadium field (see the stands below)
let beacons = null; // { mesh, phase[], rate[] }: each light blinks on its own clock
{
  // every roof ornament is an instance of a shared piece, tied to the cell it stands on
  const haloMat = new THREE.MeshStandardMaterial({ color: 0x223040, emissive: 0xcfe6ff, emissiveIntensity: 0, roughness: 0.4 });
  // aviation warning lights: unlit red, pushed past 1 so the bloom picks them up when lit
  sky.haloMat = haloMat;
  const KINDS = {
    plant: [new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x9a9893, roughness: 0.8, metalness: 0.2 })],
    metal: [new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.85 })],
    mast: [new THREE.CylinderGeometry(0.5, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.8, roughness: 0.3 })],
    pad: [new THREE.CylinderGeometry(1, 1, 1, 16), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.7 })],
    halo: [new THREE.BoxGeometry(1, 1, 1), haloMat],
    pyr: [new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ color: 0x6f8f86, roughness: 0.55, metalness: 0.5 })],
    stone: [new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xcdb48c, roughness: 0.9 })],
    beacon: [new THREE.SphereGeometry(0.5, 8, 6), beaconMat],
  };
  const pieces = Object.fromEntries(Object.keys(KINDS).map((k) => [k, []]));
  const put = (kind, b, cell, lx, ly, lz, sx, sy, sz, rot = 0) => pieces[kind].push({ b, cell, lx, ly, lz, sx, sy, sz, rot });
  for (const b of city.buildings) {
    if (b.styles[0].style === 5 || b.H < 14) continue;
    const boxes = b.boxes;
    let hi = 0; for (let k = 1; k < boxes.length; k++) if (boxes[k][3] > boxes[hi][3]) hi = k;
    boxes.forEach((bx, k) => {
      const y = bx[3], top = y * b.ch, w = (bx[1] - bx[0]) * b.cw, d = (bx[5] - bx[4]) * b.cd;
      const cellAt = (lx, lz) => ((y - 1) * b.nz + Math.min(bx[5] - 1, Math.floor(lz / b.cd))) * b.nx + Math.min(bx[1] - 1, Math.floor(lx / b.cw));
      const x0 = bx[0] * b.cw, z0 = bx[4] * b.cd, cx = x0 + w / 2, cz = z0 + d / 2;
      // plant on lower roofs and on the main roof unless an ornament takes it
      const kind = k === hi ? b.decorKind : null;
      if (b.styles[0].style !== 3 && kind !== 'helipad' && kind !== 'pyramid' && b.decorKind !== 'swfc' && b.decorKind !== 'stand' && b.decorKind !== 'burjwing' && b.decorKind !== 'burjspire') { // (no plant on the SWFC's stair-stepped curves)
        const n = 1 + ((b.id + k) % 3);
        for (let j = 0; j < n; j++) {
          const lx = x0 + w * (0.2 + 0.6 * (((b.id * 13 + j * 7 + k) % 10) / 10)), lz = z0 + d * (0.2 + 0.6 * (((b.id * 3 + j * 5 + k) % 10) / 10));
          const pw = Math.min(w * 0.4, 3 + ((b.id + j) % 4)), pd = Math.min(d * 0.4, 3 + ((b.id * j) % 3)), ph = 1.5 + ((b.id + j) % 3);
          put('plant', b, cellAt(lx, lz), lx, top + ph / 2, lz, pw, ph, pd);
        }
      }
      // red warning lights on the corners of the top roof of some tall towers
      if (k === hi && b.H > 130 && (b.id * 7) % 10 < 7) {
        const e = 0.6;
        for (const [lx, lz] of [[x0 + e, z0 + e], [x0 + w - e, z0 + e], [x0 + e, z0 + d - e], [x0 + w - e, z0 + d - e]]) put('beacon', b, cellAt(lx, lz), lx, top + 1.1, lz, 1.8, 1.8, 1.8);
      }
      if (k !== hi || !kind) return;
      const c = cellAt(cx, cz);
      if (kind === 'twinmast') {
        for (const f of [0.3, 0.7]) { const lx = x0 + w * f; put('plant', b, cellAt(lx, cz), lx, top + 2, cz, 5, 4, 5); put('mast', b, cellAt(lx, cz), lx, top + 44, cz, 1.6, 80, 1.6); }
      } else if (kind === 'mast') { const h = 18 + (b.id % 5) * 6; put('plant', b, c, cx, top + 2, cz, 5, 4, 5); put('mast', b, c, cx, top + 4 + h / 2, cz, 1, h, 1); }
      else if (kind === 'helipad') { const r = Math.min(w, d) * 0.42; put('pad', b, c, cx, top + 0.9, cz, r, 0.5, r); put('halo', b, c, cx, top + 1.2, cz, r * 1.3, 0.1, 0.3); put('halo', b, c, cx, top + 1.2, cz, 0.3, 0.1, r * 1.3); }
      else if (kind === 'fins' || kind === 'halo') {
        const h = kind === 'fins' ? 6 + (b.id % 4) * 2 : 1.2, m = kind === 'fins' ? 'metal' : 'halo';
        for (const [lx, lz, sx, sz] of [[cx, z0 + 0.2, w, 0.4], [cx, z0 + d - 0.2, w, 0.4], [x0 + 0.2, cz, 0.4, d], [x0 + w - 0.2, cz, 0.4, d]]) put(m, b, cellAt(Math.min(lx, x0 + w - 0.1), Math.min(lz, z0 + d - 0.1)), lx, top + h / 2, lz, sx, h, sz);
        if (kind === 'fins') for (let t = 0; t < 4; t++) { const lx = x0 + w * (t + 0.5) / 4; put('metal', b, cellAt(lx, cz), lx, top + h / 2, cz, 0.3, h, d * 0.96); }
      } else if (kind === 'pyramid') { const s = Math.min(w, d); put('pyr', b, c, cx, top + s * 0.22, cz, s, s * 0.44, s); }
      else if (kind === 'parapet') {
        for (const [lx, lz, sx, sz] of [[cx, z0 + 0.25, w, 0.5], [cx, z0 + d - 0.25, w, 0.5], [x0 + 0.25, cz, 0.5, d], [x0 + w - 0.25, cz, 0.5, d]]) put('stone', b, cellAt(Math.min(lx, x0 + w - 0.1), Math.min(lz, z0 + d - 0.1)), lx, top + 0.7, lz, sx, 1.4, sz);
        if (w > 10) put('stone', b, cellAt(cx, z0 + 0.3), cx, top + 1.8, z0 + 0.3, Math.min(8, w * 0.35), 2.2, 0.6);
      }
    });
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0);
  for (const k in pieces) {
    const L = pieces[k];
    if (!L.length) continue;
    const im = new THREE.InstancedMesh(KINDS[k][0], KINDS[k][1], L.length);
    L.forEach((r, i) => {
      const p = r.b.toWorld(r.lx, r.ly, r.lz, new THREE.Vector3());
      m.compose(p, q.setFromAxisAngle(UPV, r.b.yaw + r.rot), new THREE.Vector3(r.sx, r.sy, r.sz)); im.setMatrixAt(i, m);
      r.b.decor.push({ cell: r.cell, alive: true, inst: i, mesh: im, p });
    });
    if (k === 'beacon') {
      beacons = { mesh: im, phase: L.map(() => Math.random()), rate: L.map(() => 1 / (2.2 + Math.random() * 0.5)) };
      for (let i = 0; i < L.length; i++) im.setColorAt(i, new THREE.Color(0.18, 0.01, 0.01));
    }
    im.castShadow = k !== 'halo' && k !== 'beacon'; im.receiveShadow = k !== 'beacon'; scene.add(im);
  }
  // curved facade pieces, one per floor, drawn with the building's own facade (the shell material, fed the same
  // per-piece style data as the walls) so windows and floor lines run round the curve. Each piece fills a box in
  // building space ({ b, st, x, y, z: low corner; dx, dy, dz: size; cell: the cell it hangs on }); its geometry
  // already faces the right way inside a unit cube, so one instanced mesh per geometry.
  const facadePieces = (geo, L, ride = false, mat = mats.shell) => {
    if (!L.length) return;
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), ss = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0);
    const g = geo.clone(), n = L.length, sa = new Float32Array(n * 4), sb = new Float32Array(n * 4), dm = new Float32Array(n * 3), of = new Float32Array(n * 4);
    const im = new THREE.InstancedMesh(g, mat, n);
    L.forEach((r, i) => {
      const b = r.b, S = b.styles[r.st] || b.styles[0];
      sa.set([b.ch, S.bw, S.ww, S.wh], i * 4); sb.set([S.seed, S.style, S.glass, S.frame], i * 4);
      dm.set([r.dx, r.dy, r.dz], i * 3); of.set([r.x, r.y, r.z, b.H], i * 4);
      b.toWorld(r.x + r.dx / 2, r.y + r.dy / 2, r.z + r.dz / 2, vv);
      im.setMatrixAt(i, mm.compose(vv, qq.setFromAxisAngle(UPY, b.yaw), ss.set(r.dx, r.dy, r.dz)));
      b.decor.push({ cell: r.cell, alive: true, inst: i, mesh: im, p: vv.clone(), ride: ride ? { geo, mat, sa: sa.slice(i * 4, i * 4 + 4), sb: sb.slice(i * 4, i * 4 + 4), of: of.slice(i * 4, i * 4 + 4), d: [r.dx, r.dy, r.dz] } : null });
    });
    g.setAttribute('aSA', new THREE.InstancedBufferAttribute(sa, 4)); g.setAttribute('aSB', new THREE.InstancedBufferAttribute(sb, 4));
    g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dm, 3)); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(of, 4));
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    scene.add(im);
  };
  {
    // cut corners on black-glass towers: a quarter-round in each notch, hung on the cell beside it
    const quads = [[0, -0.5, -0.5], [Math.PI, 0.5, 0.5], [Math.PI / 2, -0.5, 0.5], [-Math.PI / 2, 0.5, -0.5]];
    const lists = quads.map(() => []);
    for (const b of city.buildings) for (const [x0, x1, y0, y1, z0, z1, st] of b.roundBoxes || []) {
      const cells = [[x1 - 1, z1 - 1, x1 - 2, z1 - 1], [x0, z0, x0 + 1, z0], [x1 - 1, z0, x1 - 2, z0], [x0, z1 - 1, x0 + 1, z1 - 1]];
      cells.forEach(([ix, iz, nx2, nz2], q) => { for (let y = y0; y < y1; y++) lists[q].push({ b, st, x: ix * b.cw, y: y * b.ch, z: iz * b.cd, dx: b.cw, dy: b.ch, dz: b.cd, cell: (y * b.nz + nz2) * b.nx + nx2 }); });
    }
    // the Burj core above its wings: each corner's notch filled with a quarter-round from where that wing ends to
    // ~600 m; these ride with falling sections like the lobes. Corners in the same order as quads.
    const rides = quads.map(() => []), tops = [];
    for (const b of city.buildings) if (b.decorKind === 'burjspire') {
      [[2, 2, 1, 2], [0, 0, 1, 0], [2, 0, 1, 0], [0, 2, 1, 2]].forEach(([ix, iz, nx2, nz2], q) => {
        for (let y = BURJ_CORNER[q]; y < 158; y++) rides[q].push({ b, st: 0, x: ix * b.cw, y: y * b.ch, z: iz * b.cd, dx: b.cw, dy: b.ch, dz: b.cd, cell: (y * b.nz + nz2) * b.nx + nx2 });
      });
      // the slim section: a cylinder round the single cell, per floor (it hides the square cell inside it)
      const r = b.cw * 0.72;
      for (let y = 158; y < b.ny; y++) tops.push({ b, st: 0, x: 1.5 * b.cw - r, y: y * b.ch, z: 1.5 * b.cd - r, dx: 2 * r, dy: b.ch, dz: 2 * r, cell: (y * b.nz + 1) * b.nx + 1 });
    }
    quads.forEach(([rot, tx, tz], q) => {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false, 0, Math.PI / 2).rotateY(rot).translate(tx, 0, tz);
      facadePieces(geo, lists[q], true); facadePieces(geo, rides[q], true); // (cut corners ride with falling sections too, until their own floor is crushed)
    });
    facadePieces(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), tops, true);
    // Burj wing tips: a rounded lobe past the tip of every floor, so the Y reads soft; it steps back with the tip
    const lobes = [];
    for (const b of city.buildings) if (b.decorKind === 'burjwing') for (const [, n, y0, y1] of b.boxes)
      for (let y = y0; y < y1; y++) lobes.push({ b, st: 0, x: n * b.cw, y: y * b.ch, z: 0, dx: b.D / 2, dy: b.ch, dz: b.D, cell: (y * b.nz + (y & 1)) * b.nx + n - 1 });
    // (with a flat back, so a lobe never shows hollow where the wing behind it has gone)
    facadePieces(new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI).scale(2, 1, 1).translate(-0.5, 0, 0), lobes, true);
    // its flat back is plain concrete (no windows), seen only where the wing behind it has gone
    facadePieces(new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2).translate(-0.5, 0, 0), lobes, true, new THREE.MeshStandardMaterial({ color: 0x8e8b85, roughness: 0.9 }));
  }
  // Burj lobes ride with the section that breaks off (and with any piece that breaks off that), so the round
  // tips stay on until their own floor is crushed. Each move builds one small instanced mesh on the new block,
  // in building-local space (the block's detail group sits at -com inside its rotated outer group).
  city.onCellsMoved = (src, moved, blk) => {
    const recs = src.decor ? src.decor : src.riders;
    if (!recs || !recs.some(d => d.alive && d.ride)) return;
    const map = new Map(); for (let k = 0; k < moved.length; k += 2) map.set(moved[k], moved[k + 1]);
    const all = recs.filter(d => d.alive && d.ride && map.has(d.cell));
    if (!all.length) return;
    blk.riders = blk.riders || [];
    for (const gk of new Set(all.map(d => d.ride.geo))) { const take = all.filter(d => d.ride.geo === gk); // one mesh per piece shape
    const n = take.length, geo = take[0].ride.geo.clone();
    const sa = new Float32Array(n * 4), sb = new Float32Array(n * 4), dm = new Float32Array(n * 3), of = new Float32Array(n * 4);
    const im = new THREE.InstancedMesh(geo, take[0].ride.mat || mats.shell, n), mm = new THREE.Matrix4(), q0 = new THREE.Quaternion(), vv = new THREE.Vector3(), ss = new THREE.Vector3();
    take.forEach((d, k) => {
      d.alive = false; d.mesh.setMatrixAt(d.inst, _zero); d.mesh.instanceMatrix.needsUpdate = true;
      const R = d.ride;
      sa.set(R.sa, k * 4); sb.set(R.sb, k * 4); of.set(R.of, k * 4); dm.set(R.d, k * 3);
      im.setMatrixAt(k, mm.compose(vv.set(R.of[0] + R.d[0] / 2, R.of[1] + R.d[1] / 2, R.of[2] + R.d[2] / 2), q0, ss.set(R.d[0], R.d[1], R.d[2])));
      blk.riders.push({ cell: map.get(d.cell), alive: true, inst: k, mesh: im, ride: R });
    });
    geo.setAttribute('aSA', new THREE.InstancedBufferAttribute(sa, 4)); geo.setAttribute('aSB', new THREE.InstancedBufferAttribute(sb, 4));
    geo.setAttribute('aDim', new THREE.InstancedBufferAttribute(dm, 3)); geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(of, 4));
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.userData.ownGeo = true;
    const grp = new THREE.Group(); grp.position.copy(blk.com).negate(); grp.add(im); blk.outer.add(grp);
    }
  };
  // stadium stands: each tier of each segment carries a sloped crowd panel (rows of seats, nearly all full),
  // laid on the line from the step behind to this step, so the stepped boxes read as a smooth rake. One panel per
  // cell across, tied to the cell it rests on, so the crowd goes with the concrete.
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx2 = cv.getContext('2d');
    cx2.fillStyle = '#2a2d33'; cx2.fillRect(0, 0, 128, 128);
    const shirts = ['#b8202a', '#c8323a', '#1d3f9a', '#24418f', '#0d1b3d', '#e8e4da', '#d9d2c0', '#7a1418', '#3a5fc2', '#f0c419', '#555a62'];
    const skin = ['#e0b896', '#c89470', '#8d5a3c', '#f1cfae', '#5a3a28'];
    for (let r = 0; r < 10; r++) {
      const y = r * 12.8;
      cx2.fillStyle = '#4a4f58'; cx2.fillRect(0, y + 10.5, 128, 2.3); // the step edge
      for (let c = 0; c < 16; c++) {
        if (Math.random() < 0.08) continue; // the odd empty seat
        const x = c * 8 + 1 + Math.random() * 1.5;
        cx2.fillStyle = shirts[(Math.random() * shirts.length) | 0]; cx2.fillRect(x, y + 4.5, 6, 6);
        cx2.fillStyle = skin[(Math.random() * skin.length) | 0]; cx2.fillRect(x + 1.5, y + 1, 3, 3.5);
      }
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    const crowdMat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    const L = [];
    for (const b of city.buildings) if (b.decorKind === 'stand') {
      const tops = []; for (const bx of b.boxes) tops[bx[4]] = bx[3];
      for (let j = 1; j < tops.length; j++) for (let i = 0; i < b.nx; i++)
        L.push({ b, i, j, ya: tops[j - 1], yb: tops[j], cell: ((tops[j] - 1) * b.nz + j) * b.nx + i });
    }
    // unit panel: x across [-.5,.5], z down the rake [0,1]; uv repeats a 7 m tile of seats
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const im = new THREE.InstancedMesh(g, crowdMat, L.length);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), X = new THREE.Vector3(), N = new THREE.Vector3(), M4 = new THREE.Matrix4();
    L.forEach((r, k) => {
      const b = r.b, lx = (r.i + 0.5) * b.cw;
      b.toWorld(lx, r.ya * b.ch + 0.15, r.j * b.cd, A); b.toWorld(lx, r.yb * b.ch + 0.15, (r.j + 1) * b.cd, B);
      b.toWorld(lx + b.cw * 1.02, 0, 0, X); X.sub(b.toWorld(lx, 0, 0, N));
      B.sub(A); N.crossVectors(B, X).normalize(); if (N.y < 0) N.negate();
      M4.makeBasis(X, N, B).setPosition(A);
      im.setMatrixAt(k, M4);
      b.decor.push({ cell: r.cell, alive: true, inst: k, mesh: im, p: A.clone(), onKill: () => match && (match.panic = true) });
    });
    im.receiveShadow = true; im.frustumCulled = false; scene.add(im);

    // the roof: a cantilevered canopy off the top of the back wall, reaching two thirds of the way over the
    // seats and kicking up toward the field (MCG-style), with a dark fascia on its lip. Tied per cell to the
    // back wall's top floor, so it falls with the wall.
    const RL = [];
    for (const b of city.buildings) if (b.decorKind === 'stand') { const top = b.boxes[0][3]; for (let i = 0; i < b.nx; i++) RL.push({ b, i, top }); }
    const roofG = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    const roof = new THREE.InstancedMesh(roofG, new THREE.MeshStandardMaterial({ color: 0xdfe2e6, roughness: 0.55, metalness: 0.35 }), RL.length);
    const lip = new THREE.InstancedMesh(roofG, new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6, metalness: 0.3 }), RL.length);
    const Y = new THREE.Vector3();
    RL.forEach((r, k) => {
      const b = r.b, lx = (r.i + 0.5) * b.cw, y0 = r.top * b.ch + 0.6, reach = b.D * 0.66;
      b.toWorld(lx, y0, -1, A); b.toWorld(lx, y0 + 5, reach, B);
      b.toWorld(lx + b.cw * 1.1, 0, 0, X); X.sub(b.toWorld(lx, 0, 0, N));
      B.sub(A); Y.set(0, 0.9, 0);
      roof.setMatrixAt(k, M4.makeBasis(X, Y, B).setPosition(A));
      const tip = A.clone().add(B);
      lip.setMatrixAt(k, M4.makeBasis(X, Y.set(0, 2.2, 0), B.normalize().multiplyScalar(0.7)).setPosition(tip.x, tip.y - 1.1, tip.z));
      const cell = ((r.top - 1) * b.nz + 0) * b.nx + r.i;
      b.decor.push({ cell, alive: true, inst: k, mesh: roof, p: tip.clone() }, { cell, alive: true, inst: k, mesh: lip, p: tip.clone() });
    });
    for (const m of [roof, lip]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }

    // the match: red and blue dots chasing a ball, drawn into a small canvas laid over the field ~12 times a second
    if (L.length) {
      const FW = 156, FD = 120, PX = 2.5; // field size (m) and canvas pixels per metre
      const mc = document.createElement('canvas'); mc.width = FW * PX; mc.height = FD * PX;
      const g2 = mc.getContext('2d');
      const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(FW, FD).rotateX(-Math.PI / 2),
        new THREE.MeshLambertMaterial({ map: mt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      plane.position.set(STADIUM.x, groundHeight(STADIUM.x, STADIUM.z) + 0.2, STADIUM.z); plane.receiveShadow = true;
      scene.add(plane);
      const rnd = (a) => (Math.random() * 2 - 1) * a;
      const inField = (x, z, m = 0.82) => (x / 78) ** 2 + (z / 60) ** 2 < m * m;
      const players = [];
      for (let t = 0; t < 2; t++) for (let k = 0; k < 18; k++) {
        let hx, hz; do { hx = rnd(70); hz = rnd(52); } while (!inField(hx, hz, 0.8));
        players.push({ team: t, hx, hz, x: hx, z: hz, sp: 5 + Math.random() * 3, chase: k < 3 });
      }
      const ball = { x: 0, z: 0, tx: 0, tz: 0, v: 0, hold: 0 };
      let acc = 0, gone = 0;
      match = { panic: false, update(dt, cam) {
        if (gone > 4) { plane.visible = false; return; }
        if (cam && Math.hypot(cam.x - STADIUM.x, cam.z - STADIUM.z) > 700) return; // too far to see the players: hold the last frame
        acc += dt; if (acc < 1 / 12) return; dt = acc; acc = 0;
        if (this.panic) gone += dt;
        // the ball: held a moment, then kicked or handballed somewhere new
        if ((ball.hold -= dt) <= 0 && !this.panic) {
          let tx, tz; do { tx = ball.x + rnd(55); tz = ball.z + rnd(45); } while (!inField(tx, tz, 0.85));
          ball.tx = tx; ball.tz = tz; ball.hold = 1.2 + Math.random() * 2.5;
        }
        ball.x += (ball.tx - ball.x) * Math.min(1, dt * 2.2); ball.z += (ball.tz - ball.z) * Math.min(1, dt * 2.2);
        for (const p of players) {
          let tx, tz, sp = p.sp;
          if (this.panic) { const l = Math.hypot(p.x, p.z) || 1; tx = p.x / l * 200; tz = p.z / l * 200; sp *= 1.6; } // run for the exits
          else if (p.chase) { tx = ball.tx; tz = ball.tz; }
          else { tx = p.hx * 0.6 + ball.x * 0.4 + rnd(6); tz = p.hz * 0.6 + ball.z * 0.4 + rnd(6); }
          const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz);
          if (l > 0.5) { const s = Math.min(l, sp * dt); p.x += dx / l * s; p.z += dz / l * s; }
        }
        g2.clearRect(0, 0, mc.width, mc.height);
        g2.globalAlpha = this.panic ? Math.max(0, 1 - gone / 4) : 1;
        for (const p of players) {
          g2.fillStyle = p.team ? '#3a74ff' : '#ff2b2b';
          g2.beginPath(); g2.arc((p.x + FW / 2) * PX, (p.z + FD / 2) * PX, 4, 0, 6.283); g2.fill();
        }
        if (!this.panic) { g2.fillStyle = '#f4e9c8'; g2.beginPath(); g2.arc((ball.x + FW / 2) * PX, (ball.z + FD / 2) * PX, 1.8, 0, 6.283); g2.fill(); }
        mt.needsUpdate = true;
      } };
    }
  }
  // landmarks
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a83a, roughness: 0.3, metalness: 0.9 });
  const copper = new THREE.MeshStandardMaterial({ color: 0x5f8f7a, roughness: 0.6, metalness: 0.4 });
  const ochre = new THREE.MeshStandardMaterial({ color: 0xc9944e, roughness: 0.8 });
  for (const b of city.buildings) {
    if (!b.decorKind) continue;
    const addDecor = (mesh, lx, lz, cellY, p = mesh.position) => {
      const ix = Math.min(b.nx - 1, Math.floor(lx / b.cw)), iz = Math.min(b.nz - 1, Math.floor(lz / b.cd));
      scene.add(mesh); mesh.castShadow = true;
      b.decor.push({ cell: (cellY * b.nz + iz) * b.nx + ix, alive: true, obj: mesh, p: p.clone() });
    };
    if (b.decorKind === 'station') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), copper);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 6, 20), ochre);
      const g = new THREE.Group(); g.add(drum); dome.position.y = 3; g.add(dome);
      g.position.set(b.x0 + b.W - 14, b.H + 3, b.z0 + 14);
      addDecor(g, b.W - 14, 14, b.ny - 1);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(7, 16, 7), ochre); tower.position.set(b.x0 + b.W * 0.42, b.H + 8, b.z0 + 6);
      addDecor(tower, b.W * 0.42, 6, b.ny - 1);
    } else if (b.decorKind === 'spire') {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.6, 40, 6), new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.8, roughness: 0.3 }));
      sp.position.set(b.x0 + b.W / 2, b.H + 20, b.z0 + b.D / 2); addDecor(sp, b.W / 2, b.D / 2, b.ny - 1);
    } else if (b.decorKind === 'redstripe') {
      // Eureka's red stripe, in pieces of six floors so it breaks away with the facade behind it
      const red = new THREE.MeshStandardMaterial({ color: 0xb3241c, roughness: 0.4, metalness: 0.2 });
      const top = b.boxes[0][3], lx = b.W + 0.25, lz = b.D * 0.62;
      for (let y = 0; y < top; y += 6) {
        const n = Math.min(6, top - y), seg = new THREE.Mesh(new THREE.BoxGeometry(0.5, n * b.ch - 0.1, 3.2), red);
        seg.position.copy(b.toWorld(lx, (y + n / 2) * b.ch, lz, new THREE.Vector3())); seg.rotation.y = b.yaw;
        addDecor(seg, b.W - 0.1, lz, y + (n >> 1));
      }
    } else if (b.decorKind === 'fans') {
      // 270 Park's base: the tower stands on fans. Each fan springs from one foot set in by the lobby glass and
      // spreads its struts out to the edge of the slab overhead; dark sloped soffit panels fill between the struts.
      // Fans on the long faces, the ends and the corners; a canopy over each main entrance. One mesh per material
      // per fan, and each fan falls with the slab cell it holds.
      const steel = new THREE.MeshStandardMaterial({ color: 0x6e5a44, roughness: 0.4, metalness: 0.85 });
      const soffit = new THREE.MeshStandardMaterial({ color: 0x4a4036, roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide });
      const canopyM = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.5, metalness: 0.3 });
      const up = new THREE.Vector3(0, 1, 0), yT = b.boxes[0][3] * b.ch, cy = b.boxes[0][3];
      const L = (x, y, z) => b.toWorld(x, y, z, new THREE.Vector3());
      const strut = (a, c, t) => { const d = c.clone().sub(a), g = new THREE.BoxGeometry(t, d.length(), t); return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 1, 1))); };
      const fan = (fx, fz, heads, extra) => {
        const foot = L(fx, 0, fz), knee = L(fx, 4, fz), hs = heads.map(([x, z]) => L(x, yT - 0.2, z));
        const parts = [strut(foot, knee, 2.4), ...hs.map((h) => strut(knee, h, 1.2))];
        const tri = [];
        for (let k = 0; k + 1 < hs.length; k++) tri.push(...knee.toArray(), ...hs[k].toArray(), ...hs[k + 1].toArray());
        const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); tg.computeVertexNormals();
        const g = new THREE.Group(), m1 = new THREE.Mesh(mergeGeometries(parts), steel), m2 = new THREE.Mesh(tg, soffit);
        m1.castShadow = true; g.add(m1, m2); if (extra) g.add(extra);
        const hx = heads.reduce((a, h) => a + h[0], 0) / heads.length, hz = heads.reduce((a, h) => a + h[1], 0) / heads.length;
        addDecor(g, Math.min(b.W - 0.1, Math.max(0.1, hx)), Math.min(b.D - 0.1, Math.max(0.1, hz)), cy, foot);
      };
      const W = b.W, D = b.D, e = 0.6, lx0 = b.boxes[0][0] * b.cw, lx1 = b.boxes[0][1] * b.cw, lz0 = b.boxes[0][4] * b.cd, lz1 = b.boxes[0][5] * b.cd;
      const spread = (c, n, half) => Array.from({ length: n }, (_, k) => c - half + (2 * half * k) / (n - 1));
      for (const [fz, hz] of [[lz0 - 2, e], [lz1 + 2, D - e]]) {
        for (const fx of [W * 0.25, W * 0.5, W * 0.75]) {
          let canopy = null;
          if (fx === W * 0.5) { canopy = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 7), canopyM); canopy.position.copy(L(fx, 6.5, fz < D / 2 ? lz0 - 3.5 : lz1 + 3.5)); canopy.rotation.y = b.yaw; }
          fan(fx, fz, spread(fx, 6, 7.6).map((x) => [x, hz]), canopy);
        }
      }
      for (const [fx, hx] of [[lx0 - 2, e], [lx1 + 2, W - e]]) for (const fz of [D * 0.38, D * 0.62]) fan(fx, fz, spread(fz, 4, 6.5).map((z) => [hx, z]));
      for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { // corners: one fan reaching both faces
        const cx = sx ? W - e : e, cz = sz ? D - e : e, ix = sx ? -1 : 1, iz = sz ? -1 : 1;
        fan(cx + ix * 9, cz + iz * 13, [[cx + ix * 13, cz], [cx + ix * 5, cz], [cx, cz], [cx, cz + iz * 7], [cx, cz + iz * 15]]);
      }
      // bronze diamonds on the stepped ends (west and east faces) of the shaft and every tier
      const bronze = new THREE.MeshStandardMaterial({ color: 0x8c6a44, roughness: 0.35, metalness: 0.85 });
      const bar = (a, c) => { const dir = c.clone().sub(a), Ln = dir.length(), m = new THREE.Mesh(new THREE.BoxGeometry(1.4, Ln, 0.7), bronze); m.position.copy(a).addScaledVector(dir, 0.5); m.quaternion.setFromUnitVectors(up, dir.normalize()); m.castShadow = true; return m; };
      const Wp = (lx, ly, lz) => b.toWorld(lx, ly, lz, new THREE.Vector3());
      for (const bx of b.boxes) {
        if (bx === b.boxes[0]) continue; // not the lobby
        const za = bx[4] * b.cd + 0.6, zb = bx[5] * b.cd - 0.6, zm = (za + zb) / 2, ya = bx[2] * b.ch + 0.3, yb = bx[3] * b.ch - 0.3, ym = (ya + yb) / 2, e = 0.45;
        const cy = (bx[2] + bx[3]) >> 1;
        for (const [fx, cx] of [[bx[0] * b.cw - e, bx[0] * b.cw + 0.1], [bx[1] * b.cw + e, bx[1] * b.cw - 0.1]]) {
          const g = new THREE.Group(), B = Wp(fx, ya, zm), Lf = Wp(fx, ym, za), T = Wp(fx, yb, zm), R = Wp(fx, ym, zb);
          g.add(bar(B, Lf), bar(Lf, T), bar(T, R), bar(R, B));
          addDecor(g, cx, zm, cy, Wp(fx, ym, zm)); // tied to a cell of this tier
        }
      }
    } else if (b.decorKind === 'burjspire') {
      // the top: a slim tapering mast off the last cell (~670 to ~770 m), then the needle to 828 m, with a red light
      const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.85, roughness: 0.25 });
      const g = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 96, 8), steel); mast.position.y = 48; g.add(mast);
      const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 2.2, 60, 6), steel); needle.position.y = 126; g.add(needle);
      const red = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2010, emissiveIntensity: 2.5 }));
      red.position.y = 156.5; g.add(red);
      g.traverse(o => { o.castShadow = true; });
      g.position.copy(b.toWorld(b.W / 2, b.H, b.D / 2, new THREE.Vector3()));
      addDecor(g, b.W / 2, b.D / 2, b.ny - 1);
      // the podium: a low grey concrete slab in the tower's own Y shape, larger than the tower, with a pool
      // on the ground in each V. Decoration only, and it stays when the tower falls.
      const c = b.toWorld(b.W / 2, 0, b.D / 2, new THREE.Vector3());
      const sh = new THREE.Shape(), arm = 11.25 + 12, reach = 10.5 + 31.5 + 11.25 + 6;
      const pts = [];
      for (let k = 0; k < 3; k++) {
        const th = Math.PI / 2 + k * 2 * Math.PI / 3, ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
        pts.push([ux * 16 - vx * arm, uz * 16 - vz * arm], [ux * reach - vx * arm, uz * reach - vz * arm], [ux * (reach + arm) , uz * (reach + arm)], [ux * reach + vx * arm, uz * reach + vz * arm], [ux * 16 + vx * arm, uz * 16 + vz * arm]);
      }
      pts.forEach(([x, z], k) => k ? sh.lineTo(x, -z) : sh.moveTo(x, -z));
      const slabG = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false }).rotateX(-Math.PI / 2);
      const slab = new THREE.Mesh(slabG, new THREE.MeshStandardMaterial({ color: 0x9a9893, roughness: 0.9 }));
      slab.position.set(c.x, groundHeight(c.x, c.z) - 0.4, c.z); slab.receiveShadow = true; scene.add(slab);
      const poolM = new THREE.MeshStandardMaterial({ color: 0x1fd6d0, emissive: 0x0a5f5c, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.05 }); // bright turquoise
      for (let k = 0; k < 3; k++) {
        const th = Math.PI / 2 + Math.PI / 3 + k * 2 * Math.PI / 3; // the V's bisectors
        const pool = new THREE.Mesh(new THREE.CircleGeometry(13, 20).rotateX(-Math.PI / 2), poolM);
        const px = c.x + Math.cos(th) * 44, pz = c.z + Math.sin(th) * 44; pool.position.set(px, groundHeight(px, pz) + 0.08, pz); pool.receiveShadow = true; scene.add(pool);
      }
    } else if (b.decorKind === 'star') {
      const y = Math.floor(b.ny * 0.72);
      const star = new THREE.Group();
      for (let k = 0; k < 8; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(2, 14, 26), gold); f.rotation.y = (k / 8) * Math.PI; star.add(f); }
      star.position.set(b.x0 + b.W / 2, y * b.ch, b.z0 + b.D / 2);
      addDecor(star, b.W / 2, b.D / 2, y);
    }
  }
}
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
city.onDecor = (d) => {
  if (!d.alive) return;
  d.alive = false;
  if (d.mesh) { d.mesh.setMatrixAt(d.inst, _zero); d.mesh.instanceMatrix.needsUpdate = true; }
  if (d.obj) d.obj.removeFromParent();
  if (d.onKill) d.onKill();
  for (let k = 0; k < 4; k++) fx.debris.spawn(d.p.x, d.p.y, d.p.z, (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, 0.8 + Math.random() * 1.5, fx.concrete(0), 10);
};
// left-right place of a sound from the camera (-1 left .. 1 right): how far the source sits along the camera's
// right-hand side, scaled so nothing goes hard into one ear
const _pr = new THREE.Vector3();
function panOf(x, z) { _pr.setFromMatrixColumn(camera.matrixWorld, 0); const dx = x - camera.position.x, dz = z - camera.position.z, l = Math.hypot(dx, dz) || 1; return 0.75 * (dx * _pr.x + dz * _pr.z) / l; }
// a crane hit: the metal clank only (its strain and crack piled up into clipping)
port.onCraneHit = (p, sp) => { const d = p.distanceTo(H.pos), pn = panOf(p.x, p.z); audio.clank(Math.min(0.7, 0.25 + sp / 250), d, pn); fx.sparks(p, 14, 1, 0.75, 0.4, 18, 0.7); if (d < 60) shake = Math.max(shake, 0.35); };
port.onCraneFall = (p) => { const d = p.distanceTo(H.pos), pn = panOf(p.x, p.z); audio.clap(1.5, d, pn); audio.strain(1.5, d, 2.5, pn); if (d < 400) shake = Math.max(shake, 0.8 * (1 - d / 400)); };
port.onCarve = (p, r, v) => { city.fx.carKeep = 0.5; const n = city.smash(p, r, v, 1); city.fx.carKeep = 0; return n; };
// two playable kaiju, loaded on first use: Crestback (K: it rises in the harbour basin) and Cinder, the gecko, who
// turns up on the shore at the same time. `kaiju` is whichever one you are (or Crestback, as Captain Banana Pants).
const crest = new Kaiju(scene, fx, port, audio, CREST), cinder = new Kaiju(scene, fx, port, audio, CINDER);
const muffy = new Muffy(scene);
const cannon = new Cannon(scene);
crest.city = cinder.city = city;
let kaiju = crest;
// a landing (a jump whose stomp was cut short, or the gecko dropping from a height): a lighter thud, on whatever it landed on
const kLandAt = (K) => { const p = K.local(0, 0, 8, _kp.clone()); p.y = Math.max(K.floor ?? groundHeight(p.x, p.z), WATER_Y) + 1; return p; };
for (const K of [crest, cinder]) K.onLand = (K) => { const p = kLandAt(K); if (K.cfg.climber) { fx.burstDust(p, 8, 6, 10); shake = Math.max(shake, 0.4); return; } // (the gecko landing anywhere: a thump, no shockwave, so it can hop roof to roof)
   shockwave(p, K.cfg.climber ? 12 * K.cfg.k : 18, K.cfg.climber ? 0.8 : 1.2); if (isWater(p.x, p.z)) port.surge(p.x, p.z, 0.5); };
// the gecko's dive (Space in the air): a ground pound, harder the faster it came down
// (as hard as Crestback's stomp from a short drop, harder from high up)
cinder.onPound = (K, v) => { const p = kLandAt(K), k = Math.min(1, v / 200); ACT.k = K.cfg.k; kQuake(K, p, 40, 2, 'push'); shockwave(p, 31 + 14 * k, 2.15 + 1.2 * k); ACT.k = 1; // (a dive landing on Crestback: the hardest blow there is)
 if (isWater(p.x, p.z)) { port.surge(p.x, p.z, 0.8); audio.splash(1, kDist(p), 0); } };
cinder.onCatch = (K) => { audio.heave?.(0.6); shake = Math.max(shake, 0.3); };
cinder.onGrip = (K) => { shake = Math.max(shake, 0.08); };
kaiju.onRumble = (k) => { audio.rumble(6, k.dist); shake = Math.max(shake, 0.25); audio.song('stompa'); }; // (his song starts with the first ripples)
kaiju.onBreach = (k) => { audio.splash(1.3, k.dist, 0, true); shake = Math.max(shake, 0.5); };
kaiju.onRoar = (k) => { const h = k.head(); audio.roar(h.distanceTo(camera.position), panOf(h.x, h.z)); shake = Math.max(shake, 0.9); };
// Cinder waits on the shore, between the basin and the stadium, a little to one side: the first dry, open ground
function cinderAppear(x, z, yaw) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  for (let d = 150; d < 900; d += 25) for (const s of [120, -120, 60, -60]) {
    const px = x + dx * d + dz * s, pz = z + dz * d - dx * s;
    if (isWater(px, pz) || port.inQuay(px, pz)) continue;
    let clear = true; for (let a = 0; a < 6.28 && clear; a += 0.8) for (const r of [0, 20, 35]) if (city.cellAt(px + Math.cos(a) * r, 20, pz + Math.sin(a) * r)) { clear = false; break; }
    if (clear) return cinder.appear(px, pz, yaw).catch((e) => { console.error(e); toast('Klimba failed to load: ' + e.message); });
  }
}
// Cinder's entrance: it drops out of the sky onto a tall building by Flagstaff Gardens, grips the park-side wall
// half way down, climbs onto the roof, turns to the park and hops off into it. (cinder.intro: the AI, the milling
// and the hunt leave it alone till it lands; taking it over as the player ends it at once)
const FLAG = { x: -500, z: -521.5 }; // (Flagstaff Gardens: PARKS[0])
function cinderSite() {
  const C = [];
  for (const b of city.buildings) {
    if (b.removed || b.H < 90) continue;
    const c = b.toWorld(b.W / 2, 0, b.D / 2, new THREE.Vector3()), d = Math.hypot(c.x - FLAG.x, c.z - FLAG.z);
    if (d < 450) C.push({ b, c, sc: d - b.H * 0.5 }); // (near, and the taller the better)
  }
  C.sort((p, q) => p.sc - q.sc);
  const R = 27.4 * cinder.cfg.k + 2;
  for (const { b, c } of C) {
    const tx = FLAG.x - c.x, tz = FLAG.z - c.z;
    // the faces, those looking most toward the park first: the building's local axes, in the world
    const N = [[b.c, -b.s], [-b.c, b.s], [b.s, b.c], [-b.s, -b.c]].sort((p, q) => (q[0] * tx + q[1] * tz) - (p[0] * tx + p[1] * tz)).slice(0, 2);
    for (const n of N) {
      const h = b.H * 0.45; let s = -1;
      for (let d = 300; d > 0 && s < 0; d -= 1) if (city.cellAt(c.x + n[0] * d, h, c.z + n[1] * d)) { if (city.hitB !== b) break; s = d; } // (the face, at grip height; not another building in front)
      if (s < 0) continue;
      const x = c.x + n[0] * (s + R), z = c.z + n[1] * (s + R);
      // a clear fall to the street beside it (nothing overhead, nothing below to land on first)
      let clear = !isWater(x, z); for (const r of [0, 8]) for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (clear && cinder.topBelow(x + ox, z + oz, b.H + 450) > groundHeight(x + ox, z + oz) + 3) clear = false;
      if (clear) return { x, z, yaw: Math.atan2(-n[0], -n[1]), H: b.H, gripY: b.H * 0.5 };
    }
  }
  return null;
}
async function cinderArrive() {
  await cinder.load();
  const S = cinderSite();
  if (!S) return cinderAppear(-1560, 640, 0); // (no tall building there: the old way, on the shore)
  await cinder.appear(S.x, S.z, S.yaw); cinder.enter();
  Object.assign(cinder, { mode2: 'air', y: S.H + 450, vy: -40, held: true, airT: 1, dive: false, diveAtTop: false, noGrip: 1 });
  cinder.vel = (cinder.vel || new THREE.Vector3()).set(0, 0, 0); cinder.root.position.y = cinder.y; cinder.jumpPose();
  cinder.intro = { phase: 'drop', S, t: 0 };
  audio.song('klimba'); // (his song as he starts to fall)
  toast('Something drops from the sky over Flagstaff Gardens…');
}
function stepIntro(dt) {
  const K = cinder, I = K.intro; if (!I) return;
  if (K === kaiju && kmode) { K.intro = null; return; } // (you've taken it over)
  if (K.state !== 'play') { K.intro = null; return; } // (hit, knocked out)
  I.T = (I.T || 0) + dt; if (I.T > 60) { K.intro = null; return; }
  I.t += dt;
  if (I.phase === 'drop') {
    K.noGrip = K.y > I.S.gripY ? 1 : 0; // (falls past the top half, grips the wall below it)
    K.control(dt, 0, 0, false, K.face, 0, 0);
    if (K.mode2 === 'wall') { I.phase = 'climb'; I.t = 0; meet('cinder'); } // (he grips the tower: Meet Klimba)
    else if (K.mode2 === 'ground') { K.intro = null; } // (missed it: landed anyway)
  } else if (I.phase === 'climb') {
    K.control(dt, 0, 0, false, K.face, 1, 0);
    if (K.mode2 === 'ground') { I.phase = 'turn'; I.t = 0; }
    else if (K.mode2 === 'air' || I.t > 20) K.intro = null;
  } else if (I.phase === 'turn') { // (on a roof: turn to the next one, or to Crestback, then the hop)
    K.control(dt, 0, 0, false, K.face);
    if (!I.goal) { I.goal = (I.hops || 0) < 3 ? cinderNextRoof(K, I) : null; if (!I.goal && !I.danced) { I.phase = 'dance'; I.t = 0; return; } if (!I.goal) I.goal = cinderChargeAt(K); }
    const ga = Math.atan2(I.goal.x - K.x, I.goal.z - K.z);
    let d = ga - K.face; d = Math.atan2(Math.sin(d), Math.cos(d));
    const tr = 3 * dt; K.face += Math.max(-tr, Math.min(tr, d)); K.mdir = K.yaw = K.face; K.root.rotation.y = K.face;
    if ((Math.abs(d) < 0.05 && I.t > 0.5) || I.t > 2.5) {
      if (!I.goal.charge && !cinderArcClear(K, I.goal.x, I.goal.z, I.goal.y)) { I.goal = null; I.t = 0; return; } // (something's in the way from here: pick again)
      if (cinderHop(K, I.goal)) { I.phase = 'hop'; I.t = 0; } else cinderEnd(K, I);
    }
  } else if (I.phase === 'hop') { // (Space held all the way: a soft landing, no pound)
    K.control(dt, 0, 0, false, K.face);
    if (K.mode2 !== 'air') {
      K.noGrip = 0; K.speed = 0; K.vel?.set(0, 0, 0); const roof = K.y > groundHeight(K.x, K.z) + 15, last = I.goal.charge; // (stops dead where he lands)
      I.goal = null; I.t = 0;
      if (last || !roof) cinderEnd(K, I); // (down in the street: the fight is on, once he's had his dance)
      else { I.hops = (I.hops || 0) + 1; I.phase = 'turn'; } // (the next roof; on the last one, a dance first)
    }
  } else if (I.phase === 'dance') { // (on the last roof, facing Crestback: a dance, then he charges)
    if (I.t < 0.1) { const T = crest; K.face = K.mdir = K.yaw = Math.atan2(T.x - K.x, T.z - K.z); K.root.rotation.y = K.face; }
    // (three times over, as one clip looping on itself: no restart, no pause; the act is held open until the third ends)
    if (!I.danced && K.move('dance', [], 2)) { I.danced = true; I.dn = 6; const A = K.act; A.a.setLoop(THREE.LoopRepeat, 6); I.dEnd = I.t + 6 * A.D / 2; A.D = Infinity; // (six turns at double speed)
      toast('Klimba dances on the rooftop…'); }
    if ((I.danced && I.t >= (I.dEnd || 0) + 0.1) || I.t > Math.max(14, (I.dEnd || 0) + 1) || (!I.danced && I.t > 3) || K.mode2 !== 'ground' || (I.danced && K.act?.name !== 'dance')) { K.act = null; I.t = 0; I.goal = null; if (I.after) K.intro = null; else I.phase = 'charge'; }
    else K.control(dt, 0, 0, false, K.face);
  } else if (I.phase === 'charge') { // (the leap down at Crestback)
    I.phase = 'turn'; I.goal = cinderChargeAt(K); I.t = 0;
  }
}
// the entrance would end before his dance (a hop landed in the street, or no hop was possible): dance there first, then the fight
function cinderEnd(K, I) { if (I.danced || K.mode2 !== 'ground') { K.intro = null; return; } I.phase = 'dance'; I.t = 0; I.after = true; }
// Cinder's next rooftop, toward Crestback where it can: an intact building 50-220 m on, not back the way he came, a roof no more than
// ~40 m above this one (a jump reaches 60 m) and flat enough to land on. peek: only ask whether there is one
function cinderNextRoof(K, I) {
  const T = crest.state === 'hidden' ? FLAG : crest, dT = Math.hypot(T.x - K.x, T.z - K.z);
  if (dT < 200) return null; // (close enough: down into the street for the fight)
  const ux = (T.x - K.x) / dT, uz = (T.z - K.z) / dT, c = new THREE.Vector3();
  let best = null, bs = -1e9;
  for (const b of city.buildings) {
    if (b.removed || b.H < 30 || b === I.last) continue;
    b.toWorld(b.W / 2, 0, b.D / 2, c); const dx = c.x - K.x, dz = c.z - K.z, d = Math.hypot(dx, dz);
    if (d < 50 || d > 220 || Math.min(b.W, b.D) < 16) continue;
    const gy = groundHeight(c.x, c.z), ry = gy + b.H; if (ry > K.y + 40) continue; // (b.H is above its own ground)
    const along = dx * ux + dz * uz; if (along < -d * 0.2) continue; // (not back the way it came)
    const sc = along - Math.abs(ry - K.y) * 0.5; if (sc <= bs) continue;
    const top = K.topBelow(c.x, c.z, ry + 10); if (top < ry - 4) continue; // (an intact roof there)
    let flat = true; for (const [ox, oz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (Math.abs(K.topBelow(c.x + ox, c.z + oz, ry + 10) - top) > 3) flat = false;
    if (flat && cinderArcClear(K, c.x, c.z, top)) { bs = sc; best = { x: c.x, z: c.z, y: top, b }; }
  }
  if (best) I.last = best.b;
  return best;
}
// nothing in the way of the jump's arc (sampled along it, 12 m of clearance under the body)
function cinderArcClear(K, x, z, y) {
  const vy = K.cfg.jumpV || 100, disc = vy * vy + 2 * 110 * (K.y - y); if (disc < 0) return false;
  const T = (vy + Math.sqrt(disc)) / 110;
  for (let i = 1; i < 10; i++) { const f = i / 10, t = f * T, px = K.x + (x - K.x) * f, pz = K.z + (z - K.z) * f, py = K.y + vy * t - 55 * t * t;
    if (K.topBelow(px, pz, py + 20) > py - 12) return false; }
  return true;
}
// the leap down: to the street, 45 m short of Crestback (or as far as a jump goes)
function cinderChargeAt(K) {
  const T = crest.state === 'hidden' ? FLAG : crest, d = Math.hypot(T.x - K.x, T.z - K.z) || 1, r = Math.max(0, Math.min(d - 45, 160));
  const x = K.x + (T.x - K.x) / d * r, z = K.z + (T.z - K.z) / d * r;
  return { x, z, y: groundHeight(x, z), charge: true };
}
// a hop from where Cinder stands to land on G: the jump's own height, the speed across set to arrive as it comes down
function cinderHop(K, G) {
  const ap = Math.atan2(G.x - K.x, G.z - K.z);
  if (!K.jumpPress(ap)) return false;
  const fy = K.y - G.y, disc = K.vy * K.vy + 2 * 110 * fy; if (disc < 0) return true; // (too high: a jump straight up, and he tries again)
  const T = (K.vy + Math.sqrt(disc)) / 110, v = Math.hypot(G.x - K.x, G.z - K.z) / T;
  K.vel.set(Math.sin(ap) * v, 0, Math.cos(ap) * v); K.mdir = K.face = ap; K.noGrip = 99; return true;
}
function kaijuRise(withCinder = true) {
  if (kaiju.state === 'rise') return;
  if (withCinder && cinder.state === 'hidden') (async () => { // (Cinder loads now, and drops in once Crestback has risen and roared)
    cinder.load().catch(() => {}); await new Promise((r) => setTimeout(r, 500));
    for (let w = 0; w < 240 && (crest.state === 'rise' || crest.state === 'hidden'); w++) await new Promise((r) => setTimeout(r, 250)); // (until Crestback is up, 60 s at most)
    await new Promise((r) => setTimeout(r, 1500)); if (cinder.state === 'hidden') await cinderArrive();
  })().catch((e) => { console.error(e); toast('Klimba failed to load: ' + e.message); });
  toast(kaiju.ready ? 'Something stirs in the harbour…' : 'Something stirs in the harbour… (loading)');
  return kaiju.rise(-1560, 640, Math.atan2(STADIUM.x + 1560, STADIUM.z - 640)).catch((e) => { console.error(e); toast('Stompa failed to load: ' + e.message); });
}

// ---------- kaiju mode: you are Crestback ----------
// LMB punch and the held charged punch PUSH (a whole building goes over); running into things, the headbutt, the
// tail and the stomp SMASH. F bites a container, car or tram and F again flings it. K hands back to the banana.
const kbar = (L) => L.map(([k, n]) => `<span class="ab"><b>${k}</b> ${n}</span>`).join('');
const KBAR = kbar([['WASD', 'Walk'], ['Shift', 'Run'], ['Click', 'Punch'], ['Hold', 'Charged push'], ['Space', 'Jump & stomp'], ['F', 'Bite'], ['R', 'Headbutt'], ['Q', 'Tail swipe'], ['E', 'Roar'], ['6 7', 'Taunt'], ['H', 'Pause fight'], ['K', 'Next kaiju'], ['B', 'Heroes']]);
const GBAR = kbar([['WASD', 'Run · climb'], ['Space', 'Jump · wall jump'], ['Hold Space', 'Soft landing, no damage'], ['Let go', 'Dive'], ['Jump at a wall', 'Cling'], ['Click', 'Punch'], ['Hold', 'Charged push'], ['F', 'Bite'], ['R', 'Headbutt'], ['Q', 'Tail swipe'], ['6 7', 'Taunt'], ['H', 'Pause fight'], ['K', 'Next kaiju'], ['B', 'Heroes']]);
let kLift = 0;
let fightOff = false; // (kaiju mode, H: the other kaiju leaves you be)
let kmode = false, kDown = 0, kSide = 0, kHeld = null;
const _kv = new THREE.Vector3(), _kd = new THREE.Vector3(), _kp = new THREE.Vector3();
kaiju.onRisen = () => { if (started) { kaijuEnter(); meet('crest'); if (kmode && kaiju === crest) { keys.clear(); Object.assign(intro, { D: crest, last: crest, t: 0, dance: 0, len: 0, skip: false, said: true, fall: false, high: false, n: 1, h: 74 * (crest.cfg.k || 1), w: 1 }); } } }; // (then a dance, the camera in front of him, while his song plays; Esc skips)
function kaijuEnter() {
  kaiju = crest;
  if (!kaiju.ready || !['stand', 'play', 'sleep'].includes(kaiju.state)) return;
  if (kaiju.state === 'stand') kaiju.enter(); else { kaiju.act = null; kaiju.roam = null; } kmode = true; audio.background(true); setCutout(true); warmUp(); kLift = 0; wrecks.velScale = 0.34; port.velScale = 0.5; hero.setVisible(false); H.vel.set(0, 0, 0); if (H.held) throwHeld();
  if (cinder.ready && cinder.state === 'stand') cinder.enter();
  yaw = kaiju.face; pitch = -0.12;
  toast(story.phase === 'act1' ? 'I LIKE FOOTY' : 'You are Stompa.');
}
function kaijuExit() {
  if (kHeld) kThrow(true);
  // (one out cold stays down, limp, and stands by when it wakes; snapping it upright froze it standing mid-knockout)
  for (const K of [crest, cinder]) { if (K.state === 'play') K.exit(); else if (K.state === 'sleep') K.wakeTo = 'stand'; }
  kmode = false; kaiju = crest; wrecks.velScale = 1; port.velScale = 1; audio.background(false); setCutout(false); warmUp(); hero.setVisible(true); kaiju.local(0, 90, 50, H.pos); H.vel.set(0, 0, 0);
}
// K, in kaiju mode: Crestback hands over to Cinder (where he stands), Cinder back to the banana
function kaijuSwitch(K) {
  if (kHeld) kThrow(true);
  kaiju = K; if (K.state !== 'play' && K.state !== 'sleep') K.enter(); kPunchQ = false; K.ai = null; yaw = K.face; pitch = -0.12; kLift = 0;
  toast(K === cinder ? 'You are Klimba. Jump at a wall to cling; Space leaps off.' : 'You are Stompa.');
}
function kDist(p) { return p.distanceTo(camera.position); }
// ---------- TeMuffy: the sandbox kaiju ----------
// K from Cinder hands over to TeMuffy; Crestback and Cinder stand still while you play him. He first appears on the
// Flinders and Swanston corner, by the station, facing up Swanston. 1-4 change form (Normal, Pulse, Boulder,
// Tempest), 5 swaps the 2 m and 40 m builds. His hits scale with his height and his form's damage factor.
// Normal is the good guy: he harms no building, and bounces off walls. A kaiju's blow throws him (~300 m), and the
// thrown body does break what it hits; that first throw unlocks Pulse. Pulse does damage; five blows in Pulse knock
// him down and unlock Boulder, which bowls kaiju over. (Until he's in the kaiju fight, 8 stands in for a blow.)
// 2 m is his own size. A kaiju's blow at 2 m makes him 40 m for 30 s; a blow at 40 m adds 30 s; when the time runs out
// he shrinks back. At 2 m only wall panels stop him (he walks through rubble and wrecked floors); Tempest (5 m) breaks
// through walls, slowed.
const MBAR = kbar([['WASD', 'Walk'], ['Shift', 'Run'], ['Click', 'Smash'], ['Hold', 'Charged punch'], ['Space', 'Jump (Tempest: hold to leap)'], ['F', 'Power stomp'], ['R', 'Headbutt'], ['1-4', 'Form'], ['E', 'Eat fruit (grow)'], ['H', 'Hunt on/off'], ['6 7', 'Taunt'], ['8', 'Take a hit (test)'], ['9', 'Reset progress'], ['0', 'Unlock all, 5 fruit (test)'], ['K', 'Kaiju'], ['B', 'Next hero']]);
let mmode = false, mBodyT = 0, mLift = 0;
const _mv = new THREE.Vector3(), _mf = new THREE.Vector3(), _mfl = new THREE.Vector3();
function muffyEnter() {
  if (cmode) cannonExit();
  if (kHeld) kThrow(true);
  if (kmode) { kmode = false; kaiju = crest; }
  else { audio.background(true); setCutout(true); warmUp(); wrecks.velScale = 0.34; port.velScale = 0.5; hero.setVisible(false); H.vel.set(0, 0, 0); if (H.held) throwHeld(); }
  // (the other two stop where they are)
  for (const K of [crest, cinder]) if (K.ready && K.state === 'play') { K.act = null; K.roam = null; K.ai = null; }
  mmode = true; mLift = 0;
  if (muffy.state === 'hidden') {
    toast(muffy.ready ? 'You are TeMuffy.' : 'TeMuffy is on his way… (loading)');
    muffy.appear(MUFFY_HOME.x, MUFFY_HOME.z, MUFFY_HOME.face, '2m').then(() => { muffyGround(); if (mmode) { yaw = muffy.face; toast('You are TeMuffy. 1-4: form · E: eat fruit · H: hunt on/off · B: Captain Banana Pants'); muffyEnterHunt(); } }).catch((e) => { console.error(e); toast('TeMuffy failed to load: ' + e.message); });
  } else { toast('You are TeMuffy. 1-4: form · E: eat fruit · H: hunt on/off · B: Captain Banana Pants'); muffyEnterHunt(); }
  yaw = muffy.face; pitch = -0.12;
}
// (TeMuffy's sound follows his size: at 2 m the banana's full, open mix; at 40 m a big character's)
function mAudio() { if (mmode) audio.background(muffy.size === '40m'); }
// (the hunt begins only once he's yours to steer: loaded, not mid-growth, no entrance playing)
// TeMuffy turns up in Fitzroy Gardens: fruit trees all round, and the far side of the city from the harbour the kaiju come out of
const MUFFY_HOME = { x: 1050, z: -35, face: -Math.PI / 2 }; // (facing west, toward the towers)
function muffyEnterHunt() { mAudio(); const go = () => { if (!mmode || hunt.on || holdHunt) return; if (!muffy.ready || muffy.switching || intro.D) { setTimeout(go, 250); return; } huntToggle(); }; go(); }
let holdHunt = false, cinderIntroWas = false; // (Act 3: the hunt waits until the defender has said his piece)
function muffyExit() {
  audio.elevator(false); if (muffy.riseTo != null) { muffy.y = muffy.riseTo; muffy.riseTo = null; }
  mGrow = null; muffy.root.scale.setScalar(1);
  huntOff();
  mmode = false; muffy.act = null; muffy.speed = 0;
  // (the banana comes back beside him, a little above head height)
  kmode = true; kaijuExit();
  if (muffy.ready) { muffy.local(0, muffy.h + 10, -Math.max(12, muffy.h * 1.2), H.pos); yaw = muffy.face; }
}
function muffyKey(code) {
  if (!muffy.ready) return;
  if (/^Digit[1-4]$/.test(code)) { const n = +code[5] - 1; if (!muffy.unlocked[n]) toast(`${FORMS[n]} is locked: ${MLOCK[n]}`); else if (muffy.setForm(n)) { toast(FORMS[n]); if (!muffy.unlocked[2]) muffy.hits = 0; mBoulder = n === 2 && muffy.size === '40m'; if (mBoulder && muffy.bigT > 15) { muffy.bigT = 15; toast('Boulder: 15 s big'); } } return; }
  if (code === 'Digit8') { const F = muffy.fwd(_mf); muffyStruck(-F.x, -F.z); return; }
  if (code === 'Digit9') { muffy.unlocked = [true, false, false, false]; muffy.hits = 0; try { localStorage.removeItem(M_SAVE); } catch (e) { /* none */ } toast('Progress reset'); return; }
  if (code === 'Digit0') { muffy.unlocked.fill(true); mFruit = M_FRUIT_MAX; toast('All forms unlocked, 5 fruit'); return; }
  if (code === 'KeyE') { muffyEat(); return; }
  if (code === 'KeyH') { huntToggle(); return; }
  if (code === 'Space') { if (!muffyRiseOut()) muffy.move('jump'); }
  if (code === 'KeyF') muffy.move('powerJumpStomp');
  if (code === 'KeyR') muffy.move('headbutt');
  if (code === 'Digit6' || code === 'Digit7') { if (muffy.act?.loop) muffy.act = null; muffy.move(code === 'Digit6' ? 'dance' : 'peacock'); }
  if (code === 'KeyT') sky.hour = (sky.hour + 1) % 24;
}
// ---------- Cannon: the clockwork robot ----------
// [ switches to him and back, from any mode (K or [ leaves him). He plays like a kaiju (his body wrecks what it meets,
// through the same sphere sweep as theirs), but outreaches and outhits them: his blows reach C_REACH past the limb; a
// smash rocks a kaiju back three times as hard as theirs, the headbutt flings it, and the cannonball (hold the mouse)
// fires him 175 m, body and legs smashing all they pass, launching any kaiju it meets ~1 km. The kaiju hunt him as
// they hunt TeMuffy; a blow only shoves him, and a strike of his own in the swing parries it.
const CBAR = kbar([['WASD', 'Walk'], ['Shift', 'Run'], ['Click', 'Smash'], ['Hold', 'Cannonball'], ['Space', 'Jump'], ['F', 'Power stomp'], ['R', 'Headbutt'], ['H', 'Hunt on/off'], ['6 7', 'Taunt'], ['K', 'Kaiju'], ['B', 'Next hero']]);
const C_REACH = 12;
let cmode = false;
cannon.floorAt = (x, z) => { const g = groundHeight(x, z); return isWater(x, z) ? Math.max(g, WATER_Y - 18) : g; }; // (he wades: knee-deep in the bay)
function cannonEnter() {
  if (mmode) muffyExit();
  if (kHeld) kThrow(true);
  if (kmode) { kmode = false; kaiju = crest; }
  else { audio.background(true); setCutout(true); warmUp(); wrecks.velScale = 0.34; port.velScale = 0.5; hero.setVisible(false); H.vel.set(0, 0, 0); if (H.held) throwHeld(); }
  for (const K of [crest, cinder]) if (K.ready && K.state === 'play') { K.act = null; K.roam = null; K.ai = null; }
  cmode = true; mLift = 0;
  const hello = () => { toast('You are Seb-bot. Click: smash · hold: cannonball · R: headbutt · F: stomp · B: Captain Banana Pants'); if (!hunt.on && !holdHunt) huntToggle(); };
  if (cannon.state === 'hidden') {
    toast('Seb-bot is on his way… (loading)');
    cannon.x = H.pos.x; cannon.z = H.pos.z; cannon.y = groundHeight(H.pos.x, H.pos.z); // (the camera waits where he'll appear, not at the map's middle)
    cannon.appear(H.pos.x, H.pos.z, yaw).then(() => { if (cmode) { yaw = cannon.face; hello(); } }).catch((e) => { console.error(e); toast('Seb-bot failed to load: ' + e.message); });
  } else hello();
  yaw = cannon.face; pitch = -0.12;
}
function cannonExit() {
  huntOff();
  cmode = false; cannon.act = null; cannon.speed = 0;
  // (the banana comes back above and behind him)
  kmode = true; kaijuExit();
  if (cannon.ready) { cannon.local(0, cannon.h + 15, -60, H.pos); yaw = cannon.face; }
}
function cannonKey(code) {
  if (!cannon.ready) return;
  if (code === 'KeyH') { huntToggle(); return; }
  if (code === 'Space') cannon.move('jump');
  if (code === 'KeyF') cannon.move('powerJumpStomp');
  if (code === 'KeyR') cannon.move('headbutt');
  if (code === 'Digit6' || code === 'Digit7') { if (cannon.act?.loop) cannon.act = null; cannon.move(code === 'Digit6' ? 'dance' : 'peacock'); }
  if (code === 'KeyT') sky.hour = (sky.hour + 1) % 24;
}
function stepCannon(dt) {
  kIdle(dt);
  if (!cannon.ready || cannon.state !== 'play') return;
  stepHunt(dt); stepHunt(dt, hunt2);
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  const mx = Math.sin(yaw) * f + Math.cos(yaw) * r, mz = Math.cos(yaw) * f - Math.sin(yaw) * r;
  const x0 = cannon.x, z0 = cannon.z;
  // holding the button past 0.3 s starts the cannonball's wind-up (from the ground, when he's free); letting go fires it
  if (lmb && performance.now() - kDown > 300 && !cannon.air && !menuOpen && (!cannon.act || cannon.act.loop)) cannon.move('chargeUpPunch', 1, true);
  // (his damage follows Boulder's rules: the buildings he hits crumble away 60 s after the last blow)
  city.smashTag = true;
  cannon.update(dt, mx, mz, keys.has('ShiftLeft') || keys.has('ShiftRight'));
  // the body meets the city as a kaiju's does (the same sweep, run as him): limbs moving fast smash what they pass
  // through (a windmilling arm, the legs and chassis in the cannonball), the chassis and legs walking into a
  // building break it
  const prev = kaiju; kaiju = cannon; try { kSphereHits(dt, x0, z0); } finally { kaiju = prev; }
  cVersus(); cStrikes(); cPredetail(); city.smashTag = false;
  // the banana rides along unseen (sound and the rest of the game measure from H.pos)
  cannon.local(0, 40, 0, H.pos); H.vel.set(0, 0, 0);
}
// the first blow on a building turns it into pieces (buildDetail), a few ms each; the cannonball meets ~10 in half a
// second, a run a few a second. So the buildings ahead are turned early, at most one a frame: the whole flight path
// while he crouches (~1.2 s), and 1-2 s ahead of him at a run. (A detailed building looks the same until it's hit.)
function cPredetail(C = cannon) {
  const A = C.act, crouch = C === cannon && A && A.key === 'chargeUpPunch' && A.a.time < BALL.launch;
  if (!crouch && C.speed < 25) return;
  const F = C.fwd(_kd), a = crouch ? 10 : C.speed, b = crouch ? BALL.dist + 35 : C.speed * 2;
  for (let t = a; t <= b; t += 15) for (const o of [0, -22, 22]) {
    const x = C.x + F.x * t + F.z * o, z = C.z + F.z * t - F.x * o, list = city.index.at(x, z); if (!list) continue;
    for (const B of list) if (!B.removed && !B.detail && B.alive > 0) { B.toLocal(x, 0, z, _mfl); if (_mfl.x >= -8 && _mfl.z >= -8 && _mfl.x <= B.W + 8 && _mfl.z <= B.D + 8) { city.ensureDetail(B); return; } }
  }
}
// his strikes on the kaiju: while a strike is live, the swinging spheres (an arm, the head, or all of him in the
// cannonball) meet a kaiju's body spheres C_REACH early; one landing per kaiju per move
function cStrikes() {
  const A = cannon.act, L = cannon.striking(); if (!L) return;
  for (const K of [crest, cinder]) {
    if (!K.ready || !K.sph || !kHittable(K) || A.hitK.has(K)) continue; // (a kaiju down is still fair game)
    let at = null;
    for (const S of cannon.sph) {
      if (!L.test(S.n)) continue;
      for (const T of K.sph) if (T.p.distanceToSquared(S.p) < (S.r + T.r + C_REACH) ** 2) { at = T.p; break; }
      if (at) break;
    }
    if (!at) continue;
    A.hitK.add(K); cStrike(K, A.key, at);
  }
}
function cStrike(K, key, at) {
  if (key === 'chargeUpPunch' && cannon.act?.hitK?.size >= 2) badges.give('fodder'); // (one cannonball, both kaiju)
  const dir = _kv.set(K.x - cannon.x, 0, K.z - cannon.z).normalize().add(cannon.fwd(_kd)).normalize().clone();
  audio.thwack(key === 'chargeUpPunch' ? 1.5 : key === 'headbutt' ? 1.3 : 1, kDist(at), panOf(at.x, at.z), 6); // (a fist, the head or the cannonball landing: all six octaves down)
  if (key === 'chargeUpPunch') { kStruck.quiet = true; try { kStruck(K, dir, 'cannon', cannon.act?.pow ?? 1, at.clone()); } finally { kStruck.quiet = false; } toast(`Cannonball! ${K.cfg.label} goes flying`); }
  else { kStruck.quiet = true; try { if (key === 'headbutt') kStruck(K, dir, 'push', 0.7, at.clone()); else kStruck(K, dir, 'smash', 1.5, at.clone()); } finally { kStruck.quiet = false; } } // (half a stagger each: a combo keeps it in reach to take the next)
}
cannon.onStep = (bone) => {
  const p = cannon.m.bones[bone].getWorldPosition(_kp); p.y = Math.max(groundHeight(p.x, p.z), WATER_Y);
  audio.patter?.(kDist(p), panOf(p.x, p.z), cannon.speed > 80 ? 1.2 : 1); shake = Math.max(shake, 0.08);
  if (isWater(p.x, p.z)) { if (Math.random() < 0.3) waterRipple(p.x, p.z, 0.3); } else if (Math.random() < 0.4) fx.burstDust(p, 2, 3, 4);
};
// a move's moment: the headbutt's blow; the cannonball's landing (a crater, and whatever kaiju is there); the stomp
cannon.onHit = (key, A) => {
  const F = cannon.fwd(_kd).clone();
  if (key === 'headbutt') { kSmash(cannon.local(0, 58, 24, new THREE.Vector3()), 16, F, 1.5); return; }
  const g = cannon.local(0, 0, key === 'chargeUpPunch' ? 25 : 0, new THREE.Vector3()); g.y = Math.max(groundHeight(g.x, g.z), WATER_Y) + 1;
  if (key === 'chargeUpPunch') { kSmash(cannon.local(0, 25, 22, new THREE.Vector3()), 22, F, 2); shockwave(g, 45, 2); shake = Math.max(shake, 1.2); }
  else { shockwave(g, 60, 2.2); shake = Math.max(shake, 1); }
  if (isWater(g.x, g.z)) { port.surge(g.x, g.z, 1); audio.splash(1, kDist(g), 0); }
  // (kaiju near it: the cannonball's landing throws them as the flight does; the stomp knocks them back and over)
  const R = key === 'chargeUpPunch' ? 45 : 110;
  for (const K of [crest, cinder]) {
    if (!K.ready || !kHittable(K) || A.hitK?.has(K) || Math.hypot(K.x - g.x, K.z - g.z) > R + BODY_R(K)) continue;
    A.hitK?.add(K);
    if (key === 'chargeUpPunch') cStrike(K, key, K.local(0, 30, 0, _kp.clone()));
    else kStruck(K, _kv.set(K.x - g.x, 0, K.z - g.z).normalize().clone(), 'push', 0.45, K.local(0, 20, 0, _kp.clone()));
  }
};
cannon.onLand = () => {
  const g = cannon.local(0, 0, 0, new THREE.Vector3()); g.y = Math.max(groundHeight(g.x, g.z), WATER_Y) + 1;
  shockwave(g, 40, 1.4); shake = Math.max(shake, 0.8);
  if (isWater(g.x, g.z)) { port.surge(g.x, g.z, 0.7); audio.splash(1, kDist(g), 0); }
  for (const K of [crest, cinder]) if (K.ready && kHittable(K) && Math.hypot(K.x - g.x, K.z - g.z) < 60 + BODY_R(K)) kStruck(K, _kv.set(K.x - g.x, 0, K.z - g.z).normalize().clone(), 'smash', 2, K.local(0, 10, 0, _kp.clone()));
};
// a kaiju's blow on Cannon: it must reach one of his spheres. He doesn't fly: a shove and a stagger, unless a strike
// of his own is in the swing, which parries it (the kaiju reels). After a landed blow the other kaiju takes over.
function kHitCannon(A, p, r, dir) {
  const h = huntOf(A); if (!h || h.phase !== 'attack' || !cannon.ready || (A.act && A.act.hitK)) return false;
  let hit = false; for (const S of cannon.sph) if (S.p.distanceToSquared(p) < (r + S.r) ** 2) { hit = true; break; }
  if (!hit) return false;
  if (A.act) A.act.hitK = true;
  if (cannon.striking()) { audio.hit(4); shake = Math.max(shake, 0.5); kStruck(A, _kd.set(A.x - cannon.x, 0, A.z - cannon.z).normalize().clone(), 'smash', 2, p.clone()); toast(`Parried! ${A.cfg.label} reels`); badges.add('argue'); return true; }
  const d = Math.hypot(dir.x, dir.z) || 1; cannon.push.set((dir.x / d) * 45, (dir.z / d) * 45); // (knocked back ~11 m)
  if (cannon.act && !cannon.act.loop && cannon.act.key !== 'jump' && !cannon.flying) cannon.act = null;
  audio.clear(() => audio.clank(1.2, kDist(p), panOf(p.x, p.z))); shake = Math.max(shake, 0.8); fx.burstDust(p, 8, 6, 10); // (his own hull: heard clear, not through the AI's muffle)
  // the hunter keeps at him until he's down: the 4th blow (within 15 s of the last) floors him for 2.5 s, then it
  // hands over
  const now = cannon.clock || 0; cannon.blows = now - (cannon.blowT || 0) > 15 ? 1 : (cannon.blows || 0) + 1; cannon.blowT = now;
  if (cannon.blows >= 4) { cannon.blows = 0; cannon.down(2.5); shake = Math.max(shake, 1.1); huntTurnOver(`${A.cfg.label} floors Seb-bot!`, h); }
  else toast(`${A.cfg.label} lands a blow! (${cannon.blows}/4)`);
  return true;
}
// the surface under (x, z) no higher than yTop: the ground (in water, he wades; a small TeMuffy swims, head out), or
// the top of a building's column, a roof or a wreck's upper floor, so he can land on it and walk on it
function muffyFloor(x, z, yTop, h) {
  let f = groundHeight(x, z); if (isWater(x, z)) f = Math.max(f, WATER_Y - h * 0.45);
  const list = city.index.at(x, z); if (!list) return f;
  for (const b of list) {
    if (b.removed || yTop <= f) continue;
    b.toLocal(x, 0, z, _mfl); if (_mfl.x < 0 || _mfl.z < 0 || _mfl.x >= b.W || _mfl.z >= b.D) continue;
    // (down the column from his feet, a floor at a time, to the first cell with anything in it, a floor, a roof, a
    // column, a wall or a facade: its top is the surface)
    const ix = (_mfl.x / b.cw) | 0, iz = (_mfl.z / b.cd) | 0;
    for (let k = Math.min(b.ny - 1, Math.floor((Math.min(yTop, b.H) - 0.05) / b.ch)); k >= 0; k--) {
      const i = city.idx(b, ix, k, iz);
      if (b.cells[i] && (b.slab[i] || b.roof[i] || b.cols[i] || b.wall[i] || b.fac[i])) { const top = Math.min(b.H, (k + 1) * b.ch); if (top <= yTop + 0.05 && top > f) f = top; break; }
    }
  }
  return f;
}
muffy.floorAt = muffyFloor;
// (placed afresh: K, a size swap) feet on the surface under him
function muffyGround() {
  muffy.y = muffyFloor(muffy.x, muffy.z, muffy.y + muffy.h * 0.1, muffy.h); muffy.air = false; muffy.vy = 0;
  muffy.root.position.set(muffy.x, muffy.y, muffy.z);
}
const mR = (r) => Math.max(1.3, r); // (no hit smaller than the banana's)
const MLOCK = ['', 'take two kaiju blows as Normal (8 to test)', 'take two kaiju blows as Pulse (8 to test)', 'take four more kaiju blows, any form'];
// the good guy's blows: you see and hear them, nothing breaks
function muffyHarmless(p, R) { fx.ring(p, R * 1.4, 0.6); fx.burstDust(p, R * 0.4, 6, R * 0.3); audio.boom(Math.min(1, 0.3 + R / 80)); shake = Math.max(shake, Math.min(0.6, 0.2 + R / 80)); }
// a blow from a kaiju (dir: the way it pushes him). Normal: thrown ~300 m (and Pulse unlocked). Pulse: a stagger, and
// the fifth knocks him down (and unlocks Boulder). The ball is shoved; Tempest barely moves.
// size: 40 m for 30 s; back to 2 m when it runs out (once he's on his feet and between moves)
function muffySize(to) {
  toast(muffy.models[to] ? to.replace('m', ' m') : `${to.replace('m', ' m')} (loading)`); const from = muffy.size;
  return muffy.setSize(to).then(() => { muffyGround(); mAudio(); if (from && from !== to && muffy.size === to) mGrowGo(to === '40m'); }).catch((e) => toast('Failed: ' + e.message));
}
// growing or shrinking: after the model swap he swells from his old size to the new one (root scale, ~1 s, with a
// wobble); the camera rides the same scale, so it pulls back as he grows
let mGrow = null, mZoom = null, mIn = false, mInT = 0; const _mzP = new THREE.Vector3();
function mGrowGo(up) {
  mGrow = { t: 0, s0: up ? 0.05 : 20, dur: up ? 1.1 : 0.8 }; muffy.root.scale.setScalar(mGrow.s0);
  const p = _p.set(muffy.x, muffy.y + 1, muffy.z); fx.ring(p, up ? 60 : 20, 0.8); fx.burstDust(p, up ? 18 : 6, 10, up ? 12 : 4); audio.boom(up ? 0.8 : 0.4); if (up) shake = Math.max(shake, 0.5);
}
function mGrowStep(dt) {
  if (!mGrow) return; const G = mGrow, k = Math.min(1, (G.t += dt) / G.dur), e = 1 - (1 - k) ** 3;
  muffy.root.scale.setScalar(G.s0 ** (1 - e) * (1 + 0.1 * Math.sin(k * Math.PI * 3) * (1 - k)));
  if (k >= 1) { muffy.root.scale.setScalar(1); mGrow = null; }
}
// gungun fatfat fruit: on every third tree. Small TeMuffy walks through the tree to pick it (he holds up to 5);
// E eats one: he grows to 40 m for 30 s, or 30 s more. Boulder's big time is a hard 15 s that fruit can't stretch.
const mFruits = [], M_FRUIT_MAX = 5;
let mFruit = 0, mBoulder = false;
const fruitMesh = (() => {
  scatter.trees.forEach(([x, z, s], i) => {
    if (i % 3) return; const a = (i * 2.399) % (2 * Math.PI);
    mFruits.push({ x, z, s, fx: x + Math.cos(a) * 2.4 * s, fz: z + Math.sin(a) * 2.4 * s, fy: groundHeight(x, z) + 4.4 * s, on: true, t: 0 });
  });
  const g = new THREE.SphereGeometry(0.6, 10, 8).scale(1.1, 0.9, 1.1), leaf = new THREE.ConeGeometry(0.22, 0.5, 4).translate(0, 0.68, 0);
  const fm = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xff5a8a, emissive: 0x5a1020, roughness: 0.45 }), mFruits.length);
  const lm = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: 0x3faa3a, roughness: 0.8 }), mFruits.length);
  fm.castShadow = true; scene.add(fm, lm); return { fm, lm };
})();
const _fM = new THREE.Matrix4(), _fZ = new THREE.Matrix4().makeScale(0, 0, 0);
function fruitShow(i, on) { const F = mFruits[i], M = on ? _fM.makeTranslation(F.fx, F.fy, F.fz) : _fZ; fruitMesh.fm.setMatrixAt(i, M); fruitMesh.lm.setMatrixAt(i, M); fruitMesh.fm.instanceMatrix.needsUpdate = fruitMesh.lm.instanceMatrix.needsUpdate = true; }
mFruits.forEach((_, i) => fruitShow(i, true));
function fruitStep(dt) {
  for (let i = 0; i < mFruits.length; i++) {
    const F = mFruits[i];
    if (!F.on) { if ((F.t -= dt) <= 0) { F.on = true; fruitShow(i, true); } continue; }
    if (!mmode || muffy.size !== '2m' || mFruit >= M_FRUIT_MAX || Math.abs(muffy.x - F.x) > 3 * F.s || Math.abs(muffy.z - F.z) > 3 * F.s) continue;
    if (Math.hypot(muffy.x - F.x, muffy.z - F.z) > 2.6 * F.s) continue;
    F.on = false; F.t = 60; fruitShow(i, false); mFruit++; audio.hit(0.5); toast(`Gungun fatfat fruit! ${mFruit}/${M_FRUIT_MAX} (E to eat)`);
  }
}
function muffyEat() {
  if (!mFruit) { toast('No fruit: find gungun fatfat fruit in the trees'); return; }
  if (muffy.size === '40m' && muffy.form === 2) { toast('Boulder: 15 s, no more'); return; }
  if (muffy.ball) { muffyFed(); return; }
  if (muffy.move('headbutt', 0.5)) muffy.act.eat = true;
}
function muffyFed() {
  mFruit--;
  if (muffy.size === '40m') { muffy.bigT += 30; toast(`Yum! +30 s big (${mFruit} left)`); return; }
  const a = muffy.form === 2 ? 15 : 30; muffy.bigT = a; mBoulder = muffy.form === 2;
  muffySize('40m').then(() => toast(`Big! ${a} s`));
}
function muffyStruck(dx, dz) {
  if (!muffy.ready || muffy.toss || muffy.busy) return;
  const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; shake = Math.max(shake, 0.6); audio.hit(4);
  // (a blow throws him 200 m small, 300 m big; big, it adds 30 s (not as Boulder). At either size it counts: two as
  // Normal unlock Pulse, two as Pulse unlock Boulder, then four in any form unlock Tempest)
  const big = muffy.size === '40m';
  if (big && muffy.form !== 2) muffy.bigT += 30;
  muffy.throw_(dx, dz, big ? 300 : 200);
  const U = muffy.unlocked, f = muffy.form, need = !U[1] ? [0, 2, 1] : !U[2] ? [1, 2, 2] : !U[3] ? [-1, 4, 3] : null;
  if (!need || (need[0] >= 0 && f !== need[0])) { toast(big && muffy.form !== 2 ? 'Thrown! +30 s big' : 'Thrown!'); return; }
  if (++muffy.hits >= need[1]) { muffy.hits = 0; mUnlock(need[2]); } else toast(`Thrown! Hit ${muffy.hits} of ${need[1]}`);
}
// progress is kept between visits where the browser allows it (test unlocks with 0 are not)
const M_SAVE = 'cavendish.temuffy.unlocked';
// TeMuffy's gears: the four form keys on the right while you're him, locked ones dim, the new one blinking under 'Gear up!'
let mNew = -1, gearKey = '', gearHintT = 0;
function gearHud(dt) {
  const on = mmode && muffy.ready; if (mNew >= 0 && muffy.form === mNew) mNew = -1;
  const key = on ? muffy.unlocked.join() + muffy.form + mNew : '';
  if (key !== gearKey) { gearKey = key; const el = $('gear'); el.classList.toggle('on', on); el.classList.toggle('new', on && mNew >= 0);
    if (on) el.querySelector('.gkeys').innerHTML = FORMS.map((f, i) => `<div class="gk${!muffy.unlocked[i] ? ' lock' : ''}${muffy.form === i ? ' cur' : ''}${mNew === i ? ' new' : ''}"><kbd>${i + 1}</kbd>${f}${!muffy.unlocked[i] ? ' 🔒' : ''}</div>`).join(''); }
  // Act 3 as TeMuffy: how the gears come (now and then, while any are still locked)
  if (on && story.phase === 'act3' && !intro.D && muffy.unlocked.includes(false) && !story.open && (gearHintT -= dt) <= 0) { gearHintT = 45; toast("Keep getting hit and you'll crash out into a new Gear"); }
}
function mUnlock(n) {
  mNew = n; // (Gear up! blinks, and the new form's key with it, until it's chosen)
  muffy.unlocked[n] = true; toast(`${FORMS[n]} unlocked (${n + 1})`); audio.hit(3);
  try { const u = JSON.parse(localStorage.getItem(M_SAVE) || '[true,false,false,false]'); u[n] = true; localStorage.setItem(M_SAVE, JSON.stringify(u)); } catch (e) { /* storage blocked: progress lasts the visit */ }
}
try { const u = JSON.parse(localStorage.getItem(M_SAVE) || 'null'); if (Array.isArray(u) && u.length === 4) muffy.unlocked = [true, ...u.slice(1).map(Boolean)]; } catch (e) { /* none saved */ }
// the thrown body comes down: it lands in a heap, and breaks what's under it (in every form)
muffy.onTossLand = () => { const p = new THREE.Vector3(muffy.x, Math.max(muffy.y, WATER_Y) + 1, muffy.z); shockwave(p, mR(0.5 * muffy.h), 1.2 * Math.min(1, muffy.h / 40)); };
muffy.onHit = (key, A) => {
  const h = muffy.h, d = muffy.damage, F = muffy.fwd(_mf).clone(), sd = Math.sqrt(d);
  if (A?.eat) { muffyFed(); return; }
  { // (at 40 m, in any form, his strikes land on a kaiju in reach)
    const z = key === 'headbutt' ? 0.45 : 0.6, y = key === 'headbutt' ? 0.8 : 0.55, F0 = muffy.fwd(_mf).clone();
    mHitKaiju(muffy.local(0, y * muffy.h, z * muffy.h, new THREE.Vector3()), 0.35 * muffy.h, F0, key === 'chargeUpPunch' ? 'push' : 'smash', key === 'headbutt' ? 1.3 : 1);
  }
  if (muffy.form === 0) { muffyHarmless(muffy.local(0, 0.55 * h, 0.6 * h, new THREE.Vector3()), 0.3 * h); return; }
  if (key === 'smashLeft' || key === 'smashRight') {
    const p = muffy.local((key === 'smashLeft' ? 1 : -1) * 0.15 * h, 0.55 * h, 0.5 * h, new THREE.Vector3());
    kSmash(p, mR(0.28 * h * sd), F, d); kSmash(p.addScaledVector(F, 0.25 * h), mR(0.22 * h * sd), F, d);
  } else if (key === 'headbutt') {
    kSmash(muffy.local(0, 0.8 * h, 0.45 * h, new THREE.Vector3()), mR(0.3 * h * sd), F, 1.3 * d);
  } else if (key === 'chargeUpPunch') {
    let hit = null; for (const z of [0.6, 0.85, 1.1]) if (hit === null) hit = kPush(muffy.local(0, 0.55 * h, z * h, _mv), F, 6000 * (h / 40) * d);
    kSmash(muffy.local(0, 0.55 * h, 0.6 * h, new THREE.Vector3()), mR(0.3 * h * sd), F, d);
    if (!muffy.air) { const g = muffy.local(0, 0, 0.7 * h, new THREE.Vector3()); g.y = groundHeight(g.x, g.z) + 1; shockwave(g, mR(0.35 * h * sd), Math.min(2, h / 40) * d); } // (the ground shockwave: not from mid-air)
  }
};
muffy.onLand = (key) => {
  const h = muffy.h, d = muffy.damage, p = new THREE.Vector3(muffy.x, Math.max(muffy.y, WATER_Y) + 1, muffy.z); // (on a street or a roof)
  const R = muffy.ball ? muffy.rollR * 1.1 : key === 'powerJumpStomp' ? 0.78 * h : 0.45 * h;
  if (muffy.form === 0) { if (h >= 10) muffyHarmless(p, R); return; } // (small, he just lands: no ring, no boom)
  const power = (key === 'powerJumpStomp' || muffy.ball ? 2.15 : 1.2) * Math.min(1, h / 40) * Math.sqrt(d);
  shockwave(p, mR(R), power);
  if (isWater(p.x, p.z) && h > 10) { port.surge(p.x, p.z, 0.8 * Math.min(1, h / 40)); audio.splash(1, kDist(p), 0); }
};
window.__muffyStruck = muffyStruck;
muffy.onSmoke = (...bones) => { const s = muffy.h / 40; for (const b of bones) if (b) fx.burstDust(b.getWorldPosition(_mv), Math.max(0.3, 3 * s), 1, Math.max(0.5, 7 * s)); };
// moving into the city. The body is felt at its front and at the arms (not just the middle): Normal bounces off
// what he touches, unharmed; the other forms (when big) smash through; a small one is stopped by the wall. Thrown, in any
// form, he breaks what he flies into. The ball bowls kaiju over.
const _mp = new THREE.Vector3();
// TeMuffy's strikes: never reaching below his feet (so a leap over a roof leaves it alone)
function mSmash(p, r, dir, d) { return kSmash(p, r, dir, d, Math.min(r, Math.max(0.5, p.y - muffy.y))); }
const M_NEAR = [[0, 0.3, 0.18], [0, 0.6, 0.18], [0.22, 0.5, 0.1], [-0.22, 0.5, 0.1]], M_FEET = [[0, 0.05, 0.16], [0.1, 0.05, 0.1], [-0.1, 0.05, 0.1]];
function muffyAt(h, pts) { for (const [x, y, z] of pts) { muffy.local(x * h, y * h, z * h, _mp); if (city.cellAt(_mp.x, _mp.y, _mp.z)) return _mp; } return null; }
const _fq = new THREE.Quaternion(), _fy = new THREE.Quaternion(), _fa = new THREE.Vector3(), _fs = new THREE.Matrix4(), _fm = new THREE.Matrix4();
function kFlatten(K, D) {
  K.flat = { t: 0, dx: D.x, dz: D.z }; K.act = null; K.speed = 0; audio.hit(6); shake = Math.max(shake, 0.8); toast(`Flattened ${K.cfg.label}!`);
}
function kFlatStep(dt) {
  // (knocked flat on his back along the ball's path, squashed to 7% against the road, held, sprung back, then up again)
  for (const K of [crest, cinder]) {
    const F = K.flat; if (!F) continue; F.t += dt; const t = F.t, e = (u) => u * u * (3 - 2 * u), c = (u) => Math.min(1, Math.max(0, u));
    let fall, sy;
    if (t < 0.35) fall = (t / 0.35) ** 2; else if (t < 4.4) fall = 1; else fall = 1 - e(c((t - 4.4) / 0.6));
    if (t < 0.25) sy = 1; else if (t < 0.4) sy = 1 - 0.93 * (t - 0.25) / 0.15; else if (t < 2.9) sy = 0.07;
    else { const u = t - 2.9; sy = 1 - 0.93 * Math.exp(-3 * u) * Math.cos(10 * u); }
    const R = K.root;
    if (t >= 5) { K.flat = null; R.matrixAutoUpdate = true; R.scale.set(1, 1, 1); continue; }
    // (the root's matrix by hand: squash in world space, about the road, after the fall)
    R.matrixAutoUpdate = false; R.scale.set(1, 1, 1);
    _fy.setFromAxisAngle(_fa.set(0, 1, 0), R.rotation.y); _fq.setFromAxisAngle(_fa.set(F.dz, 0, -F.dx), fall * Math.PI / 2).multiply(_fy);
    const sx = 1 + 0.4 * (1 - sy), lift = 0.4 * BODY_R(K) * fall;
    _fm.makeRotationFromQuaternion(_fq).premultiply(_fs.makeTranslation(0, lift, 0)).premultiply(_fs.makeScale(sx, sy, sx));
    _fm.premultiply(_fs.makeTranslation(R.position.x, R.position.y, R.position.z)); R.matrix.copy(_fm); R.matrixWorldNeedsUpdate = true;
  }
}
function muffyProbe(h, wallsOnly = false) {
  // (front of the chest and knees; the arms either side, a little ahead. wallsOnly: a facade panel or an inside wall,
  // not the bare floors and columns of a wreck)
  for (const [x, y, z] of [[0, 0.3, 0.3], [0, 0.65, 0.3], [0.3, 0.55, 0.12], [-0.3, 0.55, 0.12], [0.22, 0.3, 0.2], [-0.22, 0.3, 0.2]]) {
    muffy.local(x * h, y * h, z * h, _mp); if (city.cellAt(_mp.x, _mp.y, _mp.z) && (!wallsOnly || city.hitB.fac[city.hitI] || city.hitB.wall[city.hitI])) return _mp;
  }
  return null;
}
function muffyBody(dt, x0, z0) {
  const h = muffy.h, F = muffy.fwd(_mf).clone(), d = muffy.damage;
  if (muffy.toss) {
    if (h < 10) {
      // (small and thrown, he bounces off a building: the side he hit turns his flight back, at half the speed)
      const T = muffy.toss, occ = (x, z) => [0.2, 0.5, 0.9].some((k) => city.cellAt(x, muffy.y + k * h, z));
      if (!occ(muffy.x, muffy.z)) return;
      // (Normal smashes his way through, a little slowed; the other forms bounce off, unless already inside a wreck)
      if (muffy.form === 0) { mSmash(muffy.local(0, h / 2, 0, new THREE.Vector3()), mR(1.6), _kv.set(T.vx, 0, T.vz).normalize().clone(), 1); T.vx *= 0.9; T.vz *= 0.9; return; }
      if (occ(x0, z0)) return;
      const bx = occ(muffy.x, z0), bz = occ(x0, muffy.z);
      if (bx || !bz) T.vx *= -0.5; if (bz || !bx) T.vz *= -0.5;
      muffy.x = x0; muffy.z = z0; audio.hit(1.5); fx.burstDust(muffy.local(0, h / 2, 0, _mv), 2, 3, 2);
      return;
    }
    if ((mBodyT -= dt) > 0) return; mBodyT = 0.06;
    const T = muffy.toss, c = new THREE.Vector3(muffy.x, muffy.y + h / 2, muffy.z), v = new THREE.Vector3(T.vx, muffy.vy, T.vz);
    for (const o of [0, 0.35, -0.35]) { const q = c.clone().addScaledVector(_kv.set(0, 1, 0), o * h); if (city.cellAt(q.x, q.y, q.z)) { mSmash(q, mR(0.3 * h), v.clone().normalize(), 1); break; } }
    return;
  }
  if (muffy.ball) {
    if ((mBodyT -= dt) > 0) return; mBodyT = 0.06;
    const R = muffy.rollR, c = muffy.ballCentre(new THREE.Vector3()), big = muffy.size === '40m';
    if (muffy.speed > 20) { city.smashTag = true; kSmash(muffy.local(0, R, R * 0.6, new THREE.Vector3()), mR(R * 0.75), F, d); city.smashTag = false; }
    // (small, he rolls into a kaiju's feet and flips it onto its head)
    if (!big && muffy.speed > 8) for (const K of [crest, cinder]) {
      if (!K.ready || K.flat || K.flip || K.state !== 'play') continue;
      const p = kTouch(K, c, R) || (Math.hypot(K.x - c.x, K.z - c.z) < 0.6 * BODY_R(K) + R ? c : null); if (!p) continue;
      kFlip(K, F, p.clone()); mZoom = { t: 0, K };
    }
    // (at 40 m he no longer bowls a kaiju over: he rolls it flat)
    if (big && muffy.speed > 8) for (const K of [crest, cinder]) {
      if (!K.ready || K.flat || (K.state !== 'play' && K.state !== 'stand')) continue;
      if ((Math.hypot(K.x - c.x, K.z - c.z) > R + BODY_R(K) && !kTouch(K, c, R)) || c.y - R > K.root.position.y + 20) continue;
      kFlatten(K, F);
    }
    return;
  }
  if (muffy.speed < 0.5) return;
  if (h < 10 && muffy.form === 3) {
    // small Tempest: breaks through wall panels, slowed to under half his walk
    const p = muffyProbe(h, true); if (!p) return;
    muffy.speed = Math.min(muffy.speed, 0.4 * muffy.kmh('tempest_walk') / 3.6);
    if ((mBodyT -= dt) > 0) return; mBodyT = 0.06;
    kSmash(p.clone(), mR(0.4 * h), F, d); return;
  }
  if (muffy.form === 0 || h < 10) {
    // (every frame: the good guy must not sink in before he bounces. Small, only wall panels stop him.)
    const p = muffyProbe(h, h < 10); if (!p) return;
    // (indoors, small: the wall gives way as he walks into it, barely slowing him; outside, walls still stop him)
    if (h < 10 && mIndoors()) { mSmash(p.clone(), mR(1.4), F, 1); muffy.speed *= 0.97; return; }
    // (he slides along a wall at his side; only what's straight ahead stops him, with a small bounce back)
    const ax = muffy.x - p.x, az = muffy.z - p.z, al = Math.hypot(ax, az) || 1, nx = ax / al, nz = az / al;
    const mx = muffy.x - x0, mz = muffy.z - z0, into = mx * nx + mz * nz;
    if (into < 0) { muffy.x -= nx * into; muffy.z -= nz * into; }
    const head = muffy.fwd(_kv).x * nx + muffy.fwd(_kv).z * nz;
    if (head < -0.7) { if (muffy.form === 0 && h >= 10) muffy.push.set(nx * Math.max(6, muffy.speed * 0.4), nz * Math.max(6, muffy.speed * 0.4)); muffy.speed = 0; }
    else muffy.push.set(nx * 3, nz * 3);
    return;
  }
  if ((mBodyT -= dt) > 0) return; mBodyT = 0.06;
  // (big Pulse and Tempest: the body breaks what it touches; low buildings go under his feet, with a little drag)
  const p = muffyAt(h, M_NEAR); if (p) mSmash(p.clone(), mR(0.2 * h), F, d);
  const q = muffyAt(h, M_FEET);
  if (q) { const r = mR(0.12 * h); q.y = muffy.y + r; kSmash(q.clone(), r, F, d, r); muffy.speed *= 0.92; }
}
// (Crestback and Cinder, while you play TeMuffy or Cannon: held still, dancing and strutting, unless one is hunting)
function kIdle(dt) {
  if (intro.D) return; // (the defender's entrance: the kaiju hold still)
  for (const K of [crest, cinder]) {
    if (K.ready && K.state === 'stand' && !K.cine) K.enter(); // (standing by: in the world, milling about)
    if (!K.ready || K.state !== 'play' || K.intro || (huntOf(K) && huntOf(K).phase !== 'thrown') || K.flip || K.flat) continue;
    kMill(K, dt);
  }
}
// minding its own business: mostly still; every 4-9 s a short stroll (1-2 s at an amble) on a new heading that's
// clear of buildings for 80 m (it never wades into one), or now and then a strut
// (a kaiju only turns as it walks, so the stroll is the look-round too)
function kMill(K, dt) {
  const M = K.mill || (K.mill = { t: 1 + Math.random() * 4, face: K.face, walk: 0 });
  if (K.act) { M.walk = 0; return K.control(dt, 0, 0, false, K.face); }
  if ((M.t -= dt) <= 0) {
    M.t = 4 + Math.random() * 5;
    if (Math.random() < 0.75 && K.mode2 === 'ground') {
      const y = K.root.position.y;
      for (let k = 0; k < 4; k++) { // (up to 4 headings tried: a little to either side first, then further round)
        const h = K.face + (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * (k < 2 ? 0.9 : 2.6)), fx = Math.sin(h), fz = Math.cos(h); let clear = true;
        for (let d = 20; d <= 80 && clear; d += 20) if (city.cellAt(K.x + fx * d, y + 25, K.z + fz * d) || city.cellAt(K.x + fx * d, y + 50, K.z + fz * d)) clear = false;
        if (clear) { M.face = h; M.walk = 1 + Math.random(); break; }
      }
    } else K.move(Math.random() < 0.5 ? 'dance' : 'peacock');
  }
  K.roaming = true; // (an amble: no gallop, slow turns)
  if (M.walk > 0) { M.walk -= dt; K.control(dt, Math.sin(M.face), Math.cos(M.face), false, M.face); }
  else K.control(dt, 0, 0, false, K.face);
  K.roaming = false;
}
function stepMuffy(dt) {
  mGrowStep(dt);
  // (small, under a roof: the hint to jump up and out, again each time he goes in, at most every 4 s)
  mInT -= dt; const inside = muffy.ready && muffy.riseTo == null && !muffy.toss && !!mIndoors();
  if (inside && !mIn && mInT <= 0) { toast('Elevate yourself! (jump)'); mInT = 4; } mIn = inside;
  kIdle(dt);
  if (!muffy.ready || muffy.state !== 'play') return;
  stepHunt(dt); stepHunt(dt, hunt2); muffyTraffic(dt);
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  const mx = Math.sin(yaw) * f + Math.cos(yaw) * r, mz = Math.cos(yaw) * f - Math.sin(yaw) * r;
  const x0 = muffy.x, z0 = muffy.z;
  muffy.update(dt, mx, mz, keys.has('ShiftLeft') || keys.has('ShiftRight'));
  mVersus();
  if (muffy.size === '40m' && !muffy.busy) { muffy.bigT -= dt; if (muffy.bigT <= 0 && !muffy.toss && !muffy.air && !muffy.act && !muffy.switching) { muffy.bigT = 0; mBoulder = false; muffySize('2m'); } }
  fruitStep(dt);
  muffy.jumpHeld = keys.has('Space');
  muffyBody(dt, x0, z0);
  // the banana rides along unseen (sound and the rest of the game measure from H.pos)
  muffy.local(0, Math.max(2, muffy.h), 0, H.pos); H.vel.set(0, 0, 0);
}
function muffyCamera(dt, C = muffy) {
  const pt = pitch - (C === cannon ? 0.13 : 0); // (Seb-bot: tilted down a little more, to see the ground he's smashing)
  camF.set(Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt));
  camR.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const h = (C.ready ? C.h : 40) * C.root.scale.y, eye = C.toss ? h * 0.5 : C.ball ? C.rollR * 1.3 : h * 0.8; // (thrown: aimed at his middle, which he tumbles about)
  const tgt = _p.set(C.x, C.y + eye, C.z), big = C === cannon; // (Cannon: kaiju-sized, the camera a little closer for his size)
  camera.position.copy(tgt).addScaledVector(camF, -(Math.max(4.5, h * (big ? 1.9 : 2.4)) + Math.min(C.speed, 120) * 0.3 * Math.min(1, h / 40)));
  // among buildings the camera climbs, so it looks down into the streets rather than into walls
  let walls = 0; for (let k = 2; k <= 7; k++) { const u = k / 8; if (city.cellAt(tgt.x + (camera.position.x - tgt.x) * u, tgt.y + (camera.position.y - tgt.y) * u, tgt.z + (camera.position.z - tgt.z) * u)) walls++; }
  mLift += ((walls ? Math.min(70, h * 1.75, (0.6 + walls * 0.3) * h) : 0) - mLift) * Math.min(1, dt * (walls ? 1.2 : 0.5));
  mLift = Math.min(mLift, 70, h * 1.75); camera.position.y += mLift; // (capped by his height at once: after a swap to 2 m it would linger up high)
  const gy = Math.max(groundHeight(camera.position.x, camera.position.z), WATER_Y) + Math.max(0.6, Math.min(4, h * 0.2)); if (camera.position.y < gy) camera.position.y = gy;
  // (a 2 m TeMuffy's camera shakes less: the blasts are smaller, and it sits close)
  shakeT += dt; const sk = Math.min(shake, 1.4) * Math.min(1, 0.25 + h / 40); shake = Math.max(0, shake - dt * 1.6);
  _w.copy(camera.position).add(camF);
  // (a small Boulder flips a kaiju: the camera swings out and up for ~4 s to watch it fall, then eases back)
  if (mZoom) {
    const Z = mZoom, K = Z.K, t = (Z.t += dt), w = Math.min(1, t / 0.6, Math.max(0, (4.2 - t) / 1.2)), ws = w * w * (3 - 2 * w);
    if (t > 4.2 || !mmode) mZoom = null;
    else {
      const L = _kv.set(K.x, K.root.position.y + 25, K.z), P = _mzP.set(L.x - camF.x * 150, L.y + 55, L.z - camF.z * 150); // (on the kaiju: the ball is long gone, its fall is the show)
      P.y = Math.max(P.y, groundHeight(P.x, P.z) + 10);
      camera.position.lerp(P, ws); _w.lerp(L, ws);
    }
  }
  camera.lookAt(_w);
  if (sk > 0) { camera.rotateX(Math.sin(shakeT * 31) * sk * 0.03); camera.rotateZ(Math.sin(shakeT * 43 + 1) * sk * 0.012); }
  if (Math.abs(camera.fov - 62) > 0.05) { camera.fov += (62 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  // the see-through hole round his chest, for the building shaders
  camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const c = _w.set(C.x, C.y + eye * 0.8, C.z).applyMatrix4(camera.matrixWorldInverse);
  U.cut.value.set(c.x, c.y, c.z, big ? 50 : Math.max(3, h * 1.2));
}
// smash: the hero's kind of damage, at kaiju scale
function kSmash(p, r, dir, k = 1, ry = r) {
  r *= ACT.k; ry *= ACT.k; // (a smaller kaiju's blows reach less)
  city.heroActing = true; const n = city.smash(p, r, dir, 2, 63, ry); city.heroActing = false;
  _kv.copy(dir || _kd.set(0, 0, 0)).multiplyScalar(30 * k);
  port.shove(p, r, _kv, 2 * k); traffic.hit(p, r * 1.2, dir); wrecks.hit(p, r * 1.2, dir);
  if (n) { audio.hit(Math.min(6, n * 0.3), true); shake = Math.max(shake, 0.3); }
  return n;
}
// push: force on the building at p; enough of it and the building goes over whole
function kPush(p, dir, force) {
  _kv.copy(dir).multiplyScalar(25); port.shove(p, 12, _kv, 2); traffic.hit(p, 14, dir); wrecks.hit(p, 14, dir);
  const r = city.push(p, dir, force); if (r === null) return null;
  const d = kDist(p), pn = panOf(p.x, p.z);
  fx.burstDust(p, 8, 8, 10); audio.crack(0.7, d, pn); shake = Math.max(shake, 0.35);
  if (r === 'over') { audio.strain(1.5, d, 2.5, pn); shake = Math.max(shake, 0.6); }
  return r;
}
// click: punches chain left-right. A click once the current fist has landed (0.5 s into the clip) cuts its
// follow-through and throws the other; a click before that is queued (one deep) and thrown the moment it lands.
let kPunchQ = false;
const isPunch = (A) => A && (A.name === 'smashLeft' || A.name === 'smashRight');
function kPunch() {
  const A = kaiju.act;
  if (isPunch(A)) { if (A.a.time < kaiju.cfg.T.punch) { kPunchQ = true; return; } for (const h of A.hits) if (!h.done && A.a.time >= h.t) { h.done = true; h.fn(kaiju, A); } kaiju.act = null; } // (a landed fist counts even if the next click cuts its follow-through this frame)
  kPunchQ = false;
  const s = (kSide ^= 1) ? 1 : -1, F = kaiju.fwd(_kd).clone();
  // a smash: the swing reaches furthest forward at ~0.5 s (hand ~37 m up, 46 m ahead); the body's own spheres carve as
  // it lunges, and the fist lands a hard hit where it is and just beyond
  const T = kaiju.cfg.T;
  kaiju.move(s > 0 ? 'smashLeft' : 'smashRight', [[T.punch, (K) => { const h = K.bonePos(s > 0 ? K.cfg.B.WL : K.cfg.B.WR, _kp).clone(); kSmash(h, 12, F, 1); kSmash(h.addScaledVector(F, 12), 10, F, 1); kSwat(K, K.bonePos(s > 0 ? K.cfg.B.WL : K.cfg.B.WR, _kp).clone(), 16, F); kHit(K, K.bonePos(s > 0 ? K.cfg.B.WL : K.cfg.B.WR, _kp).clone().addScaledVector(F, 6), 20, F, 'smash', 1); }]], T.punchSpeed);
}
function kChargeStart() {
  const F = new THREE.Vector3(), T = kaiju.cfg.T;
  kaiju.move('chargeUpPunch', [[T.strike, (K, A) => {
    K.fwd(F); const c = Math.min(1, (A.charge || 0) / 1.0), force = 1500 + 7000 * c;
    let hit = null; for (const z of [30, 40, 50]) for (const y of [35, 55]) if (hit === null) hit = kPush(K.local(-10, y, z, _kp), F, force);
    kHit(K, K.local(-6, 40, 34, _kp.clone()), 26, F, 'push', c);
    const g = K.local(-9, 0, 28, _kp.clone()); g.y = groundHeight(g.x, g.z) + 1; shockwave(g, 14 + 14 * c, 1 + c);
  }]], T.windSpeed, T.holdAt); // (Crestback's wind-up plays 3.2x: arms up in ~0.7 s; the charge itself counts from the press)
  if (kaiju.act?.name === 'chargeUpPunch') kaiju.act.relSpeed = T.relSpeed;
}
function kStomp() { if (kaiju.cfg.climber) return kaiju.jumpPress(yaw); if (kaiju.jumpT < 0 && kaiju.move('powerJumpStomp', [[1.4, (K) => { const p = K.local(0, 0, 8, _kp.clone()); p.y = Math.max(groundHeight(p.x, p.z), WATER_Y) + 1; shockwave(p, 31, 2.15); kQuake(K, p, 50, 1.2); if (isWater(p.x, p.z)) { port.surge(p.x, p.z, 0.8); audio.splash(1, kDist(p), 0); } }]])) { kaiju.act.free = true; kaiju.act.D = 1.55; kaiju.jumpT = 0; } } // full steering through the jump; walks straight on after landing
function kHeadbutt() { kaiju.move('headbutt', [[kaiju.cfg.T.head, (K) => { const F = K.fwd(_kd).clone(); kSwat(K, K.local(0, 45, 30, _kp.clone()), 18, F); kHit(K, K.local(0, 40, 30, _kp.clone()), 16, F, 'smash', 1.3); kSmash(K.local(0, 44, 30, _kp.clone()), 13, F, 1.5); kSmash(K.local(0, 28, 32, _kp.clone()), 12, F, 1.5); }]]); }
// Q: the tail swipe, at full power every time, then 10 s to recharge (the HUD bar fills back up). The bone spheres
// carve along the tail's whole path; these extra hits also sweep low, under its arc.
const PUSH_MOVES = new Set(['chargeUpPunch', 'roar']); // (moves whose body lunge must not smash: the charged push, and the roar, which flays with its waves)
// (tail sweep radii: a thin cut, like the heat vision's: kaiju.cfg.B.TAIL)
function kTail() {
  if (kaiju.tailCool > 0) return kAI || toast('Tail recharging');
  // the swing itself does the damage, through the tail's bone spheres (kSphereHits), thinned to a narrow cut: about
  // two blocks wide near the hips, one at the tip (TAIL_R). No extra hits above or below its path.
  if (kaiju.move('tailSwipe', [[kaiju.acts.tailSwipe.getClip().duration - 0.02, (K) => { K.tailOn = false; }]])) { kaiju.tailCool = 10; kaiju.tailOn = true; } // (on for the whole clip: the wind-up and follow-through spin the body too)
}
// E: the roar. Shells of rippling air spread from the mouth in a 30-degree cone at ~190 m/s, and the damage rides
// with them: the first wave smashes and shoves what stands right in front, later ones only break glass, wider and
// thinner as they go (out to ~330 m)
const roarWaves = [];
const roarMat = new THREE.ShaderMaterial({
  uniforms: { uA: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vE; void main() { vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vE = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'uniform float uA; varying vec3 vN; varying vec3 vV; varying float vE; void main() { float rim = pow(1. - abs(dot(vN, vV)), 2.5); float edge = smoothstep(0., .25, 1. - vE); gl_FragColor = vec4(vec3(.88, .94, 1.), clamp((rim * 1.8 + .1) * edge * uA, 0., .85)); }',
});
const roarGeo = new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, 0.52).rotateX(Math.PI / 2); // a cap round +z
// each wave carries its strength s (the roar's swell when it left the mouth); some carry damage, applied as the wave
// front passes each distance. Strong waves near the start smash and shove; the rest only break glass.
function roarWave(p, F, s, dmg) { const m = new THREE.Mesh(roarGeo, roarMat.clone()); m.position.copy(p); m.lookAt(p.clone().add(F)); m.frustumCulled = false; scene.add(m); roarWaves.push({ m, t: 0, s, p: p.clone(), F: F.clone(), dmg, step: 0 }); }
const ROAR_STEPS = [45, 90, 160, 240, 320];
// (damage samples span the whole 30-degree cone the wave is drawn in)
function roarHit(w, z) {
  const F = w.F, s = w.s, R = _kv.set(F.z, 0, -F.x).clone(), at = (x, y) => { const q = w.p.clone().addScaledVector(F, z).addScaledVector(R, x); q.y = groundHeight(q.x, q.z) + y; return q; };
  // strip: along 9 rays across the cone (3 bearings x 3 heights) find the first facade within 110 m and peel a
  // shallow layer off it (6 m), so the roar flays fronts rather than cutting through structure
  const strip = (s) => { for (const b of [-0.45, 0, 0.45]) { const d = F.clone().addScaledVector(R, b).normalize(); for (const y of [20, 42, 64]) for (let r = 16; r <= 110; r += 4) { const q = w.p.clone().addScaledVector(d, r); q.y = groundHeight(q.x, q.z) + y; if (city.cellAt(q.x, q.y, q.z)) { kSmash(q.addScaledVector(d, 2), 6 * s, d, 0.5); break; } } } };
  const glass = (r, ch) => { for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) { const q = at(x * z, 40); for (const y of [18, 45, 80]) if (city.cellAt(q.x, groundHeight(q.x, q.z) + y, q.z) && city.hitB) city.reveal(city.hitB); city.shatter(q, r, F, ch * s); } };
  if (z === 45 && s > 0.6) strip(s);
  else if (z === 90) { glass(34, 0.9); const q = at(0, 1); traffic.hit(q, 30 * s, F); wrecks.hit(q, 30 * s, F); }
  else if (z > 90) glass(34 + z * 0.07, [0, 0, 0.6, 0.4, 0.25][ROAR_STEPS.indexOf(z)]);
}
function updateRoarWaves(dt) {
  for (let k = roarWaves.length - 1; k >= 0; k--) {
    const w = roarWaves[k]; w.t += dt;
    const r = 6 + w.t * 190; w.m.scale.setScalar(r); w.m.material.uniforms.uA.value = Math.max(0, 1 - r / 340) * w.s;
    if (w.dmg) while (w.step < ROAR_STEPS.length && r >= ROAR_STEPS[w.step]) roarHit(w, ROAR_STEPS[w.step++]);
    if (r > 340) { scene.remove(w.m); w.m.material.dispose(); roarWaves.splice(k, 1); }
  }
}
// the swell over the clip (clip seconds): mouth opening from 0.4, full by 1.0, held to 1.7, gone by 2.2
const roarS = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, roarEnv = (t) => Math.min(roarS((t - 0.4) / 0.6), 1 - roarS((t - 1.7) / 0.5));
function kRoar(scream = true) {
  if (!kaiju.acts.roar) return; // (Cinder doesn't roar)
  const hits = [[0.45, (K) => { const h = K.head(); audio.roar(kDist(h), panOf(h.x, h.z), 3.6, scream); }]]; // (the attack roar screams; the hunt's find roar doesn't)
  let n = 0;
  for (let t = 0.45; t < 2.2; t += 0.14, n++) {
    const e = roarEnv(t), dmg = n % 3 === 1; // (every third wave carries damage: the cost stays bounded)
    hits.push([t, (K) => {
      const F = K.fwd(_kd).clone(), m = K.bonePos(K.cfg.B.JAW, _kp).clone().addScaledVector(F, 6);
      roarWave(m, F, 0.25 + 0.75 * e, dmg && e > 0.3); shake = Math.max(shake, 0.25 + 0.6 * e);
      if (e > 0.95 && !K.roarSurge) { K.roarSurge = true; port.surge(K.x + F.x * 120, K.z + F.z * 120, 0.5); }
    }]);
  }
  hits.push([2.3, (K) => { K.roarSurge = false; }]);
  kaiju.move('roar', hits, 0.9);
}
function kBite() {
  if (kHeld) return kThrow();
  kaiju.move('headbutt', [[kaiju.cfg.T.bite, (K) => {
    const p = K.local(0, 0, 30, _kp.clone()); p.y = groundHeight(p.x, p.z);
    const bx = port.nearestBox(p, 40), car = traffic.nearest(p, 35), tr = trams.nearest(p, 40);
    if (bx && (!car || bx.d < car.d)) { kHeld = port.take(bx); audio.heave(1.6); return; }
    if (car) { const w = traffic.take(car.car); w.kind = 'car'; kHeld = w; audio.heave(0.8); return; }
    if (tr) { tr.state = 'held'; kHeld = tr; audio.heave(1.4); return; }
    toast('Nothing to bite');
  }]], 1.2);
}
function kThrow(drop) {
  const it = kHeld; if (!it) return; badgeThrow(it);
  const fling = () => { kHeld = null; _kv.copy(camF).setY(Math.max(camF.y, -0.1)).normalize().multiplyScalar(drop ? 5 : 140); _kv.y += drop ? 0 : 30; if (it.kind === 'box') port.throwBox(it, _kv); else if (it.kind === 'car') wrecks.throw(it, _kv); else { it.state = 'thrown'; trams.fling(it, _kv); } };
  if (drop || !kaiju.move('headbutt', [[kaiju.cfg.T.fling, fling]], 1.3)) fling();
}
crest.onStep = cinder.onStep = (K, ankle) => {
  const p = K.bonePos(ankle, _kp).clone(), roof = K.cfg.climber && K.floor > groundHeight(K.x, K.z) + 10; p.y = roof ? K.floor + 0.5 : Math.max(groundHeight(p.x, p.z), WATER_Y) + 0.5;
  const d = kDist(p), F = K.fwd(_kd).clone();
  audio.step?.(d, panOf(p.x, p.z), K.speed > 30 ? 1.3 : 1); shake = Math.max(shake, K.speed > 60 ? 0.42 : K.speed > 25 ? 0.3 : 0.18);
  if (isWater(p.x, p.z) && K.floor < WATER_Y) { port.splash(p, true); waterRipple(p.x, p.z, 0.7); } else { fx.burstDust(p, 7, 5, 8); fx.stamp(p.x, p.z, 7, 0.4, 0.3); }
  if (roof || kSoft(K)) return; // (on a roof it treads lightly: it walks on it, not through it; nor with Space held)
  city.heroActing = true; city.smash(p.setY(p.y + 3), K.cfg.climber ? 5 * K.cfg.k : 7, F, 1); city.heroActing = false;
  _kv.copy(F).multiplyScalar(K.speed + 8).setY(-6); port.shove(p, 9, _kv, 2); traffic.hit(p, 10, F); wrecks.hit(p, 10, F);
};
const SWEEP = new THREE.Vector3();
// Cinder, yours, with Space held: harmless to buildings. It still can't walk through them: it stops at the wall.
// (not when a blow has flung it: then it smashes what it hits)
const kSoft = (K) => K.cfg.climber && kmode && !kAI && K === kaiju && keys.has('Space') && !(K.flungT > 0);
function kSphereHits(dt, x0, z0) {
  if (!kaiju.sph) return;
  if (kSoft(kaiju)) {
    if (kaiju.mode2 === 'ground' && kaiju.speed > 0.5) { const F = kaiju.fwd(_kd), roof = kaiju.floor > groundHeight(kaiju.x, kaiju.z) + 10;
      for (const S of kaiju.sph) if (kaiju.cfg.B.TRUNK.includes(S.n) && !(roof && S.p.y - S.r < kaiju.floor + 2) && city.cellAt(S.p.x + F.x * S.r, S.p.y, S.p.z + F.z * S.r)) { kaiju.x = x0; kaiju.z = z0; kaiju.speed = Math.min(kaiju.speed, 1.5); kaiju.root.position.x = x0; kaiju.root.position.z = z0; break; } }
    return;
  }
  if (kaiju.cfg.climber && ((kaiju.mode2 !== 'ground' && !(kaiju.flungT > 0)) || kaiju.graceT > 0)) return; // (flung by a push it does smash what it hits) // (the gecko jumping or clinging touches walls without harm)
  const B = kaiju.cfg.B, TRUNK = B.TRUNK, TAIL_R = B.TAIL, roof = kaiju.cfg.climber && kaiju.floor > groundHeight(kaiju.x, kaiju.z) + 10;
  let blocked = false;
  for (const S of kaiju.sph) {
    const sp = S.v.length(); S.cd -= dt;
    if (sp < 2.5 && !TRUNK.includes(S.n)) continue;
    if (roof && S.p.y - S.r < kaiju.floor + 2) continue; // (its feet on a roof: no treading through it)
    if (kaiju.tailOn && !TAIL_R[S.n]) continue;
    if (kaiju.tailOn && sp > 9) kHit(kaiju, S.p, S.r, SWEEP.copy(S.v).normalize().clone(), 'tail', 1); // (the swipe spins the whole body, so every bone sweeps a ring; only the outer tail cuts, a ring ~2 blocks wide at ~55-65 m, or the rest guts a whole disc)
    if (PUSH_MOVES.has(kaiju.act?.name) && !(B.LEG.some((l) => S.n.startsWith(l)) && kaiju.speed > 3 && kaiju.jumpY < 1)) continue; // (click and hold push: the clip throws the whole body into the swing, so chest, head, arms and tail would smash through first; only the legs still crush)
    const dir = SWEEP.copy(S.v).divideScalar(sp || 1).clone(), gy = groundHeight(S.p.x, S.p.z);
    if (sp > 9 && (S.cd <= 0 || (kaiju.tailOn && TAIL_R[S.n]))) { // (a swinging tail sweeps every frame: no gaps in its cut)
      // sweep from last frame's spot to this one in steps of about the sphere's radius (at most 8)
      const R = TAIL_R[S.n] || S.r, L = S.p.distanceTo(S.q), n = Math.min(8, Math.max(1, Math.ceil(L / R)));
      for (let k = 1; k <= n; k++) {
        const p = _kp.copy(S.q).lerp(S.p, k / n);
        if (city.cellAt(p.x, p.y, p.z) || city.cellAt(p.x + dir.x * R, p.y, p.z + dir.z * R)) { const kk = kDrag(); city.heroActing = true; const c = city.smash(p, R * 0.95, dir, kaiju.tailOn ? 2 : 1); city.heroActing = false; if (c) { audio.hit(Math.min(5, c * 0.25), true); shake = Math.max(shake, 0.25); kaiju.speed *= 1 - Math.min(0.2, c * 0.004) * kk; kaiju.kb.multiplyScalar(0.97); } S.cd = 0.06; }
      }
    } else if (TRUNK.includes(S.n) && kaiju.speed > 0.5 && city.cellAt(S.p.x + kaiju.fwd(_kd).x * S.r, S.p.y, S.p.z + _kd.z * S.r)) {
      // walking into anything smashes it (pushing is for the mouse: click and hold)
      if (S.cd <= 0) { S.cd = 0.08; const kk = kDrag(); city.heroActing = true; const c = city.smash(_kp.set(S.p.x + _kd.x * S.r, S.p.y, S.p.z + _kd.z * S.r), S.r, _kd, 1); if (c) kaiju.speed *= 1 - Math.min(0.2, c * 0.004) * kk; city.heroActing = false; }
    }
    if (S.p.y - gy < 45 && sp > 3) {
      _kv.copy(S.v).clampLength(0, 60);
      port.shove(S.p, S.r, _kv, 2);
      if (S.p.y - gy < S.r + 4) { traffic.hit(S.p, S.r * 1.3, dir); wrecks.hit(S.p, S.r * 1.3, dir); }
      if (S.p.y < WATER_Y + 20) port.hullHit(_kp.copy(S.p), _kv, S.r);
    }
  }
  if (blocked) { kaiju.x = x0; kaiju.z = z0; kaiju.speed = Math.min(kaiju.speed, 1.5); kPush(kaiju.local(0, 25, 24, _kp).clone(), kaiju.fwd(_kd).clone(), 900 * dt); }
}
// how much the building just met (city.hitB, from cellAt) drags on the kaiju: under knee height, barely at all
const kDrag = () => (city.hitB && city.hitB.H < 24 ? 0.15 : 1);
// ---------- kaiju vs kaiju ----------
// Both fight at once: you are one, the other is a simple AI (stepAI). Blows land when the striking point meets one of
// the other's body spheres: a smash (punch, headbutt, tail, stomp) knocks it back ~25 m/s and off kilter, a push (the
// charged push, Cinder's dive landing on it) flings it 90-210 m/s (~60-130 m), through whatever buildings are in the way. Every
// blow counts: at ten it lies down and sleeps for 20 s.
const other = (K) => (K === crest ? cinder : crest); let kAI = false; // (kAI: the AI's turn, while `kaiju` points at it)
const BODY_R = (K) => (K.cfg.climber ? 18 * K.cfg.k : 27); // (wide enough that chests and arms don't sink into each other)
function kHit(A, p, r, dir, kind, power = 1) {
  r *= ACT.k;
  // (a blow on TeMuffy or Cannon is your sound: heard clear, though the AI kaiju's own turn is muffled)
  if (mmode) return audio.clear(() => kHitMuffy(A, p, r, dir));
  if (cmode) return audio.clear(() => kHitCannon(A, p, r, dir));
  const B = other(A); if (!kmode || B.state !== 'play' || !B.sph || (A.act && A.act.hitK)) return false;
  let hit = false; for (const S of B.sph) if (S.p.distanceToSquared(p) < (r + S.r) ** 2) { hit = true; break; }
  if (!hit) return false;
  if (A.act) A.act.hitK = true; // (one landing per move)
  kStruck(B, dir, kind, power, p); return true;
}
// any kaiju within R of a landing (Crestback's stomp, Cinder's dive) takes it
function kQuake(A, p, R, power, kind = 'smash') { R *= ACT.k; if (cmode) { if (Math.hypot(cannon.x - p.x, cannon.z - p.z) < R + 16 && cannon.y - p.y < 30) audio.clear(() => kHitCannon(A, cannon.local(0, 20, 0, _kp.clone()), 24, _kv.set(cannon.x - p.x, 0, cannon.z - p.z).normalize().clone())); return; } if (mmode) { if (Math.hypot(muffy.x - p.x, muffy.z - p.z) < R + 4 && muffy.y - p.y < 20) audio.clear(() => kHitMuffy(A, muffy.local(0, 1, 0, _kp.clone()), 1, _kv.set(muffy.x - p.x, 0, muffy.z - p.z).normalize().clone())); return; } const B = other(A); if (kmode && B.state === 'play' && Math.hypot(B.x - p.x, B.z - p.z) < R + BODY_R(B) && Math.abs(B.root.position.y - p.y) < 40) kStruck(B, _kv.set(B.x - p.x, 0, B.z - p.z).normalize().clone(), kind, power, p); }
// a kaiju a blow can land on: in the fight, out cold, or standing by (struck, it joins in); not mid-flip or flattened
const kHittable = (K) => (K.state === 'play' || K.state === 'sleep' || K.state === 'stand') && !K.flat && !K.flip;
function kStruck(B, dir, kind, power, p) {
  B.blowAt = { x: B.x, z: B.z, t: U.time.value }; // (for the badges: how far, and where, a blow sends it)
  if (B.state === 'stand') B.enter(); // (knocked out of standing by: it's in the fight now)
  if (kind === 'tail' && (B.jumpY > 6 || B.lift > 6 || B.mode2 === 'air')) return; // (jumped over the tail)
  // (Cannon's cannonball: a tail launch and more, ~1.1 km, and no jumping over it)
  const push = kind === 'push', can = kind === 'cannon', tail = kind === 'tail' || can, R = Math.random();
  // knockback (m/s) and lift: a push throws it up to ~200 m with the charge; a tail swipe launches it ~800 m, tumbling
  const cs = can ? Math.sqrt(Math.min(1, power)) : 1; // (a part-charged cannonball throws it a shorter way: range ~ power)
  const v = push ? 60 + 190 * Math.min(1.2, power) : tail ? ((can ? 340 : 320) + 40 * R) * cs : 12 * power, // (a punch only rocks it back: combos keep landing)
    vy = push ? 30 : tail ? ((can ? 155 : 150) + 25 * R) * cs : 0; // (a tail launch: ~800 m, ~130 m up; a full push ~200 m)
  const d = _kd.set(dir.x, 0, dir.z); if (d.lengthSq() < 1e-4) B.fwd(d).negate(); d.normalize();
  if (B.state === 'sleep' && B.hitsTaken >= 10 && !B.wakeTo) { // (already out cold: the limp body is shoved along the ground and stays flat, no lift, no tumble; out a while longer)
    B.kb.addScaledVector(d, Math.min(v, 120) * 0.5); B.ragKick(0.5); B.sleepT = Math.max(B.sleepT, 8); B.hitsTaken++;
    const q = p || B.local(0, 10, 0, _kp.clone()); if (!kStruck.quiet) { audio.clap(1, kDist(q), panOf(q.x, q.z)); audio.hit(3); } fx.burstDust(q, 8, 5, 10); shake = Math.max(shake, 0.5);
    return;
  }
  B.kb.addScaledVector(d, v); if (push || tail) B.speed = 0; if (vy && !(B.cfg.climber && B.mode2 !== 'ground')) B.kbY = Math.max(B.kbY, vy); B.act = null; B.tailOn = false; if (B.ai) B.ai.cd = 0.8 + Math.random() * 0.6; // (knocked out of whatever it was doing)
  if (B.cfg.climber && B.mode2 !== 'ground') { // (the gecko is knocked off its wall, or on through the air)
    B.mode2 = 'air'; B.wall = null; B.hopV = 0; B.dive = false; B.held = true; B.diveAtTop = false; B.airT = 1; B.vel = (B.vel || new THREE.Vector3()).copy(B.kb); B.kb.set(0, 0, 0); B.vy = vy || 12; B.noGrip = 0.5; B.jumpPose();
  }
  if (push || tail) B.flungT = tail ? 4 : 1.5;
  if (push) B.tumble = (Math.random() < 0.5 ? -1 : 1) * (1.2 + 1.2 * Math.min(1, power));
  if (tail) B.tumble = (Math.random() < 0.5 ? -1 : 1) * (1.5 + 0.8 * R); // (a big hit: head over heels, about a turn in the air)
  B.ragKick(push || tail ? 1 : 0.45);
  if (push || tail) B.play('idle', 0.15, 0); // (limp: the clip stops, the body takes it)
  // off kilter: leans away from the blow (its own frame: x to its left, z ahead)
  const f = d.x * Math.sin(B.face) + d.z * Math.cos(B.face), l = d.x * Math.cos(B.face) - d.z * Math.sin(B.face), k = push || tail ? 0.6 : 0.3 * Math.min(1.5, power);
  B.tiltX += f * k; B.tiltZ -= l * k;
  const q = p || B.local(0, 40, 0, _kp.clone()), dist = kDist(q), pn = panOf(q.x, q.z);
  const big = push || tail; if (!kStruck.quiet) { audio.clap(big ? 1.5 : 1, dist, pn); audio.hit(big ? 6 : 4); } fx.burstDust(q, 10, 6, 12); shake = Math.max(shake, big ? 1 : 0.6); // (kStruck.quiet: a Cannon punch brings its own thwack)
  B.hitsTaken++;
  // (the tenth: out cold, it ragdolls away and lies there)
  if (B.hitsTaken >= 10) badgeKO(B);
  if (B.hitsTaken >= 10) { B.kbY = Math.max(B.kbY, 60); B.tumble = B.tumble || 2.6; B.flungT = 3; B.wakeTo = null; B.state = 'sleep'; B.sleepT = 20; B.act = null; B.play('idle', 0.8, 0.3); toast(`${B.cfg.label} is out cold. Zzz`); }
  else toast(`${B.cfg.label} hit ${B.hitsTaken}/10`);
}
for (const K of [crest, cinder]) {
  K.onWake = (K) => toast(`${K.cfg.label} wakes up`);
  K.onDrag = (K) => { const p = K.local(0, 0, 0, _kp.clone()); p.y = Math.max(groundHeight(p.x, p.z), WATER_Y) + 2; fx.burstDust(p, 5, 4, 9); fx.stamp?.(p.x, p.z, 9, 0.3, 0.25); }; // (dragged along the ground: a furrow of dust)
  K.onThud = (K) => { K.ragKick(0.7); // (lands in a heap)
    if (K.state === 'play') { K.wakeTo = 'play'; K.state = 'sleep'; K.sleepT = 2.2; K.act = null; } // (lands in a heap, gets up)
    const p = K.local(0, 0, 0, _kp.clone()); p.y = Math.max(groundHeight(p.x, p.z), WATER_Y) + 1; shockwave(p, 14, 1); fx.burstDust(p, 10, 8, 14); };
}
// the banana flying into a kaiju fast enough bowls it over: down for 3 s, and it counts as a hit
function kBowl() {
  const sp = H.vel.length(); if (sp < 45) return;
  for (const K of [crest, cinder]) {
    if (!K.ready || !K.sph || (K.state !== 'stand' && K.state !== 'play') || (K.bowlT || 0) > performance.now()) continue;
    if (Math.hypot(K.x - H.pos.x, K.z - H.pos.z) > 80) continue;
    K.root.updateMatrixWorld(); let hit = false;
    for (const S of K.sph) { S.b.getWorldPosition(_kp); if (_kp.distanceToSquared(H.pos) < (S.r + 3) ** 2) { hit = true; break; } }
    if (!hit) continue;
    K.bowlT = performance.now() + 1500;
    kBy = 'banana'; if (badges.flag('bowl_' + K.cfg.name) && badges.flags.bowl_Crestback && badges.flags.bowl_Cinder) badges.give('bowler');
    if (H.mode === 'dash') { kStruck(K, H.vel, 'tail', 1, H.pos.clone()); kBy = null; toast(`Charged dash! ${K.cfg.label} goes flying`); H.vel.multiplyScalar(-0.3); continue; } // (a charged dash launches it like a tail swipe: ~800 m)
    kStruck(K, H.vel, 'smash', 0.6, H.pos.clone()); kBy = null;
    if (K.state !== 'sleep') { K.ragKick(1); K.play('idle', 0.15, 0); K.kbY = 32; K.tumble = (Math.random() < 0.5 ? -1 : 1) * 0.4; K.flungT = 2; toast(`Bowled over ${K.cfg.label}!`); } // (ragdolls over, lands in a heap, gets up)
    H.vel.multiplyScalar(-0.3);
  }
}
// the Cannon and a kaiju can't stand in one place either: they shove apart, the kaiju giving 3/4 of the way (he's
// the heavier); not while he flies as the cannonball (that goes through, and hits), nor one well above the other
const C_BODY = 22;
function cVersus() {
  if (!cannon.ready || cannon.state !== 'play' || cannon.flying) return;
  for (const K of [crest, cinder]) {
    if (!K.ready || K.state === 'hidden' || K.state === 'rise' || K.mode2 === 'wall' || Math.abs(K.root.position.y - cannon.y) > 45) continue;
    const dx = K.x - cannon.x, dz = K.z - cannon.z, d = Math.hypot(dx, dz) || 1, o = C_BODY + BODY_R(K) - d; if (o <= 0) continue;
    // (a kaiju with a building at its back stays put, and he takes the whole shove)
    const ux = dx / d, uz = dz / d, nx = K.x + ux * o * 0.75, nz = K.z + uz * o * 0.75, y = K.root.position.y;
    const wall = city.cellAt(nx + ux * 12, y + 25, nz + uz * 12) || city.cellAt(nx + ux * 12, y + 50, nz + uz * 12), kk = wall ? 0 : 0.75;
    K.x += ux * o * kk; K.z += uz * o * kk; cannon.x -= ux * o * (1 - kk); cannon.z -= uz * o * (1 - kk);
  }
}
// a 40 m TeMuffy and a kaiju shove apart too (half each; a kaiju with a building behind it stays, she takes it all)
function mVersus() {
  if (!muffy.ready || muffy.size !== '40m' || muffy.toss) return;
  const r = Math.max(8, 0.3 * muffy.h);
  for (const K of [crest, cinder]) {
    if (!K.ready || K.state === 'hidden' || K.state === 'rise' || K.mode2 === 'wall' || Math.abs(K.root.position.y - muffy.y) > 45) continue;
    const dx = K.x - muffy.x, dz = K.z - muffy.z, d = Math.hypot(dx, dz) || 1, o = r + BODY_R(K) - d; if (o <= 0) continue;
    const ux = dx / d, uz = dz / d, nx = K.x + ux * o * 0.5, nz = K.z + uz * o * 0.5, y = K.root.position.y;
    const wall = city.cellAt(nx + ux * 12, y + 25, nz + uz * 12) || city.cellAt(nx + ux * 12, y + 50, nz + uz * 12), kk = wall ? 0 : 0.5;
    K.x += ux * o * kk; K.z += uz * o * kk; muffy.x -= ux * o * (1 - kk); muffy.z -= uz * o * (1 - kk);
  }
}
// two kaiju can't stand in one place: their bodies push apart (unless the gecko is up a wall or over its head)
function kVersus() {
  const A = crest, B = cinder; if (!kmode || !A.ready || !B.ready || A.state === 'hidden' || B.state === 'hidden') return;
  if (B.mode2 === 'wall' || Math.abs(A.root.position.y - B.root.position.y) > 45) return;
  const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1, o = BODY_R(A) + BODY_R(B) - d;
  if (o <= 0) return;
  const ux = dx / d, uz = dz / d; A.x -= ux * o / 2; A.z -= uz * o / 2; B.x += ux * o / 2; B.z += uz * o / 2;
}
// a building the gecko clings to (or stands on) takes a third of the damage: its own toughness tripled, and
// smashes and pushes that reach it shrunk to a third (a smash's radius by 0.69: a third of the volume)
let guardB = null; const _gv = new THREE.Vector3();
function kGuard() {
  let b = null; const c = cinder;
  if (kmode && c.ready && (c.state === 'play' || c.state === 'sleep')) {
    if (c.mode2 === 'wall') b = c.wall?.b;
    else if (c.mode2 === 'ground' && c.floor > groundHeight(c.x, c.z) + 10 && city.cellAt(c.x, c.floor - 1.5, c.z)) b = city.hitB;
  }
  if (b && b.removed) b = null;
  if (b !== guardB) { if (guardB) guardB.tough /= 3; if (b) b.tough *= 3; guardB = b; }
}
const inGuard = (p, r) => { const b = guardB; if (!b || b.removed) return false; b.toLocal(p.x, p.y, p.z, _gv); return _gv.x > -r && _gv.z > -r && _gv.x < b.W + r && _gv.z < b.D + r && p.y < b.H + r; };
let roamS = 1; // (as the banana, a roaming kaiju breaks things at about half the reach and force)
{ const sm = city.smash.bind(city), pu = city.push.bind(city);
  city.smash = (p, r, ...a) => sm(p, (inGuard(p, r) ? r * 0.69 : r) * roamS, ...a);
  city.push = (p, dir, force) => pu(p, dir, (inGuard(p, 5) ? force / 3 : force) * roamS); }
// the AI: walks (runs, if far) at you, and when close throws punches, headbutts, tail swipes, the odd charged push
// and (Crestback) a stomp; the gecko also leaps at you from range and dives on you, and leaps off walls toward you.
// Asleep or with you asleep, it waits (and taunts).
// each kaiju's combo when in reach: [move, seconds till the next]. Crestback: jab-jab-headbutt, a breath, the charged
// push (0.8 s wind-up, arms high: the tell), a breath, tail swipe (jump it), stomp. Cinder: three quick jabs,
// headbutt, a breath, charged push, tail. From range Cinder also leaps in and dives (let it land, then strike).
const AI_PATTERN = {
  Crestback: [['punch', 1.1], ['punch', 1.4], ['head', 2.8], ['charge', 3.6], ['tail', 3.6], ['stomp', 4]],
  Cinder: [['punch', 0.9], ['punch', 0.9], ['punch', 1.2], ['head', 2.6], ['charge', 3.4], ['tail', 3.6]],
};
function stepAI(K, dt) {
  const T = kaiju, ai = K.ai || (K.ai = { cd: 1.5, hold: 0 }); ai.cd -= dt;
  const prev = kaiju; kaiju = K; kAI = true; audio.muffleOn();
  try {
    const dx = T.x - K.x, dz = T.z - K.z, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx, dz), R = Math.random();
    // (in range: its own reach, about 35 m at full size, plus the other's body)
    const kk = K.cfg.k || 1, inR = 35 * kk + BODY_R(T);
    let mx = 0, mz = 0, run = d > 140, face = a;
    if (K.act?.holding) { if ((ai.hold -= dt) <= 0) K.release(); }
    else if (T.state !== 'play') { if (!K.act && ai.cd <= 0 && T.sleepT > 3) { ai.cd = 6; K.move(R < 0.5 ? 'dance' : 'peacock'); } } // (taunts only a knockout, not a stumble)
    else if (K.act && (K.act.name === 'dance' || K.act.name === 'peacock')) K.act = null; // (you're back up: fight)
    else if (K.cfg.climber && K.mode2 === 'wall') { if (ai.cd <= 0) { ai.cd = 0.8; K.jumpPress(a); } } // (leaps at you if you're away from its wall; otherwise hops up)
    else if (K.cfg.climber && K.mode2 === 'air') { mx = dx / d; mz = dz / d; if (K.held && d < 30 && K.vy < 20) K.jumpRelease(); } // (over you: dive)
    else {
      if (d > inR - 12) { mx = dx / d; mz = dz / d; }
      if (K.cfg.climber && d > 90 && d < 230 && ai.cd <= 0 && !K.act) { ai.cd = 3; K.jumpPress(a); } // (from range: leap in, dive when over you)
      else if (d < inR && ai.cd <= 0 && !K.act) {
        let df = a - K.face; df = Math.atan2(Math.sin(df), Math.cos(df));
        if (Math.abs(df) < 0.5) {
          // a fixed combo, looped, so it can be learned and countered (see AI_PATTERN)
          const P = AI_PATTERN[K.cfg.name], [m, wait] = P[ai.step = ((ai.step ?? -1) + 1) % P.length];
          if (m === 'punch') kPunch(); else if (m === 'head') kHeadbutt(); else if (m === 'tail') { if (K.tailCool <= 0) kTail(); else kPunch(); }
          else if (m === 'charge') { kChargeStart(); ai.hold = 1.2; } else if (m === 'stomp') kStomp();
          ai.cd = wait;
        }
      }
    }
    if (K.mode2 === 'wall') K.control(dt, 0, 0, false, face, 0, 0); else K.control(dt, mx, mz, run, face);
    kSphereHits(dt, K.x, K.z);
  } finally { kaiju = prev; kAI = false; audio.muffleOff(); }
}
// ---------- as the banana: the kaiju roam ----------
// Each walks (or runs, when far) L-shaped routes: along one axis, then the other, to a spot somewhere near you;
// at the end it often dances or struts. Come within 200-400 m and it stops whatever it's doing, comes at you and
// swats (punches and headbutts that fling you away if they connect).
function kSwat(K, p, r, dir) {
  r *= ACT.k;
  if (kmode || mmode || cmode || p.distanceTo(H.pos) > r + 6) return;
  H.vel.set(dir.x, 0, dir.z).normalize().multiplyScalar(90).setY(35); shake = Math.max(shake, 0.8);
  audio.clap(1, kDist(p), panOf(p.x, p.z)); fx.burstDust(H.pos, 6, 4, 8); toast(`Swatted by ${K.cfg.label}!`);
}
function stepRoam(K, dt, calm = false) { // (calm: the fight's paused, it ignores you and wanders where it is)
  const ai = K.roam || (K.roam = { route: [], cd: 1, wait: Math.random() * 2 }); ai.cd -= dt;
  const prev = kaiju; kaiju = K; kAI = true; audio.muffleOn(0.4); roamS = 0.5;
  try {
    let mx = 0, mz = 0, run = false, face = K.face;
    const hx = H.pos.x - K.x, hz = H.pos.z - K.z, hd = Math.hypot(hx, hz), hy = H.pos.y - K.root.position.y;
    const taunt = K.act && (K.act.name === 'dance' || K.act.name === 'peacock');
    ai.eng = ai.eng || 200 + Math.random() * 200; // (how far off it notices you: 200-400 m)
    if (!calm && hd < ai.eng && hy < 160) { // (the banana's near: go for it and swat)
      face = Math.atan2(hx, hz); if (taunt) K.act = null; ai.route.length = 0;
      const kk = K.cfg.k || 1;
      if (hd > 70 * kk && !K.act) { mx = hx / hd; mz = hz / hd; run = hd > 150; }
      if (hd < 110 * kk && ai.cd <= 0 && !K.act) { let df = face - K.face; df = Math.atan2(Math.sin(df), Math.cos(df)); if (Math.abs(df) < 0.6) { if (Math.random() < 0.7) kPunch(); else kHeadbutt(); ai.cd = 0.6 + Math.random() * 0.6; } }
    } else if (!K.act) {
      if (ai.wait > 0) ai.wait -= dt;
      else if (ai.encore) { ai.encore = false; K.move(Math.random() < 0.5 ? 'dance' : 'peacock'); ai.wait = 1; } // (and often dances again)
      else {
        if (!ai.route.length) { const cx = calm ? K.x : H.pos.x, cz = calm ? K.z : H.pos.z, tx = cx + (Math.random() - 0.5) * 260, tz = cz + (Math.random() - 0.5) * 260; ai.route = Math.random() < 0.5 ? [[tx, K.z], [tx, tz]] : [[K.x, tz], [tx, tz]]; }
        const [px, pz] = ai.route[0], dx = px - K.x, dz = pz - K.z, d = Math.hypot(dx, dz);
        if (d < 20) { ai.route.shift(); if (!ai.route.length) { K.move(Math.random() < 0.6 ? 'dance' : 'peacock'); ai.wait = 1 + Math.random() * 2; ai.encore = Math.random() < 0.6; } } // (mostly it dances)
        else { mx = dx / d; mz = dz / d; run = d > 400; face = Math.atan2(dx, dz); }
      }
    }
    K.roaming = true; if (K.mode2 === 'wall') K.control(dt, 0, 0, false, face, 0, 0); else K.control(dt, mx, mz, run, face); K.roaming = false;
    kSphereHits(dt, K.x, K.z);
  } finally { kaiju = prev; kAI = false; audio.muffleOff(); roamS = 1; }
}
// ---------- as TeMuffy: one kaiju hunts him at a time ----------
// It searches (a slow, wandering walk), then runs at him for half the gap, and again, until it is within 200 m;
// then it roars and goes for him with its whole move set. A blow that lands, or a flatten, flip or knockout, ends its
// turn: the other kaiju takes up the hunt at once (its search gives him time to find fruit). H turns the hunt on and off.
const hunt = { on: false, K: null, phase: 'off', t: 0, gx: 0, gz: 0, head: 0, ai: { cd: 0, hold: 0 } };
// Act 3: both kaiju hunt at once, each with its own hunt (hunt2 is the second), and their combos come quicker
const HUNT1 = hunt;
const hunt2 = { on: false, K: null, phase: 'off', t: 0, gx: 0, gz: 0, head: 0, ai: { cd: 0, hold: 0 } };
const huntBoth = () => story.phase === 'act3';
const huntOf = (K) => (hunt.on && hunt.K === K ? hunt : hunt2.on && hunt2.K === K ? hunt2 : null);
function huntOff() { for (const h of [hunt, hunt2]) { h.on = false; h.phase = 'off'; } }
const HUNT_MOVES = { Crestback: [['punch', 1.1], ['head', 2.6], ['charge', 3.4], ['tail', 3.4], ['stomp', 3.8]], Cinder: [['punch', 0.9], ['head', 2.4], ['charge', 3.2], ['tail', 3.4], ['leap', 3]] };
const prey = () => (cmode ? cannon : muffy); // (whom the kaiju hunt: TeMuffy, or Cannon)
const huntOK = (K) => K && K.ready && !K.intro && (K.state === 'play' || K.state === 'stand');
function huntToggle() {
  if (hunt.on) { huntOff(); toast('Hunt off'); return; }
  const C = [crest, cinder].filter(huntOK);
  if (!C.length) {
    // (not risen yet: they walk out of the harbour, no cutscene, and the hunt starts once one is ready)
    const y = Math.atan2(prey().x + 1560, prey().z - 640);
    if (crest.state === 'hidden') crest.appear(-1560, 640, y).then(() => { if (mmode) muffyEnterHunt(); else if (cmode && !hunt.on) huntToggle(); }).catch((e) => toast('Stompa failed to load: ' + e.message));
    if (cinder.state === 'hidden') cinderAppear(-1560, 640, y); // (walks out like Stompa: his drop-in with its camera is the Act 2 story's, and would take the view off the hero you're playing)
    toast('The kaiju are coming…'); return;
  }
  if (huntBoth() && C.length === 2) { // (both at once, from either side)
    Object.assign(hunt, { on: true, K: crest, phase: 'wait', t: 2 }); Object.assign(hunt2, { on: true, K: cinder, phase: 'wait', t: 4 });
    toast('THE HUNT HAS BEGUN: Stompa and Klimba are both coming'); return; }
  hunt.on = true; hunt.K = C[(Math.random() * C.length) | 0]; hunt.phase = 'wait'; hunt.t = 3; toast(`Hunt on: ${hunt.K.cfg.label} is coming`);
}
function huntTurnOver(why, h = hunt) {
  if (hunt2.on) { h.phase = 'wait'; h.t = 3; if (why) toast(why); return; } // (both hunting: it backs off a moment, then comes again)
  const O = other(h.K); if (huntOK(O)) h.K = O;
  h.phase = 'wait'; h.t = 0; toast(`${why ? why + ' ' : ''}${h.K.cfg.label} takes up the hunt`);
}
// small TeMuffy indoors: a floor or roof over his head. Space then takes him straight up through it all to the roof
// (stuck inside after a throw, he is never trapped); in a building of 10 floors or more, to elevator music.
function mIndoors() { return muffy.size === '2m' && city.cellAt(muffy.x, muffy.y + muffy.h + 1.2, muffy.z) ? city.hitB : null; }
function muffyRiseOut() {
  if (muffy.toss || muffy.air || muffy.riseTo != null || muffy.switching) return false;
  const b = mIndoors(); if (!b) return false;
  const top = muffyFloor(muffy.x, muffy.z, 1e5, muffy.h); if (top < muffy.y + 2) return false;
  const floors = b.ny || Math.round(b.H / b.ch), d = top - muffy.y;
  muffy.rise(top, Math.max(6, d / 12)); if (floors >= 10) audio.elevator(true);
  toast(floors >= 10 ? `Going up… ${floors} floors` : 'Up and out');
  return true;
}
muffy.onRiseEnd = () => { audio.elevator(false); };
// small TeMuffy in the road: a moving car or tram that touches him knocks him flying, like a kaiju's blow
let mCarT = 0; const _mc = new THREE.Vector3();
function muffyTraffic(dt) {
  if ((mCarT -= dt) > 0 || muffy.size !== '2m' || muffy.toss || muffy.y > groundHeight(muffy.x, muffy.z) + 3) return;
  const c0 = muffy.local(0, 1, 0, _mc);
  for (const c of traffic.list) {
    if (c.gone > 0 || c.lane.speed < 3 || Math.abs(c.pos.x - c0.x) > 2.6 || Math.abs(c.pos.z - c0.z) > 2.6 || Math.hypot(c.pos.x - c0.x, c.pos.z - c0.z) > 2.4) continue;
    mCarT = 2; toast('Hit by a car!'); muffyStruck(c.lane.dx, c.lane.dz); return;
  }
  for (const tr of trams.list) {
    if (tr.state !== 'route' || Math.abs(tr.v) < 2 || !tr.cars.length || tr.cars[0].pos.distanceToSquared(c0) > 70 * 70 || !trams.hits(tr, c0, 0.8)) continue;
    const v = trams.routeVel(tr, _kv); mCarT = 2; toast('Hit by a tram!'); muffyStruck(v.x, v.z); return;
  }
}
// a kaiju's strike and TeMuffy: it reaches down at him (he is small beside it); his jump or leap can carry him clear
function kHitMuffy(A, p, r, dir) {
  const hh = huntOf(A); if (!hh || hh.phase !== 'attack' || !muffy.ready || muffy.toss || (A.act && A.act.hitK)) return false;
  const h = muffy.h, br = Math.max(3, 0.3 * h);
  if (Math.hypot(p.x - muffy.x, p.z - muffy.z) > r + br || muffy.y > p.y + r || muffy.y + h < p.y - r - 60) return false;
  if (A.act) A.act.hitK = true;
  // (mid-air, striking: he parries it. The blow is turned and the kaiju reels; the hunt carries on)
  const S = muffy.act; if (muffy.air && S && /^(smash|headbutt|chargeUp)/.test(S.key)) {
    audio.hit(4); shake = Math.max(shake, 0.5); fx.ring(_kp.set(muffy.x, muffy.y + h * 0.6, muffy.z), Math.max(6, h * 0.8), 0.5);
    kStruck(A, _kd.set(A.x - muffy.x, 0, A.z - muffy.z).normalize(), 'smash', 1, _kp.clone()); toast(`Parried! ${A.cfg.label} reels`); badges.add('argue'); return true;
  }
  muffyStruck(dir.x, dir.z); hh.phase = 'thrown'; return true;
}
// TeMuffy's strikes at 40 m land on a kaiju they reach
function mHitKaiju(p, r, F, kind, power) {
  if (muffy.size !== '40m') return;
  for (const K of [crest, cinder]) {
    if (!K.ready || !kHittable(K) || !K.sph) continue;
    // (her blows land with a thwack, an octave above the Cannon's, in place of the generic clap and wall hit)
    if (K.sph.some((S) => S.p.distanceToSquared(p) < (r + S.r) ** 2)) { audio.thwack(Math.min(1.5, power), kDist(p), panOf(p.x, p.z), 3); kStruck.quiet = true; try { kStruck(K, F, kind, power, p.clone()); } finally { kStruck.quiet = false; } }
  }
}
// small Boulder rolls into a kaiju's feet: it goes up and over, onto its head, limp, then flops back onto its feet
// the ball against a kaiju's body spheres (tail included): the sphere it touches, or null
function kTouch(K, c, R) { for (const S of K.sph) if (S.init && S.p.distanceToSquared(c) < (R + S.r) ** 2) return S.p; return null; }
function kFlip(K, D, p) {
  // launched, with a spin from where the ball struck (low: feet forward, head back), limp from the first frame
  K.act = null; K.speed = 0; K.kb.set(D.x, 0, D.z).multiplyScalar(14); K.kbY = Math.max(K.kbY, 100); K.tumble = 1; K.flungT = 3;
  K.ragSpin(p, D, 6); K.play('idle', 0.15, 0); K.flip = { t: 0 }; K.hitsTaken++;
  audio.hit(5); shake = Math.max(shake, 0.6); toast(`Flipped ${K.cfg.label}!`);
}
function kFlipStep(dt) { for (const K of [crest, cinder]) if (K.flip && (K.flip.t += dt) > 0.5 && K.lift <= 0) K.flip = null; }
function stepHunt(dt, hunt = HUNT1) {
  if (!hunt.on) return;
  if (hunt === HUNT1 && huntBoth() && !hunt2.on && hunt.K && huntOK(other(hunt.K))) { Object.assign(hunt2, { on: true, K: other(hunt.K), phase: 'wait', t: 3 }); toast(`${hunt2.K.cfg.label} joins the hunt!`); } // (Act 3: the second one, once it's ready)
  let K = hunt.K; if (!huntOK(K) && K?.state !== 'sleep') { const O = other(K); if (!hunt2.on && huntOK(O)) hunt.K = K = O; else return; }
  if (hunt.phase === 'thrown') { if (!muffy.toss) huntTurnOver('', hunt); return; }
  if (K.flat || K.flip || K.state === 'sleep') { if (hunt.phase !== 'wait') huntTurnOver(`${K.cfg.label} is down!`, hunt); return; }
  if (K.state === 'stand') K.enter();
  if (K.act && (K.act.name === 'dance' || K.act.name === 'peacock')) K.act = null; // (back to the hunt)
  const ai = hunt.ai; ai.cd -= dt;
  const P = prey(), dx = P.x - K.x, dz = P.z - K.z, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx, dz);
  let mx = 0, mz = 0, run = false, face = K.face;
  if (hunt.phase === 'wait') { if ((hunt.t -= dt) <= 0) { hunt.phase = 'search'; hunt.t = 5 + Math.random() * 3; hunt.head = a + (Math.random() - 0.5) * 2.5; } }
  else if (hunt.phase === 'search' || hunt.phase === 'dash') {
    if (d < 500) { // (found at 500 m: it closes in from there)
      hunt.phase = 'attack'; ai.cd = 1.5;
      const prev = kaiju; kaiju = K; kAI = true; try { if (K.acts.roar) kRoar(false); else { const h = K.head(); audio.roar(kDist(h), panOf(h.x, h.z), 2.4); } } finally { kaiju = prev; kAI = false; }
      toast(`${K.cfg.label} has found you!`);
    } else if (hunt.phase === 'search') {
      hunt.head += (Math.random() - 0.5) * 2 * dt; mx = Math.sin(hunt.head); mz = Math.cos(hunt.head); face = hunt.head;
      if ((hunt.t -= dt) <= 0) { hunt.phase = 'dash'; hunt.t = 25; hunt.gx = K.x + dx / 2; hunt.gz = K.z + dz / 2; }
    } else {
      const gx = hunt.gx - K.x, gz = hunt.gz - K.z, g = Math.hypot(gx, gz) || 1;
      mx = gx / g; mz = gz / g; run = true; face = Math.atan2(gx, gz);
      if (g < 25 || (hunt.t -= dt) <= 0) { hunt.phase = 'search'; hunt.t = 5 + Math.random() * 3; hunt.head = a + (Math.random() - 0.5) * 2.5; }
    }
  }
  if (hunt.phase === 'attack') {
    const prev = kaiju; kaiju = K; kAI = true; audio.muffleOn();
    try {
      face = a;
      if (K.act?.holding) { if ((ai.hold -= dt) <= 0) K.release(); }
      else if (K.cfg.climber && K.mode2 === 'wall') { if (ai.cd <= 0) { ai.cd = 0.8; K.jumpPress(a); } }
      else if (K.cfg.climber && K.mode2 === 'air') { mx = dx / d; mz = dz / d; if (K.held && d < 30 && K.vy < 20) K.jumpRelease(); }
      else {
        const kk = K.cfg.k || 1;
        if (d > 45 * kk) { mx = dx / d; mz = dz / d; run = d > 120; }
        if (d < 62 * kk && ai.cd <= 0 && !K.act) {
          let df = a - K.face; df = Math.atan2(Math.sin(df), Math.cos(df));
          if (Math.abs(df) < 0.5) {
            const P = HUNT_MOVES[K.cfg.name], [m, wait] = P[(Math.random() * P.length) | 0];
            if (m === 'punch') kPunch(); else if (m === 'head') kHeadbutt(); else if (m === 'tail') { if (K.tailCool <= 0) kTail(); else kPunch(); }
            else if (m === 'charge') { kChargeStart(); ai.hold = 1.2; } else if (m === 'stomp') kStomp(); else if (m === 'leap') K.jumpPress(a);
            ai.cd = wait * (hunt2.on ? 0.7 : 1); // (Act 3: quicker combos)
          }
        }
      }
      if (K.mode2 === 'wall') K.control(dt, 0, 0, false, face, 0, 0); else K.control(dt, mx, mz, run, face);
      kSphereHits(dt, K.x, K.z);
    } finally { kaiju = prev; kAI = false; audio.muffleOff(); }
    return;
  }
  if (hunt.phase !== 'wait') { const prev = kaiju; kaiju = K; kAI = true; try { K.control(dt, mx, mz, run, face); kSphereHits(dt, K.x, K.z); } finally { kaiju = prev; kAI = false; } }
  else K.control(dt, 0, 0, false, K.face);
}
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
function huntHud() { return [hunt, hunt2].map(huntHud1).filter(Boolean).join(' · '); }
function huntHud1(hunt) {
  if (!hunt.on || !hunt.K) return '';
  const K = hunt.K, n = K.cfg.label || K.cfg.name;
  if (hunt.phase === 'wait') return `${n} hunts in ${Math.ceil(hunt.t)} s`;
  if (hunt.phase === 'thrown') return '';
  const dx = K.x - prey().x, dz = K.z - prey().z, d = Math.hypot(dx, dz), rel = Math.atan2(dx, dz) - yaw;
  const ar = ARROWS[((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8], dist = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
  return `${n}${hunt.phase === 'attack' ? ' is coming!' : ' searching'} · ${dist} ${ar}`;
}
function stepKaiju(dt) {
  for (const K of [crest, cinder]) K.tailCool = Math.max(0, K.tailCool - dt);
  kGuard(); kVersus(dt);
  const O = other(kaiju); if (O.ready && O.state === 'stand') O.enter(); // (the other kaiju joins the fight)
  if (O.state === 'play' && !O.intro) { if (fightOff) stepRoam(O, dt, true); else stepAI(O, dt); } // (H: the fight on hold, the other kaiju wanders off smashing)
  if (kaiju.state !== 'play') { kaiju.local(0, 40, 0, H.pos); return; } // (knocked out: asleep)
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
  const mx = Math.sin(yaw) * f + Math.cos(yaw) * r, mz = Math.cos(yaw) * f - Math.sin(yaw) * r;
  if (lmb && kaiju.mode2 !== 'wall' && !kaiju.dive && (!kaiju.act || (kaiju.act.name === 'powerJumpStomp' && kaiju.jumpY > 4))) { kaiju.act = null; kChargeStart(); } // (from the ground, or mid-jump: the arc carries on)
  if (kPunchQ && (!kaiju.act || (isPunch(kaiju.act) && kaiju.act.a.time >= 0.5))) kPunch(); // (the queued punch)
  const x0 = kaiju.x, z0 = kaiju.z;
  kaiju.control(dt, mx, mz, keys.has('ShiftLeft') || keys.has('ShiftRight'), yaw, f, r);
  // the body meets the world as spheres on its bones (legs, knees, hips, torso, head, arms, tail). A sphere moving
  // fast smashes through whatever it meets, the way the banana does; the trunk moving slowly into a building is
  // stopped by it and leans on it, pushing it over in the end. Fast pieces (a swinging tail) are swept, not sampled.
  kSphereHits(dt, x0, z0);
  // the banana rides along unseen (sound and the rest of the game measure from H.pos)
  kaiju.local(0, 40, 0, H.pos); H.vel.set(0, 0, 0);
  if (kHeld) { const j = kaiju.bonePos(kaiju.cfg.B.JAW, _kp), o = kaiju.cfg.T.hold; kHeld.pos.copy(j).addScaledVector(kaiju.fwd(_kd), o[0]); kHeld.pos.y += o[1]; // (13 m ahead of the jaw bone: out in the teeth, not inside the head)
    kHeld.quat.setFromAxisAngle(_kv.set(0, 1, 0), kaiju.face + Math.PI / 2); }
}
function kaijuCamera(dt) {
  camF.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  camR.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const tgt = _p.set(kaiju.x, kaiju.root.position.y + 44 * (kaiju.cfg.k || 1), kaiju.z); // (the camera keeps its distance: a smaller kaiju fills less of the screen)
  const dist = 125 + kaiju.speed * 0.45; // (pulling far back at speed made him feel slower)
  camera.position.copy(tgt).addScaledVector(camF, -dist);
  // deep among buildings the camera climbs (up to 70 m), so it looks down into the streets rather than into walls
  let walls = 0; for (let k = 2; k <= 7; k++) { const u = k / 8; if (city.cellAt(tgt.x + (camera.position.x - tgt.x) * u, tgt.y + (camera.position.y - tgt.y) * u, tgt.z + (camera.position.z - tgt.z) * u)) walls++; }
  kLift += ((walls ? Math.min(70, 25 + walls * 12) : 0) - kLift) * Math.min(1, dt * (walls ? 1.2 : 0.5));
  camera.position.y += kLift;
  const gy = Math.max(groundHeight(camera.position.x, camera.position.z), WATER_Y) + 4; if (camera.position.y < gy) camera.position.y = gy;
  shakeT += dt; const sk = Math.min(shake, 1.4); shake = Math.max(0, shake - dt * 1.6);
  _w.copy(camera.position).add(camF);
  camera.lookAt(_w);
  if (sk > 0) { camera.rotateX(Math.sin(shakeT * 31) * sk * 0.03); camera.rotateZ(Math.sin(shakeT * 43 + 1) * sk * 0.012); }
  { const fv = 62 + Math.min(1, kaiju.speed / kaiju.cfg.run) * 8; if (Math.abs(camera.fov - fv) > 0.05) { camera.fov += (fv - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } } // (a wider view at a run: speed you can feel)
  // the see-through hole: the kaiju's chest in view space and the hole's radius there (~48 m), for the building shaders
  camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const c = _w.set(kaiju.x, kaiju.root.position.y + 35, kaiju.z).applyMatrix4(camera.matrixWorldInverse);
  U.cut.value.set(c.x, c.y, c.z, 48);
}
port.onSplash = (p, big) => { if (big) waterRipple(p.x, p.z, 0.5); const d = p.distanceTo(H.pos); if (d < 600) audio.debris(d, panOf(p.x, p.z)); if (big && d < 900) audio.splash(0.35, d, panOf(p.x, p.z)); }; // (water: a splash, never a bang)
city.onCreak = (b) => { const d = Math.hypot(b.x0 + b.W / 2 - H.pos.x, b.z0 + b.D / 2 - H.pos.z); if (d < 700) { const pn = panOf(b.x0 + b.W / 2, b.z0 + b.D / 2); if (Math.random() < 0.35) audio.strain(0.5, d, 1.2, pn); else audio.creak(d, pn); } };
city.onCrack = (p, n) => { const d = p.distanceTo(H.pos); if (n > 60 && d < 1500) { const pn = panOf(p.x, p.z); audio.crack(n / 400, d, pn); if (Math.random() < 0.3 && d < 900) audio.strain(n / 400, d, 0.8, pn); } }; // (a falling chain snapping apart: a crack)
city.onClap = (p, J) => { const d = p.distanceTo(H.pos); if (d < 1500) audio.clap(Math.min(1.5, J / 1500), d, panOf(p.x, p.z)); if (d < 500) shake = Math.max(shake, Math.min(0.6, J / 8000) * (1 - d / 500)); };
city.onFloorBeat = (c) => { const d = c.pos.distanceTo(H.pos); if (d < 1200) audio.floorBeat(d, panOf(c.pos.x, c.pos.z)); if (d < 700) { shake = Math.max(shake, 0.25); } };
city.onChunk = (c) => {
  if (c.b && c.b.laserT > city.time - 4 && badges.give('heat')) epicCam(c.pos); // (a section falling after a laser cut)
  audio.collapse();
  { const d = c.pos.distanceTo(H.pos); if (d < 1500 && c.count > 40) { const pn = panOf(c.pos.x, c.pos.z); audio.crack(c.count / 400, d, pn); if (c.count > 80 && d < 900) audio.strain(c.count / 400, d, c.groan || 1, pn); } } // (a section breaking away: a crack, and its steel straining while it hangs)
  shake = Math.max(shake, 0.6);
  fx.burstDust(c.pos.clone().setY(c.oy * c.ch), 8, 5, 16);
  toast(c.count > 300 ? 'Collapse!' : 'Section down');
};

// ---------- upgrades ----------
const UPG = [
  { id: 'smash', name: 'Peel Force', key: 'Ram', desc: 'Wider hole when you ram through a building.', costs: [8000, 34500] },
  { id: 'speed', name: 'Top Speed', key: 'Shift', desc: 'Faster boost flight. Faster means harder hits.', costs: [5500, 24000] },
  { id: 'grab', name: 'Grab & Throw', key: 'F', desc: 'Lift a tram or a car overhead and hurl it. Thrown, they carve through buildings.', costs: [2500] },
  { id: 'pound', name: 'Ground Pound', key: 'E', desc: 'Drop straight down through every floor, then a shockwave.', costs: [10500, 45500] },
  { id: 'heat', name: 'Heat Vision', key: 'Right mouse', desc: 'Hold to cut concrete at the crosshair.', costs: [18500, 61500] },
  { id: 'charge', name: 'Charged Dash', key: 'Hold left mouse', desc: 'Hold to charge, release to launch. Ends in a blast.', costs: [29500, 69500] },
  { id: 'meteor', name: 'Meteor Dive', key: 'R', desc: 'From above 40 m, dive at the crosshair. Impact grows with height.', costs: [34500, 56000] },
];
const save = Object.assign({ spent: 0, earned: 0, lv: {} }, store.get('save', {}));
// (two levels a skill, 150k t for the lot; level 2 is as strong as the old top level, so each bought level counts
// for LVX of the old ones in the power formulas)
const LVX = { smash: 2.5, speed: 2.5, pound: 2, heat: 2, charge: 1.5, meteor: 1.5 };
for (const u of UPG) if ((save.lv[u.id] || 0) > u.costs.length) save.lv[u.id] = u.costs.length; // (an old save: capped at 2)
save.spent = Math.min(save.spent, UPG.reduce((a, u) => a + u.costs.slice(0, save.lv[u.id] || 0).reduce((x, y) => x + y, 0), 0)); // (levels above 2 refunded; never charged more than it paid)
let atStand = false; // (the menu opened by walking into a banana stand: only there can upgrades be bought)
const lvN = (id) => save.lv[id] || 0; // (levels bought)
const lv = (id) => lvN(id) * (LVX[id] || 1); // (power)
const wallet = () => save.earned + city.tonnes - save.spent;
// story mode (js/story.js): lines, triggers, locks. Lifetime tonnes drive it.
const story = new Story({
  meet: (who) => meet(who),
  total: () => save.earned + city.tonnes,
  load: () => store.get('story', null), save: (s) => store.set('story', s),
  act1: () => { if (crest.state === 'hidden') kaijuRise(false); else if (!kmode) kaijuEnter(); },
  toast: (t) => toast(t),
  act3: (def) => act3Begin(def),
  end: (won) => { holdHunt = false; huntOff(); toast(won ? 'Melbourne is saved!' : 'Melbourne has fallen'); },
  act2: () => { // (Crestback up if he isn't, then Cinder drops in over Flagstaff and goes for him)
    if (crest.state === 'hidden') kaijuRise(true); // (he rises, you take him over, and Cinder follows)
    else { if (!kmode && !mmode && !cmode && ['stand', 'play', 'sleep'].includes(crest.state)) kaijuEnter(); // (you're Crestback when Cinder comes for him)
      if (cinder.state === 'hidden') cinderArrive().catch((e) => { console.error(e); toast('Klimba failed to load: ' + e.message); }); }
  },
});
function storyCode(c) {
  const ph = CODES[c.trim().toUpperCase()]; if (!ph) return 'Unknown code';
  if (ph === 'prologue') { save.lv = {}; save.spent = 0; save.earned = 0; city.tonnes = 0; story.s = { phase: 'prologue', seen: {}, t: 0, base: 0 }; story.save(); persist(); renderMenu(); return 'New story: starts when you go back'; }
  if (ph !== 'act1') { for (const u of UPG) save.lv[u.id] = u.costs.length; save.spent = UPG.reduce((a, u) => a + u.costs.reduce((x, y) => x + y, 0), 0); save.earned = Math.max(save.earned, save.spent - city.tonnes); } // (from Act 2 on, and in free play: the banana maxed out)
  save.earned = Math.max(save.earned, (ph === 'act1' ? STORY.act1 : STORY.act2) - city.tonnes); // (and the tonnage the story would have by then)
  story.s = { phase: ph === 'free' ? 'free' : 'prologue', seen: { intro: true, hint: true, act1b: ph === 'act2' }, t: 0, base: 0 };
  if (ph === 'act3') Object.assign(story.s.seen, { act1: true, act1b: true, act2: true });
  if (ph === 'act1') story.startAct1(); else if (ph === 'act2') story.startAct2(); else if (ph === 'act3') story.startAct3(); story.save(); persist(); renderMenu();
  return ph === 'free' ? 'Free play: everyone unlocked' : ph === 'act3' ? 'Act 3 begins when you go back (banana maxed)' : ph === 'act2' ? 'Act 2 begins when you go back (banana maxed)' : 'Act 1 begins when you go back';
}
// ---------- the Meet card: every entrance in the story gets its name, big, and a few stats ----------
// (power is a rating out of 100, not a measurement; heights and top speeds come from the models and their clips)
const MEET_POW = { banana: 45, crest: 95, cinder: 75, seb: 85, muffy: 60 };
let meetT = 0;
function meetStats(who) {
  const tall = (o) => { try { o.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o.root); return b.max.y - b.min.y; } catch { return 0; } };
  if (who === 'banana') return { name: 'Captain Banana Pants', h: '1.8 m', v: Math.round(boostV() * 3.6) + ' km/h' };
  if (who === 'crest' || who === 'cinder') { const K = who === 'crest' ? crest : cinder; return { name: K.cfg.label, h: Math.round(74 * (K.cfg.k || 1)) + ' m', v: Math.round(K.cfg.run * 3.6) + ' km/h' }; }
  if (who === 'seb') return { name: 'Seb-bot', h: (Math.round(tall(cannon)) || 74) + ' m', v: (Math.round(cannon.kmh('run')) || '?') + ' km/h' };
  const run = muffy.m ? Math.max(0, ...Object.entries(muffy.m.kmh || {}).filter(([n]) => /run/.test(n)).map(([, v]) => v)) : 0;
  return { name: 'TeMuffy', h: '2 to 40 m', v: (Math.round(run) || '?') + ' km/h' };
}
function meet(who) {
  const S = meetStats(who), el = $('meet'), p = MEET_POW[who] || 50;
  const PIC = { banana: 'banana', crest: 'stompa', cinder: 'klimba', seb: 'sebbot', muffy: 'temuffy' }; if (PIC[who]) el.querySelector('.mpic').src = `assets/portraits/${PIC[who]}.webp`; else el.querySelector('.mpic').removeAttribute('src'); // (the portrait sits in the card's top right)
  el.querySelector('.mname').textContent = who === 'banana' ? 'Captain\nBanana\nPants' : S.name; // (a tall card, not a wide one)
  el.querySelector('.mstats').innerHTML = `<span class="ms">Height <b>${S.h}</b></span><span class="ms">Top speed <b>${S.v}</b></span><span class="ms">Power <b>${p}%</b><span class="pw"><i style="width:${p}%"></i></span></span>`;
  el.classList.add('on'); clearTimeout(meetT); meetT = setTimeout(() => el.classList.remove('on'), 4550); // (slides in, 4 s, slides out to the left)
}
// ---------- Act 3: the defender dances in (TeMuffy or Seb-bot, a coin toss), says his piece, then both kaiju hunt him ----------
async function act3Begin(def) {
  holdHunt = true;
  // both kaiju on the scene first, quietly (no rise, no rooftop show): Crestback out of the bay, Cinder on the shore
  try {
    if (crest.state === 'hidden') { const y = Math.atan2(-1560, 640); await crest.appear(-1560, 640, y); }
    if (cinder.state === 'hidden' || cinder.intro) { cinder.intro = null; if (cinder.state === 'hidden') await cinderAppear(crest.x, crest.z, crest.face); }
  } catch (e) { console.error(e); }
  const A = kmode ? kaiju : crest;
  const sp = A.ready && Number.isFinite(A.face) ? A.local(0, 0, -220, new THREE.Vector3()) : H.pos.clone(); // (a little way behind the fight)
  if (!Number.isFinite(sp.x + sp.z)) sp.set(0, 0, 0);
  for (let i = 0; i < 60 && isWater(sp.x, sp.z); i++) { const d = Math.hypot(sp.x, sp.z) || 1; sp.x -= (sp.x / d) * 40; sp.z -= (sp.z / d) * 40; } // (in the bay: in toward the city till it's dry land)
  const fy = Number.isFinite(A.face) ? A.face : 0;
  // only the coin toss's hero is in Act 3: the other leaves the scene (and you leave him, if you were him)
  if (def === 'muffy') { if (cmode) cannonExit(); if (cannon.state !== 'hidden') cannon.hide(); }
  else { if (mmode) muffyExit(); if (muffy.state !== 'hidden') muffy.hide(); }
  if (def === 'muffy') {
    if (muffy.state === 'hidden') { await muffy.appear(MUFFY_HOME.x, MUFFY_HOME.z, MUFFY_HOME.face, '2m'); muffyGround(); } // (in Fitzroy Gardens, among the fruit, away from the fight)
    muffyEnter();
  } else { if (cannon.state === 'hidden') { H.pos.set(sp.x, H.pos.y, sp.z); yaw = fy; } cannonEnter(); } // (he appears where the banana is, facing the camera's way)
  const D = def === 'muffy' ? muffy : cannon, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 120 && !D.ready; i++) await wait(250);
  meet(def);
  // TeMuffy is just there: his song at once, the camera from high above (a speck) zooming down to 1 m.
  // Seb-bot drops out of the sky, very fast, into a ground pound; his song starts as his dance does
  let fall = false;
  if (def === 'muffy') audio.song('temuffy');
  else { cannon.air = true; cannon.y = cannon.floor() + 900; cannon.vy = -320; cannon.av.set(0, 0); cannon.speed = 0; cannon.act = null; fall = true; }
  // his big entrance: the camera low on the ground looking up, then a slow rising circle; he dances three times through his
  // lines; nothing else moves, and your keys wait (Esc skips it)
  keys.clear(); Object.assign(intro, { D, last: D, t: 0, dance: 0, len: 0, skip: false, said: false, fall, high: def === 'muffy', n: def === 'seb' ? 1 : 3, h: 0, song: def === 'seb' ? 'sebbot' : '' }); // (Seb-bot's dance runs 9 s: once)
  if (intro.high) intro.w = 1; // (TeMuffy's opens on a cut to the high shot, not a blend)
  story.say(def === 'muffy' ? 'act3muffy' : 'act3seb', {}, () => { intro.said = true; });
}
// the entrance, in game time: three full turns of the dance at least (restarted if anything cuts it short), on until his lines are said
function introStep(dt) {
  const I = intro, D = I.D; if (!D) return;
  if (I.fall) { // (Seb-bot on his way down: no dancing in the air; on touchdown, the big pound)
    if (D.air && !I.skip) { D.vy = Math.min(D.vy, -320); return; }
    D.air = false; D.vy = 0; D.y = D.floor(); I.fall = false; // (down, or Esc: down now)
    const g = D.local(0, 0, 0, new THREE.Vector3()); g.y = Math.max(groundHeight(g.x, g.z), WATER_Y) + 1;
    shockwave(g, 90, 3); shake = Math.max(shake, 1.6); audio.boom(1.6); fx.burstDust(g, 30, 14, 30);
    D.down(1.6); // (knocked flat by his own landing: he rights himself, then dances)
    return;
  }
  const n = I.n || 3, dk = () => D.act?.key || D.act?.name; // (heroes' acts have a key, the kaiju's a name)
  if (D.ready && (!I.len || I.dance < I.len * n || !I.said)) { // (dances on through his lines: n times at least)
    if (dk() !== 'dance') D.move('dance');
    if (dk() === 'dance') { I.len = I.len || D.act.a?.getClip?.().duration || 3; I.dance += dt; if (I.song) { audio.song(I.song); I.song = ''; } } // (Seb-bot's song starts with his dance)
  }
  if (I.skip || (I.len && I.dance >= I.len * n && I.said)) { if (I.song) { audio.song(I.song); I.song = ''; } // (skipped before he danced: his song all the same)
    if (dk() === 'dance') D.act = null;
    I.D = null; holdHunt = false; if (mmode) muffyEnterHunt(); else if (cmode && !hunt.on) huntToggle();
  }
}
const intro = { D: null, last: null, t: 0, w: 0, skip: false }, _ic = new THREE.Vector3(), _il = new THREE.Vector3();
function introLook(dt) {
  const D = intro.D || intro.last, on = !!intro.D && D.ready;
  intro.w += ((on ? 1 : 0) - intro.w) * Math.min(1, dt * 2.5); if (intro.w < 0.002 || !D) { intro.w = 0; return; }
  if (on) intro.t += dt;
  // (TeMuffy: first 4.5 s from high above, a speck, zooming down to the 1 m view; then the same as Seb-bot's)
  const Z = intro.high ? 4.5 : 0, t = Math.max(0, intro.t - Z), h = D.h || intro.h || 10, rise = sstep(Math.min(1, Math.max(0, (t - 2.5) / 7))); // (2.5 s low and in front, looking up; then up and round)
  const ang = (Number.isFinite(D.face) ? D.face : 0) + Math.sin(t * 0.3) * 0.9, r = Math.max(4.5, h * 1.3) * (1 + 0.5 * rise); // (sways within about 50 degrees of straight in front: his face, never his back)
  const gy = Math.max(groundHeight(D.x, D.z), WATER_Y);
  _ic.set(D.x + Math.sin(ang) * r, gy + 1 + h * 0.7 * rise, D.z + Math.cos(ang) * r);
  if (intro.t < Z) { const u = sstep(intro.t / Z); _ic.set(_ic.x + (D.x + Math.sin(ang) * 40 - _ic.x) * (1 - u), _ic.y + (gy + 520 - _ic.y) * (1 - u) ** 1.6, _ic.z + (D.z + Math.cos(ang) * 40 - _ic.z) * (1 - u)); }
  _il.set(D.x, D.y + h * 0.7, D.z);
  camera.position.lerp(_ic, intro.w); _em.lookAt(camera.position, _il, camera.up); _eq.setFromRotationMatrix(_em); camera.quaternion.slerp(_eq, intro.w);
}
// ---------- the fight bar: health (blows left before a knockout) and knockouts this act, street-fighter style ----------
let fightKey = '';
function fightHud(force) {
  const on = started && (story.at('act2') || kmode) && crest.state !== 'hidden' && crest.state !== 'rise' && cinder.state !== 'hidden' && cinder.ready && !menuOpen;
  const side = (K) => { const z = K.state === 'sleep' && !K.wakeTo; return [z ? 0 : Math.max(0, 10 - (K.hitsTaken || 0)), z ? 1 : 0, story.kos(K.cfg.name)]; };
  const key = on ? JSON.stringify([side(crest), side(cinder), kaiju === crest && kmode, kaiju === cinder && kmode]) : '';
  if (key === fightKey && !force) return; fightKey = key;
  const el = $('fight'); el.classList.toggle('on', on); if (!on) return;
  for (const [K, s] of [[crest, 'l'], [cinder, 'r']]) {
    const [hp, zz, ko] = side(K), S = el.querySelector('.' + s);
    S.querySelector('i').style.width = hp * 10 + '%'; S.classList.toggle('zz', !!zz); S.classList.toggle('you', kmode && kaiju === K);
    S.querySelector('.pips').innerHTML = [0, 1, 2].map((j) => `<b class="${j < ko ? 'k' : ''}"></b>`).join('');
  }
}
// ---------- badges (js/badges.js): what wins each one ----------
const badges = new Badges(store);
let kBy = null; // (who is landing the blow: 'banana' while Captain Banana Pants bowls a kaiju)
const KO_AT = {};
function badgeKO(B) { // (a kaiju just knocked out)
  const n = B.cfg.name, o = n === 'Crestback' ? 'Cinder' : 'Crestback', t = U.time.value; story.ko(n); fightHud(true);
  badges.n['ko_' + n] = (badges.n['ko_' + n] || 0) + 1; badges.save();
  if ((badges.n.ko_Crestback || 0) >= 2 && (badges.n.ko_Cinder || 0) >= 2) badges.give('grudge');
  if (kBy === 'banana') { badges.flag('pest_' + n); if (badges.flags.pest_Crestback && badges.flags.pest_Cinder) badges.give('pest'); }
  KO_AT[n] = t; if (KO_AT[o] != null && t - KO_AT[o] <= 3) badges.give('boxer');
}
function badgeThrow(it) { if (!it) return; if (it.kind !== 'box' && it.kind !== 'car') badges.give('myki'); }
{ const f = port.free.bind(port); port.free = (...a) => { badges.add('ship'); return f(...a); }; } // (every container moved off its stack or its ship, however: walked through, shoved, flung, grabbed; each counts once)
// the epic camera: the first laser, pancake or topple. The world slows and the camera turns to watch it fall.
const epic = { p: new THREE.Vector3(), t: 0 }, _em = new THREE.Matrix4(), _eq = new THREE.Quaternion();
function epicCam(p) { epic.p.copy(p); epic.t = 3; }
function epicLook() {
  const k = sstep(Math.min(1, (3 - epic.t) / 0.5)) * sstep(Math.min(1, epic.t / 0.6));
  _em.lookAt(camera.position, epic.p, camera.up); _eq.setFromRotationMatrix(_em); camera.quaternion.slerp(_eq, k);
}
// the arrival camera: while Cinder drops in, climbs and hops to the park, the camera circles him (Esc hands it back)
const arr = { w: 0, a: null, skip: false }, _ap = new THREE.Vector3(), _at = new THREE.Vector3();
function arriveLook(dt) {
  if (!cinder.intro) { arr.skip = false; arr.a = null; }
  const on = !!cinder.intro && !arr.skip && !(kmode && kaiju === cinder) && !menuOpen;
  arr.w += ((on ? 1 : 0) - arr.w) * Math.min(1, dt * 1.5); if (arr.w < 0.002) { arr.w = 0; return; }
  const P = cinder.root.position; _at.set(P.x, P.y + 14, P.z);
  const I = cinder.intro, wall = I && I.S && (I.phase === 'drop' || I.phase === 'climb');
  if (arr.a === null) arr.a = wall ? I.S.yaw + Math.PI : Math.atan2(camera.position.x - P.x, camera.position.z - P.z);
  if (wall) { arr.t = (arr.t || 0) + dt; arr.a = I.S.yaw + Math.PI + Math.sin(arr.t * 0.25) * 0.6; } // (out from his wall, swaying, never behind it)
  else arr.a += dt * 0.12; // (on the roof and the hop: a slow circle)
  _ap.set(P.x + Math.sin(arr.a) * 110, Math.max(P.y + 30, groundHeight(P.x, P.z) + 25), P.z + Math.cos(arr.a) * 110);
  camera.position.lerp(_ap, arr.w);
  _em.lookAt(camera.position, _at, camera.up); _eq.setFromRotationMatrix(_em); camera.quaternion.slerp(_eq, arr.w);
}
city.onTopple = (b) => { if (badges.give('tumble')) epicCam(b.toWorld(b.W / 2, b.H * 0.5, b.D / 2, new THREE.Vector3())); };
city.onPancake = (c) => { if (badges.give('pancake')) epicCam(c.pos); };
{ const f = port.onCraneHit; port.onCraneHit = (p, sp) => { badges.add('crane'); f(p, sp); }; }
{ const f = wrecks.spawn.bind(wrecks); wrecks.spawn = (...a) => { badges.add('cars'); return f(...a); }; } // (every car knocked out of the traffic or out of a car park, however: each counts once)
let bT = 0, LM = null, STANDS = null; const _bv = new THREE.Vector3();
// Bottle-O!: the banana through the SWFC's opening. world.js swfc(): 8 x 8 cells of 7.25 m, floors 4.87 m; the opening
// is floors 86-95 (419-468 m) where |i + j - 7| <= 2, i.e. about 10 m either side of the middle along the blade, and
// you pass through it along the other diagonal. Per frame: a distance gate; only near the tower, a segment-plane
// crossing test (at full boost the banana covers metres a frame, so "am I inside" would skip past)
const BO = { b: undefined, C: new THREE.Vector3(), N: new THREE.Vector3(), prev: new THREE.Vector3(), on: false, R2: 70 * 70, U: 10, V: 23 };
function bottleCheck() {
  if (kmode || mmode || cmode || !BO.b && BO.b !== undefined) { BO.on = false; return; }
  if (BO.b === undefined) { const b = BO.b = city.buildings.find((x) => x.decorKind === 'swfc') || null; if (!b) return; b.toWorld(29, 91 * 4.87, 29, BO.C); b.toWorld(30, 0, 28, BO.N); BO.N.sub(BO.C).setY(0).normalize(); }
  if (BO.b.levelled || BO.b.removed || badges.has('bottle')) return;
  const P = H.pos, C = BO.C, N = BO.N, dx = P.x - C.x, dz = P.z - C.z;
  if (!BO.on || dx * dx + dz * dz > BO.R2) { BO.prev.copy(P); BO.on = true; return; } // (just became the banana, or nowhere near: no pass)
  const Q = BO.prev, d0 = (Q.x - C.x) * N.x + (Q.z - C.z) * N.z, d1 = dx * N.x + dz * N.z;
  if (d0 * d1 < 0) { // (crossed the middle plane of the blade this frame: where?)
    const f = d0 / (d0 - d1), px = Q.x + (P.x - Q.x) * f - C.x, py = Q.y + (P.y - Q.y) * f - C.y, pz = Q.z + (P.z - Q.z) * f - C.z;
    if (Math.abs(px * N.z - pz * N.x) <= BO.U && Math.abs(py) <= BO.V && badges.give('bottle')) epicCam(C);
  }
  Q.copy(P);
}
function badgeTick(dt) {
  bottleCheck();
  if ((bT += dt) < 0.4) return; bT = 0;
  const T = save.earned + city.tonnes;
  if (T >= 1e5) badges.give('t100k'); if (T >= 1e6) badges.give('t1m'); if (T >= 2e6) badges.give('t2m');
  if (!LM) { LM = {}; for (const b of city.buildings) { const k = { burjspire: 'burj', twinmast: 'willis', fans: 'jpm', swfc: 'swfc' }[b.decorKind]; if (k) LM[k] = b; } STANDS = city.buildings.filter((b) => b.decorKind === 'stand'); }
  let all = true; for (const k of ['burj', 'willis', 'jpm', 'swfc']) { const b = LM[k]; if (b && (b.levelled || b.removed)) badges.give(k); if (!badges.has(k)) all = false; }
  if (all) badges.give('rocket');
  if (STANDS.length && STANDS.filter((b) => b.levelled || b.removed).length >= STANDS.length * 0.6) badges.give('footy');
  if (muffy.unlocked && muffy.unlocked.every(Boolean)) badges.give('gears');
  for (const K of [crest, cinder]) {
    if (!K.ready || K.state === 'hidden') continue;
    const A = K.blowAt;
    if (A && U.time.value - A.t < 8) {
      if (Math.hypot(K.x - A.x, K.z - A.z) >= 1000) badges.give('golf');
      if (A.wet === undefined) A.wet = isWater(A.x, A.z);
      if (!A.wet && isWater(K.x, K.z) && K.root.position.y < WATER_Y + 12) badges.give('bath'); // (knocked from dry land into the water)
    }
    const B = LM.burj;
    if (B && !B.levelled && K.state === 'play' && K.mode2 !== 'air') { B.toWorld(B.W / 2, B.H, B.D / 2, _bv); if (K.root.position.y >= _bv.y - 8 && Math.hypot(K.x - _bv.x, K.z - _bv.z) < 40) badges.give('vanity'); }
  }
}
function persist() { store.set('save', { spent: save.spent, earned: save.earned + city.tonnes, lv: save.lv }); }

// ---------- input ----------
const keys = new Set();
let yaw = Math.PI, pitch = -0.12, camDist = 7, locked = false, started = false, menuOpen = false;
let lmb = false, rmb = false, lmbT = 0, dragLook = false, lastMX = 0, lastMY = 0, dragMoved = 0;
addEventListener('keydown', (e) => {
  if (e.code === 'KeyG' && started && !e.repeat) { drumsToggle(); return; }
  if (e.code === 'Tab' || e.code === 'KeyM') { e.preventDefault(); if (started) { if (!menuOpen) atStand = false; toggleMenu(); } return; }
  if (e.code === 'Escape' && menuOpen) { toggleMenu(); return; }
  if (started && !menuOpen && story.open) { if (e.code === 'Enter') { story.advance(); return; } if (e.code === 'Escape') { story.skip(); return; } }
  if (e.code === 'Escape' && kaiju.cine) { kaiju.skip(); return; }
  if (intro.D && started && !menuOpen) { if (e.code === 'Escape') intro.skip = true; e.preventDefault(); return; } // (the defender's entrance: keys wait, Esc skips)
  if (e.code === 'Escape' && arr.w > 0.1) { arr.skip = true; return; } // (Cinder's arrival: the camera back)
  // B cycles the heroes: Captain Banana Pants -> Seb-bot -> TeMuffy -> back (skipping any the story hasn't let in); from a kaiju, the banana
  if (e.code === 'KeyB' && started && !menuOpen) {
    const ok = (d) => story.allows('defender') && !(story.phase === 'act3' && story.s.def && story.s.def !== d), seb = ok('seb'), muf = ok('muffy');
    if (kmode) kaijuExit();
    else if (cmode) { if (muf) muffyEnter(); else cannonExit(); }
    else if (mmode) muffyExit();
    else if (seb) cannonEnter(); else if (muf) muffyEnter(); else toast('More heroes join later in the story');
    return; }
  // (] switches to TeMuffy and back, from any mode, while the last characters are added; K or ] leaves him)
  if ((e.code === 'BracketRight' || e.code === 'BracketLeft') && started && !menuOpen && !story.allows('defender')) { toast('Not yet!'); return; }
  if ((e.code === 'BracketRight' || e.code === 'BracketLeft') && started && !menuOpen && story.phase === 'act3' && story.s.def && (e.code === 'BracketRight') !== (story.s.def === 'muffy')) { toast(story.s.def === 'muffy' ? 'TeMuffy is saving the city this time' : 'Seb-bot is saving the city this time'); return; }
  if (e.code === 'BracketRight' && started && !menuOpen) { if (mmode) muffyExit(); else { if (cmode) cannonExit(); muffyEnter(); } return; }
  // ([ the same for Cannon; K or [ leaves him)
  if (e.code === 'BracketLeft' && started && !menuOpen) { if (cmode) cannonExit(); else cannonEnter(); return; }
  if (e.code === 'KeyK' && started && cmode && story.allows('kaiju')) cannonExit(); // (K cycles the kaiju: from a hero too)
  if (cmode && started && !menuOpen) { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); if (!e.repeat) cannonKey(e.code); return; }
  if (e.code === 'KeyK' && started && mmode && story.allows('kaiju')) muffyExit();
  if (mmode && started && !menuOpen) { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); if (!e.repeat) muffyKey(e.code); return; }
  // K: as a kaiju, swap to the other fighter; as the banana, back to the kaiju (once the story has them)
  if (e.code === 'KeyK' && started) {
    if (kmode) { const O = other(kaiju); if (O.ready && !O.intro && ['stand', 'play', 'sleep'].includes(O.state) && story.allows(O === cinder ? 'cinder' : 'kaiju')) kaijuSwitch(O); else toast('No other kaiju yet (B: heroes)'); }
    else if (!story.allows('kaiju')) toast('Not yet!');
    else if (crest.state === 'hidden') kaijuRise(story.allows('cinder')); else if (['stand', 'play', 'sleep'].includes(crest.state)) kaijuEnter();
    return; }
  if (kmode && started && !menuOpen) {
    keys.add(e.code); if (e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyH' && !e.repeat) { fightOff = !fightOff; const O = other(kaiju); O.ai = null; O.roam = null; if (!fightOff) O.act = null; toast(fightOff ? 'Fight paused: smash around (H to fight again)' : 'Fight on!'); }
    if (e.code === 'Space' && !e.repeat) kStomp(); if (e.code === 'KeyE' && !e.repeat) kRoar(); if (e.code === 'KeyR') kHeadbutt(); if (e.code === 'KeyQ' && !e.repeat) kTail(); if (e.code === 'KeyF') kBite();
    if (e.code === 'Digit6' || e.code === 'Digit7') { if (kaiju.act?.name === 'dance' || kaiju.act?.name === 'peacock') kaiju.act = null; kaiju.move(e.code === 'Digit6' ? 'dance' : 'peacock'); } // (a new taunt cuts off the one playing)
    if (e.code === 'KeyT') sky.hour = (sky.hour + 1) % 24;
    return;
  }
  if (menuOpen) return;
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (!started) return;
  if (e.code === 'KeyE') groundPound();
  if (e.code === 'KeyR') meteor();
  if (e.code === 'KeyF') grab();
  if (e.code === 'KeyT') sky.hour = (sky.hour + 1) % 24;
  if (e.code === 'KeyP') { settings.timeSpeed = settings.timeSpeed ? 0 : 1; settings.dayMode = String(settings.timeSpeed); store.set('settings', settings); toast(settings.timeSpeed ? 'Day cycle on' : 'Day cycle paused'); }
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space' && kmode && kaiju.cfg.climber) kaiju.jumpRelease(); });
addEventListener('blur', () => { keys.clear(); lmb = rmb = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (intro.D) return;
  if (!started || menuOpen) return;
  if (!locked) requestLock();
  if (e.button === 0 && story.line?.hold) { story.advance(); return; } // (a line that waits: the click moves it on)
  if (e.button === 0) { lmb = true; lmbT = 0; dragMoved = 0; kDown = performance.now(); if (lv('charge') === 0 && locked && !kmode && !mmode && !cmode) punch(0); }
  if (e.button === 2) { rmb = true; if (kmode && started) kRoar(); }
  if (!locked) { dragLook = true; lastMX = e.clientX; lastMY = e.clientY; }
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    if (lmb && started && !menuOpen && mmode) { if (performance.now() - kDown > 300) muffy.move('chargeUpPunch'); else muffy.move((kSide ^= 1) ? 'smashLeft' : 'smashRight'); }
    else if (lmb && started && !menuOpen && cmode) { if (!cannon.release() && performance.now() - kDown <= 300) cannon.move((kSide ^= 1) ? 'smashLeft' : 'smashRight'); } // (a hold winds up the cannonball in stepCannon)
    else if (lmb && started && !menuOpen && kmode) { const tap = performance.now() - kDown < 180 && (locked || dragMoved < 6); if (kaiju.act?.holding && tap) { kaiju.act = null; kPunch(); } else if (kaiju.act?.holding) kaiju.release(); else if (tap || locked || dragMoved < 6) kPunch(); } // (the charge starts on mouse-down; a quick tap turns it into a punch)
    else if (lmb && started && !menuOpen) {
      if (lv('charge') > 0 && lmbT > 0.2) punch(Math.min(1, lmbT / 1.2));
      else if (lv('charge') > 0 || (!locked && dragMoved < 6)) punch(0);
    }
    lmb = false;
  }
  if (e.button === 2) rmb = false;
  dragLook = false;
});
addEventListener('mousemove', (e) => {
  if (!started || menuOpen || story.freeze) return;
  let dx = 0, dy = 0;
  if (locked) { dx = e.movementX; dy = e.movementY; }
  else if (dragLook) { dx = (e.clientX - lastMX) * 1.4; dy = (e.clientY - lastMY) * 1.4; lastMX = e.clientX; lastMY = e.clientY; dragMoved += Math.abs(dx) + Math.abs(dy); }
  yaw -= dx * 0.0022 * settings.sens; pitch -= dy * 0.0022 * settings.sens;
  pitch = Math.max(-1.45, Math.min(1.35, pitch));
});
addEventListener('wheel', (e) => { if (started && !menuOpen) camDist = Math.max(3.5, Math.min(40, camDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: true });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
function requestLock() {
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* sandbox may refuse */ }
}

// ---------- hero state ----------
const H = {
  pos: new THREE.Vector3(200, 70, 470), vel: new THREE.Vector3(), face: Math.PI,
  mode: 'fly', modeT: 0, dashPower: 0, punchT: 0, cool: { punch: 0, pound: 0, meteor: 0 }, held: null, sonic: false, target: new THREE.Vector3(),
};
let shake = 0, shakeT = 0, hitStop = 0, slowMo = 0, rawMs = 16, bTime = 1;
const SLOW = 3;
const CRUISE = 30, SMASH_V = 20;
const camF = new THREE.Vector3(), camR = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3();
const ray = { p: new THREE.Vector3(), kind: null, t: 0, b: null, i: -1 };
// the hero's hit volume: a human-sized ellipsoid, about one floor tall (upgrades widen it more than they heighten it)
const smashR = () => 1.3 + lv('smash') * 0.6;
const smashRY = () => 1.5 + lv('smash') * 0.25;
const boostV = () => 85 + lv('speed') * 28;

function aimRay(maxD = 900) { return city.raycast(camera.position, camF, maxD, ray); }

// the hero's body removes exactly the elements it passes through; nearby windows blow out
function smashAt(p, r, dir, fxl = 2, ry = r) {
  city.heroActing = true; fx.dustScale = H.mode === 'dash' ? 0.25 : 0.5; // punches and the dash: much less dust than a collapse
  let n = city.smash(p, r, dir, fxl, 63, ry);
  wrecks.hit(p, r, dir);
  const cars = traffic.hit(p, r, dir);
  city.heroActing = false; fx.dustScale = 1;
  if (cars) { n += cars; addScore(2 * cars); }
  for (const tr of trams.list) {
    if ((tr.state === 'route' || tr.state === 'wreck') && trams.hits(tr, p, r + 0.5)) {
      trams.fling(tr, _w.copy(dir).multiplyScalar(0.8).add(_v.set(0, 12, 0)));
      audio.bell(); n += 2; addScore(40);
    }
  }
  if (n) {
    city.shatter(p, r * 1.8, dir, 0.25);
    fx.debris.push(p, r * 3, 14);
    frags.blast(p, r * 3, 10);
    audio.hit(Math.min(6, n * 0.5), true); lastSmashMs = performance.now(); // (no glass sound on smashes; this just marks when you last hit something, for the passing-glass tinkle)
  }
  return n;
}
function addScore(t) { city.tonnes += t; }

let ripK = 0, crK = 0;
// ground impact: a ripple runs out through the street, a crater stays, and the foundations nearby take damage
function groundImpact(p, R, power) {
  U.rip.value[ripK++ % 4].set(p.x, p.z, U.time.value, Math.min(6, 1.8 + power * 1.4));
  U.cr.value[crK++ % 12].set(p.x, p.z, Math.min(30, 8 + R * 0.35), Math.min(2.8, 0.7 + power * 0.6));
  fx.stamp(p.x, p.z, R * 0.45, 0.5, 0.15); // the crater shader draws the floor; this just dirties the street round it
  fx.stamp(p.x, p.z, R * 0.8, 0.3, 0.05);
  fx.chunkDust = 0; fx.noDust = 0.25; // the pound itself stays clean
  const n = city.foundation(new THREE.Vector3(p.x, 3, p.z), R * 1.4, Math.min(0.9, 0.35 + power * 0.2));
  if (!kmode && !mmode && !cmode) slowMo = SLOW; // let the ripple and the damage read (the kaiju's stomp keeps full speed)
  if (n) audio.collapse();
}
function shockwave(p, R, power) {
  R *= ACT.k;
  const onGround = p.y - groundHeight(p.x, p.z) < 4;
  if (onGround) groundImpact(p, R, power);
  city.heroActing = true; city.smash(p, R * 0.45, null, 1); city.heroActing = false;
  city.shatter(p, R * 1.3, null, 0.5);
  wrecks.hit(p, R * 1.4, null);
  port.blast(p, R, power);
  traffic.hit(p, R * 1.4, null);
  frags.blast(p, R * 1.6, 14 * power);
  for (const tr of trams.list) {
    if (tr.state === 'dead' || tr.state === 'held') continue;
    const d = tr.pos.distanceTo(p);
    if (d < R * 1.4) { _v.copy(tr.pos).sub(p).setY(0).normalize().multiplyScalar(40 * power * (1 - d / (R * 1.4)) + 8).setY(14 + 20 * power); trams.fling(tr, _v); }
  }
  fx.debris.push(p, R * 1.5, 30 * power);
  fx.ring(p.clone().setY(Math.max(groundHeight(p.x, p.z), p.y - 2)), R * 1.6, 0.8);
  if (!onGround) fx.burstDust(p, R * 0.8, 18, R * 0.6);
  fx.flash(p, R * 0.8, 1, 0.85, 0.6, 0.35);
  fx.stamp(p.x, p.z, R * 0.6, 0.6, 0.4);
  audio.boom(Math.min(2, 0.6 + R / 40));
  shake = Math.max(shake, Math.min(1.4, 0.4 + R / 40));
  if (!kmode && !mmode && !cmode) hitStop = 0.05; // (the kaiju lands without a freeze)
}

function punch(power) {
  if (H.cool.punch > 0 || H.held) { if (H.held) throwHeld(); return; }
  H.mode = 'dash'; H.modeT = 0.28 + power * 0.45; H.dashPower = power; H.punchT = 0.35;
  H.vel.copy(camF).multiplyScalar(Math.max(H.vel.length(), 75 + power * 110 + lv('speed') * 10));
  H.cool.punch = 0.35;
}
function groundPound() {
  if (!lv('pound') || H.cool.pound > 0) return toast(lv('pound') ? 'Recharging' : 'Ground Pound is locked: unlock it at a banana stand.');
  H.cool.pound = 1.2;
  if (H.pos.y - groundHeight(H.pos.x, H.pos.z) > 4) { H.mode = 'pound'; H.vel.set(0, -120, 0); }
  else shockwave(H.pos, 20 + lv('pound') * 8, 1.2 + lv('pound') * 0.4);
}
function meteor() {
  if (!lv('meteor')) return toast('Meteor Dive is locked: unlock it at a banana stand.');
  if (H.cool.meteor > 0) return;
  const alt = H.pos.y - groundHeight(H.pos.x, H.pos.z);
  if (alt < 40) return toast('Fly higher than 40 m first');
  if (!aimRay(2500)) { ray.p.copy(H.pos).addScaledVector(camF, 400); ray.p.y = 0; }
  H.target.copy(ray.p); H.mode = 'meteor'; H.modeT = 6; H.meteorAlt = alt; if (alt >= 300) badges.give('meteor');
  H.vel.copy(ray.p).sub(H.pos).normalize().multiplyScalar(190);
  H.cool.meteor = 3; audio.sonic();
}
function grab() {
  if (!lv('grab')) return toast('Grab & Throw is locked: unlock it at a banana stand.');
  if (H.held) return throwHeld();
  // the nearest of: a tram, a car on the road, a wreck (a tram counts as 8 m nearer, being bigger)
  const tr = trams.nearest(H.pos, 22), td = tr ? Math.max(0, tr.pos.distanceTo(H.pos) - 8) : 1e9;
  const car = traffic.nearest(H.pos, 12);
  const bx = port.nearestBox(H.pos, 12); // (a shipping container: off a stack, a ship's deck, or lying loose)
  if (bx && bx.d < (car ? car.d : 1e9) && bx.d < td) { H.held = port.take(bx); audio.heave(1.6); return; }
  let wk = null;
  if (!car || car.d > 4) { wk = wrecks.grabNearest(H.pos, Math.min(12, car ? car.d : 12, td)); }
  if (wk) { wk.kind = 'car'; H.held = wk; audio.heave(0.8); return; }
  if (car && car.d < td) { const w = traffic.take(car.car); w.kind = 'car'; H.held = w; audio.heave(0.8); return; }
  if (!tr) return toast('Nothing in reach');
  tr.state = 'held'; H.held = tr; audio.heave(1.4);
}
function throwHeld() {
  const it = H.held; H.held = null; badgeThrow(it);
  _v.copy(camF).multiplyScalar(95).add(H.vel);
  if (it.kind === 'box') port.throwBox(it, _v);
  else if (it.kind === 'car') wrecks.throw(it, _v);
  else { it.state = 'thrown'; trams.fling(it, _v); }
}

function stepHero(dt) {
  const fz = story.freeze ? 0 : 1; // (the story's intro: he stands and talks)
  const f = fz * ((keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0));
  const r = fz * ((keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0)); // camR points to the camera's left
  const u = fz * ((keys.has('Space') ? 1 : 0) - (keys.has('KeyC') || keys.has('KeyX') || keys.has('ControlLeft') ? 1 : 0));
  if (keys.has('ArrowLeft')) yaw += dt * 2; if (keys.has('ArrowRight')) yaw -= dt * 2;
  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  for (const k in H.cool) H.cool[k] = Math.max(0, H.cool[k] - dt);
  H.punchT = Math.max(0, H.punchT - dt);
  if (lmb) lmbT += dt;
  let rad = smashR() + Math.min(0.6, H.vel.length() / 150), ry = smashRY();
  H.bashT = Math.max(0, (H.bashT || 0) - dt);
  if (H.mode === 'fly') {
    _v.set(0, 0, 0).addScaledVector(camF, f).addScaledVector(camR, r); _v.y += u;
    if (_v.lengthSq() > 1) _v.normalize();
    const sp = boost ? boostV() : CRUISE;
    if (_v.lengthSq() > 0.01) H.vel.lerp(_w.copy(_v).multiplyScalar(sp), 1 - Math.exp(-dt * (boost ? 1.8 : 3.2)));
    else H.vel.multiplyScalar(Math.exp(-dt * 2.6));
  } else {
    H.modeT -= dt;
    if (H.mode === 'dash') { rad *= 1.2 + H.dashPower * 0.6; ry *= 1.1 + H.dashPower * 0.3; if (H.modeT <= 0) { if (H.dashPower > 0.4 || H.dashHit) { fx.dustScale = 0.35; shockwave(H.pos, 9 + H.dashPower * 16 * (1 + lv('charge') * 0.3), 0.8 + H.dashPower); fx.dustScale = 1; } H.dashHit = false; H.mode = 'fly'; } }
    if (H.mode === 'pound') rad *= 1.4;
    if (H.mode === 'meteor') { rad *= 2; ry *= 2; H.vel.copy(H.target).sub(H.pos).normalize().multiplyScalar(190); if (H.modeT <= 0) H.mode = 'fly'; }
  }
  const speed = H.vel.length();
  const smashing = speed > SMASH_V || H.mode !== 'fly';
  if (speed > 100 && !H.sonic) { H.sonic = true; audio.sonic(); fx.ring(H.pos, 12, 0.5, 0xffffff); }
  if (speed < 80) H.sonic = false;
  // sub-stepped move
  const steps = Math.max(1, Math.ceil((speed * dt) / 1.2));
  const sdt = dt / steps;
  let destroyed = 0;
  for (let s = 0; s < steps; s++) {
    H.pos.addScaledVector(H.vel, sdt);
    if (smashing) {
      const n = smashAt(H.pos, rad, H.vel, 2, ry);
      destroyed += n;
      if (n && H.mode === 'fly') H.vel.multiplyScalar(Math.pow(0.997, n));
      if (n && H.mode === 'dash') H.dashHit = true;
    } else if (city.collideSphere(H.pos, 0.9, _p)) {
      // holding Space against a ceiling (or C against a floor) bashes through it, no run-up needed
      const l0 = _p.length();
      if (l0 > 1e-5 && H.bashT <= 0 && ((u > 0 && _p.y < -0.5 * l0) || (u < 0 && _p.y > 0.5 * l0))) {
        const dirY = u > 0 ? 1 : -1;
        const n = smashAt(_w.copy(H.pos).setY(H.pos.y + dirY * 1.1), smashR() + 0.4, _v.set(0, dirY * 25, 0), 2, 1.4);
        if (n) { H.bashT = 0.12; H.punchT = 0.25; H.vel.y = dirY * 14; shake = Math.max(shake, 0.25); destroyed += n; continue; }
      }
      H.pos.add(_p);
      const l = _p.length(); if (l > 1e-5) { _p.divideScalar(l); const vn = H.vel.dot(_p); if (vn < 0) H.vel.addScaledVector(_p, -vn); }
    }
    const g = Math.max(groundHeight(H.pos.x, H.pos.z), isWater(H.pos.x, H.pos.z) ? WATER_Y : -999, port.floorAt(H.pos.x, H.pos.z, H.pos.y - 1.07)) + 1.07;
    if (H.pos.y < g) {
      if (H.mode === 'pound') { H.pos.y = g; shockwave(H.pos, 20 + lv('pound') * 8, 1.2 + lv('pound') * 0.4); H.mode = 'fly'; H.vel.set(0, 0, 0); }
      else if (H.mode === 'meteor') { H.pos.y = g; shockwave(H.pos, 22 + lv('meteor') * 9 + Math.min(H.meteorAlt, 320) * 0.08, 2 + lv('meteor') * 0.5); H.mode = 'fly'; H.vel.set(0, 0, 0); }
      else {
        if (H.vel.y < -45) { fx.burstDust(H.pos, 8, 8, 8); fx.stamp(H.pos.x, H.pos.z, 6, 0.3, 0.2); audio.hit(4); shake = 0.5; }
        H.pos.y = g; if (H.vel.y < 0) H.vel.y = 0;
      }
    }
  }
  if (H.mode === 'meteor' && H.pos.distanceTo(H.target) < 4) { shockwave(H.pos, 22 + lv('meteor') * 9 + Math.min(H.meteorAlt, 320) * 0.08, 2 + lv('meteor') * 0.5); H.mode = 'fly'; H.vel.multiplyScalar(0.1); }
  H.pos.y = Math.min(H.pos.y, 1500);
  const lim = 6000; H.pos.x = Math.max(-lim, Math.min(lim, H.pos.x)); H.pos.z = Math.max(-lim, Math.min(lim, H.pos.z));
  if (destroyed) hitStop = Math.max(hitStop, Math.min(0.035, destroyed * 0.006));
  // heat vision
  H.heat = rmb && lv('heat') > 0 && !menuOpen;
  if (rmb && !lv('heat') && !H.heatWarned) { toast('Heat Vision is locked: unlock it at a banana stand.'); H.heatWarned = true; }
  if (!rmb) H.heatWarned = false;
  if (H.heat) heatVision(dt);
  beam.visible = H.heat;
  // held tram rides overhead
  if (H.held) {
    const tr = H.held;
    tr.pos.copy(H.pos); tr.pos.y += tr.kind === 'car' ? 2.4 : tr.kind === 'box' ? 3.2 : 1.3;
    tr.quat.setFromAxisAngle(_w.set(0, 1, 0), H.face + (tr.kind === 'car' ? 0 : Math.PI / 2)); // (a tram or a container end-on too) // a car end-on, so it hides less of the view
  }
}

// heat vision beam
const beamMat = new THREE.MeshBasicMaterial({ color: 0xff5a1e, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const beam = new THREE.Group();
for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), beamMat); m.userData.s = s; beam.add(m); }
beam.visible = false; scene.add(beam);
const heatLight = new THREE.PointLight(0xff6a2a, 0, 40, 2); scene.add(heatLight);
function heatVision(dt) {
  const hit = aimRay(700);
  const end = hit ? ray.p : _p.copy(camera.position).addScaledVector(camF, 700);
  const eyes = hero.eyes(_w);
  beam.children.forEach((m) => {
    const o = _v.copy(eyes).addScaledVector(camR, m.userData.s * 0.06);
    m.position.copy(o); m.lookAt(end); m.scale.set(1 + Math.random() * 0.25, 1 + Math.random() * 0.25, o.distanceTo(end));
  });
  heatLight.position.copy(end); heatLight.intensity = 60;
  if (!hit) return;
  const lvl = lv('heat');
  if (Math.random() < 0.5) fx.flash(end, 0.8 + lvl * 0.2, 1, 0.55, 0.2, 0.06);
  if (ray.kind === 'cell') {
    // a laser: it slices clean through whatever it crosses (a thin cut along the beam, several metres deep)
    // and leaves nothing to see but a glowing line. The building only shows it when it moves.
    H.heatAcc = (H.heatAcc || 0) + dt * (1 + lvl * 0.5);
    if (H.heatAcc > 0.03) {
      H.heatAcc = 0;
      const depth = 8 + lvl * 3;
      for (let t = 0; t <= depth; t += 0.8) city.laserCut(_v.copy(end).addScaledVector(camF, t), 0.55 + lvl * 0.08, 0.3);
    }
    // scar on the surface, nudged toward the viewer so it sits on the facade
    const sp = _w.copy(end).addScaledVector(camF, -0.4);
    if (H.scarP && performance.now() - H.scarT < 120 && H.scarP.distanceTo(sp) < 4) fx.scarLine(H.scarP, sp, ray.b);
    else fx.scarLine(sp, sp, ray.b);
    (H.scarP || (H.scarP = new THREE.Vector3())).copy(sp); H.scarT = performance.now();
  } else if (ray.kind === 'ground') fx.stamp(end.x, end.z, 2, 0, 0.08);
  for (const tr of trams.list) if (tr.state !== 'dead' && tr.state !== 'held' && trams.hits(tr, end, 2)) { trams.fling(tr, _v.set(Math.random() - 0.5, 1, Math.random() - 0.5).multiplyScalar(18)); fx.flash(end, 14, 1, 0.5, 0.15, 0.5); audio.boom(0.7); }
}

// ---------- camera ----------
const _cf = new THREE.Vector3(), _cr = new THREE.Vector3(), sstep = (x) => x * x * (3 - 2 * x);
function updateCamera(dt) {
  if (mmode) { muffyCamera(dt); return; }
  if (cmode) { muffyCamera(dt, cannon); return; }
  if (kmode) { kaijuCamera(dt); return; }
  if (kaiju.cine) { kaiju.camera(camera); shakeT += dt; const sk = Math.min(shake, 1.4); shake = Math.max(0, shake - dt * 1.2); if (sk > 0) { camera.rotateX(Math.sin(shakeT * 31) * sk * 0.02); camera.rotateZ(Math.sin(shakeT * 43 + 1) * sk * 0.01); } if (Math.abs(camera.fov - 55) > 0.05) { camera.fov = 55; camera.updateProjectionMatrix(); } return; }
  camF.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  camR.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const speed = H.vel.length();
  const target = _p.copy(H.pos).add(_v.set(0, 0.9, 0));
  let dist = camDist * (1 + Math.min(0.6, speed / 250));
  // ground-pound slow-mo: swing round to a three-quarter view from higher up and pull back, then return
  const ct = SLOW - slowMo, cine = slowMo > 0 ? sstep(Math.min(1, ct / 0.45)) * sstep(Math.min(1, slowMo / 0.7)) : 0;
  const sc = sstep(Math.min(1, story.cam)); // (the story's intro: round to his front, level, close)
  target.y -= 0.9 * sc; // (aimed low: he stands high in the frame, clear of the dialogue box)
  const cyaw = yaw + 0.8 * cine + Math.PI * sc, cpitch = pitch + (-0.6 - pitch) * cine + (-0.08 - pitch) * sc;
  const cF = _cf.set(Math.sin(cyaw) * Math.cos(cpitch), Math.sin(cpitch), Math.cos(cyaw) * Math.cos(cpitch));
  const cR = _cr.set(Math.cos(cyaw), 0, -Math.sin(cyaw));
  dist += (Math.max(dist * 2.4, 26) - dist) * cine; dist += (4.2 - dist) * sc;
  // pull in if a standing cell is between hero and camera
  for (let k = 1; k <= 8; k++) {
    const t = (k / 8) * dist;
    const x = target.x - cF.x * t, y = target.y - cF.y * t + 0.5, z = target.z - cF.z * t;
    if (city.cellAt(x, y, z)) { dist = Math.max(2.2, t - 1.2); break; }
  }
  camera.position.copy(target).addScaledVector(cF, -dist).addScaledVector(cR, 0.55 * (1 - cine));
  camera.position.y += 0.5;
  const gy = groundHeight(camera.position.x, camera.position.z) + 0.8;
  if (camera.position.y < gy) camera.position.y = gy;
  // shake: a smooth wobble (a few overlapping sines at 5-13 Hz), mostly in the camera's angle, so the hero stays
  // put on screen instead of buzzing with a fresh random offset every frame
  shakeT += dt;
  const sk = Math.min(shake, 1.4), q = shakeT;
  const n1 = Math.sin(q * 31.0) * 0.6 + Math.sin(q * 53.0 + 1.3) * 0.4, n2 = Math.sin(q * 37.0 + 2.1) * 0.6 + Math.sin(q * 61.0 + 0.4) * 0.4, n3 = Math.sin(q * 43.0 + 4.2) * 0.7 + Math.sin(q * 71.0 + 3.3) * 0.3;
  if (sk > 0) camera.position.y += n3 * sk * 0.12;
  shake = Math.max(0, shake - dt * 1.6);
  camera.lookAt(_w.copy(camera.position).add(cF));
  if (sk > 0) { camera.rotateX(n1 * sk * 0.04); camera.rotateY(n2 * sk * 0.04); camera.rotateZ(n3 * sk * 0.018); }
  const fov = 66 + Math.min(1, Math.max(0, (speed - 25) / 140)) * 24;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
}

// ---------- HUD & menu ----------
const fmtT = (t) => (t >= 1e6 ? (t / 1e6).toFixed(2) + ' Mt' : t >= 1e4 ? (t / 1e3).toFixed(1) + ' kt' : Math.round(t).toLocaleString() + ' t');
let toastT = 0;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); toastT = 2.2; }
let lastAfford = 0;
// (a text write re-lays out the page even when the text is the same: write only what changed)
const _ht = {}; const setT = (id, s) => { if (_ht[id] !== s) { _ht[id] = s; $(id).textContent = s; } };
function hud(dt) {
  { const c = kaiju.cine; if (c !== hud.cine) { hud.cine = c; $('hud').style.opacity = c ? 0 : ""; } } // (the cutscene plays clean)
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  // the bar: every frame, it moves
  const kc = cmode ? cannon.charge : !kmode ? -1 : kaiju.act?.holding ? Math.min(1, (kaiju.act.charge || 0) / 1.0) : kaiju.tailCool > 0 ? 1 - kaiju.tailCool / 10 : -1; // (the kaiju's wind-up and the tail's recharge use the same bar)
  const charging = kc >= 0 || (!kmode && !cmode && lv('charge') && lmb && lmbT > 0.1);
  if (charging !== hud.chg) { hud.chg = charging; $('chargeWrap').classList.toggle('on', !!charging); }
  { const w = charging ? Math.min(100, (kc >= 0 ? kc : lmbT / 1.2) * 100).toFixed(1) + '%' : '0%'; if (w !== hud.w) { hud.w = w; $('charge').style.width = w; } }
  // the readouts: ten times a second is plenty
  if ((hud.t = (hud.t || 0) - dt) > 0) return; hud.t = 0.1;
  setT('tonnes', fmtT(save.earned + city.tonnes)); // (all-time wreckage: it only ever grows; spending comes out of the bank)
  setT('wallet', fmtT(wallet()));
  setT('lev', String(city.levelled));
  setT('pct', ((city.cells / city.totalCells) * 100).toFixed(2) + '%');
  setT('clock', sky.timeString());
  // (testing readouts: in kaiju mode, the kaiju's speed)
  { const v = mmode ? muffy.speed : cmode ? cannon.speed : kmode ? kaiju.speed : H.vel.length(); setT('spd', Math.round(v * 3.6) + ' km/h · ' + Math.round(v) + ' m/s'); setT('fps', Math.round(1000 / rawMs) + ' fps'); }
  setT('alt', Math.round(H.pos.y - groundHeight(H.pos.x, H.pos.z)) + ' m');
  setT('mbig', cmode ? huntHud() : mmode && muffy.ready ? [muffy.size === '40m' ? `40 m · ${Math.max(0, Math.ceil(muffy.bigT))} s` : '', mFruit ? `fruit ${mFruit}/${M_FRUIT_MAX}` : '', huntHud()].filter(Boolean).join(' · ') : '');
  const afford = UPG.filter((u) => lvN(u.id) < u.costs.length && u.costs[lvN(u.id)] <= wallet()).length;
  if (afford > lastAfford) toast('upgrades ready, head to the banana stand');
  lastAfford = afford;
  if ((afford > 0) !== hud.gl) { hud.gl = afford > 0; $('tabhint').classList.toggle('glow', hud.gl); }
  const bar = mmode ? MBAR : cmode ? CBAR : kmode ? (kaiju === cinder ? GBAR : KBAR) : BASICS + UPG.filter((u) => ['grab', 'pound', 'heat', 'charge', 'meteor'].includes(u.id)).map((u) => `<span class="ab ${lv(u.id) ? '' : 'off'}"><b>${u.key}</b> ${u.name}</span>`).join('') + (story.allows('kaiju') ? '<span class="ab"><b>K</b> Kaiju</span>' : '') + (story.allows('defender') ? '<span class="ab"><b>B</b> Heroes</span>' : '');
  if (bar !== hud.bar) { $('abar').innerHTML = bar; hud.bar = bar; }
}
const BASICS = [['WASD', 'Fly'], ['Space / C', 'Up / down'], ['Shift', 'Boost'], ['Click', 'Punch']].map(([k, d]) => `<span class="ab"><b>${k}</b> ${d}</span>`).join('');
function renderMenu() {
  badges.page($('badges'));
  $('mwallet').textContent = fmtT(wallet());
  $('upgrades').innerHTML = UPG.map((u) => {
    const l = lvN(u.id), max = u.costs.length, cost = u.costs[l];
    const pips = Array.from({ length: max }, (_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('');
    const can = l < max && cost <= wallet(), away = !atStand && l < max; // (away from a stand: shown, greyed, and a click says where to go)
    const label = l >= max ? 'Maxed' : `${l ? 'Upgrade' : 'Unlock'} · ${fmtT(cost)}`;
    return `<div class="up"><div class="uh"><span class="un">${u.name}</span><span class="uk">${u.key}</span></div><p>${u.desc}</p><div class="uf"><span class="pips">${pips}</span><button data-id="${u.id}" ${can || away ? '' : 'disabled'}>${label}</button></div></div>`;
  }).join('');
  $('upgrades').classList.toggle('away', !atStand); $('upNote').textContent = '';
  $('q').value = settings.quality; $('furn').value = String(settings.furniture); $('vol').value = settings.volume; $('sens').value = settings.sens;
}
$('upgrades').addEventListener('click', (e) => {
  const id = e.target.dataset?.id; if (!id) return;
  const u = UPG.find((x) => x.id === id), l = lvN(id);
  if (!atStand) { const n = $('upNote'); n.textContent = "There's always upgrades at the banana stand"; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); setTimeout(() => n.classList.remove('pop'), 160); return; } // (bought only at a banana stand)
  if (l >= u.costs.length || u.costs[l] > wallet()) return;
  save.spent += u.costs[l]; save.lv[id] = l + 1; persist(); renderMenu();
});
$('sandbox').addEventListener('click', () => { for (const u of UPG) save.lv[u.id] = u.costs.length; persist(); renderMenu(); toast('Sandbox: everything unlocked'); });
// (cheat, for testing: all four TeMuffy forms, kept between visits; 9 as TeMuffy resets them)
$('mcheat').addEventListener('click', () => { muffy.unlocked.fill(true); try { localStorage.setItem(M_SAVE, JSON.stringify([true, true, true, true])); } catch (e) { /* this visit only */ } toast('TeMuffy: all four forms unlocked'); });
$('newStory').addEventListener('click', () => { $('codeNote').textContent = storyCode('NEWSTORY'); });
$('freePlay').addEventListener('click', () => { $('codeNote').textContent = storyCode('FREEPLAY'); });
$('codeGo').addEventListener('click', () => { $('codeNote').textContent = storyCode($('code').value); });
$('code').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('codeNote').textContent = storyCode($('code').value); });
$('resetUp').addEventListener('click', () => { // Reset game: a clean start. Tonnage, bank, upgrades, story, badges, TeMuffy's forms; the settings stay
  const B = $('resetUp'); // (a second click within 4 s confirms)
  if (!B.dataset.arm) { B.dataset.arm = '1'; B.textContent = 'Sure? Click again: everything goes'; setTimeout(() => { delete B.dataset.arm; B.textContent = 'Reset game'; }, 4000); return; }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('cavendish.') && k !== 'cavendish.settings') localStorage.removeItem(k); } catch { /* storage unavailable */ }
  store.wiped = true; location.reload(); // (nothing saved on the way out; the city is rebuilt whole)
});
$('q').addEventListener('change', (e) => { settings.quality = e.target.value; store.set('settings', settings); $('qnote').textContent = 'Reload the page to apply.'; });
$('furn').addEventListener('change', (e) => { settings.furniture = +e.target.value; city.furniture = !!settings.furniture; store.set('settings', settings); });
$('vol').addEventListener('input', (e) => { settings.volume = +e.target.value; audio.setVolume(settings.volume); store.set('settings', settings); });
$('sens').addEventListener('input', (e) => { settings.sens = +e.target.value; store.set('settings', settings); });
$('resume').addEventListener('click', () => toggleMenu());
$('mclose').addEventListener('click', () => toggleMenu());
function toggleMenu() {
  menuOpen = !menuOpen;
  $('menu').classList.toggle('on', menuOpen);
  if (menuOpen) { renderMenu(); if (document.pointerLockElement) document.exitPointerLock(); keys.clear(); lmb = rmb = false; }
  else requestLock();
}
$('go').addEventListener('click', () => {
  if (performance.now() - gateT < 800) return; // (a double click on the overlay doesn't start the game too)
  started = true;
  $('intro').classList.add('gone');
  audio.start(); audio.setVolume(settings.volume); if (settings.drums) audio.taiko(true); else audio.taikoFinish(); // (the title drums play their pass out in full, ending and all; with the groove on they keep going)
  drumHud();
  for (const n of ['stompa', 'klimba', 'sebbot', 'temuffy']) audio.songLoad(n).catch(() => {});
  for (const n of ['banana', 'stompa', 'klimba', 'sebbot', 'temuffy']) new Image().src = `assets/portraits/${n}.webp`; // (the Meet card portraits, fetched ahead) // (decoded ahead, so each starts on its cue)
  requestLock();
});
// the title screen's taiko: starts with the click on the Click for Adventure! overlay (browsers hold sound until a click)
function titleDrums() { if (started) return; audio.start(); audio.setVolume(settings.volume); audio.taiko(true); }
let gateT = 0;
// the drum groove in play: the title's taiko on a loop, off unless you turn it on (G, or click the speaker); remembered
function drumHud() { const el = $('drums'); el.classList.toggle('on', !!settings.drums); el.querySelector('i').textContent = settings.drums ? '🔊' : '🔇'; }
function drumsToggle() { settings.drums = !settings.drums; store.set('settings', settings); if (settings.drums) { audio.start(); audio.taiko(true); } else audio.taiko(false, 1.5); drumHud(); toast(settings.drums ? 'Drum groove on (G)' : 'Drum groove off (G)'); }
$('drums').addEventListener('click', (e) => { e.stopPropagation(); if (started) drumsToggle(); });
drumHud();
$('gate').addEventListener('click', () => { gateT = performance.now(); $('gate').classList.add('gone'); titleDrums(); setTimeout(() => $('gate').remove(), 600); }); // (the click browsers want before any sound: the drums start with it)
setInterval(persist, 5000);
addEventListener('beforeunload', () => { persist(); badges.save(); }); // (badge counts too: they're saved only now and then while playing)

// ---------- loop ----------
let last = performance.now(), lodT = 0, resT = 0;
resize();
setStatus('');
$('go').disabled = false; $('go').textContent = 'Click to start';
// While a very large building (a landmark) is coming down, the world steps a fixed 1/30 s per drawn frame and
// drawing is held to 30 fps: a steady cadence instead of uneven jumps. If a frame takes longer, the fall just
// runs a little slower for that moment; it never skips ahead.
const BIG_CELLS = 2000, LOCK_DT = 1 / 30;
let lockT = 0;
function bigCollapse() {
  for (const c of city.blocks) if (!c.dead && c.b && c.b.N >= BIG_CELLS && c.count > 150) return true;
  return false;
}
let realMs = 16, prevReal = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (started && bigCollapse()) lockT = 1.5; // and a moment after, so it doesn't flicker on and off
  const lock = lockT > 0;
  if (lock && now - last < 1000 * LOCK_DT - 4) return; // skip this vsync: hold 30 fps
  rawMs = rawMs * 0.92 + Math.min(250, now - last) * 0.08; // (true frame time, for the HUD's fps: dt below is capped)
  let dt = lock ? LOCK_DT : Math.min(0.05, (now - last) / 1000); last = now;
  if (lock) lockT -= Math.min(0.1, dt);
  // real frame time (the lock fixes dt): the Burj's heavy dust thins when the device can't keep up
  if (prevReal) realMs = realMs * 0.9 + Math.min(100, now - prevReal) * 0.1; prevReal = now;
  fx.slow = realMs > (lock ? 37 : 25);
  if (menuOpen) dt = 0;
  if (hitStop > 0) { hitStop -= dt; dt *= 0.25; }
  // bullet time: a charge held in the air slows the world to ~0.45x (eased in and out), while the kaiju hangs
  { const bw = kmode && kaiju.airborne && kaiju.act?.holding ? 0.45 : 1; bTime += (bw - bTime) * Math.min(1, dt * 6); dt *= bTime; kaiju.bTime = bTime; }
  if (epic.t > 0) { epic.t -= dt; dt *= 0.35; } // (the epic camera: slow motion)
  if (story.beatT > performance.now()) dt *= 0.05; // (Act 3's title: the world all but stops for a beat)
  if (slowMo > 0) { slowMo -= dt; const k = Math.max(0, slowMo / SLOW); dt *= 1 - 0.75 * Math.min(1, k * 1.6); }
  U.time.value += dt;
  fx.frameStart();
  crumbleBudget = 60;
  if (started && dt > 0) { if (mmode) stepMuffy(dt); else if (cmode) stepCannon(dt); else if (kmode) stepKaiju(dt); else { stepHero(dt); standStep(); kBowl(); for (const K of [crest, cinder]) { if (K.ready && K.state === 'stand' && !K.cine) K.enter(); if (K.state === 'play' && !K.intro) stepRoam(K, dt); } } stepIntro(dt); }
  if (started && dt > 0) badgeTick(dt);
  fightHud(); gearHud(dt);
  if (started) story.update(dt, { banana: !kmode && !mmode && !cmode, as: kmode && !intro.D ? kaiju.cfg.name : '', kaijuUp: kmode && crest.state === 'play', bothDown: [crest, cinder].every((K) => K.ready && K.state === 'sleep' && !K.wakeTo), cityGone: city.cells / city.totalCells });
  updateCamera(Math.max(dt, 1e-3));
  if (epic.t > 0) epicLook();
  if (started) { if (dt > 0) introStep(dt); arriveLook(Math.max(dt, 1e-3)); introLook(Math.max(dt, 1e-3)); }
  { const was = cinderIntroWas; cinderIntroWas = !!cinder.intro; // (Act 2: Cinder's entrance over, the camera back, you take him over)
    if (was && !cinderIntroWas && story.phase === 'act2' && !story.s.seen.cinderGo && !mmode && !cmode && cinder.ready && cinder.state !== 'hidden') {
      story.s.seen.cinderGo = true; story.save(); if (!kmode) kaijuEnter(); if (kmode && kaiju !== cinder) kaijuSwitch(cinder); story.say('act2go'); } }
  updateGroundPatch(camera.position);
  if (dt > 0) {
    city.update(dt);
    frags.update(dt);
    wrecks.update(dt);
    port.update(dt);
    crest.update(dt, camera.position); cinder.update(dt, camera.position); kFlatStep(dt); kFlipStep(dt); if (!mmode) muffy.update(dt); if (!cmode && cannon.state === 'play') cannon.update(dt); updateWavePatch(); updateRoarWaves(dt);
    { const hh = port.hullHit(H.pos, H.vel, 1.2); if (hh > 6) { shake = Math.max(shake, Math.min(0.7, hh / 120)); audio.clap(Math.min(1.2, hh / 90), 4, 0); fx.sparks(H.pos, 10, 1, 0.75, 0.4, 16, 0.6); } } // (a hull: solid steel, it rolls away from you)
    { const pn = port.heroHit(H.pos, H.vel, smashR() + 0.8); if (pn) { H.vel.multiplyScalar(Math.pow(0.85, Math.min(pn, 4))); shake = Math.max(shake, 0.25); audio.debris(5, 0); } } // (heavy steel: you push it, and it pushes back)
    traffic.update(dt);
    if (match) match.update(dt, camera.position);
    for (const tr of trams.list) if (tr.state === 'fly') for (const c of tr.cars) if (c.vel.lengthSq() > 196) traffic.hit(c.pos, 2.5, c.vel); // a thrown tram ploughs the traffic
    trams.update(dt, city, fx, (p, n) => { audio.hit(n); shake = Math.max(shake, 0.3); });
    fx.update(dt, city);
  }
  // facing
  const sp = H.vel.length();
  const mv = sp > 6 ? Math.atan2(H.vel.x, H.vel.z) : yaw;
  let dYaw = ((mv - H.face + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  H.face += dYaw * Math.min(1, (dt || 0.016) * 8);
  const horiz = Math.hypot(H.vel.x, H.vel.z);
  const flyBlend = Math.min(1, Math.max(0, (sp - 8) / 14));
  const vp = Math.atan2(H.vel.y, horiz || 1e-3);
  const lean = H.mode === 'pound' ? 0 : flyBlend * (Math.PI / 2 - vp) + (1 - flyBlend) * Math.min(0.3, sp * 0.03);
  hero.update(dt || 0.016, H.pos, H.face, {
    flyBlend, lean, bank: Math.max(-0.5, Math.min(0.5, -dYaw * 2)) * flyBlend, speed: sp, boost: keys.has('ShiftLeft') && sp > 50,
    punch: H.punchT, charge: lv('charge') && lmb ? Math.min(1, lmbT / 1.2) : 0, grab: !!H.held, pound: H.mode === 'pound', heat: H.heat, hip: story.freeze && story.phase === 'prologue',
  }, camera.position);
  if (!H.heat) heatLight.intensity = 0;
  sky.update(dt, (settings.timeSpeed * 24) / (DAY_MINUTES * 60), H.pos, camera.position);
  if (sky.lampMat) sky.lampMat.emissiveIntensity = U.night.value * 3;
  if (sky.haloMat) sky.haloMat.emissiveIntensity = 0.2 + U.night.value * 2.5;
  { // slow blink: about one soft pulse every 2.4 s
    if (beacons) {
      const T = performance.now() / 1000, gain = 2.2 + U.night.value * 2, col = beacons.mesh.instanceColor.array;
      for (let i = 0; i < beacons.phase.length; i++) {
        const ph = (T * beacons.rate[i] + beacons.phase[i]) % 1, on = ph < 0.45 ? Math.sin((ph / 0.45) * Math.PI) : 0;
        col[i * 3] = 0.18 + on * gain; col[i * 3 + 1] = 0.01 + on * 0.08; col[i * 3 + 2] = 0.01 + on * 0.05;
      }
      beacons.mesh.instanceColor.needsUpdate = true;
    }
  }
  fx.light.copy(sky.dayLight).addScalar(0.12);
  bloom.strength = 0.22 + 0.5 * U.night.value;
  bloom.threshold = 0.9 - 0.25 * U.night.value;
  // the glass cloud catching up and streaming past you (shards still flying, within ~20 m), once you have stopped
  // smashing for a moment: counted every few frames
  if ((frameN = (frameN + 1) % 4) === 0) {
    shardsWithMe = 0;
    if (performance.now() - lastSmashMs > 600) { const { P: SP, V: SV, on } = fx.shards;
      for (let i = 0; i < fx.shards.max; i++) { if (!on[i]) continue;
        const dx = SP[i * 3] - H.pos.x, dy = SP[i * 3 + 1] - H.pos.y, dz = SP[i * 3 + 2] - H.pos.z; if (dx * dx + dy * dy + dz * dz > 400) continue;
        const vx = SV[i * 3], vy = SV[i * 3 + 1], vz = SV[i * 3 + 2]; if (vx * vx + vy * vy + vz * vz > 64) shardsWithMe++; } }
  }
  audio.frame(sp, city.rumble, H.heat, city.flow, shardsWithMe);
  if (city.blocks.length) { let near = 1e9; for (const c of city.blocks) near = Math.min(near, c.pos.distanceTo(H.pos)); const fall = Math.max(0, 1 - near / 450); shake = Math.max(shake, Math.min(0.7, city.rumble * 0.004) * fall * fall); } // collapse rumble fades out by 450 m
  lodT -= dt; if (lodT <= 0) { const bm = (mmode && muffy.form === 2) || cmode; city.lodNear = bm ? 250 : 380; city.lodFurn = bm ? 80 : 130; city.shadowFar = bm ? 180 : Infinity; city.lod(camera.position); lodT = 0.5; }
  // adaptive resolution
  // (on real frame time: fx.slow is already true when frames run long. Drop after 0.3 s slow, so a big smash eases off
  // within a moment; climb back after 5 s quick. Whole quarter steps: each change reallocates the buffers, a hitch itself)
  { const rs = Math.min(0.1, realMs / 1000);
    if (fx.slow) { resT = Math.max(0, resT) + rs; if (resT > 0.3 && dpr > minDPR) { dpr = Math.max(minDPR, dpr - 0.25); resize(); resT = 0; } }
    else if (realMs < 19) { resT = Math.min(0, resT) - rs; if (resT < -5 && dpr < maxDPR) { dpr = Math.min(maxDPR, dpr + 0.25); resize(); resT = 0; } }
    else resT = 0; }
  hud(dt);
  composer.render();
}
warmUp();
// the city's building materials compile while the game loads, not on the first smash (a stall of ~20 shaders):
// one tiny instanced box per material, in the real scene (its lights and fog shape the programs), then gone
function warmShaders() {
  const box = new THREE.BoxGeometry(0.01, 0.01, 0.01), g = new THREE.Group(), blk = mats.block({ value: new THREE.Vector4() });
  const colored = (m) => { const o = new THREE.InstancedMesh(box, m, 1); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); return o; };
  for (const M of [mats, blk]) {
    for (const k of ['slab', 'col', 'wall', 'slabT', 'wallT']) if (M[k]) g.add(colored(M[k]));
    for (const k of ['panel', 'panelFake', 'panelT', 'panelFakeT']) if (M[k]) g.add(new THREE.InstancedMesh(box, M[k], 1));
  }
  g.add(colored(mats.furn));
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  scene.add(g); try { renderer.compile(scene, camera); } catch (e) { /* a driver that can't precompile just compiles later */ } scene.remove(g); box.dispose();
}
warmShaders();
requestAnimationFrame(frame);
// the AI kaiju's damage sounds muffled: the city's crack/clap/collapse sounds from wreckage nearer an AI kaiju than
// to you (any kaiju, as the banana) go through the muffle too
{
  const aiNear = (x, z) => {
    for (const K of [crest, cinder]) {
      if ((kmode && K === kaiju) || K.state !== 'play' || !K.ready) continue;
      const d = Math.hypot(x - K.x, z - K.z); if (d > 260) continue;
      if (!kmode || d < Math.hypot(x - kaiju.x, z - kaiju.z)) return true;
    }
    return false;
  };
  // (as the banana, 60% of them are dropped and the rest play quieter)
  const wrap = (key, at) => { const f = city[key]; if (!f) return; city[key] = (...a) => { const p = at(...a), m = p && aiNear(p.x, p.z); if (m && !kmode && key !== 'onChunk' && Math.random() < 0.6) return; if (m) audio.muffleOn(kmode ? 0.75 : 0.4); try { return f(...a); } finally { if (m) audio.muffleOff(); } }; };
  wrap('onCreak', (b) => ({ x: b.x0 + b.W / 2, z: b.z0 + b.D / 2 })); wrap('onCrack', (p) => p); wrap('onClap', (p) => p); wrap('onFloorBeat', (c) => c.pos); wrap('onChunk', (c) => c.pos);
}
window.__game = { BO, bottleCheck, cStrike, mUnlock, meet, intro, renderer, story, badges, epicCam, stepIntro, cinderSite, cinderArrive, kFlatStep, kFlipStep, hunt, mFruits, get mFruit() { return mFruit; }, kHitMuffy, cannon, cannonEnter, cannonExit, cannonKey, stepCannon, kHitCannon, get cmode() { return cmode; }, set lmbHold(v) { kDown = performance.now() - v; }, stands, standStep, get menuOpen() { return menuOpen; }, toggleMenu, set mFruit(v) { mFruit = v; }, get mZoom() { return mZoom; }, get mGrow() { return mGrow; }, muffyCamera, muffyEat, muffy, muffyEnter, muffyExit, muffyKey, stepMuffy, get mmode() { return mmode; }, kBowl, stepRoam, waterRipple, port, get kaiju() { return kaiju; }, crest, cinder, kaijuSwitch, kHit, kStruck, stepAI, get guardB() { return guardB; }, kaijuRise, stepKaiju, kaijuEnter, kaijuExit, kPunch, kStomp, kHeadbutt, kTail, kRoar, updateRoarWaves, get roarWaves() { return roarWaves.length; }, kBite, kChargeStart, get kmode() { return kmode; }, audio, H, city, wrecks, traffic, grab, save, get locked() { return lockT > 0; }, frags, sky, camera, trams, fx, setStarted: () => { started = true; $('intro').classList.add('gone'); }, shockwave, keys, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, set pitch(v) { pitch = v; } };

// sky.js: day-night cycle, sun/moon light, sky dome, stars, environment reflections
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { U } from './materials.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);
const FOG_DAY = C(0xa6bfd6), FOG_SET = C(0xd9a67a), FOG_NIGHT = C(0x0c1524);
const HEMI_DAY = C(0xbcd6ee), HEMI_NIGHT = C(0x24345a), GROUND_DAY = C(0x8a7a62), GROUND_NIGHT = C(0x0b0d12);
const SUN_DAY = C(0xfff4e0), SUN_SET = C(0xffa060), MOON = C(0x9fb6ff);

const _sd = new THREE.Vector3();
export class DayNight {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.sky = new Sky(); this.sky.scale.setScalar(9000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 2.6; u.rayleigh.value = 2.1; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    const sky2 = new Sky(); sky2.scale.setScalar(900); sky2.material = this.sky.material; this.envScene.add(sky2);
    this.envFloor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3a3a }));
    this.envFloor.position.y = -5; this.envScene.add(this.envFloor);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null; this.lastEnvSun = new THREE.Vector3(9, 9, 9); this.envTimer = 0;

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -230; sc.right = 230; sc.top = 230; sc.bottom = -230; sc.near = 10; sc.far = 2400; sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd6ee, 0x8a7a62, 0.9); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xa6bfd6, 0.00017);

    // stars
    const n = 2600, sp = new Float32Array(n * 3), ss = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = Math.random() * 0.95 + 0.05, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
      sp[i * 3] = Math.cos(a) * r * 3700; sp[i * 3 + 1] = z * 3700; sp[i * 3 + 2] = Math.sin(a) * r * 3700; ss[i] = Math.random();
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('s', new THREE.BufferAttribute(ss, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float s; varying float vS; void main(){ vS=s; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize = 1.2 + s*s*2.6; }',
      fragmentShader: 'uniform float uA; varying float vS; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.8+.2*vS,.85,1.)*(1.-d)*uA*(.4+vS), 1.); }',
    });
    this.stars = new THREE.Points(sg, this.starMat); this.stars.frustumCulled = false; scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(48, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false }));
    scene.add(this.moon);
    // night dome: deep blue gradient over the scattering sky, under stars and moon
    this.nightDome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { opacity: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float opacity; varying vec3 vP; void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(vec3(.07,.10,.18), vec3(.01,.015,.04), pow(h,.5)); gl_FragColor = vec4(c, opacity); }',
    }));
    this.nightDome.renderOrder = -1; this.nightDome.frustumCulled = false; scene.add(this.nightDome);
    this.stars.renderOrder = 1;
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), this.nightDome.material); this.envScene.add(envDome);
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3();
    this.hour = 16.8;
    this.dayLight = new THREE.Color();
  }
  update(dt, speed, focus, camPos) {
    // clock rate: golden hours run at 1/3 speed (three times as long), noon +/- 1 h runs at 3x
    {
      const a0 = ((this.hour - 6) / 12) * Math.PI;
      const sy0 = _sd.set(Math.cos(a0), Math.sin(a0) * 0.82, -Math.sin(a0) * 0.5 - 0.12).normalize().y;
      const gold = sm(0.35, 0.02, sy0) * sm(-0.1, 0.03, sy0);
      const noon = sm(10.75, 11.25, this.hour) * sm(13.25, 12.75, this.hour);
      speed *= (1 + 2 * noon) / (1 + 2 * gold);
    }
    this.hour = (this.hour + dt * speed) % 24;
    const a = ((this.hour - 6) / 12) * Math.PI;
    // Melbourne: sun rises east (+x), crosses the northern sky (-z), sets west
    this.sunDir.set(Math.cos(a), Math.sin(a) * 0.82, -Math.sin(a) * 0.5 - 0.12).normalize();
    this.moonDir.copy(this.sunDir).multiplyScalar(-1); this.moonDir.y = Math.abs(this.moonDir.y) * 0.8 + 0.25; this.moonDir.normalize();
    const sy = this.sunDir.y;
    const day = sm(-0.08, 0.2, sy), night = 1 - sm(-0.14, 0.06, sy), golden = sm(0.35, 0.02, sy) * sm(-0.1, 0.03, sy);
    U.day.value = day; U.night.value = night;
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.sky.position.copy(camPos);
    this.stars.position.copy(camPos);
    this.starMat.uniforms.uA.value = night;
    this.moon.position.copy(camPos).addScaledVector(this.moonDir, 3500);
    this.moon.visible = night > 0.05;
    const useMoon = sy < -0.04;
    const ld = useMoon ? this.moonDir : this.sunDir;
    this.sun.position.copy(focus).addScaledVector(ld, 1200);
    this.sun.target.position.copy(focus);
    this.sun.intensity = useMoon ? 0.16 * night : 4.2 * day;
    this.sun.color.copy(useMoon ? MOON : SUN_DAY).lerp(SUN_SET, useMoon ? 0 : golden);
    this.hemi.intensity = 0.07 + 0.53 * day;
    this.hemi.color.copy(HEMI_NIGHT).lerp(HEMI_DAY, day);
    this.hemi.groundColor.copy(GROUND_NIGHT).lerp(GROUND_DAY, day);
    this.scene.fog.color.copy(FOG_NIGHT).lerp(FOG_DAY, day).lerp(FOG_SET, golden * 0.6);
    this.renderer.toneMappingExposure = 0.55 + 0.15 * night;
    this.nightDome.material.uniforms.opacity.value = night * 0.92;
    this.nightDome.position.copy(camPos);
    this.dayLight.setRGB(0.18, 0.2, 0.26).lerp(this.sun.color, day).multiplyScalar(0.35 + 0.65 * day);
    // environment reflections, refreshed as the sun moves
    this.envTimer -= dt;
    if (this.envTimer <= 0 && this.lastEnvSun.distanceTo(this.sunDir) > 0.02) {
      this.envTimer = 1.5;
      this.lastEnvSun.copy(this.sunDir);
      this.envFloor.material.color.copy(this.scene.fog.color).multiplyScalar(0.35);
      const rt = this.pmrem.fromScene(this.envScene, 0.02, 1, 2000);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = 0.2 + 0.45 * day;
    }
  }
  timeString() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}

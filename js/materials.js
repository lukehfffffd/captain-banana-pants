// materials.js: shader-patched standard materials (facades with interior mapping, concrete, ground, water)
import * as THREE from 'three';
import { LANES, PARKS, PORT_PARKS, PROMENADE } from './world.js';

export const U = { night: { value: 0 }, day: { value: 1 }, time: { value: 0 }, dmg: { value: null },
  // ground-pound ripples (x, z, start time, amplitude) and craters (x, z, radius, depth)
  rip: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  // water ripples (x, z, start time, amplitude): rings that run out across the water with a foam crest
  // kaiju-mode see-through: the kaiju's chest in view space (xyz) and the hole's radius there (w, 0 = off)
  patch: { value: new THREE.Vector4(0, 0, 400, 0) }, // the wave patch: centre x, z, half size, on
  cut: { value: new THREE.Vector4(0, 0, 0, 0) },
  wrip: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  cr: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  // rubble mounds left by pancaked buildings: ma = (x, z, half width, half depth), mb = (height, yaw, start time, -)
  ma: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 1)) },
  mb: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) } };

export const GLSL_UTIL = /* glsl */ `
float hash13(vec3 p3){ p3 = fract(p3*.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),u.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=.5; } return s; }
`;

// Torn edges (visual only): a surviving piece near a hero blast gets a ragged bite along the sides of it that
// face the blast, never a hole in its middle. Only sides longer than 1.5 m can be bitten (so columns lose their
// ends, slabs and walls their rims), at most ~0.75 m deep, shallower further from the blast; sooted around.
// aTornR = 0 means untouched.
const TORN_VDECL = 'attribute vec4 aTorn; attribute float aTornR; varying vec4 vTorn; varying float vTornR; varying vec3 vBox; varying vec3 vBDim; varying vec3 vBCtr;';
const TORN_VBODY = `vTorn = aTorn; vTornR = aTornR;
  vBDim = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vBox = position * vBDim; vBCtr = instanceMatrix[3].xyz;`;
const TORN_FDECL = 'varying vec4 vTorn; varying float vTornR; varying vec3 vBox; varying vec3 vBDim; varying vec3 vBCtr;';
const TORN_FBODY = `
  float tSoot = 0.;
  if (vTornR > 0.) {
    vec3 tdv = vLoc - vTorn.xyz; tdv.y *= vTorn.w;
    float td = length(tdv) / vTornR;
    float tn = vnoise(vLoc.xz*.85 + vLoc.y*.31)*.6 + vnoise(vLoc.zy*2.1 + vLoc.x*.47)*.28 + vnoise(vLoc.xy*6.3 + vLoc.z*2.9)*.12;
    // distance in from the nearest bitable side: a side longer than 1.5 m whose outward face points at the blast
    vec3 toB = vTorn.xyz - vBCtr, e = vBDim*.5 - abs(vBox);
    float ed = 1e5;
    if (vBDim.x > 1.5 && toB.x * vBox.x > 0.) ed = min(ed, e.x);
    if (vBDim.y > 1.5 && toB.y * vBox.y > 0.) ed = min(ed, e.y);
    if (vBDim.z > 1.5 && toB.z * vBox.z > 0.) ed = min(ed, e.z);
    float reach = smoothstep(1.45, .95, td);
    if (ed < reach * (.15 + .6*tn)) discard;
    tSoot = smoothstep(1.5, 1.02, td - .12*tn) * (.6 + .4*tn) * smoothstep(1.6, .2, ed);
  }`;

const FAC_VARS = /* glsl */ `
varying vec3 vLoc; varying vec3 vLN; varying vec4 vSA; varying vec4 vSB; varying vec3 vWP2; varying vec3 vDim; varying vec4 vOff;
uniform float uNight; uniform float uDay;
`;

const FACADE_FN = /* glsl */ `
vec3 glassCol(int i){
  if(i==0) return vec3(.20,.38,.58); if(i==1) return vec3(.18,.46,.42); if(i==2) return vec3(.52,.38,.24);
  if(i==3) return vec3(.58,.66,.74); if(i==5) return vec3(.52,.66,.84); return vec3(.09,.12,.18);
}
vec3 frameCol(int st, int i){
  if(st==7){ if(i==0) return vec3(.80,.79,.76); if(i==1) return vec3(.36,.37,.40); if(i==2) return vec3(.62,.55,.46); return vec3(.90,.90,.88); }
  if(st==6){ if(i==0) return vec3(.82,.83,.84); if(i==1) return vec3(.20,.21,.23); if(i==2) return vec3(.66,.58,.44); return vec3(.48,.52,.55); }
  if(st==3){ if(i==0) return vec3(.80,.58,.30); if(i==1) return vec3(.80,.72,.55); if(i==2) return vec3(.55,.26,.18); return vec3(.86,.82,.72); }
  if(st==1){ if(i==0) return vec3(.62,.60,.56); if(i==1) return vec3(.55,.49,.42); if(i==2) return vec3(.72,.70,.66); return vec3(.42,.41,.40); }
  if(st==2){ if(i==0) return vec3(.90,.89,.86); if(i==1) return vec3(.72,.72,.72); if(i==2) return vec3(.30,.31,.33); return vec3(.82,.75,.64); }
  if(st==5){ if(i==2) return vec3(.72,.70,.62); return vec3(.86,.87,.88); }
  if(i==0) return vec3(.72,.74,.76); if(i==1) return vec3(.26,.27,.29); if(i==2) return vec3(.10,.10,.11); return vec3(.58,.52,.42);
}
vec3 roomColor(vec3 n, bool xf, float fu, float fv, float bw, float fh, float h1, float lit){
  vec3 V = normalize(vWP2 - cameraPosition);
  vec3 T = xf ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
  float du = dot(V,T), dv = V.y, dn = max(-dot(V,n), 1e-3);
  vec2 rp = vec2(fu*bw, fv*fh);
  float D = 4. + h1*5.;
  float tx = du > 0. ? (bw - rp.x)/max(du,1e-4) : rp.x/max(-du,1e-4);
  float ty = dv > 0. ? (fh - rp.y)/max(dv,1e-4) : rp.y/max(-dv,1e-4);
  float tz = D/dn;
  float t = min(tx, min(ty, tz));
  vec3 hp = vec3(rp + vec2(du,dv)*t, dn*t);
  float h2 = fract(h1*91.7), h3 = fract(h1*37.3);
  vec3 wall = mix(vec3(.78,.74,.66), vec3(.60,.67,.72), h2);
  vec3 c;
  if (t == ty) {
    if (dv > 0.) { c = vec3(.86); c += step(.72, fract(hp.x/1.6)) * step(.62, fract(hp.z/2.4)) * lit * 3.; }
    else c = mix(vec3(.36,.30,.25), vec3(.24,.27,.32), h3);
  } else if (t == tz) c = wall*.78; else c = wall;
  c *= mix(1., .4, clamp(hp.z/D, 0., 1.));
  if (h3 > .55 && fv > .52 + h2*.42) c = vec3(.78,.75,.70) * (.82 + .18*step(.5, fract(fv*fh*5.)));
  return c;
}
void facade(inout vec3 col, out vec3 E, out float R, out float M, out float A){
  E = vec3(0.); A = 1.; R = .8; M = 0.;
  vec3 n = normalize(vLN);
  int st = int(vSB.y+.5), gi = int(vSB.z+.5), fi = int(vSB.w+.5);
  float seed = vSB.x;
  vec3 dim = vDim;
  vec3 lc = vLoc - vOff.xyz;
  float bh = vOff.w > 0. ? vOff.w : dim.y;
  if (n.y > .5) {
    float edge = min(min(lc.x, dim.x - lc.x), min(lc.z, dim.z - lc.z));
    float g = vnoise(vLoc.xz*.7)*.5 + vnoise(vLoc.xz*4.)*.25;
    col = vec3(.45,.44,.42)*(.8+.4*g);
    if (edge < .7) col = vec3(.64,.63,.60);
    if (st==4) col = vec3(.78,.60,.24);
    if (st==5) col = frameCol(5, fi)*.85;
    R = .95; return;
  }
  if (n.y < -.5) { col = vec3(.32); R = .9; return; }
  bool xf = abs(n.x) > .5;
  float u = xf ? vLoc.z : vLoc.x;
  float faceId = xf ? (n.x > 0. ? 1. : 2.) : (n.z > 0. ? 3. : 4.);
  float v = vLoc.y;
  float fh = vSA.x, bw = vSA.y, ww = vSA.z, wh = vSA.w;
  float fl = floor(v/fh), fv = fract(v/fh);
  float by = floor(u/bw), fu = fract(u/bw);
  float h1 = hash13(vec3(by, fl, seed + faceId*17.));
  vec3 frame = frameCol(st, fi), glass = glassCol(gi);
  float mirror = (gi==3 || gi==4 || gi==5) ? 1. : 0.;
  float topFl = floor(bh/fh + .5) - 1.;
  bool win = false; float shop = 0.;
  if (st==0 || st==4) win = abs(fu-.5) < ww*.5 && fv > 1.-wh;
  else if (st==6) win = abs(fu-.5) < ww*.5 && fv > 1.-wh;
  else if (st==7) win = fv > .36 && fv < .36+wh && abs(fu-.5) < .485;
  else if (st==1) win = abs(fu-.5) < ww*.5 && abs(fv-.55) < wh*.5;
  else if (st==2) win = abs(fu-.5) < ww*.5 && fv > .1 && fv < .1+wh;
  else if (st==3) {
    float x = (fu-.5)*bw, a = ww*.5*bw, y = fv*fh, y0 = .2*fh, y1 = (.2+wh)*fh - a;
    win = abs(x) < a && y > y0 && (y < y1 || length(vec2(x, y-y1)) < a);
  }
  if (fl < .5 && st != 5) { win = abs(fu-.5) < .46 && fv > .06 && fv < .82; shop = 1.; }
  if (st==4 && v > bh*.86) { glass = vec3(.9,.68,.26); frame = vec3(.85,.64,.26); mirror = 1.; }
  // distance antialiasing: fade sub-pixel window detail to the facade's average
  float px = length(fwidth(vLoc));
  float aa = smoothstep(.45, 1.1, px / min(bw * 2.2, fh));
  if (win) {
    float lit = step(.5, h1) * uNight;
    if (shop > 0.) lit = uNight * step(.25, h1);
    col = glass * mix(.08, .6, mirror);
    R = .04; M = mix(.15, .9, mirror);
#if defined(SHELL) || defined(FAKEIN)
    vec3 room = roomColor(n, xf, fu, fv, bw, fh, h1, lit);
    vec3 warm = mix(vec3(1.), vec3(1.,.82,.6), step(.3, fract(h1*13.1)));
    E = room * (uDay*.16 + lit*1.05*warm) * (1. - mirror*.8);
    if (shop > 0.) E += vec3(1.,.85,.6) * uNight * .6;
#else
    A = mix(.28, .65, mirror);
    E = vec3(1.,.85,.62) * lit * .5;
#endif
  } else {
    float g = vnoise(vLoc.xy*.9 + vLoc.zy*.9);
    if (st==6) {
      // deep vertical fin: lit on one side, shaded on the other
      float side = sign(fu-.5) * (xf ? n.x : -n.z);
      col = frame * (side > 0. ? 1.05 : .62) * (.92 + .1*g);
      if (fv <= 1.-wh) col = mix(glass*.4, frame*.55, .5);
      R = .45; M = .35;
    } else if (st==7) {
      col = frame * (.88 + .18*g);
      if (abs(fv - .36) < .025 || abs(fv - .36 - wh) < .025) col *= .7;
      R = .7; M = .1;
    } else if (st==0 || st==4) {
      bool mull = abs(fu-.5) >= ww*.5 && fv > 1.-wh;
      col = mull ? frame : mix(glass*.45, frame*.5, .35);
      R = mull ? .35 : .28; M = mull ? .7 : .45;
    } else if (st==5) {
      col = frame * (.86 + .14*step(.5, fract(u/1.4)));
      if (fv > .78) col *= .55;
      R = .6; M = .3;
    } else {
      col = frame * (.86 + .26*g);
      if (st==2 && fv < .1) col = vec3(.92);
      if (st==3 && fl == topFl && fv > .84) col *= 1.15;
      R = .82;
    }
  }
  if (aa > 0. && st != 5) {
    float wf = st==7 ? wh*.97 : (st==0||st==4||st==6) ? ww*wh : st==2 ? ww*wh : st==3 ? ww*wh*.8 : ww*wh;
    vec3 avg = mix(frame*.9, glass*mix(.25, .6, mirror), wf);
    float litP = step(.45, hash13(vec3(floor(by/5.), fl, seed + faceId)));
    float litAvg = (shop > 0. ? .8 : litP) * uNight;
    col = mix(col, avg, aa);
    R = mix(R, mix(.7, .2, wf), aa); M = mix(M, mix(.1, .5, wf*mirror), aa);
#if defined(SHELL) || defined(FAKEIN)
    E = mix(E, vec3(1.,.82,.6) * wf * (litAvg*.75 + uDay*.04), aa);
#endif
  }
}
`;

// Buckling for falling sections: floors near the crush front kink sideways and sag between columns.
// uBk = (amplitude, crush-front y, dir x, dir z) in the section's own coordinates.
const BUCKLE_V = `
#ifdef BUCKLE
  vec4 bkp = instanceMatrix * vec4(transformed, 1.0);
  float bkh = max(0., bkp.y - uBk.y);
  float bkk = exp(-bkh / 14.);
  float bkf = sin(bkh * .55 + bkp.y * .07) * bkk + .5 * bkk * bkk;
  bkp.xz += uBk.zw * uBk.x * bkf;
  // the whole section sways as it loses sideways stiffness: a slow wave rising from the crush line
  bkp.xz += uBk.zw * uBk.x * .6 * sin(bkh * .07 + 1.3) * smoothstep(0., 25., bkh);
  bkp.y -= uBk.x * .5 * bkk * sin(3.14159 * fract(bkp.x / 8.)) * sin(3.14159 * fract(bkp.z / 8.));
  vec4 mvPosition = modelViewMatrix * bkp;
  gl_Position = projectionMatrix * mvPosition;
#else
  #include <project_vertex>
#endif`;
// Kaiju mode: buildings between the camera and the kaiju get a dithered hole round it (a stipple that thins toward
// the rim), so it stays in view among towers. Compiled in only while the kaiju is played (setCutout), so the banana
// game keeps its discard-free concrete; the materials made meanwhile (falling sections) pick it up from CUT.on.
export const CUT = { on: false, mats: new Set() };
function cutout(m, s) {
  s.uniforms.uCut = U.cut;
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\n#ifdef CUT\nuniform vec4 uCut;\n#endif')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifdef CUT
  if (uCut.w > 0.) {
    // a cone from the camera to the kaiju's chest (view space: camera at the origin, uCut.xyz the chest). Only the
    // camera-side part of the line (t < ~.65) is cut: buildings near, beside or beyond the kaiju stay solid
    vec3 P = -vViewPosition; float t = dot(P, uCut.xyz) / dot(uCut.xyz, uCut.xyz);
    float d = length(P - t * uCut.xyz) / (uCut.w * max(t, .05));
    float k = smoothstep(1., .6, d) * smoothstep(.75, .55, t) * step(0., t), n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    if (n < k * .92) discard;
  }
#endif`);
}
function cutReg(m) { CUT.mats.add(m); if (CUT.on) m.defines.CUT = ''; m.addEventListener('dispose', () => CUT.mats.delete(m)); }
// a plain material (building furniture) that should vanish in the hole too
export function withCutout(m) { cutReg(m); const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); cutout(m, s); }; return m; }
export function setCutout(on) {
  if (CUT.on === on) return; CUT.on = on;
  for (const m of CUT.mats) { if (on) m.defines.CUT = ''; else delete m.defines.CUT; m.needsUpdate = true; }
  if (!on) U.cut.value.w = 0;
}
function buckle(m, s) {
  if (!m.userData.uBk) return;
  s.uniforms.uBk = m.userData.uBk;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uBk;').replace('#include <project_vertex>', BUCKLE_V);
}
function patchVertex(s, extraDecl, body) {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\n${extraDecl}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${body}`);
}

// fake: window panels of a broken-up building that show the shell's painted rooms instead of see-through glass
export function makeFacadeMaterial(shell, uBk, fake, torn) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, envMapIntensity: 1 });
  m.defines = shell ? { SHELL: '' } : fake ? { PANEL: '', FAKEIN: '' } : { PANEL: '' };
  if (uBk) { m.defines.BUCKLE = ''; m.userData.uBk = uBk; }
  if (torn && !shell) m.defines.TORN = '';
  if (!shell && !fake) m.alphaToCoverage = true;
  cutReg(m);
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.night; s.uniforms.uDay = U.day;
    patchVertex(s, `attribute vec4 aSA; attribute vec4 aSB; attribute vec3 aDim; attribute vec4 aOff;\n${FAC_VARS}\n#ifdef TORN\n${TORN_VDECL}\n#endif`, `
#ifdef TORN
  ${TORN_VBODY}
#endif
#ifdef SHELL
  vLoc = (position + 0.5) * aDim + aOff.xyz;
#else
  vLoc = (instanceMatrix * vec4(position, 1.0)).xyz;
#endif
  vDim = aDim; vLN = normal; vSA = aSA; vSB = aSB; vOff = aOff;
  vWP2 = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FAC_VARS}\n#ifdef TORN\n${TORN_FDECL}\n#endif\n${GLSL_UTIL}\n${FACADE_FN}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef TORN
${TORN_FBODY}
#else
  float tSoot = 0.;
#endif
  vec3 fE; float fR, fM, fA; facade(diffuseColor.rgb, fE, fR, fM, fA);
  diffuseColor.rgb *= 1. - .6*tSoot; fE *= 1. - tSoot;
#if defined(PANEL) && !defined(FAKEIN)
  diffuseColor.a = fA;
#endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fR;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = fM;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fE;');
    buckle(m, s); cutout(m, s);
  };
  return m;
}

// Concrete for slabs, columns, cores. Slab tops take the instance colour (floor finish: carpet, timber,
// tiles), undersides are a pale ceiling with sparse light panels at night; sides stay raw concrete.
export function makeConcrete(color, slab, uBk, torn) {
  // torn variant: drawn only for the few pieces next to a hole, double-sided so a bite shows solid inside faces.
  // The plain variant has no discard, so the GPU can still skip hidden concrete early.
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.93, metalness: 0, side: torn ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.FrontSide });
  m.defines = slab ? { CEIL: '' } : {};
  if (torn) m.defines.TORN = '';
  if (uBk) { m.defines.BUCKLE = ''; m.userData.uBk = uBk; }
  cutReg(m);
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.night;
    patchVertex(s, 'varying vec3 vLoc; varying vec3 vLN;\n#ifdef TORN\n' + TORN_VDECL + '\n#endif', 'vLoc = (instanceMatrix * vec4(position,1.0)).xyz; vLN = normal;\n#ifdef TORN\n' + TORN_VBODY + '\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLoc; varying vec3 vLN; uniform float uNight;\n#ifdef TORN\n${TORN_FDECL}\n#endif\n${GLSL_UTIL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n#ifdef TORN${TORN_FBODY}\n#else\n  float tSoot = 0.;\n#endif
  float g = vnoise(vLoc.xz*1.3 + vLoc.y*.7)*.2 + vnoise(vLoc.xy*5.+vLoc.zz*3.)*.07;
  vec3 cE = vec3(0.);
#ifdef CEIL
  if (vLN.y > .5) {
    // floor finish: boards for warm colours, carpet tiles for cool ones
    vec3 fc = diffuseColor.rgb;
    float warm = step(fc.b + .06, fc.r);
    float boards = .9 + .1*hash12(vec2(floor(vLoc.x/.18), floor(vLoc.z/2.1 + floor(vLoc.x/.18)*.37)));
    float tiles = .93 + .07*step(.5, hash12(floor(vLoc.xz/.6)));
    diffuseColor.rgb = fc * mix(tiles, boards, warm) * (.9 + g*.4);
  } else if (vLN.y < -.5) {
    vec2 c = vLoc.xz;
    diffuseColor.rgb = vec3(.80,.79,.76) * (.95 + .05*step(.04, min(fract(c.x/1.2), fract(c.y/1.2))));
    float panel = step(.86, fract(c.x/3.6)) * step(.7, fract(c.y/2.4));
    float lit = step(.8, hash12(floor(c/8.) + floor(vLoc.y/3.)*7.31));
    cE = mix(vec3(1.,.9,.75), vec3(.85,.92,1.), step(.5, hash12(floor(c/16.)))) * panel * lit * uNight * 1.6;
  } else diffuseColor.rgb = vec3(.62,.61,.58) * (.84 + g);
#else
  diffuseColor.rgb *= .84 + g;
#endif
  diffuseColor.rgb *= 1. - .6*tSoot;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cE;');
    buckle(m, s); cutout(m, s);
  };
  return m;
}

// Ground: streets, tram tracks, footpaths, parks, river banks, railyards, wasteland, plains, rubble
export function makeGroundMaterial(hole) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  if (hole) m.defines = { HOLE: '' };
  m.onBeforeCompile = (s) => {
    if (hole) s.uniforms.uHole = hole;
    s.uniforms.uNight = U.night; s.uniforms.uDmg = U.dmg; s.uniforms.uRip = U.rip; s.uniforms.uCr = U.cr; s.uniforms.uTime = U.time;
    s.uniforms.uMa = U.ma; s.uniforms.uMb = U.mb;
    patchVertex(s, `varying vec3 vGW; uniform vec4 uRip[4]; uniform vec4 uCr[12]; uniform float uTime; uniform vec4 uMa[8]; uniform vec4 uMb[8];
${GLSL_UTIL}
float mdH(vec2 p, out float cover){
  // a low rounded-rectangle heap on the footprint, lumpy, reaching only ~2 m past it; it rises over 2 s
  float h = 0.; cover = 0.;
  for (int k = 0; k < 8; k++) {
    if (uMb[k].x <= 0.) continue;
    vec2 v = p - uMa[k].xy; float c = cos(uMb[k].y), s = sin(uMb[k].y);
    vec2 q = vec2(c*v.x - s*v.y, s*v.x + c*v.y), hb = uMa[k].zw;
    // organic (w = 1, the Burj): rounder ends and a wavy, warped outline instead of a neat rounded rectangle
    float org = uMb[k].w, m = min(hb.x, hb.y), cr = .55 + .4*org, r = m*cr + 2.;
    if (length(q) > length(hb) + r + org*m*.35) continue; // far from this heap: skip the noise
    q += org * m * .7 * (vec2(vnoise(p*.03 + float(k)*3.1), vnoise(p*.03 + 11.7 + float(k)*5.3)) - .5);
    float dd = length(max(abs(q) - max(hb - m*cr, 0.), 0.));
    if (dd > r) continue;
    float prof = 1. - smoothstep(0., 1., dd / r), grow = smoothstep(uMb[k].z, uMb[k].z + 2. + 14.*org, uTime); // (the Burj's heap builds over ~16 s)
    float lump = .72 + .22*vnoise(p*.11 + float(k)*7.3) + .12*vnoise(p*.47);
    h += uMb[k].x * grow * prof * lump;
    cover = max(cover, grow * smoothstep(1., .8, dd / r));
  }
  return h;
}
#ifdef HOLE
uniform vec4 uHole;
#endif
float crH(vec2 p, float ring){
  // flat floor, concave walls, and (per pixel only) a thin raised rim ring
  float h = 0.;
  for (int k = 0; k < 12; k++) {
    if (uCr[k].w <= 0.) continue;
    float d = length(p - uCr[k].xy) / uCr[k].z;
    if (d > 1.4) continue;
    float w = smoothstep(.4, 1., d);
    h += uCr[k].w * (-(1. - w*w) + ring * .28 * exp(-pow((d - 1.02)/.06, 2.)));
  }
  float cv; return h + mdH(p, cv);
}`, `
  vec3 gwp = (modelMatrix * vec4(position, 1.)).xyz;
  transformed.y += crH(gwp.xz, 0.);
#ifdef HOLE
  // the camera-following fine patch covers this area: tuck the coarse ground well out of sight beneath it
  if (gwp.x > uHole.x && gwp.x < uHole.z && gwp.z > uHole.y && gwp.z < uHole.w) transformed.y -= 14.;
#endif
  for (int k = 0; k < 4; k++) {
    float age = uTime - uRip[k].z;
    if (age > 0. && age < 3.) {
      float d = length(gwp.xz - uRip[k].xy), front = age * 55.;
      float env = smoothstep(front + 12., front - 4., d) * exp(-age * 1.3) / (1. + d * .015);
      transformed.y += uRip[k].w * sin(d * .22 - age * 12.) * env;
    }
  }
  vGW = (modelMatrix * vec4(transformed,1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGW; uniform float uNight; uniform sampler2D uDmg; uniform vec4 uCr[12]; uniform vec4 uMa[8]; uniform vec4 uMb[8]; uniform float uTime;
${GLSL_UTIL}
float mdH(vec2 p, out float cover){
  // a low rounded-rectangle heap on the footprint, lumpy, reaching only ~2 m past it; it rises over 2 s
  float h = 0.; cover = 0.;
  for (int k = 0; k < 8; k++) {
    if (uMb[k].x <= 0.) continue;
    vec2 v = p - uMa[k].xy; float c = cos(uMb[k].y), s = sin(uMb[k].y);
    vec2 q = vec2(c*v.x - s*v.y, s*v.x + c*v.y), hb = uMa[k].zw;
    // organic (w = 1, the Burj): rounder ends and a wavy, warped outline instead of a neat rounded rectangle
    float org = uMb[k].w, m = min(hb.x, hb.y), cr = .55 + .4*org, r = m*cr + 2.;
    if (length(q) > length(hb) + r + org*m*.35) continue; // far from this heap: skip the noise
    q += org * m * .7 * (vec2(vnoise(p*.03 + float(k)*3.1), vnoise(p*.03 + 11.7 + float(k)*5.3)) - .5);
    float dd = length(max(abs(q) - max(hb - m*cr, 0.), 0.));
    if (dd > r) continue;
    float prof = 1. - smoothstep(0., 1., dd / r), grow = smoothstep(uMb[k].z, uMb[k].z + 2. + 14.*org, uTime); // (the Burj's heap builds over ~16 s)
    float lump = .72 + .22*vnoise(p*.11 + float(k)*7.3) + .12*vnoise(p*.47);
    h += uMb[k].x * grow * prof * lump;
    cover = max(cover, grow * smoothstep(1., .8, dd / r));
  }
  return h;
}
float crH(vec2 p, float ring){
  // flat floor, concave walls, and (per pixel only) a thin raised rim ring
  float h = 0.;
  for (int k = 0; k < 12; k++) {
    if (uCr[k].w <= 0.) continue;
    float d = length(p - uCr[k].xy) / uCr[k].z;
    if (d > 1.4) continue;
    float w = smoothstep(.4, 1., d);
    h += uCr[k].w * (-(1. - w*w) + ring * .28 * exp(-pow((d - 1.02)/.06, 2.)));
  }
  float cv; return h + mdH(p, cv);
}
// crater floor: scorched, compacted dirt, radial and ring fractures, chunks of road left at the rim, ejecta rays
void crater(vec2 p, inout vec3 col, inout float rough){
  for (int k = 0; k < 12; k++) {
    if (uCr[k].w <= 0.) continue;
    vec2 v = p - uCr[k].xy; float R = uCr[k].z, d = length(v) / R;
    if (d > 1.9) continue;
    vec2 u = v / max(.001, length(v));
    float rays = vnoise(u*5.3 + vec2(float(k))) * .7 + vnoise(u*13.1) * .3;
    vec3 dirt = mix(vec3(.46,.39,.31), vec3(.30,.25,.20), vnoise(p*.4)) * (.8 + .4*vnoise(p*2.3));
    float ej = (1. - smoothstep(1.05, 1.15 + rays*.75, d)) * smoothstep(.9, 1.02, d);
    col = mix(col, dirt*1.08, ej * .85);
    // the rim: a thin ring of pale crushed concrete
    col = mix(col, vec3(.66,.63,.58) * (.85 + .3*vnoise(p*1.7)), exp(-pow((d - 1.02)/.035, 2.)) * .8);
    if (d < 1.02) {
      vec3 c = dirt;
      // concrete/asphalt plates heaved up near the rim
      float pl = vnoise(p*.7 + vec2(float(k)*3.1));
      c = mix(c, vec3(.2,.2,.21) * (.8 + .4*vnoise(p*3.)), smoothstep(.6, .62, pl) * smoothstep(.5, .85, d));
      // radial cracks and fracture rings
      float ang = atan(v.y, v.x) / 6.2832;
      float rc = abs(fract(ang * 11. + vnoise(p*.25)*.6) - .5);
      float rg = abs(fract(d * 3.2 + vnoise(p*.5)*.35) - .5);
      c *= 1. - .7 * (1. - smoothstep(.0, .025, rc)) * smoothstep(.1, .45, d);
      c *= 1. - .35 * (1. - smoothstep(.0, .03, rg));
      // scorched, flat floor
      c *= .55 + .45 * smoothstep(.2, .6, d);
      col = mix(col, c, smoothstep(1.0, .94, d));
      rough = .97;
    }
  }
}
float riverZ(float x){ return 520. + 150.*(1.-cos((x-50.)/700.)); }
bool inR(vec2 p, vec4 r){ return p.x>r.x && p.x<r.y && p.y>r.z && p.y<r.w; }
float line(float d, float w){ return 1. - smoothstep(w*.5, w*.5 + .06, abs(d)); }
void ground(vec2 p, out vec3 col, out float rough, out vec3 E){
  E = vec3(0.); rough = .95;
  float n = fbm(p*.004), n2 = vnoise(p*.07), n3 = vnoise(p*.9);
  col = mix(vec3(.30,.38,.18), vec3(.58,.52,.32), smoothstep(.35,.72,n)) * (.86 + .28*n2);
  col *= .86 + .28*hash12(floor(p/170.));
  vec3 plain = col;
  float rz = riverZ(p.x);
  float rr = length(p);
  if (p.y > rz && rr < 2700.) { // southern wasteland
    float m = fbm(p*.02);
    col = mix(vec3(.43,.37,.30), vec3(.29,.26,.23), m) * (.8 + .35*n3);
    col = mix(col, vec3(.36,.33,.29), line(fract(p.x/37. + sin(p.y*.01)*.3)-.5, .05));
  }
  { // the bay shore: a strip of sand above the waterline
    float sd = min(p.y - (rz + 48.), -720. + max(0., p.y - 640.)*.55 - p.x);
    if (sd > -26. && p.y > rz + 40.) col = mix(col, vec3(.74,.68,.52) * (.9 + .15*n2 + .08*n3), smoothstep(-26., -14., sd));
  }
  bool city = p.x > -1400. && p.x < 1250. && p.y > -920. && p.y < 480.;
  if (city) { col = vec3(.53,.52,.50) * (.9 + .16*n2 + .06*n3); rough = .85;
    vec2 tile = fract(p/1.2); col *= .95 + .05*step(.06, min(tile.x, tile.y)); }
  // railyards
  if (inR(p, vec4(380.,900.,418.,482.))) { col = vec3(.36,.33,.30)*(.85+.3*n3); float rl = fract(p.y/4.6); col = mix(col, vec3(.6,.6,.62), line(rl-.3,.1)+line(rl-.62,.1)); }
  // streets
  float ix = floor((p.x + 900.)/200.), cxs = ix*200. - 800., dx = abs(p.x - cxs);
  bool nsV = ix >= 0. && ix <= 8. && p.y > -652. && p.y < 418.; // none north of Franklin St
  if (abs(p.x - 200.) < 20. && p.y >= 418. && p.y < 1600.) nsV = true;
  float iz = floor((p.y + 100.)/200.), czs = iz*200., dz = abs(p.y - czs);
  bool ewV = iz >= -2. && iz <= 2. && p.x > -1400. && p.x < 1250.;
  float dl = abs(mod(p.y, 200.) - 100.);
  bool lV = abs(p.x) < 815. && p.y > -315. && p.y < 315.;
  bool fr = abs(p.y + 640.) < 12. && abs(p.x) < 815.;
  bool nsR = nsV && dx < 15., ewR = ewV && dz < 15., lR = lV && dl < 5.;
  bool road = nsR || ewR || lR || fr;
  if (road) {
    col = vec3(.16,.16,.17) * (.82 + .3*n2 + .1*n3); rough = .78;
    bool inter = (nsR && ewR);
    bool tramNS = nsR && (abs(cxs+400.)<1. || abs(cxs)<1. || abs(cxs-200.)<1.);
    bool tramEW = ewR && (abs(czs-400.)<1. || abs(czs-200.)<1. || abs(czs)<1. || abs(czs+400.)<1.);
    if (nsR && !inter) {
      col = mix(col, vec3(.85), line(dx-8.6, .14) * step(.5, fract(p.y/9.)));
      col = mix(col, vec3(.8), line(dx-13.6, .14));
      if (ewV && dz > 15. && dz < 19.5) col = mix(col, vec3(.86), step(.5, fract(p.x/1.3)) * step(dx, 13.));
    }
    if (ewR && !inter) {
      col = mix(col, vec3(.85), line(dz-8.6, .14) * step(.5, fract(p.x/9.)));
      col = mix(col, vec3(.8), line(dz-13.6, .14));
      if (nsV && dx > 15. && dx < 19.5) col = mix(col, vec3(.86), step(.5, fract(p.y/1.3)) * step(dz, 13.));
    }
    if (tramNS) { if (dx < 3.6) col = mix(col, vec3(.34,.33,.31), .7); col = mix(col, vec3(.72,.70,.66), line(dx-1.03,.09)+line(dx-2.47,.09)); }
    if (tramEW) { if (dz < 3.6) col = mix(col, vec3(.34,.33,.31), .7); col = mix(col, vec3(.72,.70,.66), line(dz-1.03,.09)+line(dz-2.47,.09)); }
  } else if (city) {
    // kerbs and footpaths
    if ((nsV && dx < 19.) || (ewV && dz < 19.)) { col = vec3(.62,.60,.56)*(.9+.12*n3); float k = (nsV && dx<19.) ? dx : dz; col = mix(col, vec3(.75,.74,.7), line(k-15.2,.3)); }
  }
  // laneways: bluestone pitchers and a warm glow from cafes at night
  if (${LANES.map((l) => `inR(p, vec4(${l.map((v) => v.toFixed(1)).join(',')}))`).join(' || ')}) {
    vec2 q = p / vec2(.32, .62); q.x += floor(q.y)*.5;
    float h = hash12(floor(q));
    col = vec3(.21,.21,.23) * (.75 + .45*h) * (.9 + .2*n3);
    col *= .8 + .2*step(.08, min(fract(q.x), fract(q.y)));
    rough = .7;
    E += vec3(1.,.7,.4) * (.18 + .1*sin(p.y*.9)) * uNight;
  }
  // street-light pools
  if (city) {
    float lx = (nsV ? exp(-(pow(dx-16.,2.) + pow(mod(p.y,30.)-15.,2.))/38.) : 0.)
             + (ewV ? exp(-(pow(dz-16.,2.) + pow(mod(p.x,30.)-15.,2.))/38.) : 0.);
    E += vec3(1.,.72,.42) * lx * .55 * uNight;
  }
  // container terminal behind the north quay: worn asphalt, yellow stacking-lane lines, a concrete apron with crane rails
  if (!road && inR(p, vec4(-1910.,-1262.,-215.,140.)) && !(p.x > -1400. && p.y < 22.)) {
    col = vec3(.25,.25,.26) * (.8 + .3*n2 + .12*n3); rough = .9;
    float ly = mod(p.y + 200., 23.5);
    col = mix(col, vec3(.78,.64,.2), line(ly - 20.3, .22) * step(p.y, 64.));
    col = mix(col, vec3(.7), line(mod(p.x + 1870., 12.8) - 12.5, .12) * step(ly, 17.) * step(p.y, 64.));
    if (p.y > 95.) { col = vec3(.56,.55,.51) * (.88 + .16*n2 + .08*n3); col = mix(col, vec3(.22), line(p.y - 134., .5) + line(p.y - 104., .5)); col = mix(col, vec3(.85,.72,.2), line(p.y - 138.6, .3)); }
  }
  // the promenade from the quay to the stadium: pale pavers, a darker edge course, laid over whatever is under it
  { float dp = 1e9; ${PROMENADE.slice(1).map((b, k) => { const a = PROMENADE[k]; return `{ vec2 a = vec2(${a[0].toFixed(1)},${a[1].toFixed(1)}), ab = vec2(${(b[0] - a[0]).toFixed(1)},${(b[1] - a[1]).toFixed(1)}); float t = clamp(dot(p - a, ab)/dot(ab, ab), 0., 1.); dp = min(dp, length(p - a - ab*t)); }`; }).join(' ')}
    if (dp < 6.5) { vec2 q = p / 1.1; col = vec3(.66,.63,.57) * (.88 + .14*hash12(floor(q)) + .06*n3); col *= .9 + .1*step(.07, min(fract(q.x), fract(q.y))); col = mix(col, vec3(.36,.35,.33), smoothstep(5.3, 5.6, dp)); rough = .8; } }
  // parks
  bool park = ${[...PARKS, ...PORT_PARKS].map((r) => `inR(p, vec4(${r.map((v) => v.toFixed(1)).join(',')}))`).join(' || ')}
    || (inR(p, vec4(400.,900.,484.,700.)) && p.y < rz - 52.);
  // north of Franklin St: open grass either side of the streets
  if (!road && inR(p, vec4(-815.,815.,-920.,-652.))) col = plain; // the same grass as the plains beyond, so no seam
  if (park) {
    col = mix(vec3(.20,.34,.12), vec3(.32,.44,.18), fbm(p*.05)) * (.88 + .2*n3);
    float path = abs(sin(p.x*.02)*40. + mod(p.y, 60.) - 30.);
    col = mix(col, vec3(.62,.56,.46), 1. - smoothstep(1.6, 2.2, path));
  }
  // stadium field
  vec2 sp = (p - vec2(-1060.,-110.)) / vec2(78.,60.);
  float sd = length(sp);
  if (sd < 1.) { col = mix(vec3(.18,.42,.14), vec3(.22,.50,.17), step(.5, fract(p.x/8.))); col = mix(col, vec3(.9), line(sd-.92, .012)); col = mix(col, vec3(.9), line(length(sp*vec2(78.,60.))-9., .3)); }
  // river banks
  float drv = abs(p.y - rz);
  if (drv < 64.) col = mix(vec3(.24,.21,.17), col, smoothstep(50., 64., drv));
  // damage overlay
  vec2 duv = (p + 1600.) / 3200.;
  if (duv.x > 0. && duv.x < 1. && duv.y > 0. && duv.y < 1.) {
    vec4 d = texture2D(uDmg, duv);
    vec3 rub = mix(vec3(.56,.53,.48), vec3(.38,.36,.33), n3) * (.75 + .5*vnoise(p*.6));
    col = mix(col, rub, d.r);
    col *= 1. - .75*d.g;
    rough = mix(rough, .95, d.r);
  }
  crater(p, col, rough);
  // rubble heaps: broken concrete, dark gaps, the odd pale slab
  float mc; float mh = mdH(p, mc);
  if (mc > 0.) {
    float ch = vnoise(p*1.3), sl = vnoise(p*.35 + 4.1);
    vec3 rb = mix(vec3(.55,.53,.49), vec3(.33,.32,.30), ch) * (.7 + .5*vnoise(p*4.1));
    rb = mix(rb, vec3(.72,.70,.66), smoothstep(.68, .7, sl) * .7);
    col = mix(col, rb, mc); rough = mix(rough, .97, mc);
  }
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 gC, gE; float gR; ground(vGW.xz, gC, gR, gE); diffuseColor.rgb = gC;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // crater slopes per pixel: the ground mesh is too coarse to carry the bowl's shape
    float e = .3, h0 = crH(vGW.xz, 1.);
    vec2 g = vec2(crH(vGW.xz + vec2(e, 0.), 1.) - h0, crH(vGW.xz + vec2(0., e), 1.) - h0) / e;
    if (dot(g, g) > 1e-6) normal = normalize(normal + (viewMatrix * vec4(-g.x, 0., -g.y, 0.)).xyz);
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gE;');
  };
  return m;
}

// Kaiju-scale waves. WAVE_GLSL is shared by the flat water (normals and foam only) and the wave patch (a fine grid
// that follows the kaiju and really rises and falls). Each ripple is a packet of crests running out at 24 m/s,
// ~31 m apart, up to 3.5 m per unit of amplitude (a breach is 3: crests over 10 m), stretching and fading as it goes.
// wmask() is the water's own outline (river, harbour, sea: world.js), so waves die out at the shore.
const WAVE_GLSL = `
uniform float uTime; uniform vec4 uWRip[16]; uniform vec4 uPatch;
float wmask(vec2 p) {
  float rz = 520. + 150. * (1. - cos((p.x - 50.) / 700.));
  float r = 1. - smoothstep(28., 46., abs(p.y - rz));
  float hb = min(min(p.x + 1900., -1260. - p.x), min(p.y - 140., 900. - p.y)), h = smoothstep(4., 26., hb);
  float sd = min(p.y - (rz + 48.), -720. + max(0., p.y - 640.) * .55 - p.x), s = smoothstep(0., 24., sd);
  return max(r, max(h, s));
}
float waves(vec2 p, out vec2 g, out float foam) {
  float h = 0.; g = vec2(0.); foam = 0.;
  for (int i = 0; i < 16; i++) {
    vec4 R = uWRip[i]; float age = uTime - R.z;
    if (age < 0. || age > 14. || R.w <= 0.) continue;
    vec2 dv = p - R.xy; float d = length(dv) + .01, x = d - age * 24.;
    float w = 8. + age * 5., env = exp(-x * x / (2. * w * w)) * R.w * exp(-age * .25) * 60. / (60. + d) * 3.5;
    float ph = x * .2;
    h += cos(ph) * env; g -= dv / d * sin(ph) * .2 * env;
    foam += (max(0., cos(ph + .6)) * env * .12 * smoothstep(5., .5, age) + R.w * exp(-d * d / (300. * R.w)) * smoothstep(4., 0., age) * .08);
  }
  float m = wmask(p); g *= m; foam *= m; return h * m;
}`;
export function makeWaterMaterial(patch = false) {
  const m = new THREE.MeshStandardMaterial({ color: 0x1b3640, roughness: 0.07, metalness: 0.0, envMapIntensity: 1.3 });
  if (patch) m.defines = { WAVES: '' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.time; s.uniforms.uWRip = U.wrip; s.uniforms.uPatch = U.patch;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW;\n#ifdef WAVES\n${WAVE_GLSL}\n#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef WAVES
  { vec2 g; float f; float e = 1. - smoothstep(.7, 1., max(abs(vWW.x - uPatch.x), abs(vWW.z - uPatch.y)) / uPatch.z);
    float h = max(waves(vWW.xz, g, f) * e, -4.5); transformed.y += h; vWW.y += h; } // (troughs stop short of the harbour floor)
#endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW;\n${WAVE_GLSL}\n${GLSL_UTIL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifndef WAVES
  if (uPatch.w > 0. && max(abs(vWW.x - uPatch.x), abs(vWW.z - uPatch.y)) < uPatch.z - 1.) discard; // (the wave patch is here)
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  vec2 q = vWW.xz*.08;
  float e = .25;
  float h0 = vnoise(q + vec2(uTime*.12, uTime*.05)) + .5*vnoise(q*2.7 - vec2(uTime*.2, -uTime*.07));
  float hx = vnoise(q + vec2(e,0.) + vec2(uTime*.12, uTime*.05)) + .5*vnoise((q+vec2(e,0.))*2.7 - vec2(uTime*.2, -uTime*.07));
  float hz = vnoise(q + vec2(0.,e) + vec2(uTime*.12, uTime*.05)) + .5*vnoise((q+vec2(0.,e))*2.7 - vec2(uTime*.2, -uTime*.07));
  vec3 wn = normalize(vec3((h0-hx)*.9, 1., (h0-hz)*.9));
  vec2 g; float foam; float wh = waves(vWW.xz, g, foam);
#ifdef WAVES
  float pe = 1. - smoothstep(.7, 1., max(abs(vWW.x - uPatch.x), abs(vWW.z - uPatch.y)) / uPatch.z); g *= pe; foam *= pe;
  foam += smoothstep(8., 14., wh * pe) * .1; // (whitecaps on the tallest crests)
#endif
  wn = normalize(wn + vec3(-g.x, 0., -g.y) * 1.2);
  foam = clamp(foam * (.2 + 1.4 * smoothstep(.45, .8, vnoise(vWW.xz * .22 + uTime * .35))), 0., .6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .92), foam); roughnessFactor = mix(roughnessFactor, .8, foam);
  normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`);
  };
  return m;
}

// start a water ripple in whichever of the 16 slots holds the most faded one; amp ~0.3 a step, 1 a splash, 3 huge
export function waterRipple(x, z, amp = 1, delay = 0) {
  const t = U.time.value; let best = null, bs = 1e9;
  for (const v of U.wrip.value) { const age = t - v.z, st = age > 14 ? 0 : age < 0 ? v.w : v.w * Math.exp(-age * 0.25); if (st < bs) { bs = st; best = v; } }
  if (bs < amp) best.set(x, z, t + delay, amp);
}

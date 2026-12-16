// world.js: Melbourne-ish layout (Hoddle Grid, Yarra, parks), terrain, building specs.
// World axes: +x east, -z north. 1 unit = 1 metre.

export const NS_X = [-800, -600, -400, -200, 0, 200, 400, 600, 800]; // Spencer .. Spring
export const EW_Z = [400, 200, 0, -200, -400]; // Flinders, Collins, Bourke, Lonsdale, La Trobe
export const RIVER_HW = 48;
export const WATER_Y = -1.6;
export const HARBOUR = [-1900, -1260, 140, 900];
export const STADIUM = { x: -1060, z: -110, rx: 118, rz: 98 };
export const PARKS = [
  [-585, -415, -628, -415], // Flagstaff Gardens
  [910, 1190, -260, 190], // Fitzroy Gardens
  [830, 900, 40, 190], // Treasury Gardens
  // pocket parks in the landmark block north of Fitzroy Gardens
  [832, 905, -625, -552], [1150, 1248, -546, -470], [940, 1010, -350, -272],
  [832, 930, -734, -646], [1140, 1248, -910, -808], [1078, 1150, -800, -742],
];
const POCKETS = PARKS.slice(3);
// the port district: two parks, and a paved promenade from the quay corner up to the stadium (the way a thing
// wading out of the harbour would come)
export const PORT_PARKS = [[-1060, -965, 96, 176], [-1300, -1205, -200, -112]];
export const LOTPARKS = []; // [x0, x1, z0, z1]: lots whose mid-rise block became a lawn (filled by genCity)
export const CARPARKS = []; // centres of the port's parking decks (filled by genCity)
export const PROMENADE = [[-1292, 142], [-1215, 70], [-1172, 0], [-1150, -38]];

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const riverZ = (x) => 520 + 150 * (1 - Math.cos((x - 50) / 700));
export const inRect = (x, z, r) => x > r[0] && x < r[1] && z > r[2] && z < r[3];
// the bay: everything south of the river and west of a coast that leaves the bridge at x -620 and runs away
// south-east, out to the horizon. seaD > 0 is how far inside the sea a point is
export const coastX = (z) => -720 + Math.max(0, z - 640) * 0.55;
export const seaD = (x, z) => Math.min(z - (riverZ(x) + RIVER_HW), coastX(z) - x);
export const isWater = (x, z) => Math.abs(z - riverZ(x)) < RIVER_HW || inRect(x, z, HARBOUR) || seaD(x, z) > 0;

// (called thousands of times a frame: the river curve's cosine is worked out once, and the open city, far from the
// river, harbour, bay and hills, returns 0 straight away; the result is exactly as before)
export function groundHeight(x, z) {
  const rz = riverZ(x), d = Math.abs(z - rz), sd = Math.min(z - (rz + RIVER_HW), coastX(z) - x);
  const r2 = x * x + z * z;
  if (d >= RIVER_HW + 14 && sd <= -20 && r2 <= 2300 * 2300 && !(x > HARBOUR[0] - 14 && x < HARBOUR[1] + 14 && z > HARBOUR[2] - 14 && z < HARBOUR[3])) return 0;
  let h = 0;
  if (d < RIVER_HW + 14) h = -7 * sm(RIVER_HW + 14, RIVER_HW - 6, d);
  if (x > HARBOUR[0] - 14 && x < HARBOUR[1] + 14 && z > HARBOUR[2] - 14 && z < HARBOUR[3]) {
    const din = Math.min(x - HARBOUR[0], HARBOUR[1] - x, z - HARBOUR[2]);
    h = Math.min(h, -7 * sm(-0.5, 5, din)); // (a straight quay wall: the wharf deck hides the drop)
  }
  if (r2 > 2300 * 2300) {
    const r = Math.sqrt(r2), hill = (0.5 + 0.5 * Math.sin(x * 0.0017) * Math.cos(z * 0.0013)) * 0.7 + 0.3 * (0.5 + 0.5 * Math.sin((x + z) * 0.0031));
    h += hill * 38 * sm(2300, 3800, r) * sm(RIVER_HW + 40, RIVER_HW + 260, d);
  }
  if (sd > -20) h = Math.min(h, -14 * sm(-20, 40, sd)); // (a beach down into the bay)
  return h;
}

// facade styles: 0 glass curtain, 1 concrete punched, 2 residential, 3 heritage, 4 gold crown, 5 shed/stadium,
// 6 glass with deep vertical fins, 7 ribbon windows (continuous glass band over a concrete spandrel)
export const STY = [[1.6, 0.9, 0.74], [3.2, 0.5, 0.45], [3.8, 0.8, 0.62], [3.4, 0.42, 0.5], [1.5, 0.92, 0.8], [6, 0, 0], [1.25, 0.8, 0.92], [3, 0.9, 0.42]];
const FH = [3.8, 3.6, 3.15, 4.4, 3.3, 7, 3.8, 3.7];
const clampi = (v, a, b) => Math.max(a, Math.min(b, v));

// Pedestrian laneways between Elizabeth and Swanston: one north-south cut per half-block, jogging
// along the little streets, so a walk from Flinders St station runs north with left and right turns.
export const LANES = (() => {
  const xs = [70, 118, 92, 142, 58, 104, 128, 80];
  const out = [];
  for (let j = 0; j < 4; j++) {
    const zs = EW_Z[j] - 15, zn = EW_Z[j + 1] + 15, lz = (EW_Z[j] + EW_Z[j + 1]) / 2;
    out.push([xs[j * 2] - 2.5, xs[j * 2] + 2.5, lz + 5, zs]);
    out.push([xs[j * 2 + 1] - 2.5, xs[j * 2 + 1] + 2.5, zn, lz - 5]);
  }
  return out;
})();

function mkStyle(style, glass, frame, seed, R) {
  const b = STY[style], j = () => 0.86 + R() * 0.28;
  return { style, glass, frame, seed, bw: b[0] * j(), ww: Math.min(0.95, b[1] * j()), wh: Math.min(0.92, b[2] * j()) };
}

// Building spec with real massing. o.w/o.d = lot; o.tw/o.td = tower footprint (smaller = podium below).
// Output boxes are disjoint cell ranges [x0,x1,y0,y1,z0,z1,styleIndex]; style 0 main, 1 podium, 2 crown.
function spec(o) {
  const R = mulberry(((o.seed ?? 1) * 7919 + 17) | 0);
  const style = o.style;
  const plan = o.plan || (style === 5 ? 'park' : style === 3 ? 'herit' : style === 2 ? 'corr' : (o.tw ?? o.w) < 24 && R() < 0.6 ? 'side' : 'core');
  // about two in three tall black-glass towers get their corners cut back a cell all the way up (an extra facet
  // at each corner: a softened corner from a distance). Decided from the seed, not R, so nothing else changes;
  // these towers use finer cells so even a slim one is wide enough to cut.
  const hs = Math.sin((o.seed ?? 1) * 12.9898 + 78.233) * 43758.5453;
  const roundMe = !o.boxes && !o.simple && (o.glass ?? 0) === 4 && (style === 0 || style === 6) && o.h > 60 && (o.round || hs - Math.floor(hs) < 0.66);
  const cs = roundMe ? 5.2 : plan === 'herit' ? 5.6 : plan === 'corr' ? 6.6 : plan === 'park' ? 8.5 : 8;
  const nx = o.nx || Math.max(1, Math.round(o.w / cs)), nz = o.nz || Math.max(1, Math.round(o.d / cs));
  const fh = o.fh || FH[style];
  const ny = o.ny || Math.max(1, Math.round(o.h / fh));
  const glass = o.glass ?? 0, frame = o.frame ?? 0, seed = o.seed ?? 1;
  const styles = [mkStyle(style, glass, frame, seed, R)];
  const boxes = [];
  let podiumPark = false, coreBox = 0, top = 'flat', decor = o.decor || null;
  if (o.boxes) {
    // a landmark modelled by hand: its own boxes and up to three facades; the tallest box carries the core
    boxes.push(...o.boxes);
    styles.length = 0;
    o.styles.forEach(([st, g, f], k) => styles.push(mkStyle(st, g, f, seed + k * 3, R)));
    for (let k = 1; k < boxes.length; k++) if (boxes[k][3] > boxes[coreBox][3]) coreBox = k;
  } else if (o.simple || ny < 2) boxes.push([0, nx, 0, ny, 0, nz, 0]);
  else {
    let x0 = 0, x1 = nx, z0 = 0, z1 = nz, y = 0;
    const tnx = o.tw ? clampi(Math.round(o.tw / cs), 1, nx) : nx, tnz = o.td ? clampi(Math.round(o.td / cs), 1, nz) : nz;
    // podium: fills the lot, its own facade; sometimes a car park
    if ((tnx < nx || tnz < nz) && ny > 9) {
      const py = clampi(2 + Math.floor(R() * 5), 2, ny - 5);
      const pst = [1, 3, 7, 1, 6, 2][(R() * 6) | 0];
      podiumPark = pst === 1 && R() < 0.45;
      styles.push(mkStyle(pst, (R() * 5) | 0, (R() * 4) | 0, seed + 3, R));
      boxes.push([0, nx, 0, py, 0, nz, 1]);
      y = py;
      const pick = (n, t) => (R() < 0.5 ? (n - t) >> 1 : R() < 0.5 ? 0 : n - t);
      x0 = pick(nx, tnx); x1 = x0 + tnx; z0 = pick(nz, tnz); z1 = z0 + tnz;
    } else if (styles.length < 2) styles.push(styles[0]);
    const w = x1 - x0, d = z1 - z0, hgt = ny - y;
    const tall = ny * fh > 60;
    // choose a top: the silhouette is what reads from a distance
    const opts = tall
      ? [['flat', 1], ['setback', 3], ['tiers', w >= 5 && d >= 5 ? 2 : 0], ['stagger', 2], ['crown', 3], ['notch', 2], ['split', w >= 4 || d >= 4 ? 2 : 0]]
      : [['flat', 3], ['setback', hgt >= 3 ? 2 : 0], ['stagger', 2], ['court', w >= 3 && d >= 3 && hgt >= 2 ? 2 : 0], ['notch', 1]];
    let tot = 0; for (const [, wgt] of opts) tot += wgt;
    let r = R() * tot; top = 'flat';
    for (const [k, wgt] of opts) { if ((r -= wgt) < 0) { top = k; break; } }
    if (o.top) top = o.top;
    coreBox = boxes.length;
    const add = (a, b, c, e, f, g, s) => { if (b > a && e > c && g > f) boxes.push([a, b, c, e, f, g, s]); };
    if (top === 'setback' && (w >= 3 || d >= 3) && hgt >= 3) {
      const yb = y + clampi(Math.floor(hgt * (0.62 + R() * 0.22)), 1, hgt - 1);
      add(x0, x1, y, yb, z0, z1, 0);
      const ix = w >= 3 ? 1 : 0, iz = d >= 3 ? 1 : 0, side = R() < 0.4;
      add(x0 + ix, x1 - (side ? 0 : ix), yb, ny, z0 + (side ? 0 : iz), z1 - iz, 0);
    } else if (top === 'tiers' && w >= 5 && d >= 5 && hgt >= 6) {
      const y1 = y + Math.floor(hgt * 0.5), y2 = y + Math.floor(hgt * 0.8);
      add(x0, x1, y, y1, z0, z1, 0); add(x0 + 1, x1 - 1, y1, y2, z0 + 1, z1 - 1, 0); add(x0 + 2, x1 - 2, y2, ny, z0 + 2, z1 - 2, 0);
    } else if ((top === 'stagger' || top === 'split') && (w >= 2 || d >= 2) && hgt >= 3) {
      const drop = top === 'split' ? clampi(Math.floor(hgt * (0.25 + R() * 0.25)), 1, hgt - 1) : clampi(Math.floor(hgt * (0.08 + R() * 0.18)), 1, hgt - 1);
      if (w >= d) { const m = x0 + Math.max(1, Math.floor(w * (0.35 + R() * 0.3))); const hiL = R() < 0.5; add(x0, m, y, hiL ? ny : ny - drop, z0, z1, 0); add(m, x1, y, hiL ? ny - drop : ny, z0, z1, 0); }
      else { const m = z0 + Math.max(1, Math.floor(d * (0.35 + R() * 0.3))); const hiL = R() < 0.5; add(x0, x1, y, hiL ? ny : ny - drop, z0, m, 0); add(x0, x1, y, hiL ? ny - drop : ny, m, z1, 0); }
    } else if (top === 'crown' && hgt >= 6) {
      const yc = ny - (2 + Math.floor(R() * 3));
      add(x0, x1, y, yc, z0, z1, 0);
      const cst = [1, 6, 7, style][(R() * 4) | 0];
      while (styles.length < 2) styles.push(styles[0]);
      styles.push(mkStyle(cst, (R() * 5) | 0, (R() * 4) | 0, seed + 9, R));
      const ins = w >= 4 && d >= 4 && R() < 0.6 ? 1 : 0;
      add(x0 + ins, x1 - ins, yc, ny, z0 + ins, z1 - ins, 2);
    } else if (top === 'notch' && w >= 2 && d >= 2 && hgt >= 3) {
      const yb = y + clampi(Math.floor(hgt * (0.45 + R() * 0.35)), 1, hgt - 1);
      add(x0, x1, y, yb, z0, z1, 0);
      const cx = R() < 0.5, cz = R() < 0.5;
      // remove one corner column above yb
      const ax = cx ? x0 + 1 : x0, bx = cx ? x1 : x1 - 1;
      add(x0, x1, yb, ny, cz ? z0 + 1 : z0, cz ? z1 : z1 - 1, 0);
      add(ax, bx, yb, ny, cz ? z0 : z1 - 1, cz ? z0 + 1 : z1, 0);
    } else if (top === 'court' && w >= 3 && d >= 3) {
      // light well: a corner bay open above the ground floor
      add(x0, x1, y, y + 1, z0, z1, 0);
      const qx = x0 + Math.floor(w / 2), qz = z0 + Math.floor(d / 2);
      add(x0, x1, y + 1, ny, z0, qz, 0);
      add(x0, qx, y + 1, ny, qz, z1, 0);
    } else { top = 'flat'; add(x0, x1, y, ny, z0, z1, 0); }
    if (boxes.length === coreBox) boxes.push([x0, x1, y, ny, z0, z1, 0]);
  }
  let rounded = false, cutN = 0;
  const roundBoxes = []; // outer extents of each cut box: main.js fills the corner notches with curved glass
  if (roundMe) {
    rounded = true;
    for (let k = 0, n = boxes.length; k < n; k++) {
      const [x0, x1, y0, y1, z0, z1, st] = boxes[k];
      if (st === 1 || x1 - x0 < 4 || z1 - z0 < 4) continue; // not podiums, not slim boxes
      roundBoxes.push([x0, x1, y0, y1, z0, z1, st]);
      boxes[k] = [x0 + 1, x1 - 1, y0, y1, z0, z1, st];
      boxes.push([x0, x0 + 1, y0, y1, z0 + 1, z1 - 1, st], [x1 - 1, x1, y0, y1, z0 + 1, z1 - 1, st]);
      cutN++;
    }
  }
  while (styles.length < 3) styles.push(styles[styles.length - 1]);
  // roof ornament
  const H = ny * fh;
  if (!decor && !o.simple && H > 18) {
    const r = R();
    if (style === 3) decor = r < 0.5 ? 'parapet' : null;
    else if (H > 150) decor = r < 0.22 ? 'mast' : r < 0.4 ? 'fins' : r < 0.52 ? 'helipad' : r < 0.6 ? 'halo' : null;
    else if (H > 40) decor = r < 0.12 ? 'pyramid' : r < 0.22 ? 'fins' : r < 0.3 ? 'mast' : null;
  }
  const colW = plan === 'corr' ? 0.3 : plan === 'park' ? 0.9 : plan === 'herit' ? 0.5 : 0.7;
  const colD = plan === 'corr' ? 1.2 : colW;
  return {
    x0: o.x0, z0: o.z0, yaw: o.yaw || 0, nx, ny, nz, cw: o.w / nx, cd: o.d / nz, ch: fh,
    style, glass, frame, seed, decor, plan, styles, boxes, coreBox, top, podiumPark,
    tough: o.tough || 1, pancake: o.pancake || 0, dust: o.dust || 1, rubble: o.rubble || 1, rounded: rounded && cutN > 0, roundBoxes,
    beams: (plan === 'core' || plan === 'side' || plan === 'park') && R() < 0.4, colW, colD, rand: R, simple: !!o.simple,
  };
}

// landmarks are about 6% tougher than ordinary buildings: a level crushes at ~33% of the support it needs, not 35%
const TOUGH = 1.06;
// ---- landmarks, built from boxes of cells: [x0, x1, y0, y1, z0, z1, facade] ----
// Willis Tower (Chicago): nine square tubes, 3 x 3 cells each, ending at floors 50, 66, 90 and 108.
// Which tube stops where is from memory, not a survey. Black frame, dark bronze glass. Twin masts on top.
function willis(x0, z0) {
  const H = [[50, 108, 66], [90, 108, 90], [66, 90, 50]]; // H[ix][iz]: x west->east, z north->south
  const boxes = [];
  for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 3; iz++) if (!(ix < 2 && iz === 1)) boxes.push([ix * 3, ix * 3 + 3, 0, H[ix][iz], iz * 3, iz * 3 + 3, 0]);
  boxes.push([0, 6, 0, 108, 3, 6, 0]); // west + centre tubes: the top, as one box
  return spec({ x0, z0, w: 68.6, d: 68.6, nx: 9, nz: 9, ny: 108, fh: 4.09, style: 0, seed: 51, plan: 'core', decor: 'twinmast', tough: TOUGH, boxes, styles: [[0, 4, 2]] });
}
// Eureka Tower (Southbank): dark blue glass with pale lines, gold glass on the top floors, a red stripe
// down the east face; the top few floors step back.
function eureka(x0, z0) {
  const boxes = [[0, 5, 0, 81, 0, 5, 0], [0, 5, 81, 87, 0, 5, 1], [0, 5, 87, 91, 0, 3, 1]];
  return spec({ x0, z0, w: 42, d: 38, nx: 5, nz: 5, ny: 91, fh: 3.26, style: 0, seed: 41, plan: 'core', decor: 'redstripe', tough: TOUGH, boxes, styles: [[0, 4, 0], [4, 2, 3]] });
}
// 270 Park Avenue (NYC, JPMorgan Chase HQ): a tall open lobby with fan columns on the long faces, then a
// shaft that breaks into staggered tiers, each stepping in on alternate sides, up to a narrow bronze crown.
// Bronze fins all over; big diagonal braces cross the faces of the tiers (decor 'fans' draws both).
function parkAve(x0, z0) {
  // the long faces (north, south: the fan faces) run straight up; only the short ends step in, tier by tier
  const boxes = [
    [1, 7, 0, 5, 2, 7, 0], // lobby: a glass box set well in, the tower held over it on fans
    [0, 8, 5, 36, 0, 9, 0], // shaft
    [1, 7, 36, 52, 0, 9, 0], [2, 6, 52, 64, 0, 9, 0], [3, 5, 64, 74, 0, 9, 1], // tiers, then the top
  ];
  return spec({ x0, z0, w: 64, d: 72, nx: 8, nz: 9, ny: 74, fh: 5.5, style: 6, seed: 52, plan: 'core', decor: 'fans', tough: TOUGH, boxes, styles: [[6, 3, 2], [6, 4, 2]] });
}

// Shanghai World Financial Center ("the bottle opener"): a square tower whose two opposite corners are pared
// away by curved faces until only a blade along the other diagonal is left at the top, pierced by a big
// opening. Here: an 8 x 8 cell square; a cell (i, j) stays while |i - j| is within a width that narrows with
// height; the opening removes the middle of the blade near the top. Curves come out as stair steps.
function swfc(x0, z0) {
  const n = 8, ny = 101, hole0 = 86, hole1 = 96;
  const keep = (i, j, y) => {
    const t = y / (ny - 1), w = 1.2 + 6.4 * (1 - Math.pow(t, 1.5)); // |i - j| allowed
    if (Math.abs(i - j) > w) return false;
    if (y >= hole0 && y < hole1 && Math.abs(i + j - (n - 1)) <= 2) return false; // the opening
    return true;
  };
  // merge floors with the same plan into bands, then each band row into x runs: disjoint boxes
  const boxes = [];
  let y0 = 0, key = null;
  const planKey = (y) => { let k = ''; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) k += keep(i, j, y) ? 1 : 0; return k; };
  const flush = (ya, yb, k) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n;) {
      if (k[j * n + i] !== '1') { i++; continue; }
      let e = i; while (e < n && k[j * n + e] === '1') e++;
      boxes.push([i, e, ya, yb, j, j + 1, 0]); i = e;
    }
  };
  for (let y = 0; y <= ny; y++) {
    const k = y < ny ? planKey(y) : null;
    if (k !== key) { if (key !== null) flush(y0, y, key); y0 = y; key = k; }
  }
  return spec({ x0, z0, w: 58, d: 58, nx: n, nz: n, ny, fh: 4.87, style: 0, seed: 53, plan: 'core', decor: 'swfc', tough: TOUGH, boxes, styles: [[0, 3, 0]] });
}

// Burj Khalifa (simplified), proportioned from the elevation drawing (828 m to the tip). A Y plan: a core and
// three wings at 120 degrees. The core is 3 x 3 cells of 7.5 m, exactly a wing's width, so the wing faces meet
// its edges and no core corner shows in the V's. Each wing is its own building, cells of 4.5 m along it and
// 11.25 m across, ending in a rounded lobe; it steps back two cells at a time at the heights the drawing shows
// (about 110, 200, 315 and 455 m, the three wings staggered), so the steps get further apart as it rises.
// The core goes on alone to ~600 m, then one slim cell to ~670 m, then the spire (decoration) to 828 m.
// The parts are 32% tougher than the other landmarks (x1.1, then x1.2): about 1.40 x an ordinary building.
const BURJ_TOUGH = TOUGH * 1.32;
// and it pancakes: 80% of would-be topples crush straight down, shoves and lean are damped, so the slender
// parts sink into themselves rather than swing out into each other
const BURJ_PANCAKE = 0.8;
// floor at which each core corner column stops (the wing covering it ends), by corner: (+x,+z), (-x,-z), (+x,-z), (-x,+z)
export const BURJ_CORNER = [120, 128, 136, 120];
function burj(cx, cz) {
  const fh = 3.8, out = [], cw = 7.5, half = 1.5 * cw;
  // the core is a plus of five cell columns to ~600 m; each corner column stops where the wing that hides it
  // ends (the drawing's top setback of that wing), and a quarter-round fills the notch from there up (main.js),
  // so above the wings the core reads as a rounded square. Then one cell to ~672 m, wrapped in a cylinder.
  const core = [[1, 2, 0, 158, 0, 3, 0], [0, 1, 0, 158, 1, 2, 0], [2, 3, 0, 158, 1, 2, 0],
    [0, 1, 0, BURJ_CORNER[1], 0, 1, 0], [2, 3, 0, BURJ_CORNER[2], 0, 1, 0], [0, 1, 0, BURJ_CORNER[3], 2, 3, 0], [2, 3, 0, BURJ_CORNER[0], 2, 3, 0],
    [1, 2, 158, 177, 1, 2, 0]];
  out.push(spec({ x0: cx - half, z0: cz - half, w: 3 * cw, d: 3 * cw, nx: 3, nz: 3, ny: 177, fh, style: 6, seed: 61, plan: 'core', decor: 'burjspire', tough: BURJ_TOUGH, pancake: BURJ_PANCAKE, dust: 2, rubble: 3, boxes: core, styles: [[6, 5, 0]] }));
  // setback heights (m) per wing; lengths 7, 5, 3, 1 cells of 4.5 m beyond the core
  const tops = [[107, 200, 314, 455], [120, 216, 334, 486], [133, 233, 355, 517]];
  const len = 7, cl = 4.5, r0 = half - 0.75;
  for (let k = 0; k < 3; k++) {
    const th = (Math.PI / 2) + k * (2 * Math.PI / 3), yaw = -th;
    const boxes = [];
    let y = 0;
    tops[k].forEach((h, t) => { const y1 = Math.round(h / fh); boxes.push([0, len - 2 * t, y, y1, 0, 2, 0]); y = y1; });
    const w = len * cl, d = 3 * cw, c = Math.cos(yaw), sn = Math.sin(yaw);
    // wing centre r0 + w/2 out along th; origin = centre - xAxis*w/2 - zAxis*d/2 with xAxis = (cos, -sin), zAxis = (sin, cos)
    const mx = cx + Math.cos(th) * (r0 + w / 2), mz = cz + Math.sin(th) * (r0 + w / 2);
    out.push(spec({ x0: mx - c * (w / 2) - sn * (d / 2), z0: mz + sn * (w / 2) - c * (d / 2), yaw, w, d, nx: len, nz: 2, ny: y, fh, style: 6, seed: 62 + k, plan: 'core', decor: 'burjwing', tough: BURJ_TOUGH, pancake: BURJ_PANCAKE, dust: 2, rubble: 3, boxes, styles: [[6, 5, 0]] }));
  }
  return out;
}

export function genCity(seed = 1835) {
  const R = mulberry(seed);
  const specs = [], plazas = [];

  const height = (cx, cz, zone) => {
    if (zone === 'dock') return 30 + R() * 130;
    if (zone === 'low') return 7 + Math.pow(R(), 2) * 32;
    let h = 12 + Math.pow(R(), 1.8) * 85;
    const qv = Math.exp(-(((cx + 50) / 450) ** 2 + ((cz + 380) / 240) ** 2));
    if (R() < 0.07 + 0.3 * qv) h = 115 + R() * 110 + qv * 70;
    if (cx > 380 && cz > -120) h *= 0.75; // "Paris end": lower and older
    if (cz > 290) h *= 0.8;
    return h;
  };

  const make = (x0, x1, z0, z1, zone, hSet) => {
    const w = x1 - x0, d = z1 - z0;
    if (w < 5 || d < 5) return;
    const h = hSet ?? height((x0 + x1) / 2, (z0 + z1) / 2, zone);
    let style;
    if (h < 28) style = R() < 0.5 ? 3 : [1, 2, 7, 2][(R() * 4) | 0];
    else if (h < 90) style = [0, 1, 2, 6, 3, 7, 0, 2][(R() * 8) | 0];
    else style = [0, 0, 6, 2, 0, 6, 2][(R() * 7) | 0];
    if (style === 3 && h > 46) style = 1;
    let tw, td;
    if (h > 60) { tw = Math.min(w, 20 + R() * 26); td = Math.min(d, 20 + R() * 26); if (h > 110) { tw = Math.min(tw, 46); td = Math.min(td, 46); } }
    specs.push(spec({ x0, z0, w, d, tw, td, h, style, glass: (R() * 5) | 0, frame: (R() * 4) | 0, seed: R() * 1000 }));
  };

  const fill = (x0, x1, z0, z1, zone) => {
    const cut = zone === 'cbd' ? LANES.find((l) => l[0] > x0 && l[1] < x1 && Math.abs((l[2] + l[3]) / 2 - (z0 + z1) / 2) < 30) : null;
    let x = x0;
    while (x < x1 - 6) {
      let w = zone === 'dock' ? 30 + R() * 30 : zone === 'low' ? 12 + R() * 18 : 14 + R() * 30;
      if (x1 - (x + w) < 12) w = x1 - x;
      let lx0 = x, lx1 = x + w;
      x += w;
      if (cut && lx0 < cut[1] && lx1 > cut[0]) {
        // the laneway passes through: split the lot around it
        const segs = [[lx0, cut[0]], [cut[1], lx1]];
        for (const [a, b] of segs) if (b - a > 6) make(a + 0.4, b - 0.4, z0 + 0.4, z1 - 0.4, zone);
        continue;
      }
      if (R() < 0.18 && x < x1 - 20) x += 4; // laneway
      const D = z1 - z0;
      const lots = D > 60 && R() < 0.5 ? [[z0, z0 + D / 2 - 1], [z0 + D / 2 + 1, z1]] : [[z0, z1]];
      for (const [a, b] of lots) {
        if (R() < (zone === 'dock' ? 0.3 : 0.04)) { plazas.push([lx0, lx1, a, b]); continue; }
        make(lx0 + 0.4, lx1 - 0.4, a + 0.4, b - 0.4, zone);
      }
    }
  };

  // Hoddle Grid: 8 x 4 blocks, each split by a little street
  for (let i = 0; i < 8; i++) {
    const x0 = NS_X[i] + 15, x1 = NS_X[i + 1] - 15;
    for (let j = 0; j < 4; j++) {
      const zs = EW_Z[j] - 15, zn = EW_Z[j + 1] + 15, lz = (EW_Z[j] + EW_Z[j + 1]) / 2;
      fill(x0, x1, lz + 5, zs, 'cbd');
      fill(x0, x1, zn, lz - 5, 'cbd');
    }
  }
  // North of La Trobe to Franklin; Carlton band beyond
  for (let i = 0; i < 8; i++) {
    const x0 = NS_X[i] + 15, x1 = NS_X[i + 1] - 15;
    if (i !== 1 && i !== 3 && i !== 4) { fill(x0, x1, -628, -525, 'cbd'); fill(x0, x1, -515, -415, 'cbd'); }
    // the low rows north of Franklin St are grass now; still generated (and dropped) so the random sequence,
    // and so every building after them, stays as it was
    const keep = specs.length, keepP = plazas.length;
    fill(x0, x1, -890, -776, 'low');
    fill(x0, x1, -766, -652, 'low');
    specs.length = keep; plazas.length = keepP;
  }
  // Docklands
  fill(-1250, -830, 215, 385, 'dock');
  fill(-1390, -830, -385, -225, 'dock');
  fill(-1390, -830, -628, -415, 'dock');

  // Landmark overrides inside the grid (approximate positions and heights)
  const override = (x, z, h, style, glass = 0, top) => {
    const k = specs.findIndex((s) => x > s.x0 && x < s.x0 + s.nx * s.cw && z > s.z0 && z < s.z0 + s.nz * s.cd);
    if (k < 0) return;
    const s = specs[k], W = s.nx * s.cw, D = s.nz * s.cd;
    specs[k] = spec({ x0: s.x0, z0: s.z0, w: W, d: D, tw: Math.min(W, 46), td: Math.min(D, 46), h, style, glass, frame: 1, seed: s.seed, top });
  };
  override(-500, 250, 251, 0, 4, 'setback'); // Rialto-ish, Collins/King
  override(240, -350, 270, 2, 1, 'stagger'); // Aurora-ish, Swanston/La Trobe
  override(640, 240, 265, 0, 3, 'crown'); // 120 Collins-ish
  override(-300, -330, 225, 6, 0);
  override(-120, -300, 240, 2, 3, 'split');
  override(100, -250, 205, 0, 1, 'tiers');

  // Queen Vic Market area: new super-towers + market sheds
  specs.push(spec({ x0: 40, z0: -500, w: 42, d: 40, h: 268, style: 0, glass: 3, frame: 1, seed: 11, decor: 'spire' }));
  specs.push(spec({ x0: 125, z0: -590, w: 38, d: 36, h: 232, style: 2, glass: 1, frame: 0, seed: 12 }));
  specs.push(spec({ x0: 40, z0: -610, w: 34, d: 34, h: 205, style: 6, glass: 4, frame: 2, seed: 13, top: 'notch' }));
  specs.push(spec({ x0: 120, z0: -470, w: 44, d: 40, h: 90, style: 2, glass: 0, frame: 1, seed: 14 }));
  for (let k = 0; k < 4; k++) specs.push(spec({ x0: -180, z0: -625 + k * 40, w: 160, d: 26, h: 7, style: 5, frame: 2, seed: 20 + k, simple: true, plan: 'park' }));

  // Flinders Street Station (heritage, dome on the Swanston corner) and Parliament
  specs.push(spec({ x0: -170, z0: 420, w: 360, d: 44, h: 13.2, style: 3, frame: 0, seed: 31, decor: 'station', simple: true }));
  specs.push(spec({ x0: 830, z0: -70, w: 70, d: 100, h: 22, style: 3, frame: 1, seed: 32 }));

  // Federation Square-ish: low angled pieces on the Swanston/Flinders corner, opposite the station.
  // Approximate massing only; the small yaws give the skewed, shard-like look.
  specs.push(spec({ x0: 218, z0: 419, w: 34, d: 22, h: 16, style: 7, glass: 2, frame: 3, seed: 71, yaw: 0.08 })); // corner building
  specs.push(spec({ x0: 262, z0: 418, w: 74, d: 20, h: 19, style: 1, glass: 0, frame: 2, seed: 72, yaw: -0.05 })); // ACMI along Flinders
  specs.push(spec({ x0: 341, z0: 421, w: 12, d: 44, h: 23, style: 0, glass: 2, frame: 1, seed: 73 })); // the Atrium
  specs.push(spec({ x0: 355, z0: 421, w: 38, d: 44, h: 21, style: 1, glass: 3, frame: 0, seed: 74 })); // Ian Potter gallery
  specs.push(spec({ x0: 220, z0: 452, w: 40, d: 14, h: 12, style: 7, glass: 1, frame: 3, seed: 75, yaw: -0.1 })); // riverside, west
  specs.push(spec({ x0: 290, z0: 452, w: 44, d: 14, h: 13, style: 0, glass: 4, frame: 2, seed: 76, yaw: 0.06 })); // riverside glass hall

  // Landmarks north of Fitzroy Gardens: Willis Tower and 270 Park Avenue (approximate massing)
  specs.push(willis(860, -440));
  specs.push(parkAve(1040, -450)); // ~110 m from Willis: close enough for one to fall into the other
  // the rest of the block: rows of small, medium and the odd large building, around a few pocket parks
  const row = (x0, x1, z0, z1, mid) => {
    let x = x0;
    while (x < x1 - 14) {
      const xe = Math.min(x1, x + 20 + R() * 18);
      const r = R(), h = mid ? 30 + R() * 50 : r < 0.4 ? 12 + R() * 18 : r < 0.82 ? 35 + R() * 45 : 110 + R() * 60;
      if (!POCKETS.some((p) => x < p[1] && xe > p[0] && z0 < p[3] && z1 > p[2])) make(x + 0.4, xe - 0.4, z0, z1, 'cbd', h);
      x = xe + 4;
    }
  };
  row(832, 1248, -625, -552); row(832, 1248, -546, -470); // north
  row(938, 1032, -456, -412, true); row(938, 1032, -406, -362, true); // between the two
  row(1112, 1248, -456, -412); row(1112, 1248, -406, -362); // east of 270 Park
  row(832, 1248, -350, -272); // south, facing the gardens

  // north again, past Franklin St: the Shanghai World Financial Center among tall and mid-size towers and parks
  specs.push(swfc(1010, -800));
  const rowT = (x0, x1, z0, z1) => {
    let x = x0;
    while (x < x1 - 14) {
      const xe = Math.min(x1, x + 22 + R() * 18);
      const h = R() < 0.35 ? 120 + R() * 100 : 40 + R() * 50;
      if (!POCKETS.some((p) => x < p[1] && xe > p[0] && z0 < p[3] && z1 > p[2])) make(x + 0.4, xe - 0.4, z0, z1, 'cbd', h);
      x = xe + 4;
    }
  };
  rowT(832, 1248, -910, -862); rowT(832, 1248, -854, -808);
  rowT(832, 1000, -800, -742); rowT(1078, 1248, -800, -742);
  rowT(832, 1248, -734, -692); rowT(832, 1248, -686, -646);

  specs.push(...burj(1075, 305)); // Burj Khalifa: SE corner of the CBD, north of the river

  // Southbank: wasteland, plus a few giants
  specs.push(eureka(20, 630));
  specs.push(spec({ x0: -110, z0: 740, w: 44, d: 42, h: 317, style: 0, glass: 4, frame: 3, seed: 42, decor: 'star', top: 'flat' })); // Australia 108-ish
  specs.push(spec({ x0: 175, z0: 700, w: 30, d: 30, h: 252, style: 2, glass: 0, frame: 1, seed: 43, top: 'stagger' }));
  specs.push(spec({ x0: -280, z0: 705, w: 40, d: 36, h: 240, style: 6, glass: 1, frame: 0, seed: 44, top: 'crown' }));
  specs.push(spec({ x0: 290, z0: 800, w: 36, d: 36, h: 210, style: 2, glass: 3, frame: 2, seed: 45 }));
  specs.push(spec({ x0: -30, z0: 880, w: 34, d: 34, h: 190, style: 0, glass: 2, frame: 3, seed: 46 }));

  // Docklands stadium: ring of curved segments
  const N = 30;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, a2 = ((k + 1) / N) * Math.PI * 2;
    const rmx = (STADIUM.rx + 80) / 2, rmz = (STADIUM.rz + 62) / 2;
    const p1x = STADIUM.x + Math.cos(a) * rmx, p1z = STADIUM.z + Math.sin(a) * rmz;
    const p2x = STADIUM.x + Math.cos(a2) * rmx, p2z = STADIUM.z + Math.sin(a2) * rmz;
    const cx = (p1x + p2x) / 2, cz = (p1z + p2z) / 2;
    const w = Math.hypot(p2x - p1x, p2z - p1z) * 1.04;
    let nx = STADIUM.x - cx, nz = STADIUM.z - cz; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
    const yaw = Math.atan2(nx, nz);
    const d = 36, cs = Math.cos(yaw), sn = Math.sin(yaw);
    // origin = centre - xAxis*w/2 - zAxis*d/2; xAxis=(cos,0,-sin), zAxis=(sin,0,cos)
    const x0 = cx - cs * (w / 2) - sn * (d / 2), z0 = cz + sn * (w / 2) - cs * (d / 2);
    // a raked stand: a tall back wall of concourses, then tiers stepping down to the boundary fence.
    // Local +z faces the field. Six 6 m rows deep, three cells across, 4 m levels.
    const H = [9, 8, 7, 5, 3, 1];
    specs.push(spec({ x0, z0, yaw, w, d, h: 36, style: 5, frame: 0, seed: 60 + k, fh: 4, nx: 3, ny: 9, nz: 6, plan: 'park', decor: 'stand',
      boxes: H.map((h, j) => [0, 3, 0, h, j, j + 1, 0]), styles: [[5, 0, 0]] }));
  }

  // port district: low sheds, fish markets and fisheries round the stadium and along the river, leaving the
  // promenade, the parks and the streets clear. Low and wide: cheap in cells, good to wade through.
  // (added last, so every building before them keeps its index)
  let ps = 900;
  const shed = (x0, x1, z0, z1, h, style = 5, saw = false, plan) => {
    const w = x1 - x0, d = z1 - z0, nx = Math.max(1, Math.round(w / 8)), nz = Math.max(1, Math.round(d / 8)), fh = style === 5 ? 4.5 : 3.8, ny = Math.max(1, Math.round(h / fh));
    if (saw) specs.push(spec({ x0, z0, w, d, nx, nz, ny: ny + 1, fh, style, seed: ps++, plan: 'core', boxes: Array.from({ length: nz }, (_, j) => [0, nx, 0, j % 2 ? ny + 1 : ny, j, j + 1, 0]), styles: [[style, 0, 1]] }));
    else specs.push(spec({ x0, z0, w, d, h, fh, style, glass: style === 7 ? 1 : 0, frame: 2, seed: ps++, simple: true, plan }));
    if (plan === 'park') CARPARKS.push([(x0 + x1) / 2, (z0 + z1) / 2]); // (plan 'park': a parking deck, full of cars)
  };
  // between Docklands Drive (z 0) and the next street: two rows round the park
  const P = (x0, x1, z0, z1, h) => shed(x0, x1, z0, z1, h, 7, false, 'park'); // (a parking deck, full of cars)
  P(-1195, -1122, 26, 78, 12); P(-1106, -1016, 30, 80, 10); P(-1000, -932, 26, 72, 11); P(-914, -826, 30, 78, 11);
  P(-1190, -1078, 100, 172, 9); P(-946, -828, 98, 176, 12);
  // on the quay by the basin, clear of the promenade
  P(-1394, -1340, 30, 86, 8); P(-1330, -1296, 30, 66, 7);
  // west of the stadium, round the stadium park
  P(-1395, -1318, -205, -122, 12); P(-1395, -1312, -100, -30, 7); P(-1290, -1215, -90, -30, 7);
  // fisheries along the river bank, south of the last street
  // sheds on the river bank, past the fisheries (plain: no cars, to save polygons)
  shed(-1240, -1172, 500, 590, 11, 5, true); shed(-1150, -1080, 510, 600, 7); shed(-960, -880, 490, 560, 11, 5, true);
  shed(-1240, -1168, 426, 476, 8, 5, true); shed(-1150, -1068, 426, 492, 10); shed(-1050, -990, 430, 478, 7, 7); shed(-972, -882, 426, 470, 9, 5, true); shed(-862, -826, 426, 462, 6, 7);

  // most mid-rise blocks (7-10 storeys; some of 6 and 11) become small lawns with trees: they are the buildings that
  // slow a kaiju most for the least show, and lawns cost far fewer polygons. Car parks, sheds and landmarks stay.
  const RL = mulberry(seed + 7); LOTPARKS.length = 0;
  for (let k = specs.length - 1; k >= 0; k--) {
    const b = specs[k], p = b.ny >= 7 && b.ny <= 10 ? 0.75 : b.ny === 6 || b.ny === 11 ? 0.4 : 0;
    if (!p || b.yaw || b.plan === 'park' || b.decor || b.simple || RL() >= p) continue;
    LOTPARKS.push([b.x0, b.x0 + b.nx * b.cw, b.z0, b.z0 + b.nz * b.cd]); specs.splice(k, 1);
  }
  return { specs, plazas };
}

// Tram lanes: each street gives a pair of opposite lanes (index k and k^1)
export function tramLanes() {
  const streets = [
    [-400, -640, -400, 418], [0, -640, 0, 418], [200, -640, 200, 1500], // (no streets north of Franklin St)
    [-1300, 400, 1240, 400], [-1300, 200, 815, 200], [-1300, 0, 815, 0], [-1300, -400, 815, -400],
  ];
  const lanes = [];
  for (const [ax, az, bx, bz] of streets) {
    for (const rev of [false, true]) {
      const A = rev ? [bx, bz] : [ax, az], B = rev ? [ax, az] : [bx, bz];
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const dx = (B[0] - A[0]) / len, dz = (B[1] - A[1]) / len;
      lanes.push({ ax: A[0] + dz * 1.75, az: A[1] - dx * 1.75, dx, dz, len });
    }
  }
  return lanes;
}

// Decorative scatter: trees
// Captain Banana Pants's banana stands: touch one and the upgrades open. One on the Southbank promenade by Eureka
// (facing the river), one in Fitzroy Gardens at the end of a gravel path that winds up from the Burj, lined with trees.
export const BANANA_STANDS = [{ x: 30, z: 600, face: Math.PI }, { x: 1056, z: -62, face: 0 }];
export const FITZ_PATH = (() => {
  const P = [[1080, 192], [1098, 130], [1068, 64], [1088, 4], [1060, -44]], out = [];
  // (a Catmull-Rom curve through those points, a point every ~4 m)
  for (let k = 0; k < P.length - 1; k++) {
    const a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(P.length - 1, k + 2)], n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4);
    for (let i = 0; i < n; i++) { const t = i / n, t2 = t * t, t3 = t2 * t, f = (j) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t3); out.push([f(0), f(1)]); }
  }
  out.push(P[P.length - 1]); return out;
})();
const nearPath = (x, z, r) => FITZ_PATH.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < r * r);
export function genScatter(seed = 99) {
  const R = mulberry(seed);
  const trees = [], houses = [];
  for (const p of PARKS) {
    const area = (p[1] - p[0]) * (p[3] - p[2]);
    const n = Math.floor(area / 260);
    for (let k = 0; k < n; k++) {
      const x = p[0] + 6 + R() * (p[1] - p[0] - 12), z = p[2] + 6 + R() * (p[3] - p[2] - 12);
      if (Math.abs(Math.sin(x * 0.02) * 40 + z % 60) < 4) continue; // paths
      trees.push([x, z, 0.8 + R() * 0.7]);
    }
  }
  // Birrarung Marr strip
  for (let k = 0; k < 90; k++) {
    const x = 400 + R() * 500, z = 486 + R() * 24;
    if (z < riverZ(x) - RIVER_HW - 6) trees.push([x, z, 0.8 + R() * 0.5]);
  }
  // Collins St plane trees (Paris end) and St Kilda Rd boulevard
  for (let x = 222; x < 790; x += 13) { if (Math.abs(((x + 100) % 200) - 100) < 22) continue; trees.push([x, 182, 0.75], [x, 218, 0.75]); }
  for (let z = 600; z < 1500; z += 14) { if (isWater(200, z)) continue; trees.push([176, z, 0.8], [224, z, 0.8]); }
  // countryside clusters
  for (let c = 0; c < 70; c++) {
    const a = R() * Math.PI * 2, r = 1700 + R() * 2600;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    if (cz > riverZ(cx) && r < 2700) continue;
    for (let k = 0; k < 18; k++) {
      const x = cx + (R() - 0.5) * 140, z = cz + (R() - 0.5) * 140;
      if (!isWater(x, z)) trees.push([x, z, 0.9 + R() * 0.8]);
    }
  }
  // the lawns where mid-rise blocks were: a tree or two per 200 m2, kept off the middle (a clear patch of grass)
  for (const p of LOTPARKS) {
    const w = p[1] - p[0], d = p[3] - p[2], n = Math.max(2, Math.floor((w * d) / 200));
    for (let k = 0; k < n; k++) { const u = R(), v = R(); if (Math.abs(u - 0.5) < 0.22 && Math.abs(v - 0.5) < 0.22) continue; trees.push([p[0] + 3 + u * (w - 6), p[2] + 3 + v * (d - 6), 0.7 + R() * 0.6]); }
  }
  // the port parks, and plane trees either side of the promenade
  for (const p of PORT_PARKS) for (let k = 0; k < ((p[1] - p[0]) * (p[3] - p[2])) / 300; k++) trees.push([p[0] + 6 + R() * (p[1] - p[0] - 12), p[2] + 6 + R() * (p[3] - p[2] - 12), 0.8 + R() * 0.6]);
  for (let k = 0; k < PROMENADE.length - 1; k++) {
    const [ax, az] = PROMENADE[k], [bx, bz] = PROMENADE[k + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let t = 6; t < L; t += 16) { const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L; if (Math.abs(z) < 22) continue; trees.push([x + nx * 9, z + nz * 9, 0.75], [x - nx * 9, z - nz * 9, 0.75]); }
  }
  // (clear round the stands and off the path; then the path's own avenue: a tree each side every ~16 m)
  for (let i = trees.length - 1; i >= 0; i--) { const [x, z] = trees[i]; if (nearPath(x, z, 6) || BANANA_STANDS.some((b) => Math.hypot(b.x - x, b.z - z) < 16)) trees.splice(i, 1); }
  for (let i = 2; i < FITZ_PATH.length - 3; i += 4) {
    const [ax, az] = FITZ_PATH[i - 1], [bx, bz] = FITZ_PATH[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L, [x, z] = FITZ_PATH[i];
    trees.push([x + nx * 8, z + nz * 8, 0.85], [x - nx * 8, z - nz * 8, 0.85]);
  }
  return { trees, houses };
}

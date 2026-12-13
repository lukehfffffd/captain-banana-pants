// soundlab.js: a live tuning panel for every synthesised sound. In the game the ` key toggles it; the standalone
// sound lab page opens it full-size. Sliders change SND (audio.js) at once and persist in localStorage ('cc-snd').
// "Copy settings" puts them on the clipboard as JSON to paste back to the developer, who makes them the defaults.
import { SND, SND_DEF } from './audio.js';

const TITLES = {
  master: 'Master EQ (the whole mix: takes the sting out)',
  tinkle: 'Glass cloud passing you (continuous)',
  hit: 'Smash (punching through walls, wrecks, trams)', beat: 'Pancake floor beat', rumble: 'Collapse rumble / thunder (continuous)', storm: 'Full-flow hurricane (eye of the storm)', clap: 'Thunder thump (piece hits ground / another section)', crack: 'Break-off crack (a section splitting away)', creak: 'Creak (a weakened building groaning)', heave: 'Heave (picking up a car / wreck / tram)', strain: 'Metal straining (steel under load, before it breaks)', debris: 'Debris landing (during collapses)',
  collapse: 'Collapse start', boom: 'Ground pound / meteor boom', glass: 'Glass shattering', sonic: 'Sonic boom (over ~100 km/h)',
  bell: 'Tram bell', beam: 'Heat vision (continuous)', wind: 'Flying wind (continuous)',
};
const NAMES = {
  legacy: 'old sound (A/B)', gain: 'level', gain0: 'level at rest', curve: 'speed curve', f0: 'cutoff at rest (Hz)', f1: 'cutoff at speed (Hz)',
  q: 'resonance', rush: 'air rush amount', rushF: 'air rush pitch (Hz)', gustRate: 'gust rate', gustDepth: 'gust depth',
  thump: 'thump level', thumpF0: 'thump start (Hz)', thumpF1: 'thump end (Hz)', thumpDur: 'thump length (s)',
  body: 'body level', bodyF: 'body cutoff (Hz)', bodyQ: 'body resonance', bodyDur: 'body length (s)',
  airLo: 'treble edge min', airHi: 'treble edge max', airF: 'treble edge cutoff (Hz)', airDur: 'treble edge length (s)',
  crackle: 'debris crackle', crackleF: 'crackle pitch (Hz)', crackleDur: 'crackle length (s)',
  crack: 'crack level', crackF: 'crack pitch (Hz)', crackDur: 'crack length (s)',
  vary: 'randomness', attack: 'attack softness (s)', delay: 'distance delay', far: 'distance dulling', max: 'max level', f: 'pitch / cutoff (Hz)', 'rumble.f': 'base layer cutoff (Hz)', sub: 'sub (deep) level', subF: 'sub cutoff (Hz)', roll: 'rolling level', rollF: 'rolling pitch (Hz)', rollRate: 'roll speed', rollDepth: 'roll depth', release: 'rolls on for (s)', kick: 'swell at collapse start', preFlow: 'roar before full flow (0-1)', flowK: 'how fast flow opens the roar', bang: 'bang master volume', booms: 'bass bang level', boomRate: 'extra random bangs per second', 'beat.boom': 'bass bang per floor', boomF: 'bang depth (Hz)', boomDur: 'bang length (s)', drive: 'grit / drive', punch: 'punch underneath', space: 'outdoor echo', thumpF: 'thump pitch (Hz)', 'rumble.gain': 'level per collapsing floor', low: 'roar level', lowF: 'roar depth (Hz)', howl: 'howl level', howlF: 'howl pitch (Hz)', howlQ: 'howl sharpness', swirl: 'swirl speed', 'storm.attack': 'builds over (s)', 'storm.release': 'eases out over (s)', 'storm.gain': 'level', 'clap.boom': 'bass bang', snaps: 'snaps in the crack', spread: 'crack length (s)', 'crack.f': 'snap pitch (Hz)', 'crack.q': 'snap ring', snapDur: 'snap length (s)', 'crack.boom': 'bass under it', smooth: 'speed smoothing (s)', flowBooms: 'bangs per second in full flow', 'heave.f0': 'start pitch (Hz)', 'heave.f1': 'top pitch (Hz)', up: 'lift time (s)', down: 'fall-away time (s)', rate: 'click rate (Hz)', 'master.dip': 'harshness dip (dB)', 'master.dipF': 'dip centre (Hz)', 'master.dipQ': 'dip width (narrow = higher)', 'master.top': 'top cut-off (Hz)', 'master.trim': 'overall level (dB)', 'master.limit': 'limiter ceiling (dB)', 'tinkle.ref': 'shards for full level', 'tinkle.shh': 'shhh (hiss)', 'tinkle.ping': 'tinkle (pings)', 'tinkle.low': 'hiss low cut (Hz)', 'tinkle.bright': 'brightness (Hz)', 'tinkle.fade': 'fade (s)', 'hit.variant': 'drywall option in game (0 = old, 6 = mix)', 'hit.whump': 'mix: whump (3)', whumpF: 'whump depth (Hz)', 'hit.dust': 'mix: dusty patter (4)', 'hit.paper': 'mix: paper tear (5)', knock: 'mix: knock', 'hit.sub': 'mix: deep bass', 'hit.top': 'treble ceiling (Hz)', 'hit.subF': 'deep bass depth (Hz)', 'hit.subDur': 'deep bass length (s)', 'creak.glide': 'pitch drift', 'strain.glide': 'pitch sag', rough: 'roughness', 'creak.f': 'body pitch (Hz)', 'strain.f': 'metal pitch (Hz)', 'creak.q': 'resonance', 'strain.q': 'ring', 'strain.spread': 'overtone spread', 'creak.dur': 'length (s)', 'strain.dur': 'min length (s)', 'clap.roll': 'rolling echo', rollDur: 'echo length (s)', min: 'minimum size', 'clap.crack': 'crack level', 'clap.crackF': 'crack cutoff (Hz)', 'clap.crackDur': 'crack length (s)',
  gap: 'min gap between (ms)', tick: 'tick (the t)', tickF: 'tick brightness (Hz)', shh: 'hiss (the shhh)', shhLo: 'hiss low cut (Hz)', shhHi: 'hiss top (Hz)', shhDur: 'hiss length (s)', swell: 'hiss swell-in (s)', grain: 'grain', wet: 'room reverb', speedK: 'speed effect', dur: 'length (s)', 'bell.f1': 'note 1 (Hz)', 'bell.f2': 'note 2 (Hz)', 'wind.gain': 'level at speed',
  gapS: 'gap between notes (s)', jitter: 'wobble (Hz)', cutoff: 'cutoff (Hz)',
};
const ORDER = ['master', 'hit', 'tinkle', 'heave', 'beat', 'creak', 'strain', 'crack', 'clap', 'rumble', 'storm', 'debris', 'collapse', 'boom', 'sonic', 'bell', 'beam', 'wind'];

export function soundLab(audio, standalone = false) {
  let el = null, seq = null, dist = 150, hitN = 3, glassV = 120;
  const save = () => { const o = {}; for (const g in SND) { o[g] = {}; for (const k in SND[g]) o[g][k] = SND[g][k][0]; } localStorage.setItem('cc-snd', JSON.stringify(o)); return o; };
  const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:2px 4px 2px 0;padding:4px 9px;font:12px system-ui;cursor:pointer;border:0;border-radius:5px;background:#ffd84a;color:#111;'; b.onclick = (e) => { e.stopPropagation(); audio.start(); fn(b); }; return b; };
  const ctl = (label, min, max, step, val, fn) => {
    const row = document.createElement('label'); row.style.cssText = 'display:flex;align-items:center;gap:6px;margin:2px 0;';
    const span = document.createElement('span'); span.style.cssText = 'flex:0 0 150px;'; span.textContent = label;
    const inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val; inp.style.flex = '1';
    const out = document.createElement('span'); out.style.cssText = 'flex:0 0 48px;text-align:right;'; out.textContent = val;
    inp.oninput = () => { out.textContent = inp.value; fn(+inp.value); };
    row.append(span, inp, out); return row;
  };
  const run = () => { clearTimeout(seq); let n = 0; const go = () => { audio.floorBeat(dist); const h = 0.1 * Math.exp(-n / 7) * (0.85 + Math.random() * 0.3) + 0.12; if (++n < 24) seq = setTimeout(go, h * 1000); }; go(); };
  // test controls per sound
  const TESTS = {
    hit: () => [
      ...[['Mix A (balanced)', { whump: 1, dust: 0.8, paper: 0.7, knock: 0.7, sub: 0 }], ['Mix B (heavy)', { whump: 1.6, dust: 0.7, paper: 0.4, knock: 1.2, sub: 0 }], ['Mix C (dusty, torn)', { whump: 0.7, dust: 1.3, paper: 1.1, knock: 0.5, sub: 0 }], ['Mix C + deep bass (game)', { whump: 0.7, dust: 1.3, paper: 0.95, knock: 0.5, sub: 1.2 }]].map(([l, m]) => btn(l + ': punch through', () => {
        clearTimeout(seq); const keep = {}; for (const k in m) { keep[k] = SND.hit[k][0]; SND.hit[k][0] = m[k]; } const ov = SND.hit.variant[0]; SND.hit.variant[0] = 6; let i = 0;
        const go = () => { audio.lastHit = 0; audio.hit(hitN); if (++i < 12) seq = setTimeout(go, 70 + Math.random() * 80); else { for (const k in keep) SND.hit[k][0] = keep[k]; SND.hit.variant[0] = ov; } }; go(); })),
      ...[['1 Crumble', 1], ['2 Snap', 2], ['3 Whump', 3], ['4 Dusty', 4], ['5 Paper', 5]].map(([l, v]) => btn(l + ': punch through', () => {
        // like flying through an office floor: a dozen smashes 70-150 ms apart, the option set while it plays
        clearTimeout(seq); const old = SND.hit.variant[0]; SND.hit.variant[0] = v; let i = 0;
        const go = () => { audio.lastHit = 0; audio.hit(hitN); if (++i < 12) seq = setTimeout(go, 70 + Math.random() * 80); else SND.hit.variant[0] = old; }; go(); })),
      btn('Current smash: punch through', () => { clearTimeout(seq); const old = SND.hit.variant[0]; SND.hit.variant[0] = 0; let i = 0; const go = () => { audio.lastHit = 0; audio.hit(hitN); if (++i < 12) seq = setTimeout(go, 70 + Math.random() * 80); else SND.hit.variant[0] = old; }; go(); }),
btn('Play', () => audio.hit(hitN)), btn('Rapid smashing', () => { clearTimeout(seq); let n = 0; const go = () => { audio.hit(hitN); if (++n < 20) seq = setTimeout(go, 60 + Math.random() * 120); }; go(); }), ctl('test strength', 0, 8, 1, hitN, (v) => { hitN = v; })],
    beat: () => [btn('One beat', () => audio.floorBeat(dist)), btn('Pancake run', run), ctl('test distance (m)', 0, 1200, 10, dist, (v) => { dist = v; })],
    rumble: () => [btn('One bass bang', () => audio.boomHit(1)), btn('Building collapse (10 s)', () => {
      // like a real pancake: bangs that speed up (bang... bang.. bang. bang-bang) while the roar builds, then no
      // pauses at all (full flow) and the hurricane takes over, then it all rolls away
      clearTimeout(seq); audio.collapse(); let n = 0, tt = 0; const t0 = performance.now();
      const beat = () => { const h = 0.1 * Math.exp(-n / 7) * 4.5; if (h < 0.09 || n > 30) return; audio.floorBeat(dist); n++; seq = setTimeout(beat, h * 1000); }; beat();
      const iv = setInterval(() => { tt = (performance.now() - t0) / 1000; audio.rumbleOv = tt < 9 ? 45 + 20 * Math.random() : -1; audio.flowOv = tt < 9 ? Math.min(30, Math.max(0, n - 2) * 3 + (tt > 4 ? (tt - 4) * 10 : 0)) : -1; if (tt > 9) clearInterval(iv); }, 100); }), ctl('test rumble (-1 = off)', -1, 80, 1, audio.rumbleOv ?? -1, (v) => { audio.rumbleOv = v; }), ctl('test flow (-1 = off)', -1, 40, 1, audio.flowOv ?? -1, (v) => { audio.flowOv = v; })],
    collapse: () => [btn('Play', () => audio.collapse())],
    tinkle: () => [ctl('test shards with you (-1 = off)', -1, 40, 1, audio.shardOv ?? -1, (v) => { audio.shardOv = v; })],
    heave: () => [btn('Car', () => audio.heave(0.8)), btn('Tram', () => audio.heave(1.4))],
    creak: () => [btn('Creak', () => audio.creak(dist)), btn('Creaking building', () => { clearTimeout(seq); let i = 0; const go = () => { audio.lastCreak = 0; audio.creak(dist); if (++i < 4) seq = setTimeout(go, 900 + Math.random() * 1500); }; go(); }), ctl('test distance (m)', 0, 1500, 10, dist, (v) => { dist = v; })],
    strain: () => [btn('Strain', () => audio.strain(1, dist, 1.5)), btn('Long hang then break', () => { audio.lastStrain = 0; audio.strain(1.2, dist, 2.6); setTimeout(() => { audio.crack(1.2, dist); }, 2300); })],
    crack: () => [btn('Small break', () => audio.crack(0.3, dist)), btn('Big break', () => audio.crack(1, dist)), btn('Huge break', () => audio.crack(1.5, dist)), ctl('test distance (m)', 0, 1500, 10, dist, (v) => { dist = v; })],
    clap: () => [btn('Small piece', () => audio.clap(0.3, dist)), btn('Big piece', () => audio.clap(1, dist)), btn('Huge (Burj section)', () => audio.clap(1.5, dist)), ctl('test distance (m)', 0, 1500, 10, dist, (v) => { dist = v; })],
    storm: () => [btn('Hurricane test (10 s of full flow)', () => { let k = 0; const iv = setInterval(() => { audio.rumbleOv = k < 100 ? 50 : -1; audio.flowOv = k < 100 ? 30 : -1; if (++k > 100) clearInterval(iv); }, 100); })],
    debris: () => [btn('Play', () => audio.debris(dist)), btn('Debris shower', () => { clearTimeout(seq); let i = 0; const go = () => { audio.debris(dist * (0.5 + Math.random())); if (++i < 25) seq = setTimeout(go, 40 + Math.random() * 150); }; go(); })],
    boom: () => [btn('Small', () => audio.boom(0.7)), btn('Big', () => audio.boom(1.6))],
    glass: () => [
      btn('One pane', () => audio.glass(glassV)),
      btn('Smash through (with hits)', () => { clearTimeout(seq); let i = 0; const go = () => { audio.hit(3); if (Math.random() < 0.7) audio.glass(glassV); if (++i < 12) seq = setTimeout(go, 70 + Math.random() * 80); }; go(); }),
      btn('Smash through (glass only)', () => { clearTimeout(seq); let i = 0; const go = () => { if (Math.random() < 0.7) audio.glass(glassV); if (++i < 12) seq = setTimeout(go, 70 + Math.random() * 80); }; go(); }),
      btn('Glass tower run (one tish per window, 4 s)', () => { clearTimeout(seq); let i = 0; const go = () => { audio.hit(2); audio.glass(glassV); if (++i < 40) seq = setTimeout(go, 70 + Math.random() * 60); }; go(); }),
      ctl('test speed', 0, 200, 5, glassV, (v) => { glassV = v; })],
    sonic: () => [btn('Play', () => audio.sonic())],
    bell: () => [btn('Play', () => audio.bell())],
    beam: () => [btn(audio.beamOv ? 'Beam off' : 'Beam on', (b) => { audio.beamOv = !audio.beamOv; b.textContent = audio.beamOv ? 'Beam off' : 'Beam on'; })],
    wind: () => [ctl('test speed (-1 = off)', -1, 200, 1, audio.speedOv ?? -1, (v) => { audio.speedOv = v; })],
  };
  const build = () => {
    el = document.createElement('div');
    el.style.cssText = standalone
      ? 'max-width:760px;margin:0 auto;color:#eee;font:13px system-ui,sans-serif;padding:16px;'
      : 'position:fixed;top:10px;right:10px;width:360px;max-height:calc(100vh - 20px);overflow:auto;z-index:99;background:rgba(20,22,26,.94);color:#eee;font:12px system-ui,sans-serif;padding:10px 12px;border-radius:8px;';
    const head = document.createElement('div');
    head.innerHTML = standalone ? '<h2 style="margin:0 0 4px;color:#ffd84a">Captain Cavendish sound lab</h2><div style="opacity:.7;margin-bottom:8px">Every sound in the game. Sliders change it live; press Play to hear it. When it sounds right, Copy settings and paste them back.</div>' : '<b>Sound lab</b> <span style="opacity:.6">(` to close)</span>';
    el.append(head);
    const top = document.createElement('div'); const msg = document.createElement('span'); msg.style.cssText = 'margin-left:6px;opacity:.7;';
    top.append(
      btn('Copy settings', () => { const t = JSON.stringify(save()); (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => { msg.textContent = 'copied'; }, () => { prompt('Copy these settings:', t); }); }),
      btn('Paste settings', () => { const t = prompt('Paste settings JSON:'); if (!t) return; try { const o = JSON.parse(t); for (const g in o) for (const k in o[g]) if (SND[g]?.[k]) SND[g][k][0] = o[g][k]; save(); el.remove(); build(); } catch { alert('Not valid settings'); } }),
      btn('Stop all', () => { clearTimeout(seq); audio.speedOv = -1; audio.rumbleOv = -1; audio.flowOv = -1; audio.shardOv = -1; audio.beamOv = false; el.remove(); build(); }),
      btn('Reset all', () => { localStorage.removeItem('cc-snd'); for (const g in SND) for (const k in SND[g]) SND[g][k][0] = SND_DEF[g][k][0]; el.remove(); build(); }),
      msg,
    );
    el.append(top);
    for (const g of ORDER) {
      if (!SND[g]) continue;
      const box = document.createElement('div'); box.style.cssText = 'margin:10px 0;padding:8px 10px;background:rgba(255,255,255,.05);border-radius:6px;';
      const h = document.createElement('div'); h.style.cssText = 'font-weight:600;color:#ffd84a;margin-bottom:4px;'; h.textContent = TITLES[g] || g;
      const tests = document.createElement('div'); tests.style.marginBottom = '4px'; tests.append(...(TESTS[g]?.() || []));
      box.append(h, tests);
      for (const k in SND[g]) { const [v, a, b, s] = SND[g][k]; box.append(ctl(NAMES[g + '.' + k] || NAMES[k] || k, a, b, s, v, (x) => { SND[g][k][0] = x; save(); })); }
      box.append(btn('Reset this sound', () => { for (const k in SND[g]) SND[g][k][0] = SND_DEF[g][k][0]; save(); el.remove(); build(); }));
      el.append(box);
    }
    if (!standalone) for (const ev of ['mousedown', 'pointerdown', 'wheel', 'keydown']) el.addEventListener(ev, (e) => { if (e.code !== 'Backquote') e.stopPropagation(); });
    document.body.append(el);
  };
  if (standalone) {
    build();
    // no game loop here: drive the continuous sounds (wind, rumble, beam) ourselves
    const tick = () => { audio.frame(0, 0, false); requestAnimationFrame(tick); }; tick();
    return;
  }
  addEventListener('keydown', (e) => {
    if (e.code !== 'Backquote') return;
    if (!el) build(); else el.style.display = el.style.display === 'none' ? '' : 'none';
    if (el.style.display !== 'none') { try { document.exitPointerLock?.(); } catch {} }
  });
}

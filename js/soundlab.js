// soundlab.js: a live tuning panel for the synthesised sounds. Toggle with the ` key.
// Sliders change SND (audio.js) at once; settings persist in localStorage ('cc-snd'). "Copy" puts them on the
// clipboard as JSON to paste back to the developer, who makes them the defaults.
import { SND, SND_DEF } from './audio.js';

const NAMES = {
  wind: 'Flying wind', beat: 'Pancake floor beat', rumble: 'Collapse rumble',
  legacy: 'old sound (A/B)', gain0: 'gain at rest', gain: 'gain at speed', curve: 'speed curve', f0: 'cutoff at rest (Hz)', f1: 'cutoff at speed (Hz)',
  q: 'resonance', rush: 'air rush amount', rushF: 'air rush pitch (Hz)', gustRate: 'gust rate', gustDepth: 'gust depth',
  thumpF0: 'thump start (Hz)', thumpF1: 'thump end (Hz)', thumpDur: 'thump length (s)', bodyF: 'crunch cutoff (Hz)', bodyQ: 'crunch resonance',
  bodyDur: 'crunch length (s)', body: 'crunch amount', crackle: 'debris crackle', crackleF: 'crackle pitch (Hz)', crackleDur: 'crackle length (s)',
  vary: 'randomness', attack: 'attack softness (s)', delay: 'distance delay', far: 'distance dulling', max: 'max level', f: 'cutoff (Hz)',
};

export function soundLab(audio) {
  let el = null, seq = null;
  const save = () => { const o = {}; for (const g in SND) { o[g] = {}; for (const k in SND[g]) o[g][k] = SND[g][k][0]; } localStorage.setItem('cc-snd', JSON.stringify(o)); return o; };
  const build = () => {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;top:10px;right:10px;width:330px;max-height:calc(100vh - 20px);overflow:auto;z-index:99;background:rgba(20,22,26,.92);color:#eee;font:12px system-ui,sans-serif;padding:10px 12px;border-radius:8px;';
    const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:2px 4px 2px 0;padding:4px 8px;font:12px system-ui;cursor:pointer;'; b.onclick = (e) => { e.stopPropagation(); audio.start(); fn(); }; return b; };
    const head = document.createElement('div'); head.innerHTML = '<b>Sound lab</b> <span style="opacity:.6">(` to close)</span>'; el.append(head);
    const tests = document.createElement('div'); tests.style.margin = '6px 0';
    let dist = 150;
    tests.append(
      btn('Floor beat', () => audio.floorBeat(dist)),
      btn('Pancake run', () => { clearTimeout(seq); let n = 0; const go = () => { audio.floorBeat(dist); const h = 0.1 * Math.exp(-n / 7) * (0.85 + Math.random() * 0.3) + 0.12; if (++n < 24) seq = setTimeout(go, h * 1000); }; go(); }),
      btn('Stop', () => { clearTimeout(seq); audio.speedOv = -1; audio.rumbleOv = -1; }),
    );
    el.append(tests);
    const ctl = (label, min, max, step, val, fn) => {
      const row = document.createElement('label'); row.style.cssText = 'display:flex;align-items:center;gap:6px;margin:2px 0;';
      const span = document.createElement('span'); span.style.cssText = 'flex:0 0 130px;'; span.textContent = label;
      const inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val; inp.style.flex = '1';
      const out = document.createElement('span'); out.style.cssText = 'flex:0 0 44px;text-align:right;'; out.textContent = val;
      inp.oninput = () => { out.textContent = inp.value; fn(+inp.value); };
      row.append(span, inp, out); return row;
    };
    el.append(ctl('test distance (m)', 0, 1200, 10, dist, (v) => { dist = v; }));
    el.append(ctl('fake fly speed (-1 = real)', -1, 200, 1, -1, (v) => { audio.speedOv = v; }));
    el.append(ctl('fake rumble (-1 = real)', -1, 80, 1, -1, (v) => { audio.rumbleOv = v; }));
    for (const g in SND) {
      const h = document.createElement('div'); h.style.cssText = 'margin:10px 0 2px;font-weight:600;color:#ffd84a;'; h.textContent = NAMES[g] || g; el.append(h);
      for (const k in SND[g]) { const [v, a, b, s] = SND[g][k]; el.append(ctl(NAMES[k] || k, a, b, s, v, (x) => { SND[g][k][0] = x; save(); })); }
    }
    const foot = document.createElement('div'); foot.style.marginTop = '8px';
    const msg = document.createElement('span'); msg.style.cssText = 'margin-left:6px;opacity:.7;';
    foot.append(
      btn('Copy settings', () => { const t = JSON.stringify(save()); (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => { msg.textContent = 'copied'; }, () => { prompt('Copy these settings:', t); }); }),
      btn('Reset all', () => { localStorage.removeItem('cc-snd'); for (const g in SND) for (const k in SND[g]) SND[g][k][0] = SND_DEF[g][k][0]; el.remove(); build(); }),
      msg,
    );
    el.append(foot);
    for (const ev of ['mousedown', 'pointerdown', 'wheel', 'keydown']) el.addEventListener(ev, (e) => { if (e.code !== 'Backquote') e.stopPropagation(); });
    document.body.append(el);
  };
  addEventListener('keydown', (e) => {
    if (e.code !== 'Backquote') return;
    if (!el) build(); else el.style.display = el.style.display === 'none' ? '' : 'none';
    if (el.style.display !== 'none') { try { document.exitPointerLock?.(); } catch {} }
  });
}

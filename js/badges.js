// badges.js: accomplishments. The list (names as given), what is saved, and how a new one is shown: large in the
// middle of the screen for ~2.4 s (a medal on a starburst, its name and one line), then it flies down into the tray
// at the bottom right. The menu shows the whole set, the ones still to win greyed out. main.js decides when a badge
// is won (Badges.give) and keeps the counts (Badges.add).
// c: colour group. collapse: orange; landmark: violet; fight: red; city: teal; tonnage: gold
// (no bottle-opener emoji exists: drawn here, the tower itself as the opener, one face lit and one in shade, the trapezoid hole with its lip)
const BOTTLE_OPENER = '<svg viewBox="0 0 24 24" width="1.55em" height="1.55em" aria-hidden="true"><g transform="rotate(-30 12 12) translate(12 12) scale(.92) translate(-12 -12.4)"><path d="M7.6 23.4 C8.5 15 9.4 7.5 9.7 1.4 H14.3 C14.6 7.5 15.5 15 16.4 23.4 Z" fill="#eef1f5"/><path d="M12 1.4 H14.3 C14.6 7.5 15.5 15 16.4 23.4 H12 Z" fill="#aeb5c0"/><path d="M7.6 23.4 C8.5 15 9.4 7.5 9.7 1.4 H14.3 C14.6 7.5 15.5 15 16.4 23.4 Z" fill="none" stroke="#0f1115" stroke-width="1.1" stroke-linejoin="round"/><path d="M10.4 3 H13.6 L13 6.8 H11 Z" fill="#0f1115"/><path d="M11.3 6.8 L12 5.6 L12.7 6.8 Z" fill="#d7dbe2"/><path d="M10.3 12 l1 -1.2 M10.1 16 l1.2 -1.4" stroke="#fff" stroke-width=".6" stroke-linecap="round"/></g></svg>';
export const BADGES = [
  { id: 'heat', c: 'collapse', g: '🔥', name: 'Heat Seeker', text: 'Brought a building down with Heat Vision.' },
  { id: 'pancake', c: 'collapse', g: '🥞', name: 'Short Stack', text: 'A building pancaked all the way to the street.' },
  { id: 'tumble', c: 'collapse', g: '🌲', name: 'Timber!', text: 'Toppled a building whole.' },
  { id: 'burj', c: 'landmark', g: '🗼', name: 'Burj Khalifa', text: 'Brought down the Burj Khalifa.' },
  { id: 'willis', c: 'landmark', g: '🏢', name: 'Willis Tower', text: 'Brought down the Willis Tower.' },
  { id: 'jpm', c: 'landmark', g: '💼', name: 'JP Morgan', text: 'Brought down JP Morgan.' },
  { id: 'swfc', c: 'landmark', g: '🍾', name: 'Shanghai WFC', text: 'Brought down the Shanghai World Financial Center.' },
  { id: 'rocket', c: 'landmark', g: '🚀', name: 'Rocket Society', text: 'All four landmarks down: the Burj, Willis, JP Morgan and Shanghai.' },
  { id: 'bowler', c: 'fight', g: '🎳', name: 'Brunswick Bowler', text: 'Bowled over both kaiju.' },
  { id: 'pest', c: 'fight', g: '🍌', name: 'Banana Pest', text: 'Knocked out both kaiju as the banana.' },
  { id: 'boxer', c: 'fight', g: '🥊', name: 'Boxer', text: 'Knocked out both kaiju within 3 seconds.' },
  { id: 'grudge', c: 'fight', g: '😤', name: 'Grudge Match', text: 'Knocked out each kaiju twice.' },
  { id: 'golf', c: 'fight', g: '⛳', name: "Golf, the player's sport", text: 'Sent a kaiju 1,000 m with one blow.' },
  { id: 'bath', c: 'fight', g: '🛁', name: 'Take a bath', text: 'Knocked a kaiju into the water.' },
  { id: 'argue', c: 'fight', g: '✋', name: "Don't Argue", text: 'Parried 5 kaiju blows.' },
  { id: 'fodder', c: 'fight', g: '💣', name: 'Cannon fodder', text: 'Hit both kaiju with one cannonball.' },
  { id: 'myki', c: 'city', g: '🚋', name: 'Myki Not Required', text: 'Threw a tram.' },
  { id: 'ship', c: 'city', g: '📦', name: 'Shipping Ship the Shipping Shippers', text: 'Moved 2,500 shipping containers.' },
  { id: 'cars', c: 'city', g: '🚗', name: 'Car Kicker', text: 'Moved 600 cars.' },
  { id: 'crane', c: 'city', g: '🔨', name: 'Crane Hammer', text: 'Hit the cranes 40 times.' },
  { id: 'meteor', c: 'city', g: '☄️', name: 'Hold My Banana', text: 'A Meteor Dive from 300 m or higher.' },
  { id: 'vanity', c: 'city', g: '🦎', name: 'Vanity Peak', text: 'A kaiju stood on the very top of the Burj.' },
  { id: 'footy', c: 'city', g: '🏉', name: 'Footy Fan', text: 'Wrecked the stadium.' },
  { id: 'bottle', c: 'city', g: '🍺', svg: BOTTLE_OPENER, name: 'Bottle-O!', text: 'Flew Captain Banana Pants through the bottle opener at the top of the Shanghai WFC.' },
  { id: 'gears', c: 'city', g: '⚙️', name: 'FULL GEARS!', text: 'TeMuffy reached all four forms.' },
  { id: 't100k', c: 'tonnage', g: '💯', name: 'first 100k, good on yah', text: '100,000 t of wreckage.' },
  { id: 't1m', c: 'tonnage', g: '🏋️', name: '1 Metric F-Ton, well done', text: '1,000,000 t of wreckage.' },
  { id: 't2m', c: 'tonnage', g: '🎵', name: 'one million two million, three million, four', text: '2,000,000 t of wreckage.' },
];
// counts that win a badge when they reach the mark
export const COUNTS = { ship: 2500, cars: 600, crane: 40, argue: 5 };
const BY = Object.fromEntries(BADGES.map((b) => [b.id, b]));

export class Badges {
  constructor(store) {
    this.store = store;
    const s = store.get('badges', null) || {};
    this.got = s.got || {}; this.n = s.n || {}; this.flags = s.flags || {};
    this.queue = []; this.showing = false;
    this.tray = document.getElementById('btray'); this.pop = document.getElementById('bpop');
    for (const b of BADGES) if (this.got[b.id]) this.tray.appendChild(this.medal(b));
  }
  save() { this.store.set('badges', { got: this.got, n: this.n, flags: this.flags }); }
  has(id) { return !!this.got[id]; }
  medal(b, big = false) {
    const m = document.createElement('span');
    m.className = `bd ${b.c}${big ? ' big' : ''}`; if (b.svg) m.innerHTML = b.svg; else m.textContent = b.g; m.dataset.tip = `${b.name}: ${b.text}`;
    return m;
  }
  // won: returns true the first time only
  give(id) {
    const b = BY[id]; if (!b || this.got[id]) return false;
    this.got[id] = Date.now(); this.save(); this.queue.push(b); if (!this.showing) this.next();
    return true;
  }
  add(key, n = 1) { if (this.got[key]) return; this.n[key] = (this.n[key] || 0) + n; if (this.n[key] >= COUNTS[key]) this.give(key); else if (Math.random() < 0.02) this.save(); }
  flag(key) { if (this.flags[key]) return false; this.flags[key] = true; this.save(); return true; }
  next() {
    const b = this.queue.shift(); if (!b) { this.showing = false; return; }
    this.showing = true;
    const P = this.pop; P.innerHTML = '';
    const burst = document.createElement('div'); burst.className = 'burst';
    const cap = document.createElement('div'); cap.className = 'bcap'; cap.textContent = 'Badge!';
    const nm = document.createElement('div'); nm.className = 'bname'; nm.textContent = b.name;
    const tx = document.createElement('div'); tx.className = 'btext'; tx.textContent = b.text;
    P.append(burst, cap, this.medal(b, true), nm, tx);
    P.className = 'on';
    setTimeout(() => {
      P.className = 'on fly'; // (down into the tray)
      setTimeout(() => { P.className = ''; const m = this.medal(b); m.classList.add('new'); this.tray.appendChild(m); setTimeout(() => this.next(), 250); }, 650);
    }, 2600);
  }
  // the menu's page: every badge, the ones still to win greyed
  page(el) {
    const n = Object.keys(this.got).length;
    el.innerHTML = `<div class="bhead">Badges <span class="num">${n} / ${BADGES.length}</span></div><div class="bgrid">${BADGES.map((b) => `<span class="bcell${this.got[b.id] ? '' : ' off'}"><span class="bd ${b.c}">${b.svg || b.g}</span><span><b>${b.name}</b><br>${b.text}${COUNTS[b.id] && !this.got[b.id] ? ` (${Math.min(this.n[b.id] || 0, COUNTS[b.id])} / ${COUNTS[b.id]})` : ''}</span></span>`).join('')}</div>`;
  }
}

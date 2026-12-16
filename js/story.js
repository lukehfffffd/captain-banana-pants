// story.js: story mode. The lines (edit them here: main.js only plays them) and the director, a small state machine
// that watches the game (tonnes, time, events) and moves the story on: prologue -> act1 -> act2 -> act3 -> free.
// Text in quotes from the design is used as given (spelling fixed only).

// who: the name tag ('' for a title line: plain text, no speaker). hold: the world keeps going but the player waits
// (click or Enter to go on); otherwise a line reads itself out and moves on by itself (Enter skips ahead).
export const LINES = {
  intro: [
    { who: 'Captain Banana Pants', hold: true, text: "Hello! I'm Captain Banana Pants, and unfortunately, I've forgotten my Pants. I am the smash-hero of this city; and you get to find out why. So, let's see what a good pounding can produce when partially peeled…" },
    { who: '', hold: true, text: 'Explore! Every button along the bottom does something, and everything you smash counts. Have fun.' },
  ],
  hint: [
    { who: 'Captain Banana Pants', text: "There's always upgrades in the banana stand, see if you can find them in the Southbank DMZ, or tucked in Fitzroy Gardens" },
  ],
  act1: [
    { who: '', text: "Oh no, what's this? The City is under Kaiju Attack!?" },
  ],
  act1b: [
    { who: '', text: 'Stompa loves the footy.' },
    { who: '', text: "Let's see if he can find some friends at the stadium to play with… I mean, crush." },
  ],
  act2: [
    { who: '', text: 'What?!! Another kaiju has arrived! WHAT IS NEXT??' },
  ],
  act2go: [
    { who: '', text: 'Go get that ugly kaiju!' },
  ],
  act3: [
    { who: '', text: 'This place is getting trashed! Will anyone save the city??' },
  ],
  act3muffy: [
    { who: 'TeMuffy', slow: 1.8, text: "Hi! I'm TeMuffy. Two metres of trouble." },
    { who: 'TeMuffy', slow: 1.8, text: 'Find fruit and press E to eat it. Eat enough and I grow to 40 m: big enough to floor a kaiju.' },
    { who: 'TeMuffy', slow: 1.8, text: 'Keys 1 to 4 switch my forms, once I have earned them.' },
    { who: 'TeMuffy', slow: 1.8, text: 'Good luck on the growing to the occasion!' },
    { who: '', slow: 1.8, text: 'THE HUNT HAS BEGUN' },
  ],
  act3seb: [
    { who: 'Seb-bot', slow: 1.8, text: 'bot bot bot… bot bot.' },
  ],
  act1fly: [
    { who: 'Captain Banana Pants', text: 'Bored of your kaiju? Press B and fly about as me for a while.' },
  ],
  tipCinder: [
    { who: '', text: 'Klimba climbs! Hold jump to climb buildings, and once on top, jump down to ultra smash!' },
  ],
  tipCrest: [
    { who: '', text: 'Stompa stomps! And likes to hear himself roar!' },
  ],
  act2pause: [
    { who: '', text: 'Need a breather? Press H to pause the fight and smash around.' },
  ],
  act3pause: [
    { who: '', text: 'Need a breather? Press H to pause the fight and smash around.' },
  ],
  act3hint: [
    { who: '', text: 'Floor both kaiju at the same time to save the city!' },
  ],
  endWin: [
    { who: '', text: 'Both kaiju are down! Melbourne is saved… more or less.' },
    { who: '', hold: true, text: 'The End. Free play from here: everyone is unlocked, smash on.' },
  ],
  endLose: [
    { who: '', text: 'The city has fallen. Most of Melbourne is rubble.' },
    { who: '', hold: true, text: 'The End. Free play from here: everyone is unlocked, smash on.' },
  ],
};
// a line that stays up on screen through an act (under the dialogue box)
export const STICKY = { act2: 'Switch fighters with K, mash till they crash!' };

export const STORY = { hint: 6000, act1: 800000, act2: 1500000, act2Time: 300, act3Time: 600, act3KOs: 3, act3Hint: 180, act1Fly: 120, act2Pause: 100, tipAfter: 12, act3Pause: 100, cityFalls: 0.6 }; // (lifetime tonnes; Act 2 also after 5 min of kaiju play)
// codes typed in the menu: jump to a point in the story (past the prologue, the banana is maxed out)
export const CODES = { NEWSTORY: 'prologue', ACT1: 'act1', ACT2: 'act2', ACT3: 'act3', FIGHT3: 'act3', FREEPLAY: 'free' };

const MIN_MS = 4000; // every line that moves on by itself stays up at least this long (real time; Enter still skips ahead)
const ORDER = ['prologue', 'act1', 'act2', 'act3', 'free'];

export class Story {
  // api: { total(): lifetime tonnes, load(), save(s), say hooks via onLine }, see main.js
  constructor(api) {
    this.api = api;
    this.s = Object.assign({ phase: 'prologue', seen: {}, t: 0, base: 0 }, api.load() || {});
    this.q = []; this.line = null; this.shown = 0; this.lt = 0; this.cam = 0; this.onEnd = null;
    this.el = document.getElementById('dlg'); this.who = this.el.querySelector('.who'); this.txt = this.el.querySelector('.txt');
  }
  get phase() { return this.s.phase; }
  at(p) { return ORDER.indexOf(this.s.phase) >= ORDER.indexOf(p); } // (reached p, or past it)
  // what the player may switch to: the kaiju from Act 1, TeMuffy and Seb-bot from Act 3 (everything in free play)
  allows(what) { return this.at(what === 'kaiju' ? 'act1' : what === 'cinder' ? 'act2' : 'act3'); }
  get open() { return !!this.line; }
  get freeze() { return !!(this.line && this.line.freeze); } // (the hero stands still for it)
  save() { this.api.save(this.s); }
  // play a scene's lines; then() runs when the last one is done (or the scene is skipped)
  say(key, opt = {}, then = null) {
    const L = LINES[key]; if (!L) return;
    for (const l of L) this.q.push({ ...l, freeze: !!opt.freeze });
    if (then) this.q.push({ fn: then });
    if (!this.line) this.next();
  }
  next() {
    this.line = null;
    while (this.q.length && this.q[0].fn) this.q.shift().fn();
    const l = this.q.shift();
    if (!l) { this.el.classList.remove('on'); return; }
    this.line = l; this.shown = 0; this.lt = 0; this.l0 = performance.now();
    this.el.classList.toggle('title', !l.who); this.el.classList.toggle('wait', !!l.hold);
    this.who.textContent = l.who; this.txt.textContent = '';
    const bar = document.getElementById('abar'); this.el.style.bottom = ((bar ? bar.offsetHeight : 0) + 28) + 'px'; // (above the key bar, however many rows it wraps to)
    this.el.classList.add('on');
  }
  // click / Enter: finish the line being typed, else go on
  advance() { if (!this.line) return false; if (this.shown < this.line.text.length) { this.shown = this.line.text.length; this.txt.textContent = this.line.text; } else this.next(); return true; }
  skip() { if (!this.line) return false; const fns = this.q.filter((x) => x.fn); this.q = []; this.line = null; this.el.classList.remove('on'); for (const x of fns) x.fn(); return true; }
  go(phase) { this.s.phase = phase; this.s.t = 0; this.s.base = this.api.total(); this.save(); }
  // dt: game seconds. g: { banana: playing Captain Banana Pants, kaijuUp: Crestback risen and playable }
  update(dt, g) {
    // the dialogue: typed at ~45 characters a second; a line that doesn't wait moves on after a reading pause
    const l = this.line;
    if (l) {
      this.lt += dt;
      const n = Math.min(l.text.length, Math.floor(this.lt * 45));
      if (n !== this.shown && this.shown < l.text.length) { this.shown = n; this.txt.textContent = l.text.slice(0, n); }
      if (!l.hold && this.shown >= l.text.length && this.lt > (l.text.length / 45 + 1.6 + l.text.length * 0.03) * (l.slow || 1) && performance.now() - this.l0 >= MIN_MS) this.next(); // (slow: stays up longer; never under 4 s on screen)
    }
    this.cam += ((this.freeze && this.s.phase === 'prologue' ? 1 : 0) - this.cam) * Math.min(1, dt * 2.2); // (the intro: the camera swings round to his face)
    if (this.s.mode === 'free' || this.s.phase === 'free') { this.stick(''); return; }
    const S = this.s, T = this.api.total();
    if (S.phase === 'prologue') {
      if (!S.seen.intro) { S.seen.intro = true; this.save(); if (T < STORY.act1) { this.say('intro', { freeze: true }); this.api.meet?.('banana'); } }
      else if (!S.seen.hint && T >= STORY.hint && !this.line) { S.seen.hint = true; this.save(); this.say('hint'); }
      if (T >= STORY.act1 && !this.line) this.startAct1();
    } else if (S.phase === 'act1') {
      if (!S.seen.act1) { this.startAct1(); return; }
      if (g.kaijuUp && !S.seen.act1b && !this.line) { S.seen.act1b = true; this.save(); this.say('act1b'); }
      if (!g.banana) S.t += dt; // (the act's clock stops while you're the banana)
      if (S.t >= STORY.act1Fly && !S.seen.act1fly && !this.line) { S.seen.act1fly = true; this.save(); this.say('act1fly'); }
      if (!this.line && (S.t >= STORY.act2Time || T >= STORY.act2)) this.startAct2();
    } else if (S.phase === 'act2') {
      if (!S.seen.act2) { this.startAct2(); return; }
      if (!g.banana) S.t += dt;
      { const k = g.as === 'Cinder' ? 'tipCinder' : g.as === 'Crestback' ? 'tipCrest' : ''; // (each kaiju's trick, the first time you've had him a little while)
        if (k && !S.seen[k] && !this.line) { this.tipT = this.tipK === k ? (this.tipT || 0) + dt : 0; this.tipK = k; if (this.tipT >= STORY.tipAfter) { S.seen[k] = true; this.save(); this.say(k); } } }
      if (S.t >= STORY.act2Pause && !S.seen.act2pause && !this.line) { S.seen.act2pause = true; this.save(); this.say('act2pause'); }
      const ko = S.ko || {}; if (!this.line && (S.t >= STORY.act3Time || Math.max(ko.Crestback || 0, ko.Cinder || 0) >= STORY.act3KOs)) this.startAct3();
    } else if (S.phase === 'act3') {
      if (!S.seen.act3) { this.startAct3(); return; }
      if (!g.banana) S.t += dt;
      if (this.line) return;
      if (g.bothDown) this.end(true); // (both kaiju out cold at once: the city is saved)
      else if (g.cityGone >= STORY.cityFalls) this.end(false);
      else if (S.t >= STORY.act3Pause && !S.seen.act3pause) { S.seen.act3pause = true; this.save(); this.say('act3pause'); }
      else if (S.t >= STORY.act3Hint && !S.seen.act3hint) { S.seen.act3hint = true; this.save(); this.say('act3hint'); }
    }
    // (as the banana mid-act, the act waits: every 45 s a reminder of the way back into the fight)
    if (g.banana && (S.phase === 'act1' || S.phase === 'act2') && (this.bt = (this.bt || 0) + dt) > 45) { this.bt = 0; this.api.toast?.('Hit K to get back in the fight (B cycles the heroes)'); }
    else if (!g.banana) this.bt = 0;
    this.stick(STICKY[S.phase] && !this.line ? STICKY[S.phase] : '');
  }
  stick(t) { if (t === this.stuck) return; this.stuck = t; const e = document.getElementById('stick'); if (e) { e.textContent = t; e.classList.toggle('on', !!t); } }
  // a knockout in this act (Act 2 moves on after three of one kaiju)
  ko(name) { const S = this.s; if (S.phase !== 'act2') return; S.ko = S.ko || {}; S.ko[name] = (S.ko[name] || 0) + 1; this.save(); }
  kos(name) { return (this.s.ko || {})[name] || 0; }
  startAct3() {
    const S = this.s; if (S.phase !== 'act3') this.go('act3');
    S.seen.act3 = true; S.def = S.def || (Math.random() < 0.5 ? 'muffy' : 'seb'); this.save(); // (who comes to save the city: a coin toss)
    this.beatT = performance.now() + 2200; // (the world holds its breath while the title is up)
    this.say('act3', {}, () => this.api.act3?.(S.def));
  }
  end(won) {
    const S = this.s; S.won = won; this.go('free'); this.stick('');
    this.say(won ? 'endWin' : 'endLose', {}, () => this.api.end?.(won));
  }
  startAct2() {
    const S = this.s; if (S.phase !== 'act2') this.go('act2');
    S.seen.act2 = true; S.t = 0; S.ko = {}; S.base = this.api.total(); this.save();
    this.say('act2', {}, () => this.api.act2());
  }
  startAct1() {
    const S = this.s; if (S.phase !== 'act1') this.go('act1');
    S.seen.act1 = true; S.t = 0; S.base = this.api.total(); this.save();
    this.say('act1', {}, () => this.api.act1());
  }
}

// Combat simulation. Fixed 1/120 s step, seeded random source, no THREE, no DOM, no clock.
// Headings are radians: 0 faces +z, and (sin h, cos h) is the direction in (x, z).
(function (root, factory) {
  const node = typeof require === 'function';
  const api = factory(node ? require('./bindings.js') : root.WT.bindings, node ? require('./enemies.js') : root.WT.enemies);
  root.WT = root.WT || {};
  root.WT.combat = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (B, E) {
  'use strict';

  const DT = 1 / 120;
  const ARENA = 11;
  const PLAYER_RADIUS = 0.4;

  const MOVES = {
    fast: { dur: 0.45, hitAt: 0.18, damage: 10, arc: 110, maxSpeed: 12 },
    strong: { dur: 0.95, hitAt: 0.5, damage: 24, arc: 150, maxSpeed: 6 },
    dodge: { dur: 0.45, dist: 2.2, safe: [0.04, 0.34] },
    roll: { dur: 0.8, dist: 5, safe: [0.04, 0.52] },
  };
  const BUFFER = 0.2;
  const COMMIT = 0.15;
  const LATE = 0.3;
  const COUNTER = { stagger: 1.2, damage: 14 };
  const STUN = 0.8, HIT_STUN = 0.35;
  const REFILL = 3.5;
  const SPRINT_COST = 14;
  const YRDEN = { radius: 4, time: 10, slow: 0.4, zap: 1.2 };
  const WRONG_SWORD = 0.25, GHOST = 0.2;
  const STEP_REACH = 4;
  const WHEEL_SLOW = 0.12;
  // A sidestep past a heavy blow leaves its side open this long; a fast or strong hit there does more and staggers it.
  const FLANK = { time: 1, damage: 1.5, stagger: 0.9 };
  // Bombs: Samum blinds and stuns, Northern Wind freezes. hold is how long they stay out, halved for big monsters.
  const BOMB = {
    samum: { radius: 3, damage: 8, hold: 2 },
    northern: { radius: 3, damage: 10, hold: 2 },
  };
  const BOMBS_EACH = 2; // of each kind, per fight
  const ATTACK_REACH = 2;

  const rad = (d) => (d * Math.PI) / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  const easeOut = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 1.7);

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // When an answer has to start, in seconds relative to impact, to beat this kind of attack.
  function goodWindow(kind, answer, counterWindow) {
    if (answer === 'guard') return [-counterWindow, 0];
    if (answer === 'dodge') return [-MOVES.dodge.safe[1], -MOVES.dodge.safe[0]];
    return [kind === 'wide' ? -0.4 : -MOVES.roll.safe[1], -MOVES.roll.safe[0]];
  }

  const BEST = { parry: 'guard', heavy: 'dodge', wide: 'roll' };

  function headline(j) {
    switch (j.verdict) {
      case 'counter': return 'Counter';
      case 'parried': return 'Blocked';
      case 'dodged': return j.step === 'side' ? 'Sidestepped' : 'Dodged';
      case 'rolled': return 'Rolled';
      case 'spaced': return 'Out of reach';
      case 'early': return 'Early by ' + j.byMs + ' ms';
      case 'late': return 'Late by ' + j.byMs + ' ms';
      case 'wrong': return 'Wrong answer';
      case 'absorbed': return 'Quen took the hit';
      case 'punished': return 'Punished';
      case 'sidestepped': return 'Sidestepped, no strike';
      case 'backstepped': return 'Dodged back';
      case 'rolledaway': return 'Rolled away';
      default: return 'Hit';
    }
  }

  // How to name a press the player made, and how to ask for the next one. Advice never asks again for a move just made.
  const DID = { guard: ['Tapped {guard}', 'Tap it'], dodge: ['Dodged', 'Dodge'], roll: ['Rolled', 'Roll'] };

  // `timing`: for a press that was made, { before } in ms ahead of the hit, { by } in ms outside the window, { later } true if it came early.
  function advice(verdict, kind, answer, busy, binds, walled, timing) {
    let text = '';
    const did = timing && DID[answer];
    if (walled && verdict === 'hit') text = answer === 'dodge' ? 'The wall stopped your dodge. Dodge sideways.' : 'The wall stopped your roll. Roll sideways.';
    else if (did && (verdict === 'early' || verdict === 'late')) text = `${did[0]} ${timing.by} ms ${verdict}. ${did[1]} a little ${verdict === 'early' ? 'later' : 'sooner'}.`;
    else if (did && verdict === 'hit' && !busy) text = `${did[0]} ${timing.before} ms before the hit. ${did[1]} a little ${timing.later ? 'later' : 'sooner'}.`;
    else if (verdict === 'counter') text = 'Strike now.';
    else if (verdict === 'parried') text = 'Press {guard} later, just before the hit, to counter.';
    else if (verdict === 'dodged' && kind === 'parry') text = 'Safe. Tapping {guard} instead would open it up.';
    else if (verdict === 'dodged' && kind === 'heavy' && timing && timing.step === 'side') text = 'Sidestepped. Hit its side now.';
    else if (verdict === 'dodged' && kind === 'heavy' && timing && timing.step === 'back') text = 'Dodged back. A sidestep keeps you close enough to hit.';
    else if (verdict === 'dodged') text = 'Strike now.';
    else if (verdict === 'rolled') text = kind === 'wide' ? 'Strike now.' : 'Safe. A dodge with {dodge} keeps you close enough to strike.';
    else if (verdict === 'spaced') text = 'It swung at nothing.';
    else if (verdict === 'absorbed') text = 'Cast it again when your stamina is back.';
    else if (verdict === 'wrong') {
      if (kind === 'heavy') text = 'That swing can\'t be parried. Dodge with {dodge}.';
      else text = answer === 'dodge' ? 'A dodge is too short for a charge. Roll with {roll}.' : 'A charge can\'t be parried. Roll with {roll}.';
    } else if (busy) text = 'You were still swinging. Wait for the gap, then strike.';
    else if (kind === 'parry') text = 'Tap {guard} just before it lands.';
    else text = kind === 'heavy' ? 'Dodge with {dodge}.' : 'Roll with {roll}.';
    return B.fill(text, binds);
  }

  // tune is read live: { counterWindow, bindings }
  function createCombat({ foes = [], rng, tune, attackers = 1, pause = [1, 2], training = false, kinds = null, endless = false, lead = 2.2, sword = 'none' }) {
    const p = {
      x: 0, z: -2.5, h: 0, vx: 0, vz: 0, speed: 0, r: PLAYER_RADIUS,
      health: 100, stamina: 100, act: 'idle', at: 0, dur: 0,
      dirX: 0, dirZ: 0, moved: 0, walled: false, faceId: null, target: null, hitDone: false, side: 1,
      guard: false, wantGuard: false, sprint: false, sword, lastSword: sword === 'none' ? 'steel' : sword,
      lock: null, cast: null, aimItem: null,
      quenUntil: -1, heal: 0, potions: 3, brews: 1, bombs: { samum: BOMBS_EACH, northern: BOMBS_EACH },
      tries: { guard: { at: -99 }, dodge: { at: -99 }, roll: { at: -99 } },
      flair: null, flairAt: -99,
    };
    const c = {
      t: 0, player: p, enemies: [], zones: [], shots: [], pending: [], events: [],
      over: null, wave: 0, wheel: false, windScale: 1, attackers, kinds, training, choose: null,
      tally: { judged: 0, counter: 0, parried: 0, dodged: 0, rolled: 0, spaced: 0, early: 0, late: 0, wrong: 0, hit: 0, absorbed: 0, damage: 0, busy: 0, walled: 0 },
      step, advance, handle, setMove, drain, releaseHeld, replaceFoe, timeScale, timeToImpact, spawn,
      alive: () => c.enemies.filter((e) => e.state !== 'dead'),
      locked: () => find(p.lock),
    };
    const move = { x: 0, y: 0, mag: 0, yaw: 0 };
    let acc = 0;
    let ids = 0;
    let buffer = null;
    let nextAttackAt = lead;
    let breakUntil = -1;
    let overAt = null;
    const noteAt = {};

    const emit = (type, data) => c.events.push(Object.assign({ type, t: c.t }, data));
    const find = (id) => (id === null ? null : c.enemies.find((e) => e.id === id && e.state !== 'dead') || null);
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const bearing = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
    const between = (a, b) => a + (b - a) * rng();

    function note(text) {
      if (noteAt[text] !== undefined && c.t - noteAt[text] < 2.5) return;
      noteAt[text] = c.t;
      emit('note', { text: B.fill(text, tune.bindings) });
    }

    function drain() {
      const out = c.events;
      c.events = [];
      return out;
    }

    // ---- Enemies: creation -----------------------------------------------------------------------

    function spawn(type, x, z) {
      const def = E.ENEMIES[type];
      const e = {
        id: ++ids, type, def, x, z, r: def.radius, y: 0,
        h: bearing({ x, z }, p), health: def.health, state: 'idle', at: 0, dur: 0,
        swing: null, plan: null, nextAt: Math.max(lead, c.t) + between(pause[0] * 0.5, pause[1] * 0.6),
        side: rng() < 0.5 ? -1 : 1, turnAt: c.t + between(1.5, 3.5), poise: 0, poiseAt: -9, toughUntil: -1,
        burnUntil: -1, charmUntil: -1, openUntil: -1, frozenUntil: -1, flankUntil: -1, slow: 1, solid: !def.ghost, speed: 0, hurtAt: -9, born: c.t, lag: 0,
      };
      c.enemies.push(e);
      return e;
    }

    function spawnGroup(types) {
      const n = types.length;
      const ahead = p.h;
      types.forEach((type, i) => {
        const a = ahead + (n === 1 ? 0 : rad(-38 + (76 * i) / (n - 1)));
        const d = E.ENEMIES[type].big ? 6.5 : 5.2;
        const pos = inside(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, 1);
        spawn(type, pos.x, pos.z);
      });
    }

    function waveFoes(n) {
      const opening = [['bandit'], ['drowner', 'drowner'], ['bandit', 'axeman'], ['shieldbearer', 'drowner'], ['wraith', 'bandit'], ['fiend']];
      if (n <= opening.length) return opening[n - 1];
      const size = Math.min(4, 2 + Math.floor((n - opening.length) / 3));
      const pool = ['bandit', 'axeman', 'shieldbearer', 'drowner', 'wraith'];
      const out = [];
      if (n % 6 === 0) out.push('fiend');
      while (out.length < size) out.push(pool[Math.floor(rng() * pool.length)]);
      return out;
    }

    function startWave() {
      c.wave++;
      c.attackers = c.wave < 4 ? 1 : 2;
      spawnGroup(waveFoes(c.wave));
      nextAttackAt = Math.max(nextAttackAt, c.t + 1.2);
      emit('wave', { wave: c.wave });
    }

    function inside(x, z, margin) {
      const m = Math.hypot(x, z);
      const max = ARENA - margin;
      return m > max ? { x: (x / m) * max, z: (z / m) * max } : { x, z };
    }

    // Reactions swaps opponents. The old one just leaves; it was not beaten.
    function replaceFoe(type) {
      const a = p.h + between(-0.4, 0.4);
      for (const e of c.enemies) {
        dropSwing(e);
        emit('leave', { enemy: e.id });
      }
      c.enemies.length = 0;
      const pos = inside(p.x + Math.sin(a) * 5, p.z + Math.cos(a) * 5, 1);
      const e = spawn(type, pos.x, pos.z);
      e.nextAt = Math.max(e.nextAt, c.t + 1.3);
      p.lock = e.id;
      p.sword = p.lastSword = e.def.sword;
      return e;
    }

    // ---- Player: helpers -------------------------------------------------------------------------

    function setMove(stick, yaw) {
      move.x = stick.x;
      move.y = stick.y;
      move.mag = stick.mag;
      move.yaw = yaw;
    }

    // Left stick as a world direction, relative to the camera. Null near the middle.
    function wish(stick) {
      if (stick.mag < 0.2) return null;
      const s = Math.sin(move.yaw), k = Math.cos(move.yaw);
      const x = -k * stick.x - s * stick.y;
      const z = s * stick.x - k * stick.y;
      const m = Math.hypot(x, z) || 1;
      return { x: x / m, z: z / m };
    }

    // How far the player can go in a direction before the wall of the yard stops them.
    function room(dir) {
      const max = ARENA - p.r;
      const b = p.x * dir.x + p.z * dir.z;
      return -b + Math.sqrt(Math.max(0, b * b - (p.x * p.x + p.z * p.z - max * max)));
    }

    // The nearest enemy winding up or swinging at the player, within max metres.
    function threat(max) {
      let best = null, bestD = max;
      for (const e of c.enemies) {
        if (e.state === 'dead' || !e.swing || e.swing.foe) continue;
        const d = dist(p, e);
        if (d < bestD) { best = e; bestD = d; }
      }
      return best;
    }

    function nearest(from, skip, max) {
      let best = null, bestD = max === undefined ? Infinity : max;
      for (const e of c.enemies) {
        if (e.state === 'dead' || e === skip) continue;
        const d = dist(from, e);
        if (d < bestD) { best = e; bestD = d; }
      }
      return best;
    }

    // Who an attack goes for: the locked enemy, else the one closest to where the stick points.
    function aimFor(stick, range) {
      const locked = find(p.lock);
      if (locked) return locked;
      const dir = wish(stick);
      if (!dir) return nearest(p, null, range);
      const want = Math.atan2(dir.x, dir.z);
      let best = null, score = Infinity;
      for (const e of c.enemies) {
        if (e.state === 'dead') continue;
        const d = dist(p, e);
        if (d > range) continue;
        const off = Math.abs(wrap(bearing(p, e) - want));
        const s = off * 2 + d * 0.25;
        if (off < rad(100) && s < score) { best = e; score = s; }
      }
      return best;
    }

    function setAct(act, dur) {
      p.act = act;
      p.at = 0;
      p.dur = dur;
      p.hitDone = false;
      p.target = null;
      if (act !== 'stream' && act !== 'bubble' && act !== 'cast') p.cast = null;
    }

    function flair(name) {
      p.flair = name;
      p.flairAt = c.t;
    }

    function canStart(name) {
      switch (p.act) {
        case 'idle': return true;
        case 'fast': case 'strong': return name === 'dodge' || name === 'roll'; // cancels the swing at any point
        case 'aim': return name === 'dodge' || name === 'roll';
        default: return false;
      }
    }

    function request(name, data) {
      if (canStart(name)) start(name, data);
      else buffer = { name, data, until: c.t + acc + BUFFER };
    }

    function start(name, data) {
      buffer = null;
      if (name === 'fast' || name === 'strong') {
        if (p.sword === 'none') draw(p.lastSword);
        const target = aimFor(data.dir, STEP_REACH + 1.2);
        setAct(name, MOVES[name].dur);
        p.side = -p.side;
        p.guard = false;
        if (target) {
          p.target = target;
          p.h = bearing(p, target);
        } else {
          const dir = wish(data.dir);
          if (dir) p.h = Math.atan2(dir.x, dir.z);
        }
        emit('attack', { move: name });
      } else if (name === 'dodge' || name === 'roll') {
        // The enemy this move is about, chosen once as it starts: the locked one, else the nearest one swinging, else the nearest.
        const foe = find(p.lock) || threat(8) || nearest(p, null, 8);
        p.faceId = name === 'dodge' && foe && (foe.id === p.lock || dist(p, foe) <= 6) ? foe.id : null;
        let dir = wish(data.dir);
        if (!dir) {
          // Straight back from the enemy, unless the wall is too close behind: then to the side with more room.
          const h = foe ? bearing(p, foe) : p.h;
          const back = { x: -Math.sin(h), z: -Math.cos(h) };
          const left = { x: Math.cos(h), z: -Math.sin(h) }, right = { x: -Math.cos(h), z: Math.sin(h) };
          dir = room(back) >= MOVES[name].dist ? back : room(left) >= room(right) ? left : right;
        }
        setAct(name, MOVES[name].dur);
        p.walled = false;
        p.guard = false;
        p.sprint = false;
        p.dirX = dir.x;
        p.dirZ = dir.z;
        p.fromX = p.x;
        p.fromZ = p.z;
        p.moved = 0;
        if (name === 'roll') p.h = Math.atan2(dir.x, dir.z);
        emit(name, { x: p.x, z: p.z });
      } else if (name === 'cast') {
        if (p.stamina < 99.9) {
          note('Not enough stamina for a sign yet.');
          emit('refused', {});
          return;
        }
        setAct('cast', 0.42);
        p.cast = { sign: data.sign, alt: data.alt, released: false };
        const foe = aimFor(data.dir, 12);
        if (foe) p.h = bearing(p, foe);
        p.stamina = 0;
        p.guard = false;
        p.sprint = false;
      } else if (name === 'item') {
        if (BOMB[data.item] && p.bombs[data.item] <= 0) {
          note('No ' + B.ITEM_BY_ID[data.item].name + ' left. Pick another item on the wheel.');
          emit('refused', {});
          return;
        }
        setAct(data.aim ? 'aim' : 'shoot', data.aim ? Infinity : 0.5);
        p.aimItem = data.item;
        p.guard = false;
        p.sprint = false;
        if (!data.aim) {
          const foe = aimFor(data.dir, 14);
          if (foe) {
            p.target = foe;
            p.h = bearing(p, foe);
          }
        }
      }
    }

    function draw(kind) {
      p.sword = kind;
      p.lastSword = kind;
      flair('draw');
      emit('draw', { sword: kind });
    }

    // ---- Player: input ---------------------------------------------------------------------------

    function handle(ev) {
      if (c.over || p.act === 'dead') return;
      const now = c.t + acc;
      switch (ev.type) {
        case 'fast': case 'strong': request(ev.type, { dir: ev.dir }); break;
        case 'dodge': case 'roll':
          tried(ev.type, now);
          request(ev.type, { dir: ev.dir });
          break;
        case 'guardDown':
          p.wantGuard = true;
          if (p.act === 'stun') break;
          tried('guard', now);
          p.guard = true;
          p.sprint = false;
          if (p.act === 'fast' || p.act === 'strong' || p.act === 'aim') setAct('idle', 0);
          emit('guard', {});
          break;
        case 'guardUp': p.guard = p.wantGuard = false; break;
        case 'sprintStart': p.sprint = true; p.guard = false; break;
        case 'sprintEnd': p.sprint = false; break;
        case 'signCast': request('cast', { sign: ev.sign, alt: ev.alt, dir: ev.dir }); break;
        case 'signEnd':
          if (p.cast) p.cast.released = true;
          if (buffer && buffer.name === 'cast') buffer.data.alt = false;
          break;
        case 'quickItem': request('item', { item: ev.item, aim: ev.aim, dir: ev.dir }); break;
        case 'quickAimEnd':
          if (p.act === 'aim') {
            const item = p.aimItem;
            setAct('shoot', 0.35);
            p.aimItem = item;
            p.target = aimedAt();
          } else if (buffer && buffer.name === 'item') buffer.data.aim = false;
          break;
        case 'wheelOpen': c.wheel = true; break;
        case 'wheelClose': c.wheel = false; break;
        case 'steel': case 'silver':
          if (p.sword === ev.type) {
            p.sword = 'none';
            flair('draw');
            emit('sheathe', {});
          } else draw(ev.type);
          break;
        case 'item1':
          if (p.potions <= 0) note('No healing potions left.');
          else if (p.health >= 100) note('You are at full health.');
          else {
            p.potions--;
            p.heal += 40;
            flair('drink');
            emit('drink', {});
          }
          break;
        case 'item2':
          if (p.brews <= 0) note('No stamina potion left.');
          else if (p.stamina >= 100) note('Your stamina is full.');
          else {
            p.brews--;
            p.stamina = 100;
            flair('drink');
            emit('drink', {});
          }
          break;
        case 'lock':
          if (p.lock !== null && find(p.lock)) p.lock = null;
          else {
            const foe = facing();
            if (foe) p.lock = foe.id;
            else note('Nobody to lock on to.');
          }
          emit('lock', { on: p.lock !== null });
          break;
        case 'disengage':
          if (p.lock !== null) {
            p.lock = null;
            emit('lock', { on: false });
          }
          break;
        case 'swapTarget': swap(ev.side); break;
        case 'horse': note('No horse in the yard. In the game this calls it.'); break;
        default:
      }
    }

    // Remember when each defence was pressed, and settle any hit still waiting for a late answer.
    function tried(type, now) {
      p.tries[type].at = now;
      if (type !== 'guard') p.walled = false;
      if (!c.pending.length) return;
      for (const e of c.enemies) {
        const sw = e.swing;
        if (!sw || sw.state !== 'wind' || sw.foe) continue;
        const win = goodWindow(sw.kind, type, tune.counterWindow);
        if (-timeToImpact(sw) >= win[0]) return; // this press is for the next swing, not the last one
      }
      for (const sw of c.pending) {
        const fits = sw.kind === 'parry' || (sw.kind === 'heavy' && type !== 'guard') || type === 'roll';
        judge(sw, fits ? 'late' : 'wrong', type, now);
      }
      c.pending.length = 0;
    }

    // Buttons let go while the game was paused.
    function releaseHeld() {
      p.guard = p.wantGuard = false;
      p.sprint = false;
      c.wheel = false;
      if (p.cast) p.cast.released = true;
      if (p.act === 'aim') setAct('idle', 0);
      buffer = null;
    }

    function facing() {
      let best = null, score = Infinity;
      for (const e of c.enemies) {
        if (e.state === 'dead') continue;
        const d = dist(p, e);
        const s = Math.abs(wrap(bearing(p, e) - move.yaw)) * 4 + d;
        if (d < 16 && s < score) { best = e; score = s; }
      }
      return best;
    }

    function aimedAt() {
      let best = null, off = rad(16);
      for (const e of c.enemies) {
        if (e.state === 'dead') continue;
        const a = Math.abs(wrap(bearing(p, e) - p.h));
        if (a < off) { best = e; off = a; }
      }
      return best;
    }

    function swap(side) {
      const cur = find(p.lock);
      if (!cur) return;
      const from = bearing(p, cur);
      let best = null, bestA = Infinity;
      for (const e of c.enemies) {
        if (e.state === 'dead' || e === cur) continue;
        let a = wrap(bearing(p, e) - from);
        if (side === 'right') a = -a; // headings grow to the player's left
        if (a <= 0) a += Math.PI * 2;
        if (a < bestA) { best = e; bestA = a; }
      }
      if (best) {
        p.lock = best.id;
        emit('lock', { on: true });
      }
    }

    // ---- Damage and judgement --------------------------------------------------------------------

    function judge(sw, verdict, answer, at) {
      if (sw.judged) return;
      sw.judged = true;
      const best = answer || BEST[sw.kind];
      const win = goodWindow(sw.kind, best, tune.counterWindow);
      const offset = answer ? at - sw.impactAt : null;
      const step = verdict === 'dodged' ? stepOf(sw.enemy) : null;
      let by = 0;
      if (verdict === 'early') by = win[0] - offset;
      if (verdict === 'late') by = offset - win[1];
      c.tally.judged++;
      c.tally[verdict]++;
      if (step === 'side' && sw.kind === 'heavy' && sw.enemy.state !== 'dead') {
        sw.enemy.flankUntil = c.t + FLANK.time;
        emit('flank', { enemy: sw.enemy.id });
      }
      if (verdict === 'hit' && sw.busy) c.tally.busy++;
      if (verdict === 'hit' && sw.walled) c.tally.walled++;
      emit('judged', {
        id: sw.id, kind: sw.kind, enemy: sw.enemy.type, enemyId: sw.enemy.id, attack: sw.atk.id, verdict, answer: answer || null, step,
        offsetMs: offset === null ? null : offset * 1000,
        byMs: Math.max(1, Math.round(by * 1000)),
        windowMs: [win[0] * 1000, win[1] * 1000],
        advice: advice(verdict, sw.kind, best, sw.busy, tune.bindings, sw.walled,
          answer ? { before: Math.round(-offset * 1000), by: Math.max(1, Math.round(by * 1000)), later: offset < (win[0] + win[1]) / 2, step } : null),
      });
    }

    // Which way the last dodge went, seen from the enemy: 'side', 'back' (away from it) or 'forward' (towards it).
    function stepOf(e) {
      const ax = (p.fromX === undefined ? p.x : p.fromX) - e.x, az = (p.fromZ === undefined ? p.z : p.fromZ) - e.z;
      const m = Math.hypot(ax, az) || 1;
      const along = (p.dirX * ax + p.dirZ * az) / m;
      return along >= Math.SQRT1_2 ? 'back' : along <= -Math.SQRT1_2 ? 'forward' : 'side';
    }

    function latestTry(since) {
      let best = null;
      for (const type of ['guard', 'dodge', 'roll']) {
        const at = p.tries[type].at;
        if (at >= since && at <= c.t && (!best || at > best.at)) best = { type, at };
      }
      return best;
    }

    function untouchable() {
      const m = MOVES[p.act];
      return !!(m && m.safe && p.at >= m.safe[0] && p.at <= m.safe[1]);
    }

    function inReach(e, sw) {
      if (dist(e, p) > sw.atk.reach) return false;
      return Math.abs(wrap(bearing(e, p) - e.h)) <= rad(sw.atk.arc / 2);
    }

    // The blow did not touch the player. Say why.
    function missed(sw) {
      const t = latestTry(sw.start);
      if (p.act === 'dodge' || p.act === 'roll') judge(sw, p.act === 'dodge' ? 'dodged' : 'rolled', p.act, p.tries[p.act].at);
      else if (t && t.type !== 'guard') judge(sw, t.type === 'dodge' ? 'dodged' : 'rolled', t.type, t.at);
      else judge(sw, 'spaced', null);
    }

    // The blow reached a player who was not untouchable.
    function land(sw) {
      const e = sw.enemy;
      const cw = tune.counterWindow;
      const guard = p.tries.guard.at;
      if (p.act === 'bubble' || p.quenUntil > c.t) {
        if (p.act !== 'bubble') p.quenUntil = -1;
        emit('absorb', { broken: p.act !== 'bubble' });
        judge(sw, 'absorbed', null);
        return;
      }
      const t = latestTry(sw.start);
      const tapped = guard <= c.t && c.t - guard <= cw + 1e-9;
      if (sw.kind === 'parry') {
        if (tapped) {
          judge(sw, 'counter', 'guard', guard);
          flair('counter');
          p.h = bearing(p, e);
          if (p.act === 'fast' || p.act === 'strong') setAct('idle', 0);
          hurt(e, COUNTER.damage, 'counter');
          if (e.state !== 'dead') stagger(e, COUNTER.stagger);
          e.openUntil = c.t + 1.8;
          push(e, p, 0.5);
          return;
        }
        if (p.guard) {
          judge(sw, 'parried', 'guard', guard);
          flair('parry');
          p.h = bearing(p, e);
          const back = bearing(e, p);
          p.vx = Math.sin(back) * 4;
          p.vz = Math.cos(back) * 4;
          return;
        }
      }
      const broken = sw.kind !== 'parry' && (p.guard || (tapped && t && t.type === 'guard'));
      sw.busy = (p.act === 'fast' || p.act === 'strong' || p.act === 'cast' || p.act === 'shoot') && !broken;
      sw.walled = !sw.busy && p.walled && !!t && t.type !== 'guard'; // the dodge or roll ran into the wall
      takeHit(sw.atk.damage, e, broken);
      if (broken) return judge(sw, 'wrong', 'guard', guard);
      if (!t) {
        sw.until = c.t + LATE;
        c.pending.push(sw);
        return;
      }
      if (t.type === 'dodge' && sw.kind === 'wide') return judge(sw, 'wrong', 'dodge', t.at);
      if (t.type === 'guard') return judge(sw, sw.kind === 'parry' ? 'early' : 'wrong', 'guard', t.at);
      const win = goodWindow(sw.kind, t.type, cw);
      const offset = t.at - sw.impactAt;
      // Pressed in time but the move never got going, usually because a swing was still under way.
      if (offset >= win[0] && offset <= win[1]) return judge(sw, 'hit', t.type, t.at);
      judge(sw, offset < win[0] ? 'early' : 'late', t.type, t.at);
    }

    function takeHit(damage, from, broken) {
      c.tally.damage += damage;
      p.health -= damage;
      p.heal = 0;
      p.guard = false;
      p.sprint = false;
      buffer = null;
      const back = bearing(from, p);
      p.vx = Math.sin(back) * (from.def.big ? 8 : 4);
      p.vz = Math.cos(back) * (from.def.big ? 8 : 4);
      if (c.training) p.health = Math.max(25, p.health);
      emit('playerHit', { damage, broken, big: !!from.def.big });
      if (p.health <= 0) {
        p.health = 0;
        setAct('dead', Infinity);
        for (const sw of c.pending) judge(sw, 'hit', null);
        c.pending.length = 0;
        finish('lost', 1.6);
        return;
      }
      setAct(broken ? 'stun' : 'hit', broken ? STUN : HIT_STUN);
    }

    function push(e, from, amount) {
      const a = bearing(from, e);
      const k = e.def.big ? 0.2 : 1;
      e.x += Math.sin(a) * amount * k;
      e.z += Math.cos(a) * amount * k;
    }

    function dropSwing(e) {
      if (e.swing && !e.swing.judged && !e.swing.foe && !c.pending.includes(e.swing)) emit('cancelled', { id: e.swing.id, enemy: e.id });
      if (e.swing) e.swing.state = 'done';
      e.swing = null;
      e.y = 0;
    }

    function setState(e, state, dur) {
      e.state = state;
      e.at = 0;
      e.dur = dur;
    }

    function stagger(e, dur, state) {
      dropSwing(e);
      e.plan = null;
      if (e.state === 'dead') return;
      setState(e, state || 'stagger', dur);
      e.nextAt = Math.max(e.nextAt, c.t + dur + 0.4);
    }

    function hurt(e, damage, source) {
      if (e.state === 'dead') return;
      e.health -= damage;
      e.hurtAt = c.t;
      if (c.training) e.health = Math.max(1, e.health);
      emit('enemyHit', { enemy: e.id, damage, source });
      if (e.health > 0) return;
      e.health = 0;
      dropSwing(e);
      setState(e, 'dead', 2.2);
      emit('kill', { enemy: e.id, kind: e.type });
      if (p.lock === e.id) {
        const next = nearest(p, e, 9);
        p.lock = next ? next.id : null;
      }
    }

    function shieldUp(e) {
      return !!e.def.shield && e.openUntil <= c.t && e.state !== 'stun' && e.state !== 'dead';
    }

    function strike(e, damage, source) {
      if (shieldUp(e) && Math.abs(wrap(bearing(e, p) - e.h)) < rad(65)) {
        emit('blocked', { enemy: e.id });
        note('The shield is up. Open it with Aard, or counter with {guard}.');
        return;
      }
      let k = 1;
      const flanked = e.flankUntil > c.t && (source === 'fast' || source === 'strong');
      if (flanked) {
        k *= FLANK.damage;
        e.flankUntil = -1;
      }
      if (p.sword !== e.def.sword) {
        k *= WRONG_SWORD;
        note(e.def.sword === 'silver' ? 'Silver for monsters. {silver}.' : 'Steel for people. {steel}.');
      }
      if (!e.solid) {
        k *= GHOST;
        note('The blade goes through it. Cast Yrden and fight in the circle.');
      }
      hurt(e, damage * k, source);
      if (flanked) emit('punish', { enemy: e.id });
      if (e.state === 'dead') return;
      if (flanked) {
        stagger(e, FLANK.stagger * (e.def.big ? 0.6 : 1));
        return;
      }
      if (c.t - e.poiseAt > 1.6) e.poise = 0;
      e.poise++;
      e.poiseAt = c.t;
      // Three quick hits and it hits back, so mashing X is not a plan.
      if (e.poise >= 3) {
        e.poise = 0;
        e.toughUntil = c.t + 1.5;
        e.nextAt = Math.min(e.nextAt, c.t + 0.15);
        e.lag = 0;
        nextAttackAt = Math.min(nextAttackAt, c.t + 0.15);
      } else if ((e.state === 'idle' || e.state === 'recover') && e.toughUntil <= c.t && !e.def.big) {
        setState(e, 'flinch', source === 'strong' ? 0.45 : 0.28);
        e.nextAt = Math.max(e.nextAt, c.t + 0.45);
      }
      if (e.def.ghost && !e.solid && rng() < 0.5) blink(e);
    }

    // ---- Signs, items, shots ---------------------------------------------------------------------

    function inCone(e, range, half) {
      return dist(p, e) - e.r <= range && Math.abs(wrap(bearing(p, e) - p.h)) <= rad(half);
    }

    function castNow() {
      const { sign, alt } = p.cast;
      emit('sign', { sign, alt, x: p.x, z: p.z, h: p.h });
      if (sign === 'aard') {
        for (const e of c.enemies) {
          if (e.state === 'dead' || !(alt ? dist(p, e) - e.r <= 4.5 : inCone(e, 6, 35))) continue;
          push(e, p, alt ? 2 : 3);
          stagger(e, e.def.big ? 0.7 : alt ? 1.2 : 1.6);
          e.openUntil = c.t + 4;
          hurt(e, 2, 'aard');
        }
      } else if (sign === 'igni') {
        if (alt) {
          setAct('stream', 2.5);
          p.cast = { sign, alt, released: p.cast.released };
        } else {
          for (const e of c.enemies) if (e.state !== 'dead' && inCone(e, 5, 40)) burn(e, 18);
        }
      } else if (sign === 'yrden') {
        for (const z of c.zones) z.until = Math.min(z.until, c.t);
        c.zones.push({ x: p.x, z: p.z, alt, until: c.t + YRDEN.time, zapAt: c.t + 0.4, born: c.t });
      } else if (sign === 'quen') {
        if (alt) {
          setAct('bubble', 4);
          p.cast = { sign, alt, released: p.cast.released };
        } else p.quenUntil = c.t + 20;
      } else if (sign === 'axii') {
        const e = find(p.lock) || aimFor(move, 9) || nearest(p, null, 9);
        if (!e) return;
        const others = c.enemies.some((o) => o !== e && o.state !== 'dead');
        stagger(e, alt && others ? 0.4 : 4, 'stun');
        if (alt && others) {
          e.charmUntil = c.t + 6;
          e.nextAt = c.t + 0.5;
        }
        emit('charm', { enemy: e.id, alt });
      }
    }

    function burn(e, damage) {
      hurt(e, damage, 'igni');
      if (e.state === 'dead') return;
      e.burnUntil = c.t + 3;
      if (e.def.fearsFire && e.state !== 'panic') stagger(e, 2.5, 'panic');
    }

    function shootNow() {
      const item = p.aimItem;
      const foe = p.target && p.target.state !== 'dead' ? p.target : null;
      if (foe) p.h = bearing(p, foe);
      if (BOMB[item]) {
        p.bombs[item]--;
        const d = foe ? Math.min(dist(p, foe), 12) : 5;
        c.shots.push({ bomb: item, fx: p.x, fz: p.z, tx: p.x + Math.sin(p.h) * d, tz: p.z + Math.cos(p.h) * d, x: p.x, z: p.z, y: 1.4, at: 0, dur: 0.3 + d * 0.05 });
      } else {
        c.shots.push({ bomb: false, x: p.x, z: p.z, y: 1.35, h: p.h, at: 0, dur: 0.8, foe: foe ? foe.id : null });
      }
      emit('shoot', { item });
    }

    function stepShots() {
      for (const s of c.shots) {
        s.at += DT;
        if (s.bomb) {
          const u = Math.min(1, s.at / s.dur);
          s.x = s.fx + (s.tx - s.fx) * u;
          s.z = s.fz + (s.tz - s.fz) * u;
          s.y = 1.4 * (1 - u) + Math.sin(u * Math.PI) * 1.6;
          if (u < 1) continue;
          s.done = true;
          emit('boom', { x: s.x, z: s.z, bomb: s.bomb });
          const k = BOMB[s.bomb];
          for (const e of c.enemies) {
            if (e.state === 'dead' || dist(s, e) - e.r > k.radius) continue;
            hurt(e, k.damage, 'bomb');
            if (e.state === 'dead') continue;
            stagger(e, k.hold * (e.def.big ? 0.5 : 1), 'stun');
            if (s.bomb === 'northern') e.frozenUntil = c.t + k.hold * (e.def.big ? 0.5 : 1);
          }
          continue;
        }
        const foe = find(s.foe);
        if (foe) s.h = bearing(s, foe);
        s.x += Math.sin(s.h) * 28 * DT;
        s.z += Math.cos(s.h) * 28 * DT;
        for (const e of c.enemies) {
          if (e.state === 'dead' || dist(s, e) > e.r + 0.25) continue;
          s.done = true;
          const leaping = e.swing && e.swing.atk.id === 'leap';
          hurt(e, 6 * (e.solid ? 1 : GHOST), 'bolt');
          if (leaping && e.state !== 'dead') {
            stagger(e, 1.4);
            note('You shot it out of the air.');
          }
          break;
        }
        if (s.at >= s.dur) s.done = true;
      }
      if (c.shots.some((s) => s.done)) c.shots = c.shots.filter((s) => !s.done);
    }

    function stepZones() {
      for (const z of c.zones) {
        if (!z.alt || c.t < z.zapAt) continue;
        z.zapAt += YRDEN.zap;
        const e = nearest(z, null, 5);
        if (!e) continue;
        emit('zap', { x: z.x, z: z.z, enemy: e.id });
        hurt(e, 8, 'yrden');
        if (e.state === 'idle' || e.state === 'recover') setState(e, 'flinch', 0.3);
      }
      if (c.zones.some((z) => z.until <= c.t)) c.zones = c.zones.filter((z) => z.until > c.t);
    }

    // ---- Player: each step -----------------------------------------------------------------------

    function stepPlayer() {
      p.at += DT;
      if (p.heal > 0) {
        const h = Math.min(p.heal, 8 * DT);
        p.heal -= h;
        p.health = Math.min(100, p.health + h);
      }
      if (c.training && p.act !== 'hit' && p.act !== 'stun') p.health = Math.min(100, p.health + 30 * DT);

      const dir = wish(move);
      const foe = find(p.lock);
      let speed = 0;
      let faceTo = null;

      switch (p.act) {
        case 'idle': {
          p.guard = p.wantGuard && !p.sprint;
          const running = p.sprint && dir && p.stamina > 0;
          if (p.sprint && p.stamina <= 0) p.sprint = false;
          if (dir) speed = running ? 6.4 : p.guard ? 1.5 : 3.6 * Math.min(1, move.mag * 1.1);
          if (running) {
            p.stamina = Math.max(0, p.stamina - SPRINT_COST * DT);
            faceTo = Math.atan2(dir.x, dir.z);
          } else if (foe) faceTo = bearing(p, foe);
          else if (p.guard) {
            const near = nearest(p, null, 6);
            faceTo = near ? bearing(p, near) : null;
          } else if (dir) faceTo = Math.atan2(dir.x, dir.z);
          break;
        }
        case 'aim':
          p.h = move.yaw;
          if (dir) speed = 1.2;
          break;
        case 'fast': case 'strong': stepAttack(); break;
        case 'dodge': case 'roll': {
          const m = MOVES[p.act];
          const done = easeOut(p.at / m.dur) * m.dist;
          p.x += p.dirX * (done - p.moved);
          p.z += p.dirZ * (done - p.moved);
          p.moved = done;
          // A dodge keeps facing the enemy it started on, even if another one comes nearer on the way.
          const near = p.act === 'dodge' ? find(p.faceId) : null;
          if (near) p.h = bearing(p, near);
          break;
        }
        case 'cast':
          if (!p.hitDone && p.at >= 0.14) {
            p.hitDone = true;
            castNow();
          }
          break;
        case 'shoot':
          if (!p.hitDone && p.at >= 0.16) {
            p.hitDone = true;
            shootNow();
          }
          break;
        case 'stream':
          if (foe) faceTo = bearing(p, foe);
          else if (dir) faceTo = Math.atan2(dir.x, dir.z);
          for (const e of c.enemies) {
            if (e.state === 'dead' || !inCone(e, 5.5, 25)) continue;
            e.roast = (e.roast || 0) + DT;
            if (e.roast >= 0.2) {
              e.roast -= 0.2;
              burn(e, 5);
            }
          }
          if (p.cast.released && p.at > 0.3) setAct('idle', 0);
          break;
        case 'bubble':
          if (p.cast.released && p.at > 0.3) setAct('idle', 0);
          break;
        default:
      }

      // Walking eases in and out; a knock decays by itself.
      const k = p.act === 'hit' || p.act === 'stun' ? 5 : 14;
      const wantX = dir ? dir.x * speed : 0, wantZ = dir ? dir.z * speed : 0;
      p.vx += (wantX - p.vx) * Math.min(1, k * DT);
      p.vz += (wantZ - p.vz) * Math.min(1, k * DT);
      if (p.act !== 'dodge' && p.act !== 'roll' && p.act !== 'dead') {
        p.x += p.vx * DT;
        p.z += p.vz * DT;
      }
      p.speed = Math.hypot(p.vx, p.vz);
      if (faceTo !== null) p.h += clamp(wrap(faceTo - p.h), -14 * DT, 14 * DT);
      p.h = wrap(p.h);

      if (!(p.sprint && dir) && p.act !== 'stream' && p.act !== 'bubble' && p.act !== 'cast') {
        p.stamina = Math.min(100, p.stamina + (100 / REFILL) * DT);
      }
      if (p.at >= p.dur && p.act !== 'idle') setAct('idle', 0);
      if (buffer) {
        if (c.t > buffer.until) buffer = null;
        else if (canStart(buffer.name)) start(buffer.name, buffer.data);
      }
    }

    function stepAttack() {
      const m = MOVES[p.act];
      const foe = p.target && p.target.state !== 'dead' ? p.target : null;
      if (!p.hitDone) {
        if (foe) {
          p.h = bearing(p, foe);
          const gap = dist(p, foe) - (1.25 + foe.r);
          const left = Math.max(DT, m.hitAt - p.at);
          if (gap > 0 && gap < STEP_REACH) {
            const s = Math.min(gap / left, m.maxSpeed) * DT;
            p.x += Math.sin(p.h) * s;
            p.z += Math.cos(p.h) * s;
          }
        } else {
          p.x += Math.sin(p.h) * 1.6 * DT;
          p.z += Math.cos(p.h) * 1.6 * DT;
        }
      }
      if (p.hitDone || p.at < m.hitAt) return;
      p.hitDone = true;
      const hit = c.enemies
        .filter((e) => e.state !== 'dead' && dist(p, e) <= ATTACK_REACH + e.r && Math.abs(wrap(bearing(p, e) - p.h)) <= rad(m.arc / 2))
        .sort((a, b) => dist(p, a) - dist(p, b));
      if (p.act === 'fast') hit.length = Math.min(1, hit.length);
      const act = p.act;
      for (const e of hit) strike(e, m.damage, act);
    }

    // ---- Enemies: each step ----------------------------------------------------------------------

    function timeToImpact(sw) {
      return (sw.wind - sw.done) / sw.enemy.slow;
    }

    function pickAttack(e) {
      if (c.choose) return c.choose(e);
      const ids2 = e.def.attacks.filter((id) => !c.kinds || c.kinds.includes(E.ATTACKS[id].kind));
      if (!ids2.length) return null;
      return E.ATTACKS[ids2[Math.floor(rng() * ids2.length)]];
    }

    function mayAttack(e, atk) {
      if (c.t < nextAttackAt + e.lag || c.over || p.act === 'dead') return false;
      let busy = 0;
      const lands = c.t + (atk.wind[0] * c.windScale) / e.slow;
      for (const o of c.enemies) {
        if (!o.swing || o.swing.foe) continue;
        busy++;
        // Two attackers may overlap, but their blows must leave time for two answers.
        if (Math.abs(c.t + timeToImpact(o.swing) - lands) < 0.45) return false;
      }
      return busy < c.attackers;
    }

    function beginSwing(e, atk, i, foe) {
      const sw = { id: ++ids, enemy: e, atk, i, kind: atk.kind, wind: atk.wind[i] * c.windScale, done: 0, start: c.t, state: 'wind', committed: false, impactAt: null, judged: false, busy: false, foe: foe || null, leap: null };
      e.swing = sw;
      setState(e, 'wind', sw.wind);
      if (!foe) emit('windup', { id: sw.id, enemy: e.id, kind: sw.kind, attack: atk.id });
      return sw;
    }

    function walk(e, angle, speed) {
      const s = speed * e.slow * DT;
      e.x += Math.sin(angle) * s;
      e.z += Math.cos(angle) * s;
      e.speed = Math.max(e.speed, speed * e.slow);
    }

    function turn(e, to, rate) {
      e.h = wrap(e.h + clamp(wrap(to - e.h), -rate * e.slow * DT, rate * e.slow * DT));
    }

    function blink(e) {
      dropSwing(e);
      setState(e, 'blink', 0.45);
      e.blinkTo = null;
      emit('blink', { enemy: e.id });
    }

    function stepEnemy(e) {
      e.at += DT;
      e.speed = 0;
      if (e.state === 'dead') return;
      let inCircle = false, slow = false;
      for (const z of c.zones) {
        if (dist(z, e) <= YRDEN.radius) {
          inCircle = true;
          if (!z.alt) slow = true;
        }
      }
      e.slow = slow ? YRDEN.slow : 1;
      e.solid = !e.def.ghost || inCircle;
      if (e.burnUntil > c.t) {
        e.burnTick = (e.burnTick || 0) + DT;
        if (e.burnTick >= 0.5) {
          e.burnTick = 0;
          hurt(e, 2, 'burn');
          if (e.state === 'dead') return;
        }
      }
      switch (e.state) {
        case 'wind': case 'danger': stepSwing(e); return;
        case 'flinch': case 'stagger': case 'stun':
          if (e.at >= e.dur) setState(e, 'idle', 0);
          return;
        case 'recover':
          if (e.at * e.slow >= e.dur) {
            setState(e, 'idle', 0);
            if (e.def.ghost && !inCircle && rng() < 0.6) blink(e);
          }
          return;
        case 'panic': {
          const away = bearing(p, e) + Math.sin(e.at * 7 + e.id) * 0.9;
          turn(e, away, 10);
          walk(e, e.h, 3.4);
          if (e.at >= e.dur) setState(e, 'idle', 0);
          return;
        }
        case 'blink':
          if (e.at >= e.dur / 2 && !e.blinkTo) {
            const a = p.h + between(-1.3, 1.3);
            e.blinkTo = inside(p.x + Math.sin(a) * 3.4, p.z + Math.cos(a) * 3.4, 0.6);
            e.x = e.blinkTo.x;
            e.z = e.blinkTo.z;
            e.h = bearing(e, p);
          }
          if (e.at >= e.dur) setState(e, 'idle', 0);
          return;
        default: stepIdle(e);
      }
    }

    function stepIdle(e) {
      const charmed = e.charmUntil > c.t;
      const foe = charmed ? nearest(e, e, 20) : null;
      const target = foe || p;
      const to = bearing(e, target);
      const d = dist(e, target);
      turn(e, to, 5);
      if (!e.plan) e.plan = pickAttack(e);
      const atk = e.plan;
      const ready = atk && c.t >= e.nextAt - 0.5;
      let goal = e.def.big ? 5 : 3.9;
      if (atk && atk.from[0] > 0) goal = (atk.from[0] + atk.from[1]) / 2;
      else if (ready) goal = atk.from[1] - 0.5;
      if (c.t < lead * 0.6) goal = Math.max(goal, 4.5);
      if (d > goal + 0.25) walk(e, to, e.def.speed);
      else if (d < goal - 0.6) walk(e, to + Math.PI, e.def.speed * 0.6);
      if (!foe) {
        if (c.t > e.turnAt) {
          e.turnAt = c.t + between(1.5, 3.5);
          e.side = rng() < 0.5 ? -1 : 1;
          // Near the edge, circle to the outside, so stepping back takes the player to open ground.
          if (Math.hypot(p.x, p.z) > 4) {
            const out = wrap(Math.atan2(p.x, p.z) - bearing(p, e));
            e.side = out > 0 ? -1 : 1;
          }
        }
        // `side` 1 moves the enemy clockwise around the player as seen from above.
        walk(e, to + e.side * Math.PI * 0.5, e.def.speed * 0.32);
      }
      if (charmed && !foe) return; // nobody left to fight, so it waits
      if (!atk || c.t < e.nextAt || d < atk.from[0] || d > atk.from[1]) return;
      if (foe) {
        e.plan = null;
        beginSwing(e, atk, 0, foe);
      } else if (mayAttack(e, atk)) {
        e.plan = null;
        beginSwing(e, atk, 0);
      }
    }

    function stepSwing(e) {
      const sw = e.swing;
      if (p.act === 'dead' && !sw.foe) {
        dropSwing(e);
        setState(e, 'idle', 0);
        return;
      }
      const atk = sw.atk;
      const target = sw.foe || p;
      if (sw.state === 'danger') {
        walk(e, e.h, atk.rush);
        sw.dangerLeft -= DT;
        if (!sw.judged && !c.pending.includes(sw) && !untouchable() && inReach(e, sw)) land(sw);
        if (e.swing !== sw) return;
        if (sw.dangerLeft <= 0) {
          if (!sw.judged && !c.pending.includes(sw)) missed(sw);
          endSwing(e, sw);
        }
        return;
      }
      sw.done += DT * e.slow;
      const left = timeToImpact(sw);
      const d = dist(e, target);
      if (!sw.committed) {
        // Once a charge is rolling it can hardly steer.
        turn(e, bearing(e, target), atk.rushFrom && left <= atk.rushFrom ? atk.steer : 8);
        if (atk.air) {
          if (left <= atk.air) {
            if (!sw.leap) sw.leap = { x: e.x, z: e.z };
            const a = bearing(target, sw.leap);
            sw.leap.tx = target.x + Math.sin(a) * atk.strike;
            sw.leap.tz = target.z + Math.cos(a) * atk.strike;
          }
        } else if (atk.rushFrom) {
          // A charge sets off at a pace fixed when it starts running: enough to reach where the target stood then.
          // It does not speed up to chase a target that moves away.
          if (left <= atk.rushFrom) {
            if (sw.run === undefined) sw.run = clamp((d - atk.strike) / Math.max(left, DT), 0, atk.lunge);
            walk(e, e.h, sw.run);
          }
        } else if (d > atk.strike) {
          walk(e, e.h, Math.min(atk.lunge, (d - atk.strike) / DT));
        }
        if (left <= COMMIT) {
          // From here on the blow keeps its line and its pace, wherever the target goes.
          sw.committed = true;
          if (!atk.steer) e.h = bearing(e, target);
          sw.step = atk.air || !atk.lunge ? 0 : atk.rushFrom ? sw.run || 0 : d > atk.strike ? atk.lunge * 0.4 : 0;
        }
      } else if (sw.step) walk(e, e.h, sw.step);
      if (sw.leap) {
        const u = clamp(1 - left / atk.air, 0, 1);
        e.x = sw.leap.x + (sw.leap.tx - sw.leap.x) * u;
        e.z = sw.leap.z + (sw.leap.tz - sw.leap.z) * u;
        e.y = Math.sin(u * Math.PI) * 1.3;
      }
      if (sw.done < sw.wind - 1e-9) return;

      sw.impactAt = c.t;
      e.y = 0;
      emit('impact', { id: sw.id, enemy: e.id, attack: atk.id });
      if (sw.foe) {
        if (sw.foe.state !== 'dead' && dist(e, sw.foe) < atk.reach + sw.foe.r) {
          hurt(sw.foe, atk.damage, 'friend');
          if (sw.foe.state === 'idle') setState(sw.foe, 'flinch', 0.4);
        }
        sw.judged = true;
        endSwing(e, sw);
        return;
      }
      if (atk.danger) {
        sw.state = 'danger';
        sw.dangerLeft = atk.danger;
        e.state = 'danger';
        return;
      }
      if (untouchable() || !inReach(e, sw)) missed(sw);
      else land(sw);
      if (e.swing === sw) endSwing(e, sw);
    }

    function endSwing(e, sw) {
      sw.state = 'done';
      const i = sw.i + 1;
      if (i < sw.atk.wind.length && !sw.foe && p.act !== 'dead') {
        beginSwing(e, sw.atk, i);
        return;
      }
      e.swing = null;
      setState(e, 'recover', sw.atk.recover);
      e.nextAt = c.t + sw.atk.recover + between(pause[0], pause[1]);
      if (!sw.foe) {
        // A gap of uneven length, and no fixed turn order, so the rhythm can't be learned instead of the body.
        nextAttackAt = c.t + (c.attackers > 1 ? between(0.2, 0.7) : between(0.4, 1.3));
        for (const o of c.enemies) o.lag = rng() < 0.35 ? between(1, 2.2) : between(0, 0.5);
      }
    }

    // ---- Bodies, waves, the end ------------------------------------------------------------------

    function separate() {
      const passing = p.act === 'dodge' || p.act === 'roll';
      const list = c.enemies;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.state === 'dead') continue;
        for (let j = i + 1; j < list.length; j++) {
          const o = list[j];
          if (o.state === 'dead') continue;
          const gap = e.r + o.r + 0.5 - dist(e, o);
          if (gap <= 0) continue;
          const a = dist(e, o) < 1e-6 ? e.id : bearing(e, o);
          const s = Math.min(gap / 2, 2 * DT);
          e.x -= Math.sin(a) * s; e.z -= Math.cos(a) * s;
          o.x += Math.sin(a) * s; o.z += Math.cos(a) * s;
        }
        if (!passing && e.state !== 'danger' && e.y === 0) {
          const gap = e.r + p.r - dist(e, p);
          if (gap > 0) {
            const a = dist(e, p) < 1e-6 ? p.h : bearing(p, e);
            const s = Math.min(gap, 6 * DT);
            e.x += Math.sin(a) * s * 0.7; e.z += Math.cos(a) * s * 0.7;
            p.x -= Math.sin(a) * s * 0.3; p.z -= Math.cos(a) * s * 0.3;
          }
        }
        const q = inside(e.x, e.z, e.r);
        e.x = q.x; e.z = q.z;
      }
      const q = inside(p.x, p.z, p.r);
      if (passing && (q.x !== p.x || q.z !== p.z)) p.walled = true;
      p.x = q.x; p.z = q.z;
    }

    function finish(how, delay) {
      if (overAt) return;
      overAt = { how, at: c.t + delay };
    }

    function step() {
      if (c.over) return;
      c.t += DT;
      stepPlayer();
      for (const e of c.enemies) stepEnemy(e);
      stepShots();
      stepZones();
      separate();
      if (c.pending.length) {
        for (const sw of c.pending) if (c.t >= sw.until) judge(sw, 'hit', null);
        c.pending = c.pending.filter((sw) => !sw.judged);
      }
      if (c.enemies.some((e) => e.state === 'dead' && e.at >= e.dur)) c.enemies = c.enemies.filter((e) => e.state !== 'dead' || e.at < e.dur);

      if (!training && p.act !== 'dead' && !c.enemies.some((e) => e.state !== 'dead')) {
        if (!endless) {
          // A hit still waiting for its verdict is settled before the fight can end.
          if (!c.pending.length) finish('won', 1.4);
        } else if (breakUntil < 0) {
          breakUntil = c.t + 3;
          p.health = Math.min(100, p.health + 20);
          for (const id of Object.keys(p.bombs)) p.bombs[id] = Math.min(BOMBS_EACH, p.bombs[id] + 1);
          if (c.wave) emit('waveDone', { wave: c.wave });
        } else if (c.t >= breakUntil) {
          breakUntil = -1;
          startWave();
        }
      }
      if (overAt && c.t >= overAt.at) {
        c.over = overAt.how;
        emit('over', { how: c.over });
      }
    }

    function advance(dt) {
      acc += dt;
      while (acc >= DT - 1e-12) {
        acc = Math.max(0, acc - DT);
        step();
      }
    }

    // While the wheel is open time crawls, as in the game since patch 4.04, or stops, as it did before.
    function timeScale() {
      if (c.wheel) return tune.wheelTime === 'paused' ? 0 : WHEEL_SLOW;
      return p.act === 'aim' ? 0.4 : 1;
    }

    if (endless) startWave();
    else spawnGroup(foes);
    return c;
  }

  // ---- Reactions: one opponent at a time, a fixed number of attacks ------------------------------

  // Further than this from the middle of the yard, a roll away from the enemy can end against the wall.
  const ROOM = 5;

  function createReactions({ kinds, rng, tune, count = 20 }) {
    const c = createCombat({ foes: [], rng, tune, attackers: 1, pause: [0.5, 1.6], training: true, lead: 2 });
    const p = c.player;
    const r = { combat: c, count, done: false, list: [], react, results, fastest: 1 };
    let want = null;  // kind of the next attack
    let plan = null;  // the attack the opponent makes next; none while a new opponent is due
    let asked = -1;   // answers judged when `want` was chosen
    let stay = 0;     // attacks before the opponent changes anyway
    let swap = true;  // a new opponent is due

    // The opponent makes only the attack chosen here.
    c.choose = (e) => (plan && e.def.attacks.includes(plan.id) ? plan : null);

    // How many of the latest kind run at the end of the list.
    function streak() {
      const l = r.list;
      let n = 0;
      while (n < l.length && l[l.length - 1 - n].kind === l[l.length - 1].kind) n++;
      return { kind: n ? l[l.length - 1].kind : null, n };
    }

    // The kind seen least so far, ties at random, and never three of a kind running when there is a choice.
    function nextKind() {
      const s = streak();
      const pool = kinds.length > 1 && s.n >= 2 ? kinds.filter((k) => k !== s.kind) : kinds;
      const seen = (k) => r.list.filter((j) => j.kind === k).length;
      const least = Math.min(...pool.map(seen));
      const ties = pool.filter((k) => seen(k) === least);
      return ties[Math.floor(rng() * ties.length)];
    }

    // This enemy's attacks of the wanted kind. A double slash counts twice, so not when it would make three running.
    function choices(type) {
      const s = streak();
      const room = kinds.length > 1 && s.kind === want ? 2 - s.n : 2;
      const kind = want === 'flank' ? 'heavy' : want; // "sidestep and strike" practises on heavy blows
      return E.ENEMIES[type].attacks.map((id) => E.ATTACKS[id]).filter((a) => a.kind === kind && a.wind.length <= room);
    }
    const any = (list) => list[Math.floor(rng() * list.length)];

    // After each attack, choose the next one. The opponent changes when it can't make it,
    // after a few attacks anyway, or when the player has drifted too near the wall.
    function decide() {
      asked = r.list.length;
      want = nextKind();
      const foe = c.enemies[0];
      const options = foe ? choices(foe.type) : [];
      swap = !options.length || stay <= 0 || Math.hypot(p.x, p.z) > ROOM;
      plan = swap ? null : any(options);
      if (foe) foe.plan = null; // it picks again, through c.choose
    }

    function bringNext() {
      const last = c.enemies[0] && c.enemies[0].type;
      const fits = Object.keys(E.ENEMIES).filter((id) => choices(id).length);
      const other = fits.filter((id) => id !== last);
      const type = any(other.length ? other : fits);
      plan = any(choices(type));
      if (Math.hypot(p.x, p.z) > ROOM) {
        // Back to where the session started, with the yard open behind.
        p.x = 0;
        p.z = -2.5;
        p.h = 0;
        p.vx = p.vz = 0;
        c.events.push({ type: 'regroup', t: c.t });
      }
      c.replaceFoe(type);
      stay = 3 + Math.floor(rng() * 2);
      swap = false;
    }

    function record(ev) {
      r.list.push(ev);
      stay--;
      const clean = ev.verdict === 'counter' || ev.verdict === 'dodged' || ev.verdict === 'rolled' || ev.verdict === 'punished';
      if (clean) c.windScale = Math.max(0.55, c.windScale * 0.96);
      else if (!['parried', 'spaced', 'sidestepped', 'backstepped', 'rolledaway'].includes(ev.verdict)) c.windScale = Math.min(1.15, c.windScale * 1.08);
      r.fastest = Math.min(r.fastest, c.windScale);
    }

    // A sidestep-and-strike answer is only finished once the strike lands in the open side, or the side closes.
    let held = null;
    function settle(verdict, advice) {
      const ev = Object.assign({}, held.ev, { kind: 'flank', verdict, advice: B.fill(advice, tune.bindings) });
      held = null;
      record(ev);
      c.events.push({ type: 'reactionVerdict', t: c.t, j: ev });
    }

    // Call after every advance with the drained events.
    function react(events) {
      for (const ev of events) {
        if (held && ev.type === 'punish' && ev.enemy === held.ev.enemyId) settle('punished', 'Punished: sidestep, then hit its side.');
        if (ev.type !== 'judged' || r.list.length >= count) continue;
        if (want !== 'flank') record(ev);
        else if (ev.verdict === 'dodged' && ev.step === 'side') held = { ev, until: c.t + FLANK.time };
        else if (ev.verdict === 'dodged') record(Object.assign({}, ev, { kind: 'flank', verdict: 'backstepped', advice: 'Dodged back. Sidestep, then hit its side.' }));
        else if (ev.verdict === 'rolled') {
          record(Object.assign({}, ev, { kind: 'flank', verdict: 'rolledaway', advice: B.fill('A roll takes you out of reach. Sidestep with {dodge}, then hit its side.', tune.bindings) }));
        } else record(Object.assign({}, ev, { kind: 'flank' }));
      }
      if (held && c.t > held.until) settle('sidestepped', 'Sidestepped, but no strike. Hit with {fast} or {strong} while its side is open.');
      if (r.list.length >= count) r.done = true;
      if (r.done) return;
      const foe = c.enemies[0];
      // Wait until the last attack is over and judged, double slashes and late answers included.
      if (asked !== r.list.length && !c.pending.length && !(foe && foe.swing)) decide();
      const ready = !foe || (!foe.swing && foe.state === 'idle' && foe.at > 0.3);
      if (swap && ready && p.act === 'idle') bringNext();
    }

    function results() {
      const byKind = {};
      for (const k of kinds) byKind[k] = { n: 0, good: 0 };
      let good = 0;
      for (const j of r.list) {
        const ok = ['counter', 'parried', 'dodged', 'rolled', 'punished'].includes(j.verdict);
        byKind[j.kind].n++;
        if (ok) { byKind[j.kind].good++; good++; }
      }
      const offsets = r.list.filter((j) => j.kind === 'parry' && j.answer === 'guard' && j.verdict !== 'parried').map((j) => j.offsetMs);
      return { total: r.list.length, good, share: r.list.length ? good / r.list.length : 0, byKind, offsets, fastest: r.fastest };
    }

    react([]);
    return r;
  }

  return { DT, ARENA, MOVES, YRDEN, BOMB, BOMBS_EACH, WHEEL_SLOW, FLANK, makeRng, goodWindow, headline, createCombat, createReactions, wrap };
});

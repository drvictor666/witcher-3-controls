'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/bindings.js');
const E = require('../js/enemies.js');
const C = require('../js/combat.js');

const none = { x: 0, y: 0, mag: 0 };
const STICK = { none, forward: { x: 0, y: -1, mag: 1 }, back: { x: 0, y: 1, mag: 1 }, left: { x: -1, y: 0, mag: 1 }, right: { x: 1, y: 0, mag: 1 } };

// One enemy of a type that only ever uses `attack`, standing at its usual distance in the middle of the yard.
function duel(type, attack, over = {}) {
  const tune = Object.assign({ counterWindow: 0.4, bindings: B.defaultBindings() }, over.tune);
  const c = C.createCombat(Object.assign({ foes: [type], rng: C.makeRng(over.seed || 4), tune, sword: E.ENEMIES[type].sword, lead: 0.2, pause: [0.4, 0.8] }, over));
  const e = c.enemies[0];
  c.player.x = c.player.z = 0;
  e.x = 0;
  e.z = E.ATTACKS[attack || E.ENEMIES[type].attacks[0]].from[0] > 0 ? 4 : 2.6;
  if (attack) e.def = Object.assign({}, e.def, { attacks: [attack] });
  const log = [];
  const api = {
    c, e, p: c.player, log,
    tick(stick = none) {
      c.setMove(stick, 0);
      c.step();
      log.push(...c.drain());
    },
    run(seconds, stick) { for (let i = 0; i < Math.round(seconds * 120); i++) api.tick(stick); return api; },
    press(type, extra) { c.handle(Object.assign({ type, t: 0, pressT: 0, dir: none }, extra)); return api; },
    // Step until the running swing is `s` seconds from impact (negative = after it).
    until(s, stick) {
      for (let i = 0; i < 4000 && !e.swing; i++) api.tick(stick);
      assert.ok(e.swing, 'the enemy attacked');
      const sw = e.swing;
      while (sw.impactAt === null ? c.timeToImpact(sw) > s + 1e-6 : c.t - sw.impactAt < -s - 1e-6) api.tick(stick);
      return sw;
    },
    judged: () => log.filter((v) => v.type === 'judged'),
    verdict: () => (api.judged()[0] || {}).verdict,
  };
  return api;
}

// ---- Counter and block ------------------------------------------------------------------------

for (const [before, verdict] of [[0.39, 'counter'], [0.41, 'early'], [0.01, 'counter']]) {
  test(`tap LT ${before} s before impact: ${verdict}`, () => {
    const d = duel('bandit', 'slash');
    d.until(before);
    d.press('guardDown');
    d.tick();
    d.press('guardUp').press('guardTap');
    d.run(0.8);
    assert.equal(d.verdict(), verdict);
    assert.equal(d.judged().length, 1);
    assert.equal(d.p.health, verdict === 'counter' ? 100 : 86);
  });
}

test('early and late say by how much', () => {
  const early = duel('bandit', 'slash');
  early.until(0.58);
  early.press('guardDown').press('guardUp').run(0.8);
  assert.ok(Math.abs(early.judged()[0].byMs - 180) <= 9, String(early.judged()[0].byMs));
  assert.match(C.headline(early.judged()[0]), /^Early by 1[78]\d ms$/);
  assert.match(early.judged()[0].advice, /^Tapped LT 1[78]\d ms early\. Tap it a little later\.$/);

  const late = duel('bandit', 'slash');
  late.until(-0.06);
  late.press('guardDown').run(0.4);
  assert.equal(late.verdict(), 'late');
  assert.ok(Math.abs(late.judged()[0].byMs - 60) <= 9);
  assert.match(late.judged()[0].advice, /^Tapped LT \d+ ms late\. Tap it a little sooner\.$/);
  assert.equal(late.p.health, 86, 'the hit still hurt');
});

test('a press more than 300 ms after impact is not late, it is a hit', () => {
  const d = duel('bandit', 'slash');
  d.until(-0.32);
  d.press('guardDown').run(0.1);
  assert.equal(d.verdict(), 'hit');
  assert.equal(d.judged()[0].offsetMs, null);
});

test('the counter window setting moves the edge', () => {
  const d = duel('bandit', 'slash', { tune: { counterWindow: 0.2, bindings: B.defaultBindings() } });
  d.until(0.25);
  d.press('guardDown').press('guardUp').run(0.8);
  assert.equal(d.verdict(), 'early');
});

test('LT held since before the window is a block: no damage, no stagger', () => {
  const d = duel('bandit', 'slash');
  d.until(0.6);
  d.press('guardDown').run(1);
  assert.equal(d.verdict(), 'parried');
  assert.equal(d.p.health, 100);
  assert.notEqual(d.e.state, 'stagger');
});

test('a counter staggers for 1.2 s and does 14 damage', () => {
  const d = duel('bandit', 'slash');
  const full = d.e.health;
  d.until(0.2);
  d.press('guardDown').run(0.25);
  assert.equal(d.e.state, 'stagger');
  assert.equal(full - d.e.health, 14);
  d.run(1.1);
  assert.equal(d.e.state, 'stagger');
  d.run(0.1);
  assert.notEqual(d.e.state, 'stagger');
});

// ---- Heavy and wide ---------------------------------------------------------------------------

test('heavy breaks a guard: full damage and a 0.8 s stun', () => {
  const d = duel('axeman', 'overhead');
  d.until(0.6);
  d.press('guardDown');
  d.until(-0.01);
  assert.equal(d.verdict(), 'wrong');
  assert.equal(d.p.health, 100 - E.ATTACKS.overhead.damage);
  assert.equal(d.p.act, 'stun');
  assert.equal(d.judged()[0].advice, 'That swing can\'t be parried. Dodge with B.');
  d.run(0.75);
  assert.equal(d.p.act, 'stun');
  d.run(0.1);
  assert.equal(d.p.act, 'idle');
});

for (const attack of ['overhead', 'sweep']) {
  for (const dir of Object.keys(STICK)) {
    test(`dodge ${dir} clears a ${attack}`, () => {
      for (const before of [0.3, 0.2, 0.1, 0.06]) {
        const d = duel('axeman', attack);
        d.until(before);
        d.press('dodge', { dir: STICK[dir] }).run(0.6);
        assert.equal(d.verdict(), 'dodged', `${before} s before`);
        assert.equal(d.p.health, 100);
      }
    });
  }
}

test('dodging far too soon is caught, and reported as early', () => {
  const d = duel('axeman', 'sweep');
  d.until(0.7);
  d.press('dodge', { dir: STICK.right }).run(1);
  assert.equal(d.verdict(), 'early');
});

test('no single dodge beats a charge, in any direction or at any moment', () => {
  for (const dir of Object.keys(STICK)) {
    for (let before = 0.6; before >= -0.35; before -= 0.02) {
      for (const seed of [1, 2, 3]) {
        const d = duel('fiend', 'charge', { seed });
        d.until(before);
        d.press('dodge', { dir: STICK[dir] }).run(1.3);
        const v = d.verdict();
        assert.ok(['wrong', 'hit'].includes(v), `dodge ${dir} at ${before.toFixed(2)} gave ${v}`);
        assert.ok(d.p.health < 100);
      }
    }
  }
});

test('a roll beats a charge over a window a person can hit, in every direction', () => {
  for (const dir of Object.keys(STICK)) {
    let best = 0, run = 0;
    for (let before = 0.6; before >= 0; before -= 0.01) {
      const d = duel('fiend', 'charge');
      d.until(before);
      d.press('roll', { dir: STICK[dir] }).run(1.3);
      run = d.verdict() === 'rolled' ? run + 10 : 0;
      best = Math.max(best, run);
    }
    // Rolling straight through the charge is the risky way out, so its window is shorter.
    assert.ok(best >= (dir === 'forward' ? 170 : 360), `roll ${dir}: only ${best} ms`);
  }
});

test('the roll window shown for a charge really works', () => {
  const [from, to] = C.goodWindow('wide', 'roll', 0.4);
  for (const dir of ['none', 'back', 'left', 'right']) {
    for (const at of [from + 0.01, (from + to) / 2, to - 0.01]) {
      const d = duel('fiend', 'charge');
      d.until(-at);
      d.press('roll', { dir: STICK[dir] }).run(1.3);
      assert.equal(d.verdict(), 'rolled', `roll ${dir} at ${at.toFixed(2)}`);
    }
  }
});

// The player `gap` metres in front of the enemy, placed before a charge sets off; the answer pressed `before` s ahead of impact.
function closeIn(type, attack, gap, before, move, dir = 'none') {
  const d = duel(type, attack);
  d.until(Math.max(before, 0.5));
  d.p.x = d.e.x + Math.sin(d.e.h) * gap;
  d.p.z = d.e.z + Math.cos(d.e.h) * gap;
  d.until(before);
  d.press(move, { dir: STICK[dir] }).run(1.3);
  return d.judged()[0];
}

test('close in, a roll anywhere in the stated window beats a charge, which keeps its line and pace', () => {
  const [from, to] = C.goodWindow('wide', 'roll', 0.4);
  for (const gap of [1.5, 2, 2.5, 3]) {
    for (const dir of ['none', 'left', 'back']) {
      for (let at = -from - 0.005; at >= -to; at -= 0.02) {
        const j = closeIn('fiend', 'charge', gap, at, 'roll', dir);
        assert.equal(j.verdict, 'rolled', `${dir} roll ${at.toFixed(3)} s ahead at ${gap} m: ${j.advice}`);
      }
    }
  }
});

test('close in, a roll at the edges of the window works, and one just outside gets timing advice, never "Roll with A"', () => {
  const [from, to] = C.goodWindow('wide', 'roll', 0.4);
  for (const gap of [1.5, 2.5]) {
    for (const at of [-from - 0.01, -to + 0.01]) assert.equal(closeIn('fiend', 'charge', gap, at, 'roll').verdict, 'rolled', `${at} s at ${gap} m`);
    for (const at of [-from + 0.03, -to - 0.03]) {
      const j = closeIn('fiend', 'charge', gap, at, 'roll');
      assert.ok(!/Roll with/.test(j.advice), j.advice);
      if (j.verdict !== 'rolled') assert.match(j.advice, /^Rolled \d+ ms (early|late)\. Roll a little (later|sooner)\.$/);
    }
    const late = closeIn('fiend', 'charge', gap, -to - 0.03, 'roll');
    assert.equal(late.verdict, 'late');
    assert.match(late.advice, /^Rolled \d+ ms late\. Roll a little sooner\.$/);
  }
});

test('close in, the dodge window for heavy blows is exact, and outside it the advice is about timing', () => {
  const [from, to] = C.goodWindow('heavy', 'dodge', 0.4);
  for (const [type, attack] of [['axeman', 'overhead'], ['axeman', 'sweep'], ['fiend', 'swipe'], ['drowner', 'leap']]) {
    for (const gap of [1.6, 2.5]) {
      for (const at of [-from - 0.01, -to + 0.01]) assert.equal(closeIn(type, attack, gap, at, 'dodge').verdict, 'dodged', `${attack} ${at} s at ${gap} m`);
      const late = closeIn(type, attack, gap, -to - 0.02, 'dodge');
      assert.equal(late.verdict, 'late', `${attack} late at ${gap} m`);
      assert.match(late.advice, /^Dodged \d+ ms late\. Dodge a little sooner\.$/);
      const early = closeIn(type, attack, gap, -from + 0.02, 'dodge');
      if (early.verdict !== 'dodged') assert.match(early.advice, /^Dodged \d+ ms early\. Dodge a little later\.$/, `${attack} early at ${gap} m`);
    }
  }
});

test('dodging a charge is called the wrong answer', () => {
  const d = duel('fiend', 'charge');
  d.until(0.1);
  d.press('dodge', { dir: STICK.left }).run(1.2);
  assert.equal(d.verdict(), 'wrong');
  assert.equal(d.judged()[0].advice, 'A dodge is too short for a charge. Roll with A.');
});

test('a drowner leap is cleared by a sidestep and hits someone who stands still', () => {
  const still = duel('drowner', 'leap');
  still.until(-0.01);
  still.run(0.4);
  assert.equal(still.verdict(), 'hit');
  for (const dir of ['left', 'right', 'back']) {
    const d = duel('drowner', 'leap');
    d.until(0.15);
    d.press('dodge', { dir: STICK[dir] }).run(0.8);
    assert.equal(d.verdict(), 'dodged', dir);
  }
});

test('stepping out of reach counts as spaced', () => {
  const d = duel('axeman', 'overhead');
  d.until(0.14);
  d.p.x = 5;
  d.run(0.5);
  assert.equal(d.verdict(), 'spaced');
});

// ---- Moves ------------------------------------------------------------------------------------

test('dodge covers 2.2 m, roll covers 5 m, in stick direction relative to the camera', () => {
  for (const [move, metres, secs] of [['dodge', 2.2, 0.45], ['roll', 5, 0.8]]) {
    const d = duel('bandit', 'slash', { lead: 9 });
    d.e.x = 9;
    d.press(move, { dir: STICK.forward }).run(secs);
    assert.ok(Math.abs(d.p.z - metres) < 0.05, `${move} went ${d.p.z}`);
    d.p.x = d.p.z = 0;
    d.c.setMove(none, Math.PI / 2);
    d.c.handle({ type: move, t: 0, pressT: 0, dir: STICK.forward });
    for (let i = 0; i < secs * 120; i++) d.c.step();
    assert.ok(Math.abs(d.p.x - metres) < 0.05, `${move} follows the camera`);
  }
});

test('dodge without a stick goes backward from the enemy', () => {
  const d = duel('bandit', 'slash', { lead: 9 });
  d.press('dodge').run(0.45);
  assert.ok(d.p.z < -2);
});

test('dodge and roll cancel your own swing at once, before or after its hit frame', () => {
  for (const move of ['dodge', 'roll']) {
    const d = duel('bandit', 'slash', { lead: 9 });
    d.press('strong').run(0.3);
    d.press(move).tick();
    assert.equal(d.p.act, move, `${move} before the hit frame`);
    d.run(0.5);
    assert.equal(d.e.health, 70, 'the cancelled strike never landed');
    const e = duel('bandit', 'slash', { lead: 9 });
    e.press('fast').run(0.25);
    e.press(move).tick();
    assert.equal(e.p.act, move, `${move} after the hit frame`);
    assert.equal(e.e.health, 70 - 10, 'the strike before it landed');
  }
});

test('a dodge pressed mid-swing beats the attack, instead of "you were still swinging"', () => {
  // The strong attack's hit frame is still 0.3 s off when the dodge is pressed, longer than the 200 ms buffer.
  const d = duel('axeman', 'sweep');
  d.until(0.5);
  d.press('strong').run(0.2);
  d.press('dodge', { dir: STICK.left }).run(0.8);
  assert.equal(d.verdict(), 'dodged');
});

// The player near the south wall, the enemy between them and the middle of the yard.
function atWall(type, attack, z) {
  const d = duel(type, attack);
  d.p.z = z;
  d.e.z = z + (E.ATTACKS[attack].from[0] > 0 ? 4 : 2.6);
  return d;
}

test('a dodge or roll with no stick keeps its full distance: back if there is room, else to the side', () => {
  for (const [move, metres, secs] of [['dodge', 2.2, 0.45], ['roll', 5, 0.8]]) {
    const open = duel('bandit', 'slash', { lead: 9 });
    open.press(move).run(secs);
    assert.ok(Math.abs(open.p.z + metres) < 0.05 && Math.abs(open.p.x) < 0.01, `${move} in the open goes straight back`);
    const d = atWall('bandit', 'slash', -8.9);
    d.c.enemies[0].nextAt = 99;
    const from = { x: d.p.x, z: d.p.z };
    d.press(move).run(secs);
    const went = Math.hypot(d.p.x - from.x, d.p.z - from.z);
    assert.ok(Math.abs(went - metres) < 0.05, `${move} by the wall went ${went.toFixed(2)} m`);
    assert.ok(Math.abs(d.p.x - from.x) > metres * 0.9, `${move} by the wall went sideways`);
    assert.equal(d.p.walled, false);
  }
  const back = atWall('bandit', 'slash', -8); // 2.6 m behind: enough for a dodge, not a roll
  back.c.enemies[0].nextAt = 99;
  back.press('dodge').run(0.45);
  assert.ok(Math.abs(back.p.x) < 0.01 && back.p.z < -10, 'the dodge still went back');
});

test('a neutral roll by the wall beats a charge', () => {
  const d = atWall('fiend', 'charge', -8.5);
  d.until(0.2);
  d.press('roll').run(1.3);
  assert.equal(d.verdict(), 'rolled');
});

test('a well-timed roll the wall cuts short says so, not "Roll with A"', () => {
  const d = atWall('fiend', 'charge', -8.5);
  d.until(0.2);
  d.press('roll', { dir: STICK.back }).run(1.3);
  const j = d.judged()[0];
  assert.equal(j.verdict, 'hit');
  assert.equal(j.advice, 'The wall stopped your roll. Roll sideways.');
  // The same roll in the open is fine, and nothing mentions a wall.
  const open = duel('fiend', 'charge');
  open.until(0.2);
  open.press('roll', { dir: STICK.back }).run(1.3);
  assert.equal(open.verdict(), 'rolled');
  assert.ok(!/wall/.test(open.judged()[0].advice));
});

// ---- The sidestep -------------------------------------------------------------------------------

test('a dodge keeps Geralt facing the enemy all the way, sideways or back', () => {
  for (const dir of ['left', 'right', 'back']) {
    const d = duel('axeman', 'overhead', { lead: 9 });
    d.press('dodge', { dir: STICK[dir] });
    for (let i = 0; i < 54; i++) {
      d.tick(STICK[dir]);
      if (d.p.act !== 'dodge') break;
      const want = Math.atan2(d.e.x - d.p.x, d.e.z - d.p.z);
      // Facing is set as Geralt moves, before the enemy takes its own step in the same tick, so allow a degree.
      assert.ok(Math.abs(C.wrap(d.p.h - want)) < 0.02, `${dir}: facing ${d.p.h.toFixed(3)} instead of ${want.toFixed(3)}`);
    }
  }
});

test('without lock-on a dodge keeps facing the enemy it started on, even when another comes nearer', () => {
  for (const [dir, step] of [['right', 'side'], ['none', 'back']]) {
    const d = duel('axeman', 'overhead');
    const bandit = d.c.spawn('bandit', -4, -0.5);
    bandit.nextAt = 99;
    d.until(0.2);
    const ax = d.e;
    let nearerChanged = false;
    d.press('dodge', { dir: STICK[dir] });
    for (let i = 0; i < 54 && (i === 0 || d.p.act === 'dodge'); i++) {
      d.tick(STICK[dir]);
      if (d.p.act !== 'dodge') break;
      if (Math.hypot(bandit.x - d.p.x, bandit.z - d.p.z) < Math.hypot(ax.x - d.p.x, ax.z - d.p.z)) nearerChanged = true;
      const want = Math.atan2(ax.x - d.p.x, ax.z - d.p.z);
      assert.ok(Math.abs(C.wrap(d.p.h - want)) < 0.02, `${dir}: turned away from the axeman`);
    }
    if (dir === 'right') assert.ok(nearerChanged, 'the bandit really did come nearer mid-dodge');
    d.run(0.5);
    const j = d.judged().find((v) => v.enemy === 'axeman');
    assert.equal(j.verdict, 'dodged', dir);
    assert.equal(j.step, step, dir);
  }
});

test('a dodge past a heavy blow is a sidestep or a backstep, each with its own advice', () => {
  for (const [dir, step, advice] of [
    ['left', 'side', 'Sidestepped. Hit its side now.'],
    ['right', 'side', 'Sidestepped. Hit its side now.'],
    ['back', 'back', 'Dodged back. A sidestep keeps you close enough to hit.'],
    ['none', 'back', 'Dodged back. A sidestep keeps you close enough to hit.'],
  ]) {
    const d = duel('axeman', 'overhead');
    d.until(0.2);
    d.press('dodge', { dir: STICK[dir] }).run(0.6);
    const j = d.judged()[0];
    assert.equal(j.verdict, 'dodged', dir);
    assert.equal(j.step, step, dir);
    assert.equal(j.advice, advice, dir);
    assert.equal(C.headline(j), step === 'side' ? 'Sidestepped' : 'Dodged');
    assert.equal(d.log.some((v) => v.type === 'flank'), step === 'side', `${dir}: flank window`);
  }
});

test('after a sidestep the enemy\'s side is open for 1 s: the next fast or strong hit does 1.5 times and staggers it', () => {
  const inTime = duel('axeman', 'overhead');
  inTime.until(0.2);
  inTime.press('dodge', { dir: STICK.left }).run(0.5);
  inTime.press('fast').run(0.3);
  assert.equal(inTime.e.health, 90 - 10 * C.FLANK.damage);
  assert.equal(inTime.e.state, 'stagger');
  assert.equal(inTime.log.filter((v) => v.type === 'punish').length, 1);
  inTime.run(0.5).press('fast').run(0.3);
  assert.equal(inTime.e.health, 90 - 15 - 10, 'only the first hit gets the bonus');

  const tooLate = duel('axeman', 'overhead');
  tooLate.until(0.2);
  tooLate.press('dodge', { dir: STICK.left }).run(1.2);
  tooLate.press('fast').run(0.3);
  assert.equal(tooLate.e.health, 90 - 10);
  assert.notEqual(tooLate.e.state, 'stagger');
  assert.ok(!tooLate.log.some((v) => v.type === 'punish'));

  const backstep = duel('axeman', 'overhead');
  backstep.until(0.2);
  backstep.press('dodge', { dir: STICK.back }).run(0.5);
  backstep.press('fast').run(0.4);
  assert.ok(!backstep.log.some((v) => v.type === 'punish'), 'a backstep opens nothing');
});

test('sidesteps and backsteps are counted in the stats', () => {
  const D = require('../js/drills.js');
  const stats = D.emptyStats();
  D.recordJudged(stats, { kind: 'heavy', verdict: 'dodged', step: 'side', answer: 'dodge', offsetMs: -100 });
  D.recordJudged(stats, { kind: 'heavy', verdict: 'dodged', step: 'side', answer: 'dodge', offsetMs: -100 });
  D.recordJudged(stats, { kind: 'heavy', verdict: 'dodged', step: 'back', answer: 'dodge', offsetMs: -100 });
  assert.deepEqual(stats.steps, { side: 2, back: 1 });
  assert.deepEqual(D.cleanStats(JSON.parse(JSON.stringify(stats))).steps, { side: 2, back: 1 });
});

test('one action is buffered for 200 ms', () => {
  const d = duel('bandit', 'slash', { lead: 9 });
  d.press('fast').run(0.3);
  d.press('fast').run(0.25);
  assert.equal(d.log.filter((v) => v.type === 'attack').length, 2);
  const e = duel('bandit', 'slash', { lead: 9 });
  e.press('fast').run(0.2);
  e.press('fast').run(0.6);
  assert.equal(e.log.filter((v) => v.type === 'attack').length, 1);
});

// ---- Swords, shield, wraith, signs --------------------------------------------------------------

test('the wrong sword does a quarter of the damage and says which to use', () => {
  const d = duel('drowner', 'claw', { lead: 9, sword: 'steel' });
  d.press('fast').run(0.3);
  assert.equal(d.e.health, 50 - 2.5);
  assert.equal(d.log.find((v) => v.type === 'note').text, 'Silver for monsters. D-pad right.');
  const s = duel('bandit', 'slash', { lead: 9, sword: 'silver' });
  s.press('fast').run(0.3);
  assert.equal(s.e.health, 70 - 2.5);
  assert.equal(s.log.find((v) => v.type === 'note').text, 'Steel for people. D-pad left.');
});

test('sword buttons draw, swap and sheathe; attacking with none draws the last one', () => {
  const d = duel('bandit', 'slash', { lead: 9, sword: 'none' });
  d.press('silver');
  assert.equal(d.p.sword, 'silver');
  d.press('steel');
  assert.equal(d.p.sword, 'steel');
  d.press('steel');
  assert.equal(d.p.sword, 'none');
  d.press('fast');
  assert.equal(d.p.sword, 'steel');
});

const cast = (d, sign, alt = false) => d.press('signCast', { sign, alt }).run(0.2);

test('the shield stops swords from the front until Aard or a counter opens it', () => {
  const d = duel('shieldbearer', 'stab', { lead: 9 });
  d.press('fast').run(0.5);
  assert.equal(d.e.health, 70);
  assert.ok(d.log.some((v) => v.type === 'blocked'));
  cast(d, 'aard');
  assert.equal(d.e.state, 'stagger');
  const after = d.e.health;
  d.run(0.6, STICK.forward).press('fast').run(0.3);
  assert.equal(d.e.health, after - 10);

  const k = duel('shieldbearer', 'stab');
  k.until(0.1);
  k.press('guardDown').run(0.2);
  k.press('fast').run(0.3);
  assert.equal(k.e.health, 70 - 14 - 10);
});

test('a wraith takes a fifth of the damage outside Yrden and all of it inside, at 40% speed', () => {
  const d = duel('wraith', 'ghostslash', { lead: 9 });
  d.press('fast').run(0.2);
  assert.ok(Math.abs(d.e.health - (80 - 2)) < 1e-9);
  const y = duel('wraith', 'ghostslash', { lead: 9 });
  cast(y, 'yrden');
  y.run(0.3);
  assert.equal(y.e.solid, true);
  assert.equal(y.e.slow, 0.4);
  y.press('fast').run(0.3);
  assert.equal(y.e.health, 70);
  y.run(10);
  assert.equal(y.c.zones.length, 0, 'the circle fades after 10 s');
});

test('Quen absorbs exactly one hit', () => {
  const d = duel('bandit', 'twohit');
  cast(d, 'quen');
  d.until(0);
  d.run(1.2);
  assert.deepEqual(d.judged().slice(0, 2).map((j) => j.verdict), ['absorbed', 'hit']);
  assert.equal(d.p.health, 100 - E.ATTACKS.twohit.damage);
});

test('a sign costs the whole bar, which refills in 3.5 s; dodge, roll and block are free', () => {
  const d = duel('bandit', 'slash', { lead: 30 });
  d.e.x = 9;
  d.press('dodge').run(0.5).press('roll').run(0.9).press('guardDown').run(0.3).press('guardUp');
  assert.equal(d.p.stamina, 100);
  cast(d, 'quen');
  assert.ok(d.p.stamina < 1);
  d.run(1);
  d.press('signCast', { sign: 'aard', alt: false }).run(0.2);
  assert.equal(d.log.filter((v) => v.type === 'sign').length, 1, 'refused while the bar is refilling');
  assert.ok(d.log.some((v) => v.type === 'refused'));
  d.run(2.75);
  assert.ok(d.p.stamina > 99.9);
  cast(d, 'aard');
  assert.equal(d.log.filter((v) => v.type === 'sign').length, 2);
});

test('sprint spends stamina', () => {
  const d = duel('bandit', 'slash', { lead: 30 });
  d.press('sprintStart').run(1, STICK.left);
  assert.ok(d.p.stamina < 90);
  assert.ok(d.p.speed > 5);
});

test('Igni burns, and drowners panic for 2.5 s', () => {
  const d = duel('drowner', 'claw', { lead: 9 });
  cast(d, 'igni');
  assert.equal(d.e.state, 'panic');
  const hp = d.e.health;
  d.run(1.2);
  assert.ok(d.e.health < hp);
  assert.equal(d.e.state, 'panic');
  d.run(1.5);
  assert.notEqual(d.e.state, 'panic');
});

test('Axii stuns for 4 s; held, it turns an enemy on its friends', () => {
  const d = duel('bandit', 'slash', { lead: 9 });
  cast(d, 'axii');
  assert.equal(d.e.state, 'stun');
  d.run(3.7);
  assert.equal(d.e.state, 'stun');
  d.run(0.3);
  assert.notEqual(d.e.state, 'stun');

  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const c = C.createCombat({ foes: ['bandit', 'axeman'], rng: C.makeRng(9), tune, lead: 1, attackers: 0, sword: 'steel' });
  c.handle({ type: 'signCast', sign: 'axii', alt: true, dir: none });
  for (let i = 0; i < 6 * 120; i++) c.step();
  const events = c.drain();
  assert.ok(events.some((v) => v.type === 'enemyHit' && v.source === 'friend'));
  assert.ok(!events.some((v) => v.type === 'judged'), 'blows between enemies are not judged');
});

test('held signs: Aard all round, Igni stream, Yrden zaps, Quen bubble', () => {
  const behind = duel('bandit', 'slash', { lead: 9 });
  behind.e.z = -2.5;
  behind.p.lock = null;
  behind.p.h = 0;
  cast(behind, 'aard', true);
  assert.equal(behind.e.state, 'stagger');

  const fire = duel('bandit', 'slash', { lead: 9 });
  cast(fire, 'igni', true);
  fire.run(1);
  assert.equal(fire.p.act, 'stream');
  const hp = fire.e.health;
  assert.ok(hp < 55);
  fire.press('signEnd').run(0.1);
  assert.equal(fire.p.act, 'idle');

  const trap = duel('bandit', 'slash', { lead: 30 });
  cast(trap, 'yrden', true);
  trap.run(3);
  assert.ok(trap.log.filter((v) => v.type === 'zap').length >= 2);

  const bubble = duel('bandit', 'slash');
  bubble.until(0.5);
  bubble.press('signCast', { sign: 'quen', alt: true }).run(0.8);
  assert.equal(bubble.verdict(), 'absorbed');
  assert.equal(bubble.p.health, 100);
});

test('a crossbow bolt does 6 damage and knocks a leap out of the air', () => {
  const d = duel('drowner', 'leap');
  d.until(0.45);
  d.press('quickItem', { item: 'crossbow', aim: false }).run(0.7);
  assert.equal(d.e.health, 44);
  assert.equal(d.judged().length, 0);
  assert.equal(d.log.filter((v) => v.type === 'cancelled').length, 1);
  assert.equal(d.e.state, 'stagger');
});

test('bombs: Samum stuns and Northern Wind freezes everything within 3 m for 2 s; two of each', () => {
  assert.equal(C.BOMBS_EACH, 2);
  for (const [item, name] of [['samum', 'Samum'], ['northern', 'Northern Wind']]) {
    assert.deepEqual([C.BOMB[item].radius, C.BOMB[item].hold], [3, 2]);
    const d = duel('bandit', 'slash', { lead: 60 });
    d.press('quickItem', { item, aim: false }).run(0.9);
    assert.equal(d.e.state, 'stun', `${item} holds the bandit`);
    assert.equal(d.e.frozenUntil > d.c.t, item === 'northern', `${item}: frozen or not`);
    d.run(2);
    assert.notEqual(d.e.state, 'stun', `${item} lets go after 2 s`);
    for (let i = 0; i < 2; i++) d.press('quickItem', { item, aim: false }).run(1.5);
    assert.equal(d.log.filter((v) => v.type === 'boom').length, 2);
    assert.equal(d.e.health, 70 - 2 * C.BOMB[item].damage);
    assert.ok(d.log.some((v) => v.type === 'note' && v.text.includes('No ' + name + ' left')));
    assert.equal(d.p.bombs[item], 0);
    assert.equal(d.p.bombs[item === 'samum' ? 'northern' : 'samum'], 2, 'the other kind is untouched');
  }
});

test('time crawls while the wheel is open, or stops when the setting says Paused', () => {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings(), wheelTime: 'slowed' };
  const c = C.createCombat({ foes: ['bandit'], rng: C.makeRng(1), tune });
  assert.equal(c.timeScale(), 1);
  c.handle({ type: 'wheelOpen', t: 0, pressT: 0, dir: none });
  assert.equal(c.timeScale(), C.WHEEL_SLOW);
  tune.wheelTime = 'paused';
  assert.equal(c.timeScale(), 0);
  c.handle({ type: 'wheelClose', t: 0, pressT: 0, dir: none });
  assert.equal(c.timeScale(), 1);
});

test('potions: 40 health over 5 s, three a fight; one stamina potion', () => {
  const d = duel('bandit', 'slash', { lead: 60 });
  d.p.health = 30;
  d.press('item1').run(2.5);
  assert.ok(Math.abs(d.p.health - 50) < 0.5);
  d.run(2.6);
  assert.ok(Math.abs(d.p.health - 70) < 0.01);
  assert.equal(d.p.potions, 2);
  cast(d, 'quen');
  d.press('item2');
  assert.equal(d.p.stamina, 100);
  assert.equal(d.p.brews, 0);
});

test('lock on, change target, and lose the lock on disengage', () => {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const c = C.createCombat({ foes: ['bandit', 'bandit', 'bandit'], rng: C.makeRng(1), tune, lead: 60 });
  const press = (type, extra) => c.handle(Object.assign({ type, t: 0, pressT: 0, dir: none }, extra));
  press('lock');
  const middle = c.enemies[1];
  assert.equal(c.player.lock, middle.id);
  press('swapTarget', { side: 'left' });
  const left = c.locked();
  assert.ok(left.x > 0, 'facing +z, the player\'s left is +x');
  press('swapTarget', { side: 'right' });
  assert.equal(c.player.lock, middle.id);
  press('disengage');
  assert.equal(c.player.lock, null);
});

// ---- Book-keeping -------------------------------------------------------------------------------

// A clumsy player: presses random things, seeded.
function brawl(level, seed, seconds) {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const rng = C.makeRng(seed);
  const hands = C.makeRng(seed + 100);
  const c = C.createCombat({ foes: level.foes, endless: level.endless, attackers: level.attackers, pause: level.pause, rng, tune });
  const all = [];
  const types = ['fast', 'fast', 'strong', 'dodge', 'roll', 'guardDown', 'guardUp', 'steel', 'silver', 'item1'];
  let stick = none;
  for (let i = 0; i < seconds * 120 && !c.over; i++) {
    if (i % 25 === 0) {
      const dirs = Object.values(STICK);
      stick = dirs[Math.floor(hands() * dirs.length)];
      const r = hands();
      if (r < 0.8) c.handle({ type: types[Math.floor(hands() * types.length)], t: 0, pressT: 0, dir: stick });
      else if (r < 0.9) c.handle({ type: 'signCast', sign: B.SIGNS[Math.floor(hands() * 5)].id, alt: hands() < 0.3, t: 0, pressT: 0, dir: stick });
      else c.handle({ type: 'quickItem', item: ['samum', 'northern', 'crossbow'][Math.floor(hands() * 3)], aim: false, t: 0, pressT: 0, dir: stick });
    }
    c.setMove(stick, 0);
    c.step();
    all.push(...c.drain());
  }
  return { c, all };
}

test('every attack at the player is judged once, or cancelled once, on every level', () => {
  let judged = 0;
  for (const level of E.LEVELS) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { c, all } = brawl(level, seed, 60);
      const open = new Set(c.enemies.filter((e) => e.swing).map((e) => e.swing.id).concat(c.pending.map((s) => s.id)));
      const ended = {};
      for (const v of all) if (v.type === 'judged' || v.type === 'cancelled') ended[v.id] = (ended[v.id] || 0) + 1;
      for (const v of all.filter((x) => x.type === 'windup')) {
        if (open.has(v.id)) continue;
        assert.equal(ended[v.id], 1, `${level.id} seed ${seed}: attack ${v.attack} ended ${ended[v.id]} times`);
      }
      judged += all.filter((v) => v.type === 'judged').length;
      for (const e of c.enemies) assert.ok(Number.isFinite(e.x + e.z + e.h + e.health));
      assert.ok(Number.isFinite(c.player.x + c.player.z + c.player.h));
    }
  }
  assert.ok(judged > 200, `only ${judged} judged`);
});

test('the same seed gives the same fight', () => {
  const a = brawl(E.LEVELS[4], 11, 40), b = brawl(E.LEVELS[4], 11, 40), other = brawl(E.LEVELS[4], 12, 40);
  assert.deepEqual(a.all, b.all);
  assert.notDeepEqual(a.all, other.all);
});

test('frame rate does not change a fight', () => {
  const run = (frame) => {
    const d = duel('bandit', 'slash', { seed: 8 });
    d.c.setMove(none, 0);
    for (let t = 0; t < 6 - 1e-9; t += frame) d.c.advance(frame);
    return d.c.drain().map((v) => [v.type, Math.round(v.t * 120)]);
  };
  assert.deepEqual(run(1 / 60), run(1 / 30));
});

test('group fights never wind up more attacks at once than the level allows', () => {
  for (const level of E.LEVELS.filter((l) => !l.endless)) {
    const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
    const c = C.createCombat({ foes: level.foes, attackers: level.attackers, pause: level.pause, rng: C.makeRng(2), tune });
    let most = 0;
    for (let i = 0; i < 40 * 120 && !c.over; i++) {
      c.player.health = 100;
      c.step();
      most = Math.max(most, c.enemies.filter((e) => e.swing).length);
    }
    assert.ok(most >= 1 && most <= level.attackers, `${level.id}: ${most}`);
  }
});

test('three quick hits still bring an answer at once, whatever the pause between attacks', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const d = duel('bandit', 'slash', { seed, lead: 0.2 });
    d.e.nextAt = 0;
    d.run(1.5);
    for (let i = 0; i < 4 && !d.e.swing; i++) d.press('fast').run(0.45);
    let waited = 0;
    while (!d.e.swing && waited < 2) { d.tick(); waited += 1 / 120; }
    assert.ok(waited < 0.35, `seed ${seed}: it waited ${waited.toFixed(2)} s`);
  }
});

test('two bandits keep no fixed beat or turn order', () => {
  const lv = E.LEVELS.find((l) => l.id === 'l2');
  const gaps = [];
  let same = 0, other = 0;
  for (const seed of [1, 2, 3, 4]) {
    const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
    const c = C.createCombat({ foes: lv.foes, attackers: lv.attackers, pause: lv.pause, rng: C.makeRng(seed), tune, training: true });
    let last = null;
    const impactAt = {};
    for (let i = 0; i < 60 * 120; i++) {
      c.step();
      for (const v of c.drain()) {
        if (v.type === 'impact') impactAt[v.enemy] = v.t;
        // The second blow of a double slash follows the first at once; that is the attack, not the rhythm.
        if (v.type !== 'windup' || impactAt[v.enemy] === v.t) continue;
        if (last) {
          gaps.push(v.t - last.t);
          if (v.enemy === last.enemy) same++;
          else other++;
        }
        last = v;
      }
    }
  }
  const spread = Math.max(...gaps) - Math.min(...gaps);
  assert.ok(spread > 1.2, `gaps only spread over ${spread.toFixed(2)} s`);
  const buckets = {};
  for (const g of gaps) buckets[Math.round(g * 10)] = (buckets[Math.round(g * 10)] || 0) + 1;
  assert.ok(Math.max(...Object.values(buckets)) < gaps.length * 0.2, 'no gap length should dominate');
  assert.ok(same >= gaps.length * 0.1 && other >= gaps.length * 0.3, `same bandit ${same} times, the other ${other}`);
});

test('reactions: 20 attacks of the chosen kinds, faster after clean answers, slower after misses', () => {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const go = (kinds, skill) => {
    const r = C.createReactions({ kinds, rng: C.makeRng(5), tune });
    const c = r.combat;
    const used = new Set();
    for (let i = 0; i < 400 * 120 && !r.done; i++) {
      const e = c.enemies[0];
      if (skill && e && e.swing && e.swing.state === 'wind' && !e.swing.seen && c.timeToImpact(e.swing) < 0.12) {
        e.swing.seen = true;
        const type = { parry: 'guardDown', heavy: 'dodge', wide: 'roll' }[e.swing.kind];
        c.handle({ type, t: 0, pressT: 0, dir: none });
        if (type === 'guardDown') c.handle({ type: 'guardUp', t: 0, pressT: 0, dir: none });
      }
      c.setMove(none, 0);
      c.step();
      const ev = c.drain();
      ev.forEach((v) => v.type === 'judged' && used.add(v.kind));
      r.react(ev);
    }
    assert.equal(r.done, true);
    return { r: r.results(), used: [...used].sort(), scale: c.windScale };
  };
  const good = go(['parry', 'heavy', 'wide'], true);
  assert.equal(good.r.total, 20);
  assert.deepEqual(good.used, ['heavy', 'parry', 'wide']);
  assert.ok(good.r.share >= 0.95, `share ${good.r.share}`);
  assert.ok(good.scale < 0.6);
  const bad = go(['parry'], false);
  assert.deepEqual(bad.used, ['parry']);
  assert.equal(bad.r.good, 0);
  assert.equal(bad.scale, 1.15);
});

// The camera behind the player looking at the enemy, as the lock-on camera keeps it, so "left" on the stick is sideways.
const cameraOn = (c) => (c.enemies[0] ? Math.atan2(c.enemies[0].x - c.player.x, c.enemies[0].z - c.player.z) : 0);

// A Reactions session to the end. `player` is 'perfect' (the right answer 0.12 s before each impact),
// 'blocker' (holds guard all along) or 'idle' (never presses anything).
function reactions(kinds, seed, player) {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const r = C.createReactions({ kinds, rng: C.makeRng(seed), tune });
  const c = r.combat;
  if (player === 'blocker') c.handle({ type: 'guardDown', t: 0, pressT: 0, dir: none });
  for (let i = 0; i < 400 * 120 && !r.done; i++) {
    const e = c.enemies[0];
    if (player === 'perfect' && e && e.swing && e.swing.state === 'wind' && !e.swing.seen && c.timeToImpact(e.swing) < 0.12) {
      e.swing.seen = true;
      const type = { parry: 'guardDown', heavy: 'dodge', wide: 'roll' }[e.swing.kind];
      c.handle({ type, t: 0, pressT: 0, dir: none });
      if (type === 'guardDown') c.handle({ type: 'guardUp', t: 0, pressT: 0, dir: none });
    }
    c.setMove(none, 0);
    c.step();
    r.react(c.drain());
  }
  return r;
}

test('reactions mix the chosen kinds evenly, never three alike running, and every attack can be answered', () => {
  for (const kinds of [['parry', 'heavy', 'wide'], ['parry', 'wide'], ['heavy', 'wide']]) {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const player of ['perfect', 'blocker', 'idle']) {
        const r = reactions(kinds, seed, player);
        const at = `${kinds.join('+')} seed ${seed} ${player}`;
        assert.equal(r.done, true, at);
        const seq = r.list.map((j) => j.kind);
        assert.equal(seq.length, 20, at);
        for (let i = 2; i < seq.length; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), `${at}: ${seq.join(' ')}`);
        // A double slash that isn't countered brings two at once, so counts may then be two apart, never more.
        const n = kinds.map((k) => seq.filter((x) => x === k).length);
        assert.ok(Math.max(...n) - Math.min(...n) <= (player === 'perfect' ? 1 : 2), `${at}: ${n}`);
        if (player === 'perfect') {
          const bad = r.list.filter((j) => !['counter', 'dodged', 'rolled'].includes(j.verdict));
          assert.deepEqual(bad.map((j) => `${j.kind} ${j.verdict}`), [], at);
        }
      }
    }
  }
  // Sidestep and strike: a perfect player dodges sideways past each heavy swing, then hits the open side.
  for (const kinds of [['flank'], ['parry', 'flank']]) {
    for (const seed of [1, 2, 3]) {
      const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
      const r = C.createReactions({ kinds, rng: C.makeRng(seed), tune });
      const c = r.combat;
      let strikeAt = Infinity;
      for (let i = 0; i < 400 * 120 && !r.done; i++) {
        const e = c.enemies[0];
        if (e && e.swing && e.swing.state === 'wind' && !e.swing.seen && c.timeToImpact(e.swing) < 0.12) {
          e.swing.seen = true;
          if (e.swing.kind === 'parry') {
            c.handle({ type: 'guardDown', t: 0, pressT: 0, dir: none });
            c.handle({ type: 'guardUp', t: 0, pressT: 0, dir: none });
          } else c.handle({ type: 'dodge', t: 0, pressT: 0, dir: STICK.left });
        }
        if (c.t >= strikeAt) {
          strikeAt = Infinity;
          c.handle({ type: 'fast', t: 0, pressT: 0, dir: none });
        }
        c.setMove(none, cameraOn(c));
        c.step();
        const ev = c.drain();
        if (ev.some((v) => v.type === 'flank')) strikeAt = c.t + 0.3;
        r.react(ev);
      }
      const at = `${kinds.join('+')} seed ${seed}`;
      assert.equal(r.done, true, at);
      assert.deepEqual(r.list.filter((j) => !['counter', 'punished'].includes(j.verdict)).map((j) => `${j.kind} ${j.verdict}`), [], at);
      assert.ok(r.list.some((j) => j.kind === 'flank'), at);
      assert.equal(r.results().share, 1, at);
    }
  }
  // Sidestepping without the strike, or dodging back, is not the clean answer.
  for (const [dir, strike, verdict] of [['left', false, 'sidestepped'], ['back', true, 'backstepped'], ['roll', true, 'rolledaway']]) {
    const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
    const r = C.createReactions({ kinds: ['flank'], rng: C.makeRng(4), tune, count: 3 });
    const c = r.combat;
    let strikeAt = Infinity;
    for (let i = 0; i < 200 * 120 && !r.done; i++) {
      const e = c.enemies[0];
      if (e && e.swing && e.swing.state === 'wind' && !e.swing.seen && c.timeToImpact(e.swing) < 0.12) {
        e.swing.seen = true;
        if (dir === 'roll') c.handle({ type: 'roll', t: 0, pressT: 0, dir: STICK.left });
        else c.handle({ type: 'dodge', t: 0, pressT: 0, dir: STICK[dir] });
        if (strike) strikeAt = c.t + 0.5;
      }
      if (c.t >= strikeAt) {
        strikeAt = Infinity;
        c.handle({ type: 'fast', t: 0, pressT: 0, dir: none });
      }
      c.setMove(none, cameraOn(c));
      c.step();
      r.react(c.drain());
    }
    assert.deepEqual(r.list.map((j) => j.verdict), [verdict, verdict, verdict], dir);
    assert.equal(r.results().good, 0);
    if (dir === 'roll') assert.equal(r.list[0].advice, 'A roll takes you out of reach. Sidestep with B, then hit its side.');
    if (dir === 'back') assert.equal(r.list[0].advice, 'Dodged back. Sidestep, then hit its side.');
  }
  const one = reactions(['parry'], 3, 'perfect');
  assert.equal(one.list.length, 20);
  assert.ok(one.list.every((j) => j.kind === 'parry' && j.verdict === 'counter'));
});

test('heavy swings in Reactions: one setting, Off, Dodge or Sidestep and strike, never both answers at once', () => {
  assert.deepEqual(E.HEAVY.map((h) => h.name), ['Off', 'Dodge', 'Sidestep and strike']);
  let kinds = ['parry', 'heavy', 'wide'];
  assert.equal(E.heavyMode(kinds), 'heavy');
  kinds = E.nextHeavy(kinds);
  assert.deepEqual(kinds, ['parry', 'wide', 'flank']);
  assert.equal(E.heavyMode(kinds), 'flank');
  kinds = E.nextHeavy(kinds);
  assert.deepEqual(kinds, ['parry', 'wide']);
  assert.equal(E.heavyMode(kinds), 'off');
  kinds = E.nextHeavy(kinds);
  assert.deepEqual(kinds, ['parry', 'heavy', 'wide']);
  // With nothing else on, Off is skipped: something has to swing.
  assert.deepEqual(E.nextHeavy(['flank']), ['heavy']);
  // Old or odd lists are made valid: unknown ids dropped, both heavy answers become the sidestep one, never empty.
  assert.deepEqual(E.cleanKinds(['parry', 'heavy', 'wide', 'flank']), ['parry', 'wide', 'flank']);
  assert.deepEqual(E.cleanKinds(['heavy', 'lunge']), ['heavy']);
  assert.deepEqual(E.cleanKinds([]), ['parry', 'heavy', 'wide']);
  assert.deepEqual(E.cleanKinds(undefined), ['parry', 'heavy', 'wide']);
});

test('advice uses remapped buttons', () => {
  const bindings = B.rebind(B.defaultBindings(), 'dodge', 5);
  const d = duel('axeman', 'sweep', { tune: { counterWindow: 0.4, bindings } });
  d.until(0.1);
  d.press('guardDown').run(0.3);
  assert.equal(d.judged()[0].advice, 'That swing can\'t be parried. Dodge with RB.');
});

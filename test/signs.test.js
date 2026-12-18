'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/bindings.js');
const D = require('../js/drills.js');
const C = require('../js/combat.js');
const S = require('../js/signs.js');

const settings = (over) => Object.assign(B.defaultSettings(), over);

// Flicks with a fixed first sign: rng chosen so the weighted pick lands where the test wants.
function flicks(over = {}) {
  const stats = D.emptyStats();
  const f = S.createFlicks({ settings: settings(over.settings), stats, rng: C.makeRng(over.seed || 1), now: 0, length: over.length });
  return { f, stats };
}

// The right answer in Wheel mode: open, pick, let go, cast.
function answer(f, t, sign, { open = 100, pick = 500, cast = 700 } = {}) {
  f.handle({ type: 'wheelOpen' }, t + open);
  f.handle({ type: 'wheelClose', chose: sign, cancelled: false }, t + pick);
  return f.handle({ type: 'signCast', sign }, t + cast);
}

test('flicks: wheel open to choice is the select time, prompt to cast is the cast time', () => {
  const { f, stats } = flicks();
  const sign = f.sign;
  assert.equal(answer(f, 0, sign), 'right');
  assert.deepEqual(f.log[0], { sign, clean: true, selectMs: 400, castMs: 700, wrong: [] });
  assert.deepEqual(stats.signs[sign].select, [400]);
  assert.deepEqual(stats.signs[sign].cast, [700]);
});

test('flicks: a wrong pick names the slot chosen and where the sign is; the rep is no longer clean', () => {
  const { f, stats } = flicks();
  const want = f.sign;
  const other = B.SIGNS.find((s) => s.id !== want).id;
  f.handle({ type: 'wheelOpen' }, 100);
  assert.equal(f.handle({ type: 'wheelClose', chose: other, cancelled: false }, 400), 'wrong');
  assert.equal(f.message, `That was ${B.SIGN_BY_ID[other].name}. ${B.SIGN_BY_ID[want].name} is at ${S.where(want)}.`);
  assert.equal(f.hint, true);
  assert.equal(f.handle({ type: 'wheelClose', chose: 'crossbow', cancelled: false }, 600), 'wrong');
  assert.match(f.message, /^That was the crossbow\./);
  assert.equal(f.handle({ type: 'wheelClose', chose: null, cancelled: false }, 800), 'wrong');
  assert.match(f.message, /^That was the empty slot\./);
  assert.equal(f.handle({ type: 'wheelClose', chose: null, cancelled: true }, 900), null, 'closing with B is not a pick');
  assert.equal(answer(f, 1000, want), 'right');
  assert.equal(f.log[0].clean, false);
  assert.deepEqual(stats.signs[want].wrong, { [other]: 1, crossbow: 1, empty: 1 });
});

test('flicks: casting the wrong sign says what was cast and how to get the right one', () => {
  const { f } = flicks();
  const want = f.sign;
  const other = B.SIGNS.find((s) => s.id !== want).id;
  assert.equal(f.handle({ type: 'signCast', sign: other }, 300), 'wrong');
  assert.equal(f.message, `That cast ${B.SIGN_BY_ID[other].name}. Pick ${B.SIGN_BY_ID[want].name} on the wheel first, at ${S.where(want)}.`);
  const quick = flicks({ settings: { castMode: 'quick' } }).f;
  const w2 = quick.sign;
  const o2 = B.SIGNS.find((s) => s.id !== w2).id;
  quick.handle({ type: 'signCast', sign: o2 }, 300);
  assert.match(quick.message, new RegExp(`${B.SIGN_BY_ID[w2].name} is RT \\+ `));
});

test('the wheel positions named in feedback are the game\'s', () => {
  assert.deepEqual(['igni', 'axii', 'aard', 'yrden', 'quen'].map(S.where), ['12 o\'clock', '1:30 o\'clock', '3 o\'clock', '9 o\'clock', '10:30 o\'clock']);
});

test('flicks: the slot stops pulsing after three clean picks under 1.5 s, and a mistake brings it back', () => {
  const stats = D.emptyStats();
  const id = 'igni';
  assert.equal(S.needsHint(stats, id), true);
  // Simulate the sign coming up four times: three fast and clean, then one with a wrong pick.
  for (let i = 0; i < 3; i++) {
    const f = S.createFlicks({ settings: settings(), stats, rng: () => 0, now: 0, length: 1 });
    f.sign = id;
    answer(f, 0, id, { open: 50, pick: 900, cast: 1100 });
  }
  assert.equal(S.needsHint(stats, id), false);
  const slow = S.createFlicks({ settings: settings(), stats, rng: () => 0, now: 0, length: 1 });
  slow.sign = id;
  slow.handle({ type: 'wheelClose', chose: 'quen', cancelled: false }, 300);
  answer(slow, 400, id);
  assert.equal(S.needsHint(stats, id), true);
  // Slow but clean also keeps the hint.
  const st2 = D.emptyStats();
  for (let i = 0; i < 3; i++) {
    const f = S.createFlicks({ settings: settings(), stats: st2, rng: () => 0, now: 0, length: 1 });
    f.sign = id;
    answer(f, 0, id, { open: 100, pick: 1800, cast: 2000 });
  }
  assert.equal(S.needsHint(st2, id), true);
});

test('flicks: weak signs come up more, never the same twice running, and a set is 15', () => {
  const stats = D.emptyStats();
  for (const s of B.SIGNS) S.record(stats, s.id, { clean: true, selectMs: 600, castMs: 900 });
  for (let i = 0; i < 6; i++) S.record(stats, 'yrden', { clean: false, selectMs: 2500, castMs: 3000, wrong: ['quen'] });
  const rng = C.makeRng(9);
  const count = {};
  let last = null;
  for (let i = 0; i < 2000; i++) {
    const id = S.pickSign(stats, rng, last);
    assert.notEqual(id, last);
    count[id] = (count[id] || 0) + 1;
    last = id;
  }
  for (const s of B.SIGNS) if (s.id !== 'yrden') assert.ok(count.yrden > count[s.id] * 1.5, `yrden ${count.yrden} vs ${s.id} ${count[s.id]}`);

  const { f } = flicks();
  let t = 0;
  while (!f.done) {
    answer(f, t, f.sign);
    t += 2000;
    f.tick(t);
  }
  assert.equal(f.log.length, 15);
  const r = f.results();
  assert.equal(r.total, 15);
  assert.equal(r.accuracy, 1);
  assert.equal(r.selectMs, 400);
});

test('read the fight: every situation comes up before any repeats, never twice running', () => {
  const plan = S.order(C.makeRng(3), 15);
  assert.equal(plan.length, 15);
  for (let i = 0; i < 15; i += 5) assert.equal(new Set(plan.slice(i, i + 5).map((s) => s.id)).size, 5);
  for (let i = 1; i < 15; i++) assert.notEqual(plan[i].id, plan[i - 1].id);
});

test('read the fight: right sign, wrong sign, and too late, each with its reason', () => {
  const stats = D.emptyStats();
  const r = S.createRead({ stats, rng: C.makeRng(4), length: 3 });
  const a = r.next(0);
  const right = r.cast(a.sign, 1200);
  assert.deepEqual([right.verdict, right.ms, right.says], ['right', 1200, a.says]);
  assert.equal(r.cast('igni', 1300), right, 'only the first cast counts');
  const b = r.next(2000);
  const other = B.SIGNS.find((s) => s.id !== b.sign).id;
  const wrong = r.cast(other, 2500);
  assert.equal(wrong.verdict, 'wrong');
  assert.equal(wrong.head, 'That was ' + B.SIGN_BY_ID[other].name);
  assert.equal(wrong.says, 'Use ' + B.SIGN_BY_ID[b.sign].name + '. ' + b.says);
  const c = r.next(4000);
  const late = r.late(7000);
  assert.equal(late.verdict, 'late');
  assert.equal(late.says, 'Cast ' + B.SIGN_BY_ID[c.sign].name + ' before it attacks. ' + c.says);
  assert.equal(r.next(8000), null);
  assert.equal(r.done, true);
  const res = r.results();
  assert.deepEqual([res.total, res.right, res.late, res.castMs], [3, 1, 1, 1200]);
  assert.deepEqual(res.wrong, [{ want: b.sign, got: other, n: 1 }]);
  assert.equal(stats.signs[a.sign].recent.slice(-1)[0], 1);
  assert.equal(stats.signs[b.sign].wrong[other], 1);
});

test('read the fight: the same wrong pick twice is one line with a count', () => {
  const r = S.createRead({ stats: D.emptyStats(), rng: C.makeRng(4), length: 15 });
  const seen = {};
  for (let i = 0; i < 15; i++) {
    const sit = r.next(i * 1000);
    const other = sit.sign === 'aard' ? 'igni' : 'aard';
    r.cast(other, i * 1000 + 500);
    seen[sit.sign + '|' + other] = (seen[sit.sign + '|' + other] || 0) + 1;
  }
  const out = r.results().wrong;
  assert.equal(out.length, Object.keys(seen).length);
  for (const w of out) assert.equal(w.n, seen[w.want + '|' + w.got]);
  assert.ok(out.every((w, i) => i === 0 || out[i - 1].n >= w.n), 'most frequent first');
});

test('under pressure: the other enemy\'s blows are judged alongside the sign', () => {
  const r = S.createRead({ stats: D.emptyStats(), rng: C.makeRng(4), pressure: true, length: 2 });
  const a = r.next(0);
  r.defend('counter');
  r.defend('hit');
  r.defend('dodged');
  const res = r.cast(a.sign, 900);
  assert.deepEqual(res.guard, { good: 2, bad: 1 });
  r.defend('hit'); // after the rep is decided: not counted
  r.next(2000);
  r.late(5000);
  const out = r.results();
  assert.equal(out.stage, 'pressure');
  assert.deepEqual([out.guardGood, out.guardBad], [2, 1]);
});

test('the Signs summary gives each sign its right rate, times and most common wrong pick', () => {
  const stats = D.emptyStats();
  S.record(stats, 'aard', { clean: true, selectMs: 500, castMs: 800 });
  S.record(stats, 'aard', { clean: false, selectMs: 900, castMs: 1500, wrong: ['igni'] });
  S.record(stats, 'aard', { clean: false, castMs: 1300, wrong: ['igni', 'quen'] });
  const [aard] = S.summary(stats);
  assert.deepEqual(aard, { id: 'aard', n: 3, right: 1 / 3, selectMs: 700, castMs: 1300, wrong: 'igni', wrongN: 2 });
  assert.deepEqual(D.cleanStats(JSON.parse(JSON.stringify(stats))).signs, stats.signs);
  stats.signRuns.flicks = { accuracy: 0.8, castMs: 900 };
  assert.deepEqual(D.cleanStats(JSON.parse(JSON.stringify(stats))).signRuns, { flicks: { accuracy: 0.8, castMs: 900 } }, 'the last score per stage survives a reload');
});

test('flicks in Quick mode: the sign button on its own is not the chord', () => {
  const { f, stats } = flicks({ settings: { castMode: 'quick' } });
  const want = f.sign;
  assert.equal(f.handle({ type: 'signCast', sign: want, lone: true }, 300), 'wrong', 'even when the wheel had that sign picked');
  assert.equal(f.message, `That was RT on its own. ${B.SIGN_BY_ID[want].name} is RT + ${B.nameOf(B.defaultBindings(), B.SIGN_BY_ID[want].action)}.`);
  assert.equal(f.handle({ type: 'signCast', sign: want }, 600), 'right');
  assert.equal(f.log[0].clean, false);
  assert.equal(stats.signs[want].recent[0], 0);
  // In Wheel mode the same lone cast is simply how a sign is cast.
  const w = flicks();
  assert.equal(answer(w.f, 0, w.f.sign), 'right');
});

// Each situation's reason must be what the sim does when that sign is cast.
test('each situation\'s sign does what its reason says', () => {
  const tune = { counterWindow: 0.4, bindings: B.defaultBindings() };
  const none = { x: 0, y: 0, mag: 0 };
  const stage = (foes) => {
    const c = C.createCombat({ foes, rng: C.makeRng(2), tune, training: true, lead: 30 });
    c.player.x = c.player.z = 0;
    c.player.h = 0;
    c.enemies.forEach((e, i) => { e.x = (i - (foes.length - 1) / 2) * 1.2; e.z = 3; e.h = Math.PI; });
    return c;
  };
  const cast = (c, sign) => {
    c.handle({ type: 'signCast', sign, alt: false, t: 0, pressT: 0, dir: none });
    for (let i = 0; i < 40; i++) { c.setMove(none, 0); c.step(); }
  };
  const sit = (id) => S.SITUATIONS.find((s) => s.id === id);

  let c = stage(sit('shield').foes);
  assert.equal(c.enemies[0].openUntil <= c.t, true, 'the shield starts up');
  cast(c, sit('shield').sign);
  assert.ok(c.enemies[0].openUntil > c.t, 'Aard opened the shield');

  c = stage(sit('wraith').foes);
  assert.equal(c.enemies[0].solid, false);
  c.player.z = 1.5;
  cast(c, sit('wraith').sign);
  assert.equal(c.enemies[0].solid, true, 'inside Yrden the wraith is solid');

  c = stage(sit('drowners').foes);
  cast(c, sit('drowners').sign);
  assert.ok(c.enemies.filter((e) => e.state === 'panic').length >= 2, 'Igni made the drowners panic');

  c = stage(sit('axeman').foes);
  cast(c, sit('axeman').sign);
  assert.ok(c.player.quenUntil > c.t, 'Quen is up');

  c = stage(sit('bandit').foes);
  cast(c, sit('bandit').sign);
  assert.equal(c.enemies[0].state, 'stun', 'Axii took the bandit out');
});

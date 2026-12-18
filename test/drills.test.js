'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/bindings.js');
const D = require('../js/drills.js');
const { LEVELS } = require('../js/enemies.js');
const { rig } = require('./helpers.js');

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const setup = (set, over = {}, stats = D.emptyStats()) => {
  const settings = Object.assign(B.defaultSettings(), over);
  return { settings, stats, drill: D.createDrill({ set, settings, stats, rng: seeded(7), now: 0, length: over.length || 30 }) };
};

// The event that answers a step correctly.
function answer(step, t) {
  const DIR = { forward: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
  const [x, y] = DIR[step.dir] || [0, 0];
  const ev = { t, pressT: t, dir: { x, y, mag: Math.hypot(x, y) } };
  const k = D.KEYS[step.key];
  if (k.sign) return { ...ev, type: 'signCast', sign: k.sign, alt: !!k.alt };
  const types = { counter: 'guardTap', block: 'guardHold', quick: 'quickItem', wheel: 'wheelOpen' };
  return { ...ev, type: types[step.key] || step.key, aim: false };
}

// Answers until the drill is done. ms is how long each answer takes.
function play(drill, ms = 500, wrongKey = null) {
  let t = 0;
  const seen = [];
  while (!drill.done) {
    seen.push(drill.prompt.id);
    const prompt = drill.prompt;
    while (drill.prompt === prompt && !drill.waiting) {
      t += ms;
      if (drill.step.key === wrongKey) drill.handle({ type: 'roll', t, pressT: t, dir: { x: 0, y: 1, mag: 1 } }, t);
      t += 1;
      drill.handle(answer(drill.step, t), t);
    }
    t += 600;
    drill.tick(t);
  }
  return seen;
}

for (const set of D.SETS) {
  for (const castMode of ['wheel', 'quick']) {
    test(`${set.name} (${castMode}): 30 prompts, never the same one twice running`, () => {
      const { drill } = setup(set.id, { castMode });
      const seen = play(drill);
      assert.equal(seen.length, 30);
      for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
      assert.equal(drill.results().accuracy, 1);
    });
  }
}

test('a wrong press says what was pressed and what was wanted', () => {
  const s = B.defaultSettings();
  const say = (want, got, set = s) => D.wrongMessage(want, got, set);
  assert.equal(say({ key: 'dodge', dir: null }, { key: 'roll' }), 'That was A, Roll. Dodge is B.');
  assert.equal(say({ key: 'counter' }, { key: 'block' }), 'That was LT held down, Block. Counter is a tap of LT.');
  assert.equal(say({ key: 'dodge', dir: 'left' }, { key: 'dodge', dir: 'right' }), 'That was Dodge right. Push the left stick left, then press B.');
  assert.equal(say({ key: 'dodge', dir: 'left' }, { key: 'dodge', dir: null }), 'That was Dodge with no direction. Push the left stick left, then press B.');
  assert.equal(say({ key: 'aard' }, { key: 'igni' }, { ...s, castMode: 'quick' }), 'That was RT + LT, Igni. Aard is RT + A.');
  const remapped = { ...s, bindings: B.rebind(s.bindings, 'dodge', 5) };
  assert.equal(say({ key: 'dodge' }, { key: 'roll' }, remapped), 'That was A, Roll. Dodge is RB.');
  // A wrong button on a prompt with a direction keeps the direction.
  assert.equal(say({ key: 'roll', dir: 'back' }, { key: 'fast' }), 'That was X, Fast attack. Roll back is A with the stick pulled back.');
  assert.equal(say({ key: 'dodge', dir: 'left' }, { key: 'roll', dir: 'left' }), 'That was A, Roll. Dodge left is B with the stick pushed left.');
  // Wheel mode: the right sign was picked, but tapped instead of held, or the other way round.
  assert.equal(say({ key: 'igni-alt' }, { key: 'igni' }), 'Hold RT for the alternate Igni.');
  assert.equal(say({ key: 'igni' }, { key: 'igni-alt' }), 'Tap RT for Igni. Holding it casts the alternate.');
  assert.equal(say({ key: 'igni-alt' }, { key: 'aard' }), 'That was RT, Aard. For Igni, hold LB, pick it, then hold RT.');
});

test('quick mode call-outs: the sign button on its own is not the chord, even for the sign it casts', () => {
  const settings = Object.assign(B.defaultSettings(), { castMode: 'quick' });
  const stats = D.emptyStats();
  const drill = D.createDrill({ set: 'signs', settings, stats, rng: () => 0, now: 0 });
  const key = drill.step.key;
  const sign = D.KEYS[key].sign;
  const zero = { x: 0, y: 0, mag: 0 };
  assert.equal(drill.handle({ type: 'signCast', sign, alt: !!D.KEYS[key].alt, lone: true, t: 10, pressT: 10, dir: zero }, 10), 'wrong');
  assert.equal(drill.message, D.loneMessage(key, settings));
  assert.match(drill.message, /^That was RT on its own, which casts the sign picked on the wheel\. /);
  assert.equal(drill.handle({ type: 'signCast', sign, alt: !!D.KEYS[key].alt, t: 20, pressT: 20, dir: zero }, 20), 'right');
});

test('a wrong press keeps the prompt up, shows the hint and counts once', () => {
  const { drill, stats } = setup('core');
  const key = drill.step.key;
  const other = key === 'fast' ? 'strong' : 'fast';
  const ev = { type: other, t: 10, pressT: 10, dir: { x: 0, y: 0, mag: 0 } };
  assert.equal(drill.handle(ev, 10), 'wrong');
  assert.equal(drill.handle({ ...ev, pressT: 20 }, 20), 'wrong');
  assert.equal(drill.hint, true);
  assert.equal(stats.actions[key].recent.length, 1);
  assert.deepEqual(stats.mixups, [[key, other]]);
  assert.equal(drill.handle(answer(drill.step, 400), 400), 'right');
  assert.equal(drill.results().accuracy, 0);
});

test('a press that began before the prompt appeared is not an answer', () => {
  const { drill } = setup('core');
  assert.equal(drill.handle({ type: 'roll', t: 5, pressT: -50, dir: { x: 0, y: 0, mag: 0 } }, 5), null);
});

test('hints: shown at once, delayed after three clean fast answers, back after a mistake', () => {
  const stats = D.emptyStats();
  const { drill } = setup('core', {}, stats);
  assert.equal(drill.hint, true, 'new action: glyph at once');

  for (const key of Object.keys(D.KEYS)) for (let i = 0; i < 3; i++) D.recordRight(stats, key, 899, 900);
  const faded = setup('core', {}, stats).drill;
  assert.equal(faded.hint, false);
  faded.tick(1499);
  assert.equal(faded.hint, false);
  faded.tick(1500);
  assert.equal(faded.hint, true);

  for (const key of Object.keys(D.KEYS)) D.recordMistake(stats, key, 'fast');
  assert.equal(setup('core', {}, stats).drill.hint, true);

  const slow = D.emptyStats();
  for (const key of Object.keys(D.KEYS)) for (let i = 0; i < 3; i++) D.recordRight(slow, key, 901, 900);
  assert.equal(setup('core', {}, slow).drill.hint, true, 'slow answers do not fade the hint');
});

test('adaptive picking favours actions that are missed or slow', () => {
  const settings = B.defaultSettings();
  const stats = D.emptyStats();
  for (const key of ['fast', 'strong', 'dodge', 'roll', 'counter', 'block']) for (let i = 0; i < 10; i++) D.recordRight(stats, key, 400, 900);
  for (let i = 0; i < 10; i++) D.recordMistake(stats, 'dodge', 'roll');
  const slow = D.emptyStats();
  for (const key of ['fast', 'strong', 'dodge', 'roll', 'counter', 'block']) for (let i = 0; i < 10; i++) D.recordRight(slow, key, key === 'block' ? 2000 : 400, 900);

  const share = (st, want) => {
    const rng = seeded(3);
    const prompts = D.buildPrompts('core');
    let last = null, hits = 0;
    for (let i = 0; i < 2000; i++) {
      const p = D.pick(prompts, st, settings, rng, last);
      assert.notEqual(p.id, last);
      last = p.id;
      if (p.steps[0].key === want) hits++;
    }
    return hits / 2000;
  };
  assert.ok(share(stats, 'dodge') > 2 * share(stats, 'fast'));
  assert.ok(share(slow, 'block') > 1.5 * share(slow, 'fast'));
});

test('results list accuracy, median, slowest and mixed-up pairs', () => {
  const { drill } = setup('core');
  play(drill, 400, 'dodge');
  const r = drill.results();
  assert.equal(r.total, 30);
  assert.ok(r.accuracy < 1 && r.accuracy > 0);
  assert.ok(r.medianMs > 390 && r.medianMs < 420);
  assert.deepEqual([r.mixups[0].a, r.mixups[0].b], ['dodge', 'roll']);
  assert.ok(r.slowest.length > 0);
});

test('wheel mode: opening the wheel is part of a sign, not a mistake', () => {
  const { drill, stats } = setup('signs');
  const zero = { x: 0, y: 0, mag: 0 };
  assert.equal(drill.handle({ type: 'wheelOpen', t: 5, pressT: 5, dir: zero }, 5), null);
  assert.equal(drill.handle({ type: 'wheelClose', t: 50, pressT: 5, dir: zero }, 50), null);
  assert.equal(drill.handle(answer(drill.step, 90), 90), 'right');
  assert.equal(stats.mixups.length, 0);
});

test('sequences: striking before LT is fully released still counts as counter, then strike', () => {
  const settings = B.defaultSettings();
  const stats = D.emptyStats();
  let drill, seed = 1;
  do drill = D.createDrill({ set: 'sequences', settings, stats, rng: seeded(seed++), now: 0 });
  while (drill.prompt.id !== 'seq-counter');
  const zero = { x: 0, y: 0, mag: 0 };
  drill.handle({ type: 'guardDown', t: 300, pressT: 300, dir: zero }, 300);
  assert.equal(drill.handle({ type: 'strong', t: 420, pressT: 420, dir: zero }, 420), 'right');
  assert.equal(stats.mixups.length, 0);
});

test('real pad input answers a core set end to end', () => {
  const r = rig();
  const stats = D.emptyStats();
  const drill = D.createDrill({ set: 'core', settings: r.settings, stats, rng: seeded(5), now: r.now });
  const BTN = { fast: 'X', strong: 'Y', dodge: 'B', roll: 'A', counter: 'LT', block: 'LT' };
  const DIR = { forward: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
  const feed = (ms) => { r.clear().run(ms); for (const e of r.log) drill.handle(e, r.now); drill.tick(r.now); };
  while (!drill.done) {
    const s = drill.step;
    r.stick(...(DIR[s.dir] || [0, 0]));
    feed(300);
    r.down(BTN[s.key]);
    feed(s.key === 'block' ? 260 : 60);
    r.up(BTN[s.key]);
    feed(20);
    feed(600);
  }
  assert.equal(drill.results().accuracy, 1);
});

test('saved stats survive damage', () => {
  assert.deepEqual(D.cleanStats('x'), D.emptyStats());
  const s = D.cleanStats({ version: 1, mixups: [['dodge', 'roll'], ['nope', 'roll'], 4], offsets: [1, 'a'], actions: { fast: null, dodge: { recent: [1], times: [300] } } });
  assert.deepEqual(s.mixups, [['dodge', 'roll']]);
  assert.deepEqual(s.offsets, [1]);
  assert.deepEqual(Object.keys(s.actions), ['dodge']);
});

test('the suggested next step follows the stats', () => {
  const settings = B.defaultSettings();
  const s = D.emptyStats();
  const next = () => D.suggest(s, settings, LEVELS);
  assert.equal(next().go, 'check');
  s.checked = true;
  assert.equal(next().set, 'core');
  s.sets.core = 1;
  for (let i = 0; i < 3; i++) D.recordMistake(s, 'dodge', 'roll');
  assert.equal(next().text, 'You mix up Dodge and Roll. Do 2 minutes of Call-outs.');
  for (let i = 0; i < 30; i++) D.recordRight(s, 'dodge', 300, 900);
  assert.equal(next().go, 'reactions', 'the mix-up is forgiven once it is practised away');
  s.reactionRuns = 1;
  for (let i = 0; i < 8; i++) s.offsets.push(-600);
  assert.match(next().text, /200 ms too early/);
  s.offsets.length = 0;
  assert.deepEqual(next(), { text: 'Casting signs in a fight is next. Try Flicks in Signs.', go: 'signs' });
  s.signs.yrden = { n: 5, recent: [1, 0, 0, 1, 0], select: [], cast: [], streak: 0, wrong: { quen: 3 } };
  assert.deepEqual(next(), { text: 'You often miss Yrden. Do a round of Flicks in Signs.', go: 'signs' });
  s.signs.yrden.recent = [1, 1, 1, 1, 0];
  s.cueRuns.full = 90;
  assert.match(next().text, /Subtle/);
  settings.cues = 'none';
  assert.equal(next().level, 'l1');
  for (const l of LEVELS) s.levels[l.id] = { wins: 1 };
  s.sets.signs = 1;
  assert.match(next().text, /Endless/);
});

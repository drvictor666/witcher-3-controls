'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/bindings.js');

test('defaults match the verified Xbox layout', () => {
  const b = B.defaultBindings();
  const names = (ids) => ids.map((id) => B.nameOf(b, id));
  assert.deepEqual(names(['fast', 'strong', 'dodge', 'roll', 'guard', 'sign', 'wheel', 'quick']), ['X', 'Y', 'B', 'A', 'LT', 'RT', 'LB', 'RB']);
  assert.deepEqual(names(['steel', 'silver', 'item1', 'item2']), ['D-pad left', 'D-pad right', 'D-pad up', 'D-pad down']);
  assert.deepEqual(names(['signAard', 'signYrden', 'signIgni', 'signQuen', 'signAxii']), ['A', 'Y', 'LT', 'B', 'X']);
});

test('default bindings have no clashes', () => {
  const b = B.defaultBindings();
  for (const a of B.ACTIONS) assert.deepEqual(B.conflicts(b, a.id, b[a.id]), [], a.id);
});

test('rebinding onto a used button reports the clash and swaps', () => {
  const b = B.defaultBindings();
  assert.deepEqual(B.conflicts(b, 'dodge', 0), ['roll']);
  const next = B.rebind(b, 'dodge', 0);
  assert.equal(next.dodge, 0);
  assert.equal(next.roll, 1);
  assert.equal(b.dodge, 1, 'the original table is not changed');
});

test('the same button may serve a sign chord and a normal action, but not two normal actions', () => {
  const b = B.defaultBindings();
  assert.deepEqual(B.conflicts(b, 'signAard', 0), []);
  assert.deepEqual(B.conflicts(b, 'signAard', 3), ['signYrden']);
});

test('moving the sign button onto a chord key frees that key', () => {
  const next = B.rebind(B.defaultBindings(), 'sign', 6);
  assert.equal(next.sign, 6);
  assert.equal(next.guard, 7);
  assert.equal(next.signIgni, 7);
  for (const a of B.ACTIONS) assert.deepEqual(B.conflicts(next, a.id, next[a.id]), []);
});

test('the Guide button and the D-pad in menus are refused with a reason', () => {
  assert.match(B.refusal('fast', 16), /Guide/);
  assert.match(B.refusal('select', 12), /D-pad/);
  assert.equal(B.refusal('fast', 12), null);
  assert.equal(B.rebind(B.defaultBindings(), 'fast', 16), null);
});

test('damaged saved settings fall back to defaults field by field', () => {
  const s = B.cleanSettings({ gameSpeed: 99, counterWindow: 0.3, castMode: 'quick', rumble: 'yes', bindings: { fast: 2, strong: 2 } });
  assert.equal(s.gameSpeed, 1);
  assert.equal(s.counterWindow, 0.3);
  assert.equal(s.castMode, 'quick');
  assert.equal(s.rumble, true);
  assert.deepEqual(s.bindings, B.defaultBindings());
  assert.deepEqual(B.cleanSettings(null), B.defaultSettings());
});

test('help text uses the player\'s own buttons', () => {
  const b = B.rebind(B.defaultBindings(), 'guard', 4);
  assert.equal(B.fill('Tap {guard}.', b), 'Tap LB.');
});

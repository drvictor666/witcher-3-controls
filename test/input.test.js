'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/bindings.js');
const { choosePad, stick, slotAt } = require('../js/input.js');
const { rig, IDX } = require('./helpers.js');

test('triggers turn on at 0.5 and off at 0.35', () => {
  const r = rig();
  const on = (v) => r.set('LT', v).step().down[IDX.LT];
  assert.equal(on(0.49), false);
  assert.equal(on(0.5), true);
  assert.equal(on(0.4), true, 'stays on inside the gap');
  assert.equal(on(0.35), false);
  assert.equal(on(0.49), false, 'does not flicker back on');
});

test('stick deadzone is radial and rescaled', () => {
  assert.equal(stick(0.1, 0.1, {}).mag, 0);
  assert.equal(stick(0.18, 0, {}).mag, 0);
  assert.ok(Math.abs(stick(0.59, 0, {}).mag - 0.5) < 1e-9);
  const full = stick(0.8, 0.8, {});
  assert.equal(full.mag, 1);
  assert.ok(Math.abs(full.x - Math.SQRT1_2) < 1e-9);
});

test('roll fires on release of a tap, with the press time attached', () => {
  const r = rig();
  r.down('A').step();
  const at = r.now;
  r.run(100);
  assert.deepEqual(r.types(), []);
  r.up('A').step();
  assert.deepEqual(r.types(), ['roll']);
  assert.equal(r.log[0].pressT, at);
});

test('tap or hold is decided at the threshold', () => {
  const tap = rig();
  tap.down('A').step();
  tap.up('A').step(199);
  assert.deepEqual(tap.types(), ['roll']);

  const hold = rig();
  hold.down('A').step();
  hold.step(200);
  assert.deepEqual(hold.types(), ['sprintStart']);
  hold.up('A').step();
  assert.deepEqual(hold.types(), ['sprintStart', 'sprintEnd']);

  const custom = rig({ holdMs: 300 });
  custom.down('A').step();
  custom.up('A').step(299);
  assert.deepEqual(custom.types(), ['roll']);
});

test('a long press seen only at its release still counts as a hold', () => {
  const r = rig();
  r.down('A').step();
  r.up('A').step(250);
  assert.deepEqual(r.types(), ['sprintStart', 'sprintEnd']);
});

test('guard goes up the moment LT is pressed; a short press is also a tap', () => {
  const r = rig();
  r.down('LT').step();
  assert.deepEqual(r.types(), ['guardDown']);
  r.run(80).up('LT').step();
  assert.deepEqual(r.types(), ['guardDown', 'guardUp', 'guardTap']);
  r.clear().down('LT').step();
  r.run(250).up('LT').step();
  assert.deepEqual(r.types(), ['guardDown', 'guardHold', 'guardUp']);
});

const LEAKS = ['guardDown', 'guardTap', 'guardHold', 'roll', 'sprintStart', 'dodge', 'fast', 'strong'];
for (const [button, sign] of [['A', 'aard'], ['Y', 'yrden'], ['LT', 'igni'], ['B', 'quen'], ['X', 'axii']]) {
  for (const order of ['sign button first', 'RT first']) {
    for (const ms of [60, 300]) {
      test(`quick signs: RT + ${button} for ${ms} ms casts ${sign} and leaks nothing, releasing ${order}`, () => {
        const r = rig({ castMode: 'quick' });
        r.down('RT').step();
        r.run(50).down(button).step();
        r.run(ms);
        const [first, second] = order === 'RT first' ? ['RT', button] : [button, 'RT'];
        r.up(first).step();
        r.run(50).up(second).step();
        r.run(300);
        const casts = r.log.filter((e) => e.type === 'signCast');
        assert.equal(casts.length, 1);
        assert.equal(casts[0].sign, sign);
        assert.equal(casts[0].alt, ms === 300);
        assert.deepEqual(r.types().filter((t) => LEAKS.includes(t)), []);
      });
    }
  }
}

test('quick signs: RT and the sign button in the same frame is still a chord', () => {
  const r = rig({ castMode: 'quick' });
  r.down('RT', 'LT').step();
  r.run(50).up('RT', 'LT').step();
  assert.deepEqual(r.types(), ['signCast']);
});

test('quick signs: A held before RT never becomes a roll', () => {
  const r = rig({ castMode: 'quick' });
  r.down('A').step();
  r.run(40).down('RT').step();
  r.run(40).up('RT').step();
  r.run(40).up('A').step();
  assert.deepEqual(r.types(), []);
});

test('quick signs: guard already up is lowered when RT goes down, and stays down', () => {
  const r = rig({ castMode: 'quick' });
  r.down('LT').step();
  r.run(40).down('RT').step();
  r.run(40).up('RT').step();
  r.run(300).up('LT').step();
  assert.deepEqual(r.types(), ['guardDown', 'guardUp']);
});

test('wheel mode: RT casts the selected sign, tap or hold', () => {
  const r = rig();
  r.pad.select('igni');
  r.down('RT').step();
  r.run(60).up('RT').step();
  assert.equal(r.log[0].type, 'signCast');
  assert.equal(r.log[0].sign, 'igni');
  assert.equal(r.log[0].alt, false);
  r.clear().down('RT').step();
  r.run(250);
  assert.equal(r.log[0].alt, true);
  r.up('RT').step();
  assert.deepEqual(r.types(), ['signCast', 'signEnd']);
});

// A stick pushed fully toward a clock angle, in degrees clockwise from up.
const toward = (deg) => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];

test('the wheel has the game\'s layout: eight slots, Igni at 12, Yrden at 9, Aard at 3, the crossbow at 6', () => {
  const at = (deg) => B.WHEEL[slotAt(...toward(deg))].id;
  assert.deepEqual([0, 45, 90, 135, 180, 225, 270, 315].map(at), ['igni', 'axii', 'aard', 'bomb', 'crossbow', 'empty', 'yrden', 'quen']);
  // Each slot owns 45 degrees: 20 either side of a slot still points at it, 25 is the next one.
  assert.equal(at(20), 'igni');
  assert.equal(at(-20), 'igni');
  assert.equal(at(25), 'axii');
  assert.equal(at(340), 'igni');
  assert.deepEqual(['igni', 'axii', 'aard', 'samum', 'northern', 'crossbow', 'yrden', 'quen'].map(B.slotAngle), [0, 45, 90, 135, 135, 180, 270, 315]);
});

test('wheel: hold LB, point a stick, let go to choose', () => {
  const r = rig();
  r.down('LB').step();
  assert.equal(r.pad.state.wheel.open, true);
  assert.equal(B.WHEEL[r.pad.state.wheel.slot].id, 'aard', 'it opens on the current sign');
  r.stick(...toward(270)).step();
  r.stick(0, 0).step();
  assert.equal(B.WHEEL[r.pad.state.wheel.slot].id, 'yrden', 'the highlight stays when the stick comes back');
  r.up('LB').step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose']);
  assert.equal(r.log[1].chose, 'yrden');
  assert.deepEqual(r.pad.state.selected, { sign: 'yrden', item: 'crossbow' });
});

test('wheel: the right stick highlights too, and A selects without letting go of LB', () => {
  const r = rig();
  r.down('LB').step();
  r.look(...toward(315)).step();
  r.look(0, 0).step();
  r.down('A').step();
  assert.equal(r.pad.state.wheel.open, false);
  assert.equal(r.pad.state.selected.sign, 'quen');
  r.run(40).up('A').step();
  r.run(40).up('LB').step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose'], 'neither A nor letting go of LB does anything else');
});

test('wheel: B closes it without changing anything', () => {
  const r = rig();
  r.pad.select('igni', 'crossbow');
  r.down('LB').step();
  r.stick(...toward(90)).step();
  r.down('B').step();
  r.run(40).up('B', 'LB').stick(0, 0).step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose']);
  assert.equal(r.log[1].cancelled, true);
  assert.deepEqual(r.pad.state.selected, { sign: 'igni', item: 'crossbow' });
});

test('wheel: the empty slot changes nothing; the crossbow slot picks the crossbow and keeps the sign', () => {
  const r = rig();
  r.pad.select('axii', 'samum');
  r.down('LB').step();
  r.stick(...toward(225)).step();
  r.up('LB').step();
  assert.equal(r.log[1].chose, null);
  assert.deepEqual(r.pad.state.selected, { sign: 'axii', item: 'samum' });
  r.down('LB').step();
  r.stick(...toward(180)).step();
  r.up('LB').step();
  assert.deepEqual(r.pad.state.selected, { sign: 'axii', item: 'crossbow' });
});

test('wheel: on the bomb slot the D-pad switches between Samum and Northern Wind; elsewhere it does nothing', () => {
  const r = rig();
  r.down('LB').step();
  r.down('RIGHT').step();
  r.up('RIGHT').step();
  assert.equal(r.pad.state.wheel.bomb, 'samum', 'not on the bomb slot yet');
  r.stick(...toward(135)).step();
  r.down('RIGHT').step();
  r.up('RIGHT').step();
  assert.equal(r.pad.state.wheel.bomb, 'northern');
  r.down('LEFT').step();
  r.up('LEFT').step();
  r.down('LEFT').step();
  r.up('LEFT').step();
  assert.equal(r.pad.state.wheel.bomb, 'northern', 'two kinds, so it wraps round');
  r.up('LB').step();
  assert.equal(r.pad.state.selected.item, 'northern');
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose'], 'no sword was drawn');
});

test('wheel: a button already held when it opens is dropped until let go, with nothing leaking', () => {
  const r = rig();
  r.down('A').step();
  r.run(100).down('LB').step();
  r.run(300);
  r.up('A').step();
  r.run(40).up('LB').step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose'], 'no sprint started under the wheel');
  // Guard held when the wheel opens is lowered, and stays down.
  const g = rig();
  g.down('LT').step();
  g.run(50).down('LB').step();
  g.run(300).up('LB').step();
  g.run(50).up('LT').step();
  assert.deepEqual(g.types(), ['guardDown', 'guardUp', 'wheelOpen', 'wheelClose']);
  // A held cast is ended when the wheel opens.
  const s = rig();
  s.down('RT').step();
  s.run(260).down('LB').step();
  s.run(40).up('LB').step();
  s.run(40).up('RT').step();
  assert.deepEqual(s.types(), ['signCast', 'signEnd', 'wheelOpen', 'wheelClose']);
});

test('wheel: RT and every other button do nothing while it is open', () => {
  const r = rig();
  r.down('LB').step();
  r.down('RT', 'X', 'Y', 'LT', 'RB').step();
  r.run(300);
  r.up('LB').step();
  r.run(40).up('RT', 'X', 'Y', 'LT', 'RB').step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose']);
});

test('wheel: a remapped wheel button opens it, and LB then does not', () => {
  const r = rig({ bindings: B.rebind(B.defaultBindings(), 'wheel', 5) });
  r.down('LB').step();
  r.run(40).up('LB').step();
  assert.deepEqual(r.types(), ['quickItem'], 'LB took over the quick item');
  r.clear();
  r.down('RB').step();
  r.stick(...toward(0)).step();
  r.up('RB').step();
  assert.deepEqual(r.types(), ['wheelOpen', 'wheelClose']);
  assert.equal(r.pad.state.selected.sign, 'igni');
});

test('quick mode: the wheel picks a sign, and a tap of RT on its own casts it; chords stay chords', () => {
  const r = rig({ castMode: 'quick' });
  r.down('LB').step();
  r.stick(...toward(270)).step();
  r.up('LB').stick(0, 0).step();
  r.clear().down('RT').step();
  r.run(60).up('RT').step();
  assert.deepEqual(r.log.map((e) => [e.type, e.sign]), [['signCast', 'yrden']]);
  r.clear().down('RT').step();
  r.run(40).down('A').step();
  r.run(40).up('RT').step();
  r.run(40).up('A').step();
  assert.deepEqual(r.log.map((e) => [e.type, e.sign]), [['signCast', 'aard']], 'RT + A is still Aard, with nothing extra');
});

test('quick item: tap uses it, hold aims and release fires', () => {
  const r = rig();
  r.down('RB').step();
  r.run(60).up('RB').step();
  assert.deepEqual(r.log.map((e) => [e.type, e.aim]), [['quickItem', false]]);
  r.clear().down('RB').step();
  r.run(250).up('RB').step();
  assert.deepEqual(r.types(), ['quickItem', 'quickAimEnd']);
  assert.equal(r.log[0].aim, true);
});

test('horse needs two clicks close together', () => {
  const r = rig();
  const click = () => { r.down('LS').step(); r.up('LS').step(60); };
  click();
  r.run(600);
  click();
  assert.deepEqual(r.types(), []);
  click();
  assert.deepEqual(r.types(), ['horse']);
});

test('right stick flick changes target once per flick', () => {
  const r = rig();
  r.look(0.9, 0).step();
  r.run(100).look(0, 0).step();
  r.look(-0.9, 0).step();
  assert.deepEqual(r.log.map((e) => e.side), ['right', 'left']);
});

test('disengage only with the Remastered option; dodge still fires on the press', () => {
  const off = rig();
  off.down('B').step();
  off.run(300).up('B').step();
  assert.deepEqual(off.types(), ['dodge']);

  const on = rig({ disengage: true });
  on.stick(0, -1).down('B').step();
  assert.deepEqual(on.types(), ['dodge']);
  on.run(250);
  assert.deepEqual(on.types(), ['dodge', 'disengage']);
  on.down('A').step();
  on.run(40).up('A', 'B').step();
  assert.deepEqual(on.types(), ['dodge', 'disengage', 'sprintStart'], 'A runs at once and does not roll');
  on.stick(0, 0).step();
  assert.equal(on.types().at(-1), 'sprintEnd');
});

test('latch: a button held across a screen change does nothing until pressed again', () => {
  const r = rig();
  r.down('A', 'LT').step();
  r.pad.latch();
  r.clear().run(300).up('A', 'LT').step();
  assert.deepEqual(r.types(), []);
  r.down('A').step();
  r.up('A').step(50);
  assert.deepEqual(r.types(), ['roll']);
});

test('remapped buttons flow through, including chords', () => {
  let b = B.rebind(B.defaultBindings(), 'fast', IDX.RB);
  b = B.rebind(b, 'signAard', IDX.Y);
  const r = rig({ bindings: b, castMode: 'quick' });
  r.down('RB').step();
  r.up('RB').step();
  assert.deepEqual(r.types(), ['fast']);
  r.clear().down('X').step();
  r.up('X').step(50);
  assert.deepEqual(r.types(), ['quickItem'], 'the swapped button took over');
  r.clear().down('RT').step();
  r.down('Y').step();
  r.up('Y').step(50);
  assert.equal(r.log[0].sign, 'aard');
});

test('the pad that last sent input is used', () => {
  const pad = (index, on) => ({ index, connected: true, buttons: [{ value: on ? 1 : 0, pressed: on }], axes: [0, 0, 0, 0] });
  const memory = { index: -1, seen: {} };
  assert.equal(choosePad([null, pad(1, false), pad(2, false)], memory), null);
  assert.equal(choosePad([null, pad(1, false), pad(2, true)], memory).index, 2);
  assert.equal(choosePad([null, pad(1, false), pad(2, false)], memory).index, 2);
  assert.equal(choosePad([null, pad(1, true), pad(2, false)], memory).index, 1);
  assert.equal(choosePad([null, null, pad(2, false)], memory), null, 'the active pad went away');
});

// Enemy, attack and level data. Metres, seconds, degrees. Pure data.
(function (root, factory) {
  const api = factory();
  root.WT = root.WT || {};
  root.WT.enemies = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // kind   parry: can be countered. heavy: dodge or roll. wide: roll only, danger lasts `danger` seconds.
  // wind   seconds of wind-up for each swing. reach and arc are judged at impact, from the enemy's middle.
  // strike distance the enemy closes to while winding up. lunge is how fast it closes.
  // from   [nearest, farthest] distance at which the attack may start.
  // charge only: it runs at `rush` during the danger, sets off `rushFrom` seconds before impact, turns at `steer` rad/s.
  const ATTACKS = {
    slash: { name: 'slash', kind: 'parry', wind: [0.7], reach: 2.4, arc: 120, damage: 14, strike: 1.6, lunge: 5, from: [0, 3.4], recover: 0.8, pose: 'slash' },
    twohit: { name: 'double slash', kind: 'parry', wind: [0.65, 0.5], reach: 2.4, arc: 120, damage: 11, strike: 1.6, lunge: 5, from: [0, 3.4], recover: 1, pose: 'slash' },
    overhead: { name: 'overhead chop', kind: 'heavy', wind: [1.1], reach: 2.9, arc: 70, damage: 26, strike: 1.9, lunge: 4, from: [0, 3.6], recover: 1.1, pose: 'overhead' },
    sweep: { name: 'axe sweep', kind: 'heavy', wind: [1], reach: 2.9, arc: 200, damage: 22, strike: 1.9, lunge: 4, from: [0, 3.6], recover: 1, pose: 'sweep' },
    stab: { name: 'spear stab', kind: 'parry', wind: [0.75], reach: 3, arc: 60, damage: 14, strike: 2, lunge: 5, from: [0, 3.8], recover: 0.8, pose: 'stab' },
    claw: { name: 'claw', kind: 'parry', wind: [0.6], reach: 2.1, arc: 130, damage: 10, strike: 1.4, lunge: 6, from: [0, 3], recover: 0.7, pose: 'claw' },
    leap: { name: 'leap', kind: 'heavy', wind: [0.9], reach: 1.9, arc: 360, damage: 18, strike: 1, lunge: 0, from: [2.6, 6.5], recover: 1, pose: 'leap', air: 0.4 },
    ghostslash: { name: 'slash', kind: 'parry', wind: [0.8], reach: 2.5, arc: 130, damage: 15, strike: 1.7, lunge: 6, from: [0, 4], recover: 0.7, pose: 'ghost' },
    swipe: { name: 'swipe', kind: 'heavy', wind: [1], reach: 3.5, arc: 170, damage: 26, strike: 2.5, lunge: 3.5, from: [0, 4], recover: 1, pose: 'swipe' },
    charge: { name: 'charge', kind: 'wide', wind: [1.2], reach: 3.5, arc: 360, damage: 32, strike: 2.4, lunge: 8, from: [2, 7.5], recover: 1.3, pose: 'charge', danger: 0.4, rush: 5.5, rushFrom: 0.45, steer: 1 },
  };

  const ENEMIES = {
    bandit: { name: 'Bandit', sword: 'steel', health: 70, radius: 0.45, speed: 2.6, attacks: ['slash', 'twohit'] },
    axeman: { name: 'Axeman', sword: 'steel', health: 90, radius: 0.55, speed: 2.1, attacks: ['overhead', 'sweep'] },
    shieldbearer: { name: 'Shieldbearer', sword: 'steel', health: 70, radius: 0.5, speed: 2.2, attacks: ['stab'], shield: true },
    drowner: { name: 'Drowner', sword: 'silver', health: 50, radius: 0.45, speed: 2.9, attacks: ['claw', 'leap'], fearsFire: true },
    wraith: { name: 'Wraith', sword: 'silver', health: 80, radius: 0.45, speed: 2.4, attacks: ['ghostslash'], ghost: true },
    fiend: { name: 'Fiend', sword: 'silver', health: 240, radius: 1.15, speed: 2.4, attacks: ['swipe', 'charge'], big: true },
  };
  for (const id of Object.keys(ENEMIES)) ENEMIES[id].id = id;
  for (const id of Object.keys(ATTACKS)) ATTACKS[id].id = id;

  const KINDS = [
    { id: 'parry', name: 'Light swings', answer: 'Counter', about: 'Tap {guard} just before the hit' },
    { id: 'heavy', name: 'Heavy swings', answer: 'Dodge', about: 'These break a block. Dodge with {dodge}' },
    { id: 'wide', name: 'Charges', answer: 'Roll', about: 'Too big for a dodge. Roll with {roll}' },
    { id: 'flank', name: 'Heavy swings: sidestep and strike', answer: 'Punish', about: 'Dodge sideways past it, then hit its side' },
  ];

  // Heavy swings in Reactions are one setting with three states: off, answered with a dodge ('heavy'),
  // or answered with a sidestep and a strike ('flank'). The two answers never run together.
  const HEAVY = [{ id: 'off', name: 'Off' }, { id: 'heavy', name: 'Dodge' }, { id: 'flank', name: 'Sidestep and strike' }];
  function heavyMode(kinds) {
    return kinds.includes('flank') ? 'flank' : kinds.includes('heavy') ? 'heavy' : 'off';
  }
  // Any list of kinds made valid: known ids only, in order, at most one heavy answer, never empty.
  function cleanKinds(list) {
    const ids = KINDS.map((k) => k.id);
    let out = ids.filter((id) => Array.isArray(list) && list.includes(id));
    if (out.includes('flank')) out = out.filter((id) => id !== 'heavy');
    return out.length ? out : ['parry', 'heavy', 'wide'];
  }
  // The next heavy setting: Off, Dodge, Sidestep and strike, round again; Off is skipped when nothing else is on.
  function nextHeavy(kinds) {
    const rest = cleanKinds(kinds).filter((id) => id !== 'heavy' && id !== 'flank');
    const order = ['off', 'heavy', 'flank'];
    let next = order[(order.indexOf(heavyMode(kinds)) + 1) % 3];
    if (next === 'off' && !rest.length) next = 'heavy';
    return cleanKinds(next === 'off' ? rest : rest.concat(next));
  }

  // attackers: how many may wind up at once. pause: seconds between attacks, [shortest, longest].
  const LEVELS = [
    { id: 'l1', n: 1, name: 'One bandit', lesson: 'Counter. Tap {guard} just before the blade lands.', foes: ['bandit'], attackers: 1, pause: [1, 2] },
    { id: 'l2', n: 2, name: 'Two bandits', lesson: 'Counter one, then strike. Keep both in view.', foes: ['bandit', 'bandit'], attackers: 1, pause: [0.9, 1.8] },
    { id: 'l3', n: 3, name: 'Bandit and axeman', lesson: 'The axe can\'t be parried. Dodge it with {dodge}.', foes: ['bandit', 'axeman'], attackers: 1, pause: [0.9, 1.8] },
    { id: 'l4', n: 4, name: 'Shieldbearer and bandit', lesson: 'Open the shield with Aard or a counter.', foes: ['shieldbearer', 'bandit'], attackers: 1, pause: [0.9, 1.8] },
    { id: 'l5', n: 5, name: 'Three drowners', lesson: 'Silver sword. Sidestep the leap, burn them with Igni.', foes: ['drowner', 'drowner', 'drowner'], attackers: 2, pause: [0.9, 1.8] },
    { id: 'l6', n: 6, name: 'Wraith', lesson: 'Cast Yrden and fight inside the circle.', foes: ['wraith'], attackers: 1, pause: [0.8, 1.7] },
    { id: 'l7', n: 7, name: 'Fiend', lesson: 'Dodge the swipe with {dodge}. Roll the charge with {roll}.', foes: ['fiend'], attackers: 1, pause: [0.9, 1.9] },
    { id: 'l8', n: 8, name: 'Endless', lesson: 'Mixed waves that keep growing. Last as long as you can.', foes: [], endless: true, attackers: 2, pause: [0.8, 1.7] },
  ];

  return { ATTACKS, ENEMIES, KINDS, LEVELS, HEAVY, heavyMode, cleanKinds, nextHeavy };
});

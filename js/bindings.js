// Action table, default buttons, remapping and settings defaults. Pure: no DOM, no clock.
(function (root, factory) {
  const api = factory();
  root.WT = root.WT || {};
  root.WT.bindings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Index = position in the browser's "standard" gamepad mapping.
  const BUTTONS = [
    { name: 'A', kind: 'face', color: '#5fb13c', ink: '#141b19' },
    { name: 'B', kind: 'face', color: '#d8432f', ink: '#ffffff' },
    { name: 'X', kind: 'face', color: '#3a86d1', ink: '#ffffff' },
    { name: 'Y', kind: 'face', color: '#e9b51f', ink: '#141b19' },
    { name: 'LB', kind: 'bumper' },
    { name: 'RB', kind: 'bumper' },
    { name: 'LT', kind: 'trigger' },
    { name: 'RT', kind: 'trigger' },
    { name: 'View', kind: 'menu' },
    { name: 'Menu', kind: 'menu' },
    { name: 'Left stick click', kind: 'stick' },
    { name: 'Right stick click', kind: 'stick' },
    { name: 'D-pad up', kind: 'dpad', dir: 'up' },
    { name: 'D-pad down', kind: 'dpad', dir: 'down' },
    { name: 'D-pad left', kind: 'dpad', dir: 'left' },
    { name: 'D-pad right', kind: 'dpad', dir: 'right' },
    { name: 'Guide', kind: 'guide' },
  ];

  // ctx says when a button is listened to. Two actions clash only if they share a context.
  const ACTIONS = [
    { id: 'fast', name: 'Fast attack', button: 2, ctx: ['play'], group: 'Combat' },
    { id: 'strong', name: 'Strong attack', button: 3, ctx: ['play'], group: 'Combat' },
    { id: 'dodge', name: 'Dodge', button: 1, ctx: ['play'], group: 'Combat' },
    { id: 'roll', name: 'Roll (tap) and sprint (hold)', short: 'Roll', button: 0, ctx: ['play'], group: 'Combat' },
    { id: 'guard', name: 'Counter (tap) and block (hold)', short: 'Counter', button: 6, ctx: ['play'], group: 'Combat' },
    { id: 'lock', name: 'Lock on', button: 11, ctx: ['play'], group: 'Combat' },
    { id: 'sign', name: 'Cast sign', button: 7, ctx: ['play', 'chord'], group: 'Signs and items' },
    { id: 'wheel', name: 'Quick access wheel', button: 4, ctx: ['play'], group: 'Signs and items' },
    { id: 'quick', name: 'Quick item', button: 5, ctx: ['play'], group: 'Signs and items' },
    { id: 'steel', name: 'Steel sword', button: 14, ctx: ['play'], group: 'Signs and items' },
    { id: 'silver', name: 'Silver sword', button: 15, ctx: ['play'], group: 'Signs and items' },
    { id: 'item1', name: 'Potion 1', button: 12, ctx: ['play'], group: 'Signs and items' },
    { id: 'item2', name: 'Potion 2', button: 13, ctx: ['play'], group: 'Signs and items' },
    { id: 'horse', name: 'Call horse (double click)', short: 'Call horse', button: 10, ctx: ['play'], group: 'Signs and items' },
    { id: 'signAard', name: 'Aard', sign: 'aard', button: 0, ctx: ['chord'], group: 'Quick sign casting' },
    { id: 'signYrden', name: 'Yrden', sign: 'yrden', button: 3, ctx: ['chord'], group: 'Quick sign casting' },
    { id: 'signIgni', name: 'Igni', sign: 'igni', button: 6, ctx: ['chord'], group: 'Quick sign casting' },
    { id: 'signQuen', name: 'Quen', sign: 'quen', button: 1, ctx: ['chord'], group: 'Quick sign casting' },
    { id: 'signAxii', name: 'Axii', sign: 'axii', button: 2, ctx: ['chord'], group: 'Quick sign casting' },
    { id: 'select', name: 'Select', button: 0, ctx: ['menu'], group: 'Menus' },
    { id: 'back', name: 'Back', button: 1, ctx: ['menu'], group: 'Menus' },
    { id: 'pause', name: 'Game menu (pauses the trainer)', short: 'Game menu', button: 9, ctx: ['play', 'chord', 'menu'], group: 'Menus' },
    { id: 'view', name: 'Pause menu', button: 8, ctx: ['play', 'menu'], group: 'Menus' },
  ];

  const BY_ID = {};
  for (const a of ACTIONS) BY_ID[a.id] = a;

  // The five signs. Where each sits on the wheel is in WHEEL.
  const SIGNS = [
    { id: 'aard', name: 'Aard', does: 'A blast that knocks enemies back', alt: 'A blast in every direction', action: 'signAard' },
    { id: 'yrden', name: 'Yrden', does: 'A circle that slows enemies', alt: 'A trap that zaps enemies', action: 'signYrden' },
    { id: 'igni', name: 'Igni', does: 'A burst of fire', alt: 'A stream of fire', action: 'signIgni' },
    { id: 'quen', name: 'Quen', does: 'A shield that takes one hit', alt: 'A bubble while you hold it', action: 'signQuen' },
    { id: 'axii', name: 'Axii', does: 'Stuns one enemy', alt: 'Makes an enemy fight for you', action: 'signAxii' },
  ];
  const SIGN_BY_ID = {};
  for (const s of SIGNS) SIGN_BY_ID[s.id] = s;

  // Quick items for RB. The two bombs share the wheel's bomb slot and are switched there with the D-pad.
  const ITEMS = [
    { id: 'crossbow', name: 'Crossbow', does: 'Fires a bolt. It knocks a leaping drowner out of the air.' },
    { id: 'samum', name: 'Samum', bomb: true, does: 'A bomb that blinds and stuns everyone within 3 m.' },
    { id: 'northern', name: 'Northern Wind', bomb: true, does: 'A bomb that freezes everyone within 3 m.' },
  ];
  const ITEM_BY_ID = {};
  for (const it of ITEMS) ITEM_BY_ID[it.id] = it;
  const BOMBS = ITEMS.filter((it) => it.bomb).map((it) => it.id);

  // The quick access wheel as the game lays it out (checked against three in-game screenshots):
  // eight slots 45 degrees apart, clockwise from 12 o'clock.
  const WHEEL = [
    { id: 'igni', kind: 'sign' },     // 12
    { id: 'axii', kind: 'sign' },     // 1:30
    { id: 'aard', kind: 'sign' },     // 3
    { id: 'bomb', kind: 'bomb' },     // 4:30
    { id: 'crossbow', kind: 'item' }, // 6
    { id: 'empty', kind: 'empty' },   // 7:30
    { id: 'yrden', kind: 'sign' },    // 9
    { id: 'quen', kind: 'sign' },     // 10:30
  ];
  // Slot number for a sign or item id (both bombs share one slot).
  function slotOf(id) {
    return WHEEL.findIndex((w) => w.id === (ITEM_BY_ID[id] && ITEM_BY_ID[id].bomb ? 'bomb' : id));
  }
  const slotAngle = (id) => slotOf(id) * 45;

  const GUIDE = 16;
  const DPAD = [12, 13, 14, 15];

  function defaultBindings() {
    const b = {};
    for (const a of ACTIONS) b[a.id] = a.button;
    return b;
  }

  function buttonName(index) {
    return BUTTONS[index] ? BUTTONS[index].name : 'Button ' + (index + 1);
  }

  function nameOf(bindings, actionId) {
    return buttonName(bindings[actionId]);
  }

  function actionName(actionId) {
    const a = BY_ID[actionId];
    return a ? a.short || a.name : actionId;
  }

  function actionFor(bindings, button, ctx) {
    for (const a of ACTIONS) {
      if (bindings[a.id] === button && a.ctx.includes(ctx)) return a.id;
    }
    return null;
  }

  function sharesContext(a, b) {
    return a.ctx.some((c) => b.ctx.includes(c));
  }

  // Why a button can't be used for an action at all, or null when it can.
  function refusal(actionId, button) {
    if (button === GUIDE) return 'The Guide button belongs to the computer. Pick another one.';
    if (!Number.isInteger(button) || button < 0 || button >= BUTTONS.length) return 'That button is not on an Xbox controller.';
    if (BY_ID[actionId].ctx.includes('menu') && DPAD.includes(button)) return 'The D-pad moves around menus. Pick another button.';
    return null;
  }

  // Other actions that already use this button at the same time as actionId would.
  function conflicts(bindings, actionId, button) {
    const me = BY_ID[actionId];
    return ACTIONS.filter((a) => a.id !== actionId && bindings[a.id] === button && sharesContext(a, me)).map((a) => a.id);
  }

  // Returns new bindings. Anything that clashed takes the button this action gave up,
  // so no action is ever left without a working button. Returns null if that can't be done cleanly.
  function rebind(bindings, actionId, button) {
    if (refusal(actionId, button)) return null;
    const next = Object.assign({}, bindings);
    const old = bindings[actionId];
    const moved = conflicts(bindings, actionId, button);
    next[actionId] = button;
    for (const id of moved) {
      if (refusal(id, old)) return null;
      next[id] = old;
    }
    for (const a of ACTIONS) if (conflicts(next, a.id, next[a.id]).length) return null;
    return next;
  }

  // "{guard}" in lesson and help text becomes the player's own button name.
  function fill(text, bindings) {
    return text.replace(/\{(\w+)\}/g, (all, id) => (BY_ID[id] ? nameOf(bindings, id) : all));
  }

  // Ranges for the numeric settings: [min, max, step].
  const RANGES = {
    gameSpeed: [0.5, 1, 0.05],
    counterWindow: [0.2, 0.8, 0.05],
    holdMs: [150, 350, 10],
    stickSensitivity: [0.4, 2, 0.1],
  };
  const CHOICES = {
    castMode: ['wheel', 'quick'],
    cues: ['full', 'subtle', 'none'],
    wheelTime: ['slowed', 'paused'],
  };

  function defaultSettings() {
    return {
      castMode: 'wheel',
      castChosen: false,
      wheelTime: 'slowed',
      disengage: false,
      gameSpeed: 1,
      cues: 'full',
      counterWindow: 0.4,
      holdMs: 200,
      stickSensitivity: 1,
      invertY: false,
      rumble: true,
      sound: true,
      livePad: true,
      bindings: defaultBindings(),
    };
  }

  // Saved settings may be old, partial or damaged. Keep what is valid, default the rest.
  function cleanSettings(raw) {
    const out = defaultSettings();
    if (!raw || typeof raw !== 'object') return out;
    for (const key of Object.keys(out)) {
      const v = raw[key];
      if (key === 'bindings') continue;
      if (RANGES[key]) {
        if (typeof v === 'number' && v >= RANGES[key][0] && v <= RANGES[key][1]) out[key] = v;
      } else if (CHOICES[key]) {
        if (CHOICES[key].includes(v)) out[key] = v;
      } else if (typeof v === 'boolean') out[key] = v;
    }
    if (raw.bindings && typeof raw.bindings === 'object') {
      const b = defaultBindings();
      for (const a of ACTIONS) {
        const v = raw.bindings[a.id];
        if (Number.isInteger(v) && !refusal(a.id, v)) b[a.id] = v;
      }
      if (ACTIONS.every((a) => conflicts(b, a.id, b[a.id]).length === 0)) out.bindings = b;
    }
    return out;
  }

  return {
    BUTTONS, ACTIONS, BY_ID, SIGNS, SIGN_BY_ID, ITEMS, ITEM_BY_ID, BOMBS, WHEEL, slotOf, slotAngle, RANGES, CHOICES,
    defaultBindings, defaultSettings, cleanSettings,
    buttonName, nameOf, actionName, actionFor, conflicts, rebind, refusal, fill,
  };
});

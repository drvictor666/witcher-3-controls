'use strict';
const B = require('../js/bindings.js');
const { createPad } = require('../js/input.js');

const IDX = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

// A pretend controller: set buttons and sticks, then step the clock.
function rig(overrides) {
  const settings = Object.assign(B.defaultSettings(), overrides);
  const pad = createPad(settings);
  const raw = { buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })), axes: [0, 0, 0, 0] };
  let now = 1000;
  const log = [];
  const api = {
    settings, pad, raw, log,
    get now() { return now; },
    set(name, value) {
      raw.buttons[IDX[name]] = { value, pressed: value > 0.1 };
      return api;
    },
    down(...names) { names.forEach((n) => api.set(n, 1)); return api; },
    up(...names) { names.forEach((n) => api.set(n, 0)); return api; },
    stick(x, y) { raw.axes[0] = x; raw.axes[1] = y; return api; },
    look(x, y) { raw.axes[2] = x; raw.axes[3] = y; return api; },
    step(ms = 16) {
      now += ms;
      const s = pad.update(raw, now);
      log.push(...s.events);
      return s;
    },
    run(ms) { for (let t = 0; t < ms; t += 10) api.step(10); return api; },
    types() { return log.map((e) => e.type); },
    clear() { log.length = 0; return api; },
  };
  api.step();
  return api;
}

module.exports = { rig, IDX };

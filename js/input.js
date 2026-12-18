// Turns raw gamepad snapshots into button edges and named game actions.
// createPad and choosePad are pure (time is passed in). createPoller is the only browser-facing part.
(function (root, factory) {
  const bindings = typeof require === 'function' ? require('./bindings.js') : root.WT.bindings;
  const api = factory(bindings);
  root.WT = root.WT || {};
  root.WT.input = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (B) {
  'use strict';

  const N = 17;
  const LT = 6, RT = 7;
  const TRIGGER_ON = 0.5, TRIGGER_OFF = 0.35;
  const DEADZONE = 0.18;
  const DOUBLE_CLICK_MS = 400;
  const FLICK_ON = 0.6, FLICK_OFF = 0.3;
  const RUN_GRACE_MS = 800;

  function stick(x, y, out) {
    const m = Math.hypot(x, y);
    if (m <= DEADZONE) {
      out.x = 0; out.y = 0; out.mag = 0;
      return out;
    }
    const mag = Math.min(1, (m - DEADZONE) / (1 - DEADZONE));
    out.x = (x / m) * mag;
    out.y = (y / m) * mag;
    out.mag = mag;
    return out;
  }

  function buttonValue(b) {
    if (!b) return 0;
    if (typeof b === 'number') return b;
    return b.value > 0 ? b.value : b.pressed ? 1 : 0;
  }

  // The wheel slot a stick points at: eight 45 degree sectors, clockwise from up (see B.WHEEL).
  function slotAt(x, y) {
    const turn = Math.atan2(x, -y) / (Math.PI * 2);
    return ((Math.round(turn * 8) % 8) + 8) % 8;
  }

  // settings is read live: { bindings, castMode, holdMs, disengage }
  const WHEEL_STICK = 0.5; // how far a stick must go to move the wheel's highlight
  function createPad(settings) {
    const down = new Array(N).fill(false);
    const pressed = new Array(N).fill(false);
    const released = new Array(N).fill(false);
    const holdMs = new Array(N).fill(0);
    const values = new Array(N).fill(0);
    const downAt = new Array(N).fill(0);
    const consumed = new Array(N).fill(false); // ignore this press until it is let go
    const role = new Array(N).fill(null);      // what the press meant when it started
    const chordSign = new Array(N).fill(null); // sign being cast by this button while the sign button is held
    const holdFired = new Array(N).fill(false);
    const left = { x: 0, y: 0, mag: 0 };
    const right = { x: 0, y: 0, mag: 0 };
    const selected = { sign: 'aard', item: 'crossbow' };
    // slot: the highlighted entry of B.WHEEL. bomb: which bomb the bomb slot holds.
    const wheel = { open: false, slot: B.slotOf('aard'), bomb: B.BOMBS[0] };
    const state = { down, pressed, released, holdMs, values, left, right, events: [], selected, wheel };

    let lastStickClick = -1e9;
    let flickArmed = true;
    let runReadyUntil = -1e9;
    let running = false;
    let chordUsed = false; // a sign button was down while the sign button was held, in Quick mode

    function emit(type, t, pressT, extra) {
      const ev = { type, t, pressT, dir: { x: left.x, y: left.y, mag: left.mag } };
      if (extra) Object.assign(ev, extra);
      state.events.push(ev);
    }

    function press(i, t) {
      const r = role[i];
      switch (r) {
        case 'fast': case 'strong': case 'dodge': case 'lock':
        case 'steel': case 'silver': case 'item1': case 'item2':
        case 'pause': case 'view':
          emit(r, t, t);
          break;
        case 'guard':
          emit('guardDown', t, t);
          break;
        case 'roll':
          if (t <= runReadyUntil) {
            running = true;
            runReadyUntil = -1e9;
            role[i] = null;
            emit('sprintStart', t, t);
          }
          break;
        case 'horse':
          if (t - lastStickClick <= DOUBLE_CLICK_MS) {
            lastStickClick = -1e9;
            emit('horse', t, t);
          } else lastStickClick = t;
          break;
        case 'wheel':
          wheel.open = true;
          wheel.slot = B.slotOf(selected.sign);
          if (B.ITEM_BY_ID[selected.item].bomb) wheel.bomb = selected.item;
          emit('wheelOpen', t, t);
          break;
        default:
      }
    }

    function hold(i, t) {
      const at = downAt[i];
      if (chordSign[i]) {
        emit('signCast', t, at, { sign: chordSign[i], alt: true });
        return;
      }
      switch (role[i]) {
        case 'roll': emit('sprintStart', t, at); break;
        case 'guard': emit('guardHold', t, at); break;
        case 'quick': emit('quickItem', t, at, { aim: true, item: selected.item }); break;
        case 'sign':
          if (settings.castMode !== 'quick') emit('signCast', t, at, { sign: selected.sign, alt: true });
          break;
        case 'dodge':
          if (settings.disengage) {
            runReadyUntil = Infinity;
            emit('disengage', t, at);
          }
          break;
        default:
      }
    }

    function release(i, t) {
      const at = downAt[i];
      const held = holdFired[i];
      if (chordSign[i]) {
        if (held) emit('signEnd', t, at, { sign: chordSign[i] });
        else emit('signCast', t, at, { sign: chordSign[i], alt: false });
        return;
      }
      switch (role[i]) {
        case 'roll': emit(held ? 'sprintEnd' : 'roll', t, at); break;
        case 'guard':
          emit('guardUp', t, at);
          if (!held) emit('guardTap', t, at);
          break;
        case 'quick':
          if (held) emit('quickAimEnd', t, at);
          else emit('quickItem', t, at, { aim: false, item: selected.item });
          break;
        case 'sign':
          // In Quick mode a tap of the sign button on its own casts the sign picked on the wheel.
          if (settings.castMode === 'quick') {
            if (!held && !chordUsed) emit('signCast', t, at, { sign: selected.sign, alt: false, lone: true });
            break;
          }
          if (held) emit('signEnd', t, at, { sign: selected.sign });
          else emit('signCast', t, at, { sign: selected.sign, alt: false });
          break;
        case 'dodge':
          if (runReadyUntil === Infinity) runReadyUntil = t + RUN_GRACE_MS;
          break;
        case 'wheel':
          if (wheel.open) closeWheel(t, at, true);
          break;
        default:
      }
    }

    // Choose the highlighted entry, or close without changing anything. An empty slot changes nothing.
    function closeWheel(t, at, choose) {
      wheel.open = false;
      const entry = B.WHEEL[wheel.slot];
      let chose = null;
      if (choose && entry.kind === 'sign') chose = selected.sign = entry.id;
      else if (choose && entry.kind === 'item') chose = selected.item = entry.id;
      else if (choose && entry.kind === 'bomb') chose = selected.item = wheel.bomb;
      emit('wheelClose', t, at, { sign: selected.sign, item: selected.item, chose, cancelled: !choose });
    }

    // Drop a press that is already under way, closing anything it had opened.
    function swallow(i, t) {
      if (!chordSign[i]) {
        if (role[i] === 'guard') emit('guardUp', t, downAt[i]);
        if (role[i] === 'roll' && holdFired[i]) emit('sprintEnd', t, downAt[i]);
        if (role[i] === 'sign' && holdFired[i]) emit('signEnd', t, downAt[i], { sign: selected.sign });
        if (role[i] === 'quick' && holdFired[i]) emit('quickAimEnd', t, downAt[i]);
      }
      consumed[i] = true;
      role[i] = null;
      chordSign[i] = null;
    }

    function update(raw, t) {
      state.events = [];
      const binds = settings.bindings;
      for (let i = 0; i < N; i++) {
        const v = buttonValue(raw.buttons[i]);
        const trigger = i === LT || i === RT;
        const on = trigger ? (down[i] ? v > TRIGGER_OFF : v >= TRIGGER_ON) : v >= 0.5;
        values[i] = v;
        pressed[i] = on && !down[i];
        released[i] = !on && down[i];
        down[i] = on;
        if (pressed[i]) downAt[i] = t;
        holdMs[i] = on || released[i] ? t - downAt[i] : 0;
      }
      const ax = raw.axes || [];
      stick(ax[0] || 0, ax[1] || 0, left);
      stick(ax[2] || 0, ax[3] || 0, right);

      const signButton = binds.sign;
      const quick = settings.castMode === 'quick';
      const chordOpen = quick && down[signButton];
      if (pressed[signButton]) chordUsed = false;
      if (chordOpen) {
        for (let i = 0; i < N; i++) if (i !== signButton && down[i] && B.actionFor(binds, i, 'chord')) chordUsed = true;
      }

      // The sign button went down while a sign key was already held: that key no longer means anything.
      if (chordOpen && pressed[signButton]) {
        for (let i = 0; i < N; i++) {
          if (i !== signButton && down[i] && !pressed[i] && !consumed[i] && B.actionFor(binds, i, 'chord')) swallow(i, t);
        }
      }

      // Open the wheel before looking at anything else pressed in the same frame.
      const w = binds.wheel;
      if (pressed[w]) {
        // Anything already held when the wheel opens belongs to before it: it is dropped until let go.
        for (let i = 0; i < N; i++) if (i !== w && down[i] && !pressed[i] && !consumed[i]) swallow(i, t);
        consumed[w] = false;
        holdFired[w] = false;
        chordSign[w] = null;
        role[w] = 'wheel';
        press(w, t);
      }
      // Either stick moves the highlight; it stays put when the stick comes back to the middle.
      if (wheel.open) {
        const s = right.mag > left.mag ? right : left;
        if (s.mag > WHEEL_STICK) wheel.slot = slotAt(s.x, s.y);
      }

      for (let i = 0; i < N; i++) {
        if (pressed[i] && i !== w) {
          consumed[i] = false;
          holdFired[i] = false;
          chordSign[i] = null;
          role[i] = null;
          const action = B.actionFor(binds, i, 'play');
          const chord = chordOpen && i !== signButton ? B.BY_ID[B.actionFor(binds, i, 'chord')] : null;
          if (wheel.open && action !== 'pause') {
            // While the wheel is open only its own buttons work. A selects, B closes it, the D-pad switches bombs.
            consumed[i] = true;
            if (i === binds.select || i === binds.back) {
              closeWheel(t, t, i === binds.select);
              consumed[w] = true; // letting go of the wheel button later does nothing more
            } else if ((i === 14 || i === 15) && B.WHEEL[wheel.slot].kind === 'bomb') {
              const k = B.BOMBS.indexOf(wheel.bomb) + (i === 15 ? 1 : -1);
              wheel.bomb = B.BOMBS[(k + B.BOMBS.length) % B.BOMBS.length];
            }
          }
          else if (chord && chord.sign) chordSign[i] = chord.sign;
          else {
            role[i] = action;
            if (action) press(i, t);
          }
        } else if (released[i]) {
          if (!consumed[i]) {
            if (!holdFired[i] && holdMs[i] >= settings.holdMs) {
              holdFired[i] = true;
              hold(i, t);
            }
            release(i, t);
          }
          consumed[i] = false;
          role[i] = null;
          chordSign[i] = null;
        } else if (down[i] && !consumed[i] && !holdFired[i] && holdMs[i] >= settings.holdMs) {
          holdFired[i] = true;
          hold(i, t);
        }
      }

      if (running && left.mag === 0) {
        running = false;
        emit('sprintEnd', t, t);
      }

      if (!wheel.open) {
        if (flickArmed && Math.abs(right.x) >= FLICK_ON) {
          flickArmed = false;
          emit('swapTarget', t, t, { side: right.x < 0 ? 'left' : 'right' });
        } else if (!flickArmed && Math.abs(right.x) < FLICK_OFF) flickArmed = true;
      }
      return state;
    }

    // Anything held right now is ignored until it is let go. Called on every screen change, so the
    // press that opened a screen cannot also act inside it.
    function latch() {
      for (let i = 0; i < N; i++) {
        if (down[i]) consumed[i] = true;
        role[i] = null;
        chordSign[i] = null;
        pressed[i] = false;
        released[i] = false;
      }
      wheel.open = false;
      running = false;
      chordUsed = false;
      runReadyUntil = -1e9;
      lastStickClick = -1e9;
      state.events = [];
    }

    function reset() {
      down.fill(false);
      consumed.fill(false);
      latch();
      left.x = left.y = left.mag = right.x = right.y = right.mag = 0;
      values.fill(0);
      holdMs.fill(0);
    }

    function select(sign, item) {
      if (sign) selected.sign = sign;
      if (item) {
        selected.item = item;
        if (B.ITEM_BY_ID[item].bomb) wheel.bomb = item;
      }
    }

    return { state, update, latch, reset, select, isHeld: (i) => down[i] && !consumed[i] };
  }

  // Picks the pad that last did something. memory = { index, seen: {index: [values]} }, kept by the caller.
  function choosePad(pads, memory) {
    let active = null;
    let newest = null;
    for (const pad of pads) {
      if (!pad || pad.connected === false) continue;
      const before = memory.seen[pad.index];
      let moved = false;
      const now = before || [];
      for (let i = 0; i < pad.buttons.length; i++) {
        const on = buttonValue(pad.buttons[i]) >= 0.5 ? 1 : 0;
        if (on && !now[i]) moved = true;
        now[i] = on;
      }
      for (let i = 0; i < 4; i++) {
        const k = 32 + i;
        const on = Math.abs(pad.axes[i] || 0) > 0.6 ? 1 : 0;
        if (on && !now[k] && before) moved = true;
        now[k] = on;
      }
      memory.seen[pad.index] = now;
      if (pad.index === memory.index) active = pad;
      if (moved) newest = pad;
    }
    if (newest) {
      memory.index = newest.index;
      return newest;
    }
    if (!active) memory.index = -1;
    return active;
  }

  function createPoller(nav) {
    const memory = { index: -1, seen: {} };
    return {
      read() {
        if (!nav.getGamepads) return null;
        const list = nav.getGamepads();
        for (const key of Object.keys(memory.seen)) if (!list[key]) delete memory.seen[key];
        return choosePad(list, memory);
      },
    };
  }

  return { createPad, createPoller, choosePad, stick, slotAt, DEADZONE };
});

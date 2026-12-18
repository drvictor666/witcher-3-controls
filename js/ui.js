// Screens, the fight display, and menus that work from the pad, the mouse or the arrow keys.
// Reads state from `app` (see main.js) and asks it to do things. Holds no game rules.
(function () {
  'use strict';
  const B = WT.bindings, D = WT.drills, E = WT.enemies, C = WT.combat, P = WT.padview, S = WT.signs;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const secs = (ms) => (ms === null || ms === undefined ? '' : (ms / 1000).toFixed(2) + ' s');
  const pct = (v) => Math.round(v * 100) + '%';
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  function createUI(root, app) {
    root.innerHTML = '<div id="notice" role="status" hidden></div><section id="screen"></section><section id="overlay" hidden></section>';
    const notice = root.querySelector('#notice');
    const screenEl = root.querySelector('#screen');
    const overlayEl = root.querySelector('#overlay');
    let current = null;       // the screen definition on show
    let data = null;
    let over = null;          // the overlay definition on show
    let overData = null;
    let cameFrom = null;      // what had focus before the overlay opened
    let homeLeft = null;      // the home entry last chosen, to come back to
    let parts = {};           // elements the live screens update every frame

    const key = (action) => P.glyph(app.settings.bindings[action]);
    const fill = (text) => esc(B.fill(text, app.settings.bindings));
    const $ = (sel, el) => (el || screenEl).querySelector(sel);
    const footer = (extra) => `<footer class="keys"><span>${key('select')} Select</span>${extra === false ? '' : `<span>${key('back')} Back</span>`}</footer>`;
    const item = (act, title, more, attrs) => `<button type="button" data-nav data-act="${act}" ${attrs || ''}><b>${title}</b>${more ? `<span>${more}</span>` : ''}</button>`;

    // Write to the page only when something changed.
    const last = new WeakMap();
    function put(el, prop, value) {
      if (!el) return;
      let m = last.get(el);
      if (!m) last.set(el, (m = {}));
      if (m[prop] === value) return;
      m[prop] = value;
      if (prop === 'html') el.innerHTML = value;
      else if (prop === 'text') el.textContent = value;
      else if (prop === 'hidden') el.hidden = value;
      else if (prop === 'class') el.className = value;
      else if (prop.startsWith('attr-')) el.setAttribute(prop.slice(5), value);
      else el.style.setProperty(prop, value);
    }

    // "Hold RT + tap A", drawn with the player's own buttons.
    function tokens(list) {
      return list.map((t) => {
        if (t.word) return `<span class="word-small">${t.word}</span>`;
        if (t.sign) return P.stickGlyph('left', B.slotAngle(t.sign));
        if (t.stick) return P.stickGlyph(t.stick, t.dir);
        const how = t.how === 'hold' ? 'Hold' : t.how === 'tap' ? 'Tap' : '';
        return `<span class="press">${how ? `<span class="word-small">${how}</span>` : ''}${key(t.action)}</span>`;
      }).join('');
    }

    // Progress: how each sign goes in sign practice.
    function signTable() {
      const rows = S.summary(app.stats);
      if (!rows.length) return '<h2>Sign practice</h2><p>Nothing yet. Try Flicks in Signs.</p>';
      return `<h2>Sign practice</h2><table><tbody><tr><th></th><td>Right</td><td>Pick</td><td>Cast</td></tr>${rows.map((r) => `<tr><th scope="row">${B.SIGN_BY_ID[r.id].name}</th><td>${r.right === null ? '' : pct(r.right)}</td><td>${r.selectMs === null ? '' : secs(r.selectMs)}</td><td>${r.castMs === null ? '' : secs(r.castMs)}</td></tr>`).join('')}</tbody></table>
        ${rows.filter((r) => r.wrong).length ? `<ul class="rows">${rows.filter((r) => r.wrong).map((r) => `<li><span>${B.SIGN_BY_ID[r.id].name}: often ${B.SIGN_BY_ID[r.wrong] ? B.SIGN_BY_ID[r.wrong].name : r.wrong === 'empty' ? 'the empty slot' : B.ITEM_BY_ID[r.wrong].name} instead</span><span>${plural(r.wrongN, 'time')}</span></li>`).join('')}</ul>` : ''}`;
    }

    // Reactions: heavy swings are Off, Dodge, or Sidestep and strike, chosen in one row.
    function heavyRow() {
      const mode = E.heavyMode(app.kinds);
      const about = { off: 'None this time', heavy: fill(E.KINDS.find((k) => k.id === 'heavy').about), flank: 'Dodge sideways past it, then hit its side' }[mode];
      return `<button type="button" data-nav data-act="kind:heavy" data-foes="axeman"><b>Heavy swings</b><span>${about}</span><em>${E.HEAVY.find((h) => h.id === mode).name}</em></button>`;
    }

    const STAGES = {
      flicks: { name: 'Flicks', about: 'A sign\'s name appears. Cast it, fast.' },
      read: { name: 'Read the fight', about: 'No name this time. See the enemy, choose the sign.' },
      pressure: { name: 'Under pressure', about: 'The same, while another enemy keeps attacking you.' },
    };

    // What to say about hits taken in a sparring fight, fitted to what caused most of them and how many enemies there were.
    function hitAdvice(r) {
      const t = r.tally;
      if (t.walled * 2 >= t.hit) return `${plural(t.walled, 'time')} the wall stopped your roll or dodge. Roll sideways, along the wall.`;
      if (t.busy * 2 >= t.hit) return `${plural(t.busy, 'hit')} landed while you were attacking or casting. Strike after its attack, then watch for the next one.`;
      if (r.level.endless || r.level.foes.length > 1) return `${plural(t.hit, 'hit')} landed with no answer. Watch the enemy that is winding up, not the one you are cutting.`;
      return `${plural(t.hit, 'hit')} landed with no answer. When its weapon goes back, get ready to answer.`;
    }

    // ---- The sign and item wheel ---------------------------------------------------------------------

    // The game's own colour for each sign's glyph.
    const TINT = { igni: '#ec6f82', quen: '#cfdc5e', axii: '#72d184', aard: '#a6e6ef', yrden: '#b893f2' };
    const WHEEL_SAYS = {
      empty: 'Nothing in this slot.',
      aard: 'Knocks enemies back and breaks a raised shield.', yrden: 'A circle that slows enemies and makes wraiths solid.',
      igni: 'A burst of fire. Drowners panic in the flames.', quen: 'A shield that takes the next blow.', axii: 'Stuns one enemy for a while.',
    };

    // The quick access wheel as the game draws it: eight round slots on a ring around a thin decagon.
    // `game` places it like the game does, over the dimmed yard; otherwise it sits on a dark panel.
    function wheelSvg(game) {
      const C0 = 200, R = 158, DISC = 34, POLY = 103;
      const at = (deg, r) => [C0 + Math.sin((deg * Math.PI) / 180) * r, C0 - Math.cos((deg * Math.PI) / 180) * r];
      const poly = Array.from({ length: 10 }, (_, i) => at(i * 36 + 18, POLY).map((n) => n.toFixed(1)).join(' ')).join(' ');
      const slots = B.WHEEL.map((w, i) => {
        const [x, y] = at(i * 45, R);
        const pos = `transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"`;
        const ring = `<circle class="halo" r="${DISC + 8}"/><circle class="halo2" r="${DISC + 3.5}"/><circle class="disc" r="${DISC}"/>`;
        if (w.kind === 'sign') {
          const name = B.SIGN_BY_ID[w.id].name;
          // The target ring (Flicks: where to go) is a breathing dashed ring in the sign's own colour, outside the slot,
          // so it never looks like the cream double ring of the slot you are on.
          return `<g class="slot" data-slot="${i}" ${pos} style="--tint:${TINT[w.id]}"><circle class="target" r="${DISC + 15}"/><g class="grow">${ring}<svg x="-14" y="-24" width="28" height="28">${P.signIcon(w.id)}</svg><text class="caps" y="17">${name.toUpperCase()}</text></g></g>`;
        }
        if (w.kind === 'empty') return `<g class="slot empty" data-slot="${i}" ${pos}><g class="grow">${ring}</g></g>`;
        const below = y > C0 + 10;
        const label = `<text class="name" y="${below ? DISC + 28 : -DISC - 14}">${w.kind === 'bomb' ? '' : B.ITEM_BY_ID[w.id].name}</text>`;
        return `<g class="slot item" data-slot="${i}" ${pos}><g class="grow">${ring}<svg class="icon" x="-17" y="-19" width="34" height="34">${P.itemIcon(w.kind === 'bomb' ? B.BOMBS[0] : w.id)}</svg>
          <g class="count" transform="translate(${DISC - 6} ${DISC - 6})"><circle r="11"/><text y="5">${w.kind === 'bomb' ? '' : '\u221e'}</text></g></g>${label}</g>`;
      }).join('');
      return `<div class="wheel${game ? ' game' : ''}" hidden><svg viewBox="0 0 400 420" aria-hidden="true">
          <polygon class="poly" points="${poly}"/><path class="chevron" d="M-12 6L0-6L12 6"/>
          <text class="mid" x="200" y="198"></text><text class="pick" x="200" y="222"></text>${slots}</svg>
        <p class="says"></p>
        <p class="prompts"><span>${key('select')} Select</span><span>${key('back')} Return</span><span>${P.stickGlyph('left', 315)} Highlight</span><span>${P.glyph(14)}${P.glyph(15)} Change item</span></p>
        <p class="letgo">Let go of ${key('wheel')} to choose</p></div>`;
    }

    // opts: { counts: bombs left by kind, target: a sign or item to pulse }
    function updateWheel(el, pad, opts) {
      const open = !!pad && pad.wheel.open;
      put(el, 'hidden', !open);
      put(document.getElementById('scene'), 'class', open && el.classList.contains('game') ? 'dim' : '');
      if (el.parentElement) el.parentElement.classList.toggle('wheel-on', open);
      if (!open) return;
      const w = pad.wheel, entry = B.WHEEL[w.slot];
      const id = entry.kind === 'bomb' ? w.bomb : entry.id;
      const counts = (opts && opts.counts) || null;
      const target = opts && opts.target ? B.slotOf(opts.target) : -1;
      for (const g of el.querySelectorAll('[data-slot]')) {
        const i = +g.dataset.slot;
        if (g.classList.contains('on') !== (i === w.slot)) {
          g.classList.toggle('on', i === w.slot);
          g.firstElementChild.setAttribute('transform', i === w.slot ? 'scale(1.15)' : ''); // the chosen slot is drawn larger
        }
        g.classList.toggle('pulse', i === target);
      }
      const bomb = el.querySelector('.slot.item[data-slot="' + B.slotOf('samum') + '"]');
      if (bomb && bomb.dataset.kind !== w.bomb) {
        bomb.dataset.kind = w.bomb;
        bomb.querySelector('.icon').innerHTML = P.itemIcon(w.bomb);
        bomb.querySelector('.name').textContent = B.ITEM_BY_ID[w.bomb].name;
      }
      if (bomb) bomb.querySelector('.count text').textContent = counts ? counts[w.bomb] : '';
      bomb && bomb.querySelector('.count').classList.toggle('none', !counts);
      const name = entry.kind === 'empty' ? 'Empty' : entry.kind === 'sign' ? B.SIGN_BY_ID[id].name : B.ITEM_BY_ID[id].name;
      put(el.querySelector('.mid'), 'text', name);
      put(el.querySelector('.pick'), 'text', entry.kind === 'bomb' ? `< ${B.BOMBS.indexOf(w.bomb) + 1}/${B.BOMBS.length} >` : '');
      put(el.querySelector('.says'), 'text', entry.kind === 'sign' || entry.kind === 'empty' ? WHEEL_SAYS[id] : B.ITEM_BY_ID[id].does);
      // The notch on the decagon points at the chosen slot.
      const a = w.slot * 45, rad = (a * Math.PI) / 180;
      put(el.querySelector('.chevron'), 'attr-transform', `translate(${(200 + Math.sin(rad) * 112).toFixed(1)} ${(200 - Math.cos(rad) * 112).toFixed(1)}) rotate(${a})`);
    }

    // ---- Timing bar: where the press fell against the window that would have worked --------------------

    const FROM = -900, TO = 350;
    const along = (ms) => ((Math.max(FROM, Math.min(TO, ms)) - FROM) / (TO - FROM)) * 100;
    const timingHtml = '<div class="timing"><i class="band"></i><i class="impact"></i><i class="mark"></i><span class="t-early">Early</span><span class="t-impact">Hit lands</span></div>';
    function updateTiming(el, j) {
      put($('.band', el), 'left', along(j.windowMs[0]) + '%');
      put($('.band', el), 'width', along(j.windowMs[1]) - along(j.windowMs[0]) + '%');
      put($('.impact', el), 'left', along(0) + '%');
      put($('.t-impact', el), 'left', along(0) + '%');
      put($('.mark', el), 'hidden', j.offsetMs === null);
      if (j.offsetMs !== null) put($('.mark', el), 'left', along(j.offsetMs) + '%');
    }

    // Dots for every counter on the same scale.
    function dotsHtml(offsets) {
      const w = -app.settings.counterWindow * 1000;
      return `<div class="timing dots"><i class="band" style="left:${along(w)}%;width:${along(0) - along(w)}%"></i><i class="impact" style="left:${along(0)}%"></i>${offsets.map((o) => `<i class="dot" style="left:${along(o)}%"></i>`).join('')}<span class="t-early">Early</span><span class="t-impact" style="left:${along(0)}%">Hit lands</span></div>`;
    }

    // ---- Button check -------------------------------------------------------------------------------

    const DOES = {
      fast: ['Fast attack'], strong: ['Strong attack'], roll: ['Roll', 'Hold: sprint'], guard: ['Counter', 'Hold: block'],
      wheel: ['Quick access wheel', 'Hold, pick with a stick'], quick: ['Quick item', 'Hold: aim'], lock: ['Lock on'],
      steel: ['Steel sword', 'Again: put it away'], silver: ['Silver sword', 'Again: put it away'],
      item1: ['Potion 1'], item2: ['Potion 2'], horse: ['Call horse', 'Double click'], pause: ['Game menu'], view: ['Pause menu'],
    };
    function doesWhat(i, signHeld) {
      const s = app.settings, b = s.bindings;
      if (signHeld && i !== b.sign) {
        const a = B.actionFor(b, i, 'chord');
        const sign = a && B.BY_ID[a].sign;
        if (sign) return [B.SIGN_BY_ID[sign].name, B.SIGN_BY_ID[sign].does];
      }
      const a = B.actionFor(b, i, 'play');
      let text = DOES[a] || [''];
      if (a === 'dodge') text = ['Dodge', s.disengage ? 'Hold: disengage' : ''];
      if (a === 'sign') text = s.castMode === 'quick' ? ['Signs', 'Hold, then press a button'] : ['Cast the chosen sign', 'Hold: alternate version'];
      if (i === 10) return ['Move', a === 'horse' ? 'Double click: call horse' : a ? 'Click: ' + text[0].toLowerCase() : ''];
      if (i === 11) return ['Camera', (a ? 'Click: ' + text[0].toLowerCase() + '. ' : '') + 'Flick: change target'];
      return text;
    }
    function eventName(ev) {
      const a = D.answerOf(ev);
      if (a) return D.KEYS[a.key].name + (a.dir ? ' ' + D.DIRS[a.dir].label : '');
      switch (ev.type) {
        case 'wheelClose': return B.SIGN_BY_ID[ev.sign].name + ' chosen';
        case 'swapTarget': return 'Change target ' + ev.side;
        case 'disengage': return 'Disengage';
        case 'view': return 'Pause menu';
        case 'pause': return 'Game menu';
        default: return null;
      }
    }

    // ---- Screens --------------------------------------------------------------------------------------

    const CUES = { full: 'Full', subtle: 'Subtle', none: 'None' };
    const screens = {
      connect: {
        theme: 'snow',
        html: () => `<div class="connect"><h1>Press any button on your controller</h1><div class="padspot"></div>
          <div class="help" hidden>
            <p><b>On a Mac,</b> pair by Bluetooth. Hold the small pair button until the Xbox light blinks quickly, then open System Settings, Bluetooth. A USB cable is often not enough on a Mac.</p>
            <p><b>On Windows,</b> use a USB cable, Bluetooth or the Xbox wireless adapter.</p>
            <p><b>If Steam is running,</b> it may be holding the controller. Close Steam, or turn off its desktop controller layout. Use Chrome for this page.</p>
          </div>
          <button type="button" class="quiet" data-nav data-default data-act="skip">Look around without a controller</button></div>`,
        ready() {
          parts.pad = P.createPadView('pad-large');
          $('.padspot').append(parts.pad.el);
          parts.since = performance.now();
        },
        frame(now) {
          parts.pad.update(app.pad);
          if (now - parts.since > 8000) put($('.help'), 'hidden', false);
        },
        found(odd) {
          $('h1').textContent = 'Controller found';
          $('.quiet').hidden = true;
          $('.help').hidden = true;
          parts.since = Infinity;
          if (odd) {
            $('.help').hidden = false;
            $('.help').innerHTML = '<p>This controller lists its buttons in an unusual order, so some may do the wrong thing. Try them in Button check. Fix any that are wrong in Settings, Remap buttons.</p>';
          }
        },
      },

      cast: {
        theme: 'snow',
        html: () => {
          const s = Object.assign({}, app.settings);
          const show = (mode, sign) => tokens(D.hintFor(sign, null, Object.assign({}, s, { castMode: mode }), 'aard'));
          return `<div class="choose"><h1>How do you cast signs?</h1>
            <div class="pair">
              <button type="button" data-nav data-default data-act="castMode:wheel"><b>Wheel</b><span>The game's default. Hold ${B.nameOf(s.bindings, 'wheel')}, pick a sign, then ${B.nameOf(s.bindings, 'sign')} casts it.</span><span class="demo">${show('wheel', 'igni')}</span></button>
              <button type="button" data-nav data-act="castMode:quick"><b>Quick</b><span>Quick Sign Casting is on in the game's options. Hold ${B.nameOf(s.bindings, 'sign')} and press a button.</span><span class="demo">${show('quick', 'aard')}</span></button>
            </div>
            <p>Not sure? Choose Wheel. You can change this in Settings.</p>${footer(false)}</div>`;
        },
      },

      home: {
        theme: 'snow', yard: true,
        html: () => {
          const n = D.suggest(app.stats, app.settings, E.LEVELS);
          return `<div class="column home"><h1>Training Yard</h1>
            <button type="button" class="next" data-nav data-default data-act="suggested">${esc(n.text)}</button>
            <nav class="list">${item('go:check', 'Button check', 'What every button does')}${item('go:callouts', 'Call-outs', 'An action appears, you press it')}
            ${item('go:reactions', 'Reactions', 'Answer one swing at a time')}${item('go:signs', 'Signs', 'Pick the right sign, fast')}${item('go:sparring', 'Sparring', 'Full fights, eight levels')}
            ${item('go:progress', 'Progress', 'Your numbers so far')}${item('go:settings', 'Settings', 'Signs, cues, speed, buttons')}</nav>
            <footer class="keys"><span>${key('select')} Select</span><span class="soundnote"></span></footer></div>`;
        },
        frame() { put($('.soundnote'), 'text', app.settings.sound && !app.soundOn() ? 'Click once anywhere to turn on sound.' : ''); },
      },

      check: {
        theme: 'snow',
        html: () => `<div class="check"><header><h1>Button check</h1><p class="leave">${key('pause')} Hold to leave <i><u></u></i></p><button type="button" class="quiet mouse" data-act="go:home">Leave</button></header>
          ${app.oddPad ? '<p class="warn">This controller lists its buttons in an unusual order. If a name lights up wrongly, change it in Settings, Remap buttons.</p>' : ''}
          <div class="bigspot"></div><p class="readout"><b>Press anything</b><span></span></p>${wheelSvg()}</div>`,
        ready() {
          parts.pad = P.createLabelledPad();
          $('.bigspot').append(parts.pad.el);
          parts.chord = null;
          parts.names = [];
        },
        events(list) {
          for (const ev of list) {
            const name = eventName(ev);
            if (!name) continue;
            parts.names.unshift(name);
            parts.names.length = Math.min(5, parts.names.length);
          }
          if (parts.names.length) {
            put($('.readout b'), 'text', parts.names[0]);
            put($('.readout span'), 'text', parts.names.length > 1 ? 'Before that: ' + parts.names.slice(1).join(', ') : '');
          }
        },
        frame() {
          const pad = app.pad, b = app.settings.bindings;
          const chord = !!pad && app.settings.castMode === 'quick' && pad.down[b.sign];
          if (parts.chord !== chord) {
            parts.chord = chord;
            parts.pad.label((i) => doesWhat(i, chord));
          }
          parts.pad.update(pad);
          updateWheel($('.wheel'), pad);
          put($('.leave u'), 'width', Math.round(app.leaving() * 100) + '%');
        },
      },

      callouts: {
        theme: 'snow', yard: true, up: 'home',
        html: () => `<div class="column"><h1>Call-outs</h1><p class="lead">An action appears, you press it. ${D.SET_LENGTH} in a set, about 2 minutes.</p>
          <nav class="list">${D.SETS.map((s, i) => {
            const r = app.stats.sets[s.id];
            return item('drill:' + s.id, s.name, s.about + (r ? `. Last time ${pct(r.accuracy)}, ${secs(r.medianMs)}` : ''), i === 0 ? 'data-default' : '');
          }).join('')}</nav>${footer()}</div>`,
      },

      drill: {
        theme: 'ink',
        html: () => `<div class="drill"><header><span class="count"></span><span class="set"></span><span>${key('pause')} Pause</span></header>
          <div class="stage"><p class="call" aria-live="polite"></p><p class="steps"></p><div class="hints"></div><p class="say"></p></div>
          ${wheelSvg()}<div class="ticks"></div><div class="padspot small"></div></div>`,
        ready() {
          const s = app.session;
          $('.set').textContent = D.SETS.find((x) => x.id === s.set).name;
          $('.ticks').innerHTML = '<i></i>'.repeat(D.SET_LENGTH);
          parts = { count: $('.count'), call: $('.call'), steps: $('.steps'), hints: $('.hints'), say: $('.say'), wheel: $('.wheel'), ticks: [...screenEl.querySelectorAll('.ticks i')], marks: 0 };
          addSmallPad();
        },
        frame() {
          const d = app.session && app.session.drill;
          if (parts.pad) parts.pad.update(app.pad);
          updateWheel(parts.wheel, app.pad);
          if (!d) {
            put(parts.call, 'text', 'Ready');
            put(parts.count, 'text', '');
            return;
          }
          const step = d.step;
          put(parts.count, 'text', Math.min(d.number, d.length) + ' of ' + d.length);
          put(parts.call, 'text', step.label);
          put(parts.call, 'class', 'call' + (d.waiting ? ' answered' : ''));
          put(parts.steps, 'html', d.prompt.steps.length > 1 ? d.prompt.steps.map((s, i) => `<span class="${i < d.stepIndex || d.waiting ? 'past' : i === d.stepIndex ? 'now' : ''}">${s.label}</span>`).join('') : '');
          const selected = app.pad ? app.pad.selected.sign : 'aard';
          put(parts.hints, 'html', d.hint && !d.waiting ? tokens(D.hintFor(step.key, step.dir, app.settings, selected)) : '');
          put(parts.say, 'text', d.message);
          put(parts.say, 'class', 'say ' + d.tone);
          // One tick per prompt: filled when right first time, barred when missed.
          const marks = app.session.marks;
          for (; parts.marks < marks.length; parts.marks++) parts.ticks[parts.marks].className = marks[parts.marks] ? 'ok' : 'miss';
        },
      },

      drillResults: {
        theme: 'ink', up: 'callouts',
        html: (r) => `<div class="results"><h1>${D.SETS.find((s) => s.id === r.set).name}: ${pct(r.accuracy)}</h1>
          <dl class="facts"><div><dt>Right first time</dt><dd>${r.clean} of ${r.total}</dd></div><div><dt>Usual answer time</dt><dd>${r.medianMs === null ? 'none yet' : secs(r.medianMs)}</dd></div></dl>
          <div class="halves"><div><h2>Slowest</h2>${r.slowest.length ? `<ul class="rows">${r.slowest.map((s) => `<li><span>${D.KEYS[s.key].name}</span><span class="tok">${tokens(D.hintFor(s.key, null, app.settings))}</span><span>${secs(s.ms)}</span></li>`).join('')}</ul>` : '<p>Nothing was right first time. Go again, the buttons will show.</p>'}</div>
          <div><h2>Mixed up</h2>${r.mixups.length ? `<ul class="rows">${r.mixups.slice(0, 3).map((m) => `<li><span>${D.KEYS[m.a].name} and ${D.KEYS[m.b].name}</span><span>${plural(m.n, 'time')}</span></li>`).join('')}</ul>` : `<p>${r.missed.length ? 'Right buttons, wrong direction. Point the stick before you press.' : 'None. Every press was the right button.'}</p>`}</div></div>
          <nav class="bar">${item('drill:' + r.set, 'Go again', '', 'data-default')}${item('go:callouts', 'Another set')}${item('go:home', 'Home')}</nav>${footer()}</div>`,
      },

      reactions: {
        theme: 'snow', yard: true, up: 'home',
        html: () => `<div class="column"><h1>Reactions</h1><p class="lead">Twenty attacks. Watch the body, then answer.</p>
          <nav class="list">${E.KINDS.filter((k) => k.id !== 'flank').map((k) => (k.id === 'heavy' ? heavyRow() : `<button type="button" data-nav data-act="kind:${k.id}" data-foes="${{ parry: 'bandit', wide: 'fiend' }[k.id]}" role="checkbox" aria-checked="${app.kinds.includes(k.id)}"><b>${k.name}</b><span>${fill(k.about)}</span><i class="tickbox"></i></button>`)).join('')}
            <button type="button" data-nav data-act="cycle:cues" data-adjust="cues"><b>Attack cues</b><span>${CUE_TEXT[app.settings.cues]}</span><em>${CUES[app.settings.cues]}</em></button>
            ${item('react', 'Start', '', 'data-default class="go" data-foes="bandit,axeman,drowner"')}</nav>${footer()}</div>`,
        focus(el) { if (el.dataset.foes) app.preview(el.dataset.foes.split(',')); },
      },

      reactionResults: {
        theme: 'snow', yard: true, up: 'reactions',
        html: (r) => {
          const lower = { full: 'subtle', subtle: 'none' }[app.settings.cues];
          const step = r.share >= 0.8 && lower;
          const bad = {};
          for (const j of r.list) if (['early', 'late', 'wrong', 'hit', 'sidestepped', 'backstepped', 'rolledaway'].includes(j.verdict)) bad[j.verdict] = (bad[j.verdict] || 0) + 1;
          const worst = Object.keys(bad).sort((a, b) => bad[b] - bad[a])[0];
          const say = { early: 'You mostly answered too early. Wait for the weapon to come forward.', late: 'You mostly answered too late. Move as the weapon starts forward.', wrong: 'You mostly used the wrong answer. Look at the weapon first: axes and claws of big beasts can\'t be parried.', hit: 'Most hits got no answer at all. Keep a finger resting on ' + B.nameOf(app.settings.bindings, 'guard') + '.' , sidestepped: 'You sidestepped well but did not strike. Hit its side with ' + B.nameOf(app.settings.bindings, 'fast') + ' within a second.', backstepped: 'You dodged back. Push the stick sideways as you press ' + B.nameOf(app.settings.bindings, 'dodge') + ', then hit its side.', rolledaway: 'You rolled away. Sidestep with ' + B.nameOf(app.settings.bindings, 'dodge') + ' instead, so you stay close enough to hit.' }[worst];
          return `<div class="column"><h1>${r.good} of ${r.total} answered</h1>
            <ul class="rows">${Object.keys(r.byKind).map((k) => `<li><span>${E.KINDS.find((x) => x.id === k).name}</span><span>${r.byKind[k].good} of ${r.byKind[k].n}</span></li>`).join('')}<li><span>Fastest wind-up reached</span><span>${pct(r.fastest)} of normal length</span></li></ul>
            ${r.offsets.length ? `<h2>Your counters</h2>${dotsHtml(r.offsets)}` : ''}
            <p class="lead">${step ? `That is enough to try ${CUES[lower].toLowerCase()} cues. ${CUE_TEXT[lower]}` : say || 'Clean work.'}</p>
            <nav class="list tight">${step ? item('cuesDown:' + lower, `Go again with ${lower === 'none' ? 'no' : 'subtle'} cues`, '', 'data-default') : ''}${item('react', 'Go again', '', step ? '' : 'data-default')}${item('go:reactions', 'Change the mix')}${item('go:home', 'Home')}</nav>${footer()}</div>`;
        },
      },

      signs: {
        theme: 'snow', yard: true, up: 'home',
        html: (d) => {
          const runs = app.stats.signRuns || {};
          const last = (id) => (runs[id] ? ` Last time ${pct(runs[id].accuracy)}.` : '');
          return `<div class="column"><h1>Signs</h1><p class="lead">Casting the right sign in a fight. ${S.SET_LENGTH} in a set, in your casting mode (${app.settings.castMode === 'quick' ? 'Quick' : 'Wheel'}).</p>
            <nav class="list">${Object.keys(STAGES).map((id, i) => item('signs:' + id, STAGES[id].name, STAGES[id].about + last(id), (d && d.stage ? d.stage === id : i === 0) ? 'data-default' : '')).join('')}</nav>${footer()}</div>`;
        },
      },

      flicks: {
        theme: 'ink', yard: true, clear: true,
        html: () => `<div class="hud flicks"><div class="where"><b></b><span>${key('pause')} Pause</span></div>
          <div class="flick"><p class="call" aria-live="polite"></p><div class="hints"></div></div>
          <p class="flick-say"></p><div class="ticks"></div>${wheelSvg(true)}<div class="padspot small"></div></div>`,
        ready() {
          $('.ticks').innerHTML = '<i></i>'.repeat(S.SET_LENGTH);
          parts = { where: $('.where b'), call: $('.flick .call'), hints: $('.flick .hints'), say: $('.flick-say'), wheel: $('.wheel'), ticks: [...screenEl.querySelectorAll('.ticks i')], marks: 0 };
          addSmallPad();
        },
        frame() {
          const s = app.session, f = s && s.flicks;
          if (parts.pad) parts.pad.update(app.pad);
          updateWheel(parts.wheel, app.pad, { target: f && f.hint && !f.waiting ? f.sign : null });
          if (!f) {
            put(parts.call, 'text', 'Ready');
            put(parts.where, 'text', '');
            return;
          }
          put(parts.where, 'text', Math.min(f.number, f.length) + ' of ' + f.length);
          put(parts.call, 'text', B.SIGN_BY_ID[f.sign].name);
          put(parts.call, 'class', 'call' + (f.waiting ? ' answered' : ''));
          const selected = app.pad ? app.pad.selected.sign : 'aard';
          put(parts.hints, 'html', f.hint && !f.waiting ? tokens(D.hintFor(f.sign, null, app.settings, selected)) : '');
          put(parts.say, 'text', f.message);
          put(parts.say, 'class', 'flick-say ' + f.tone);
          for (; parts.marks < f.log.length; parts.marks++) parts.ticks[parts.marks].className = f.log[parts.marks].clean ? 'ok' : 'miss';
        },
      },

      signsResults: {
        theme: 'ink', up: 'signs',
        html: (r) => {
          const picks = r.stage === 'flicks' && app.settings.castMode !== 'quick';
          const order = Object.keys(STAGES);
          const next = order[order.indexOf(r.stage) + 1];
          const what = (id) => (B.SIGN_BY_ID[id] ? B.SIGN_BY_ID[id].name : id === 'empty' ? 'The empty slot' : B.ITEM_BY_ID[id].name);
          const rows = r.signs.map((x) => `<li><span>${B.SIGN_BY_ID[x.id].name}</span><span>${x.clean} of ${x.n}</span><span>${picks && x.selectMs !== null ? secs(x.selectMs) : ''}</span><span>${x.castMs === null ? '' : secs(x.castMs)}</span></li>`).join('');
          const wrong = r.wrong.slice(0, 3).map((w) => `<li><span>${w.got ? what(w.got) : ''} for ${B.SIGN_BY_ID[w.want].name}</span><span>${w.n ? plural(w.n, 'time') : ''}</span></li>`).join('');
          return `<div class="results"><h1>${STAGES[r.stage].name}: ${pct(r.accuracy)}</h1>
            <dl class="facts"><div><dt>Right first time</dt><dd>${r.clean !== undefined ? r.clean : r.right} of ${r.total}</dd></div>
            ${picks ? `<div><dt>Usual time to pick</dt><dd>${r.selectMs === null ? 'none yet' : secs(r.selectMs)}</dd></div>` : ''}
            <div><dt>Usual time to cast</dt><dd>${r.castMs === null ? 'none yet' : secs(r.castMs)}</dd></div>
            ${r.late !== undefined ? `<div><dt>Too late</dt><dd>${r.late}</dd></div>` : ''}
            ${r.guardGood !== undefined ? `<div><dt>Blows answered meanwhile</dt><dd>${r.guardGood} of ${r.guardGood + r.guardBad}</dd></div>` : ''}</dl>
            <div class="halves"><div><h2>By sign</h2><ul class="rows signrows"><li class="head"><span></span><span>Right</span><span>${picks ? 'Pick' : ''}</span><span>Cast</span></li>${rows}</ul></div>
            <div><h2>Wrong picks</h2>${wrong ? `<ul class="rows">${wrong}</ul>` : '<p>None. Every sign you cast was the one asked for.</p>'}</div></div>
            <nav class="bar">${item('signs:' + r.stage, 'Go again', '', 'data-default')}${next ? item('signs:' + next, 'Next: ' + STAGES[next].name) : ''}${item('go:signs', 'All stages')}</nav>${footer()}</div>`;
        },
      },

      sparring: {
        theme: 'snow', yard: true, up: 'home',
        html: (d) => `<div class="column"><h1>Sparring</h1><nav class="list levels">${E.LEVELS.map((l) => {
          const s = app.stats.levels[l.id];
          const best = !s ? '' : l.endless ? (s.bestWave ? 'Best: wave ' + s.bestWave : '') : s.wins ? `Won with ${s.bestHealth} health` : 'Not won yet';
          const start = d && d.level ? d.level === l.id : l === nextLevel();
          return `<button type="button" data-nav data-act="level:${l.id}" data-foes="${(l.endless ? ['axeman', 'wraith', 'drowner'] : l.foes).join()}" data-lesson="${fill(l.lesson)}" ${start ? 'data-default' : ''}><b><i>${l.n}</i>${l.name}</b><span>${best}</span></button>`;
        }).join('')}</nav><p class="lesson"></p>${footer()}</div>`,
        focus(el) {
          if (!el.dataset.foes) return;
          app.preview(el.dataset.foes.split(','));
          $('.lesson').textContent = el.dataset.lesson;
        },
      },

      fight: {
        theme: 'ink', yard: true, clear: true,
        html: () => `<div class="hud"><div class="where"><b></b><span>${key('pause')} Pause</span></div>
          <div class="top"><div class="banner" hidden></div><div class="foe" hidden><span></span><div class="meter"><i></i></div></div><p class="note" hidden></p></div>
          <div class="verdict" hidden><b></b><span></span>${timingHtml}</div>
          <div class="me"><div class="chord" hidden>${B.SIGNS.map((s) => `<span>${key(s.action)} ${s.name}</span>`).join('')}</div>
            <div class="mine"><div class="sign"></div><div class="bars"><span class="gauge">Health</span><div class="meter health"><i></i></div><span class="gauge">Stamina</span><div class="meter stamina"><i></i></div><p class="kit"></p></div></div></div>
          ${wheelSvg(true)}<div class="padspot small"></div></div>`,
        ready() {
          parts = { where: $('.where b'), foe: $('.foe'), foeName: $('.foe span'), foeBar: $('.foe i'), banner: $('.banner'), note: $('.note'), verdict: $('.verdict'), head: $('.verdict b'), advice: $('.verdict > span'), timing: $('.timing'), me: $('.me'), sign: $('.sign'), health: $('.health i'), healthBox: $('.health'), stamina: $('.stamina i'), kit: $('.kit'), chord: $('.chord'), wheel: $('.wheel') };
          addSmallPad();
        },
        frame: fightFrame,
      },

      fightResults: {
        theme: 'snow', yard: true, up: 'sparring',
        html: (r) => {
          const i = E.LEVELS.findIndex((l) => l.id === r.level.id), next = E.LEVELS[i + 1];
          const t = r.tally;
          const title = r.level.endless ? `You reached wave ${r.wave}` : r.won ? 'You won' : 'You fell';
          const bad = ['early', 'late', 'wrong', 'hit'].sort((a, b) => t[b] - t[a])[0];
          const say = t[bad] < 2 ? '' : { early: `${plural(t.early, 'answer')} came too early. Wait for the weapon to come forward.`, late: `${plural(t.late, 'answer')} came too late. Move as the weapon starts forward.`, wrong: `${plural(t.wrong, 'time')} you used the wrong answer. ${fill('Axes, leaps and big beasts: dodge with {dodge}. Charges: roll with {roll}.')}`, hit: hitAdvice(r) }[bad];
          return `<div class="column"><h1>${title}</h1><p class="lead">Level ${r.level.n}, ${r.level.name}</p>
            <ul class="rows"><li><span>Time</span><span>${Math.round(r.time)} s</span></li>${r.level.endless ? '' : `<li><span>Health left</span><span>${Math.round(r.health)}</span></li>`}
            <li><span>Counters</span><span>${t.counter}</span></li><li><span>Blocks</span><span>${t.parried}</span></li><li><span>Dodges and rolls</span><span>${t.dodged + t.rolled}</span></li><li><span>Hits taken</span><span>${t.early + t.late + t.wrong + t.hit}</span></li></ul>
            <p class="lead">${say || (r.won ? 'Clean fight.' : fill(r.level.lesson))}</p>
            <nav class="list tight">${r.won && next ? item('level:' + next.id, 'Next: ' + next.name, '', 'data-default') : ''}${item('level:' + r.level.id, r.won ? 'Fight again' : 'Try again', '', r.won && next ? '' : 'data-default')}${item('go:sparring', 'All levels')}${item('go:home', 'Home')}</nav>${footer()}</div>`;
        },
      },

      progress: {
        theme: 'snow', up: 'home',
        html: () => {
          const s = app.stats;
          const keys = Object.keys(D.KEYS).filter((k) => s.actions[k] && s.actions[k].recent.length);
          const table = (title, list) => (list.length ? `<h2>${title}</h2><table><tbody>${list.map((k) => {
            const acc = D.accuracyOf(s, k), med = D.median(s.actions[k].times);
            return `<tr><th scope="row">${D.KEYS[k].name}</th><td class="barcell"><i style="width:${pct(acc)}"></i></td><td>${pct(acc)}</td><td>${med === null ? '' : secs(med)}</td></tr>`;
          }).join('')}</tbody></table>` : '');
          const signs = keys.filter((k) => D.KEYS[k].sign);
          const fight = keys.filter((k) => ['fast', 'strong', 'dodge', 'roll', 'counter', 'block', 'sprint'].includes(k));
          const tools = keys.filter((k) => !signs.includes(k) && !fight.includes(k));
          const pairs = D.mixupPairs(s.mixups).slice(0, 4);
          const won = E.LEVELS.filter((l) => s.levels[l.id]);
          return `<div class="progress"><header><h1>Progress</h1></header><div class="cols">
            <div>${keys.length ? table('Combat', fight) + table('Tools', tools) : '<h2>Call-outs</h2><p>No answers yet. Do a set of Call-outs and each button gets a score here.</p>'}</div>
            <div>${table('Signs', signs)}${signTable()}<h2>Mixed up</h2>${pairs.length ? `<ul class="rows">${pairs.map((p) => `<li><span>${D.KEYS[p.a].name} and ${D.KEYS[p.b].name}</span><span>${plural(p.n, 'time')}</span></li>`).join('')}</ul>` : '<p>No buttons confused lately.</p>'}</div>
            <div><h2>Counter timing</h2>${histogram(s.offsets)}<h2>Sparring</h2>${won.length ? `<ul class="rows">${won.map((l) => {
              const v = s.levels[l.id];
              return `<li><span>${l.n}. ${l.name}</span><span>${l.endless ? 'wave ' + (v.bestWave || 1) : v.wins ? `${v.bestTime} s, ${v.bestHealth} health` : 'not won yet'}</span></li>`;
            }).join('')}</ul>` : '<p>No fights yet. Start with level 1 in Sparring.</p>'}</div></div>
            <nav class="bar">${item('go:home', 'Home', '', 'data-default')}${item('overlay:reset', 'Reset progress')}</nav>${footer()}</div>`;
        },
      },

      settings: {
        theme: 'snow', up: 'home',
        html: (d) => `<div class="settings"><header><h1>Settings</h1></header><div class="split"><nav class="list rowlist">${ROWS.map((r) => rowHtml(r, d && d.row ? d.row === r.id : r === ROWS[0])).join('')}</nav>
          <aside><h2></h2><p></p><p class="aside-note">In this yard stamina refills in 3.5 seconds, which is kinder than the game, so you can practise signs more often.</p></aside></div>${footer()}</div>`,
        focus(el) {
          const r = ROWS.find((x) => x.id === el.dataset.row);
          if (!r) return;
          $('aside h2').textContent = r.name;
          $('aside p').innerHTML = fill(typeof r.help === 'function' ? r.help(app.settings) : r.help);
        },
      },

      remap: {
        theme: 'snow', up: 'settings',
        html: (d) => `<div class="remap"><header><h1>Remap buttons</h1><p>Match this to your game. Pick an action, then press the button you use for it.</p></header>
          <div class="cols">${[['Combat'], ['Signs and items'], ['Quick sign casting', 'Menus']].map((col) => `<div>${col.map((g) => `<h2>${g}</h2><nav class="list">${B.ACTIONS.filter((a) => a.group === g).map((a) => `<button type="button" data-nav data-act="remap:${a.id}" ${(d && d.row ? d.row === a.id : a.id === 'fast') ? 'data-default' : ''}><b>${a.name}</b><span class="tok">${key(a.id)}</span></button>`).join('')}</nav>`).join('')}</div>`).join('')}</div>${footer()}</div>`,
      },
    };

    const CUE_TEXT = {
      full: 'A closing ring and the right button over the enemy.',
      subtle: 'A white glint if you can parry, a red one if not.',
      none: 'Only the enemy\'s body. Closest to the real game.',
    };

    const onOff = (v) => (v ? 'On' : 'Off');
    const ROWS = [
      { id: 'castMode', name: 'Sign casting', show: (s) => ({ wheel: 'Wheel', quick: 'Quick' }[s.castMode]), help: (s) => (s.castMode === 'quick' ? 'Hold {sign} and press a button for each sign. In the game this is Options, Gameplay, Quick Sign Casting. We could not check these buttons against an official source, so try them in your game and change any that differ in Remap buttons.' : 'Hold {wheel}, pick a sign with a stick, let go, then {sign} casts it. This is the game\'s default. The wheel here has the game\'s layout: Igni at the top, Yrden left, Aard right.') },
      { id: 'wheelTime', name: 'Time while the wheel is open', show: (s) => ({ slowed: 'Slowed', paused: 'Paused' }[s.wheelTime]), help: (s) => (s.wheelTime === 'paused' ? 'Everything stops while the wheel is open, as in the game before patch 4.04.' : 'Time crawls while the wheel is open, as in the game since patch 4.04. Choose Paused if your game stops instead.') },
      { id: 'disengage', name: 'Remastered disengage', show: (s) => onOff(s.disengage), help: 'Turn this on if you play the Remastered version (5.0). Hold {dodge} to drop the lock-on, then press {roll} to run.' },
      { id: 'gameSpeed', name: 'Fight speed', range: true, show: (s) => pct(s.gameSpeed), help: 'Slow fights down while you learn. Go back to 100% before you trust your timing.' },
      { id: 'cues', name: 'Attack cues', show: (s) => CUES[s.cues], help: (s) => CUE_TEXT[s.cues] },
      { id: 'counterWindow', name: 'Counter window', range: true, show: (s) => s.counterWindow.toFixed(2) + ' s', help: 'How close to the hit a tap of {guard} still counts as a counter. 0.40 s is approximate: one player measured it in the original game.' },
      { id: 'holdMs', name: 'Tap or hold', range: true, show: (s) => s.holdMs + ' ms', help: 'A press shorter than this is a tap, longer is a hold. Raise it if your rolls turn into sprints.' },
      { id: 'stickSensitivity', name: 'Camera speed', range: true, show: (s) => pct(s.stickSensitivity), help: 'How fast the right stick turns the camera.' },
      { id: 'invertY', name: 'Invert camera up and down', show: (s) => onOff(s.invertY), help: 'On: push the right stick down to look up.' },
      { id: 'rumble', name: 'Rumble', show: (s) => onOff(s.rumble), help: 'The controller shakes on counters and hits.' },
      { id: 'sound', name: 'Sound', show: (s) => onOff(s.sound), help: 'The browser keeps the page silent until you click once or press a key.' },
      { id: 'livePad', name: 'Controller on screen', show: (s) => onOff(s.livePad), help: 'A small controller in the corner shows what you press.' },
      { id: 'remap', name: 'Remap buttons', act: 'go:remap', help: 'If you changed buttons in the game, change them here too.' },
      { id: 'defaults', name: 'Restore defaults', act: 'overlay:defaults', help: 'Puts every setting and button back. Your progress stays.' },
    ];

    function rowHtml(r, first) {
      const s = app.settings;
      if (r.act) return `<button type="button" data-nav data-row="${r.id}" data-act="${r.act}" ${first ? 'data-default' : ''}><b>${r.name}</b></button>`;
      const range = r.range && B.RANGES[r.id];
      const value = range
        ? `<em class="slide"><i data-step="-1">-</i><u><s style="width:${((s[r.id] - range[0]) / (range[1] - range[0])) * 100}%"></s></u><i data-step="1">+</i><span>${r.show(s)}</span></em>`
        : `<em>${r.show(s)}</em>`;
      return `<button type="button" data-nav data-row="${r.id}" data-adjust="${r.id}" data-act="${range ? 'none' : 'cycle:' + r.id}" ${first ? 'data-default' : ''}><b>${r.name}</b>${value}</button>`;
    }

    function nextLevel() {
      return E.LEVELS.find((l) => !(app.stats.levels[l.id] && app.stats.levels[l.id].wins)) || E.LEVELS[E.LEVELS.length - 1];
    }

    function histogram(offsets) {
      if (!offsets.length) return '<p>No counters yet. They show up here after Reactions or Sparring.</p>';
      const bins = new Array(25).fill(0);
      for (const o of offsets) bins[Math.max(0, Math.min(24, Math.floor((o - FROM) / 50)))]++;
      const most = Math.max(...bins);
      const w = -app.settings.counterWindow * 1000;
      const good = offsets.filter((o) => o >= w && o <= 0).length;
      return `<div class="histo"><i class="band" style="left:${along(w)}%;width:${along(0) - along(w)}%"></i>${bins.map((n) => `<i class="col" style="height:${(n / most) * 100}%"></i>`).join('')}<i class="impact" style="left:${along(0)}%"></i></div>
        <p class="axis"><span>Early</span><span style="left:${along(0)}%">Hit lands</span></p><p>${good} of ${offsets.length} taps fell inside the window.</p>`;
    }

    // ---- The fight display -----------------------------------------------------------------------------

    function addSmallPad() {
      if (!app.settings.livePad) return;
      parts.pad = P.createPadView('pad-small');
      $('.padspot').append(parts.pad.el);
    }

    function fightFrame(now) {
      const s = app.session;
      if (!s || !s.combat) return;
      const c = s.combat, p = c.player, pad = app.pad;
      if (parts.pad) parts.pad.update(pad);
      updateWheel(parts.wheel, pad, { counts: p.bombs });
      put(parts.where, 'text', s.read ? Math.min(s.read.length, s.read.number) + ' of ' + s.read.length : s.reactions ? Math.min(s.reactions.count, s.reactions.list.length + 1) + ' of ' + s.reactions.count : s.level.endless ? 'Wave ' + c.wave : 'Level ' + s.level.n);

      const foe = c.locked() || (s.lastHit && now - s.lastHit.at < 4000 ? c.enemies.find((e) => e.id === s.lastHit.id && e.state !== 'dead') : null);
      put(parts.foe, 'hidden', !foe || !!s.reactions);
      if (foe) {
        put(parts.foeName, 'text', foe.def.name);
        put(parts.foeBar, 'width', Math.round((foe.health / foe.def.health) * 100) + '%');
      }
      const banner = s.banner && now < s.banner.until ? s.banner.html : '';
      put(parts.banner, 'hidden', !banner);
      put(parts.banner, 'html', banner);
      const note = s.note && now - s.note.at < 3200 ? s.note.text : '';
      put(parts.note, 'hidden', !note);
      put(parts.note, 'text', note);

      const v = s.verdict;
      const show = v && (s.reactions ? now - v.at < 6000 : now - v.at < 2400);
      put(parts.verdict, 'hidden', !show);
      if (show && parts.shown !== v) {
        parts.shown = v;
        const bad = ['early', 'late', 'wrong', 'hit'].includes(v.j.verdict);
        put(parts.verdict, 'class', 'verdict' + (bad ? ' bad' : ''));
        put(parts.head, 'text', v.j.head || C.headline(v.j));
        put(parts.advice, 'text', v.j.advice);
        put(parts.timing, 'hidden', !s.reactions);
        if (v.j.windowMs) updateTiming(parts.timing, v.j);
      }

      const quick = app.settings.castMode === 'quick';
      put(parts.sign, 'html', pad ? P.signIcon(pad.selected.sign) + `<span>${B.SIGN_BY_ID[pad.selected.sign].name}</span>` : '');
      put(parts.chord, 'hidden', !(quick && pad && pad.down[app.settings.bindings.sign]));
      put(parts.health, 'width', Math.round(p.health) + '%');
      put(parts.healthBox, 'class', 'meter health' + (p.health <= 30 ? ' low' : ''));
      put(parts.stamina, 'width', Math.round(p.stamina) + '%');
      const thing = pad ? pad.selected.item : 'crossbow';
      put(parts.kit, 'html', `<span>${P.swordIcon()} ${{ none: 'Sheathed', steel: 'Steel', silver: 'Silver' }[p.sword]}</span><span>${P.itemIcon(thing)} ${B.ITEM_BY_ID[thing].bomb ? B.ITEM_BY_ID[thing].name + ' ' + p.bombs[thing] : 'Crossbow'}</span><span>${key('item1')} ${p.potions}</span><span>${key('item2')} ${p.brews}</span>`);
    }

    // ---- Overlays ---------------------------------------------------------------------------------------

    const overlays = {
      pause: {
        html: (d) => `<h1>Paused</h1>${d && d.why ? `<p>${d.why}</p>` : ''}<nav class="list">${item('resume', 'Go on', '', 'data-default')}${item('restart', 'Start over')}${item('leave', 'Leave')}</nav>`,
        back: () => app.resume(),
      },
      lost: {
        html: () => '<h1>Controller not responding</h1><p>Press any button on it to go on. If nothing happens, check its battery or connection.</p><nav class="list">' + item('leave', 'Leave', '', 'data-default') + '</nav>',
        back: () => {},
      },
      capture: {
        html: (d) => `<h1>${esc(B.BY_ID[d.id].name)}</h1><p>Press the button you use for this. It is ${P.glyph(app.settings.bindings[d.id])} now.</p><p class="wait"></p>`,
        frame(now) {
          const left = Math.ceil((overData.until - now) / 1000);
          put($('.wait', overlayEl), 'text', overData.say || `No change in ${Math.max(0, left)} s if you press nothing.`);
        },
        back: () => {},
      },
      clash: {
        html: (d) => `<h1>${B.buttonName(d.button)} is taken</h1><p>${P.glyph(d.button)} is ${d.others.map((o) => B.actionName(o)).join(' and ')} now. Swap them?</p><nav class="list">${item('swap', `Swap: ${B.actionName(d.id)} on ${B.buttonName(d.button)}`, '', 'data-default')}${item('close', 'Keep it as it was')}</nav>`,
      },
      reset: {
        html: () => '<h1>Reset progress?</h1><p>This deletes your call-out, reaction and sparring numbers. Settings stay.</p><nav class="list">' + item('close', 'Keep my progress', '', 'data-default') + item('resetStats', 'Reset progress') + '</nav>',
      },
      defaults: {
        html: () => '<h1>Restore defaults?</h1><p>Every setting and button goes back to how it started. Your progress stays.</p><nav class="list">' + item('close', 'Keep my settings', '', 'data-default') + item('restoreDefaults', 'Restore defaults') + '</nav>',
      },
    };

    // ---- What a press does --------------------------------------------------------------------------------

    function act(name, arg, el) {
      switch (name) {
        case 'go': app.go(arg); break;
        case 'skip': app.skip(); break;
        case 'castMode': app.chooseCasting(arg); break;
        case 'suggested': app.suggested(); break;
        case 'drill': app.startDrill(arg); break;
        case 'kind':
          app.toggleKind(arg);
          if (arg === 'heavy') el.outerHTML = heavyRow();
          for (const b of screenEl.querySelectorAll('[data-act^="kind:"][role="checkbox"]')) b.setAttribute('aria-checked', app.kinds.includes(b.dataset.act.slice(5)));
          if (arg === 'heavy') focusOn(screenEl.querySelector('[data-act="kind:heavy"]'));
          break;
        case 'react': app.startReactions(); break;
        case 'signs': app.startSigns(arg); break;
        case 'cuesDown': app.change('cues', arg); app.startReactions(); break;
        case 'level': app.startLevel(arg); break;
        case 'cycle': adjust(arg, 1, true); break;
        case 'overlay': overlay(arg); break;
        case 'close': closeOverlay(); break;
        case 'resetStats': app.resetStats(); closeOverlay(); show('progress'); break;
        case 'restoreDefaults': app.restoreDefaults(); closeOverlay(); show('settings', { row: 'defaults' }); break;
        case 'remap': app.startCapture(arg); break;
        case 'swap': app.swap(); break;
        case 'resume': app.resume(); break;
        case 'restart': app.restart(); break;
        case 'leave': app.leave(); break;
        default:
      }
    }

    // Change a setting by one step and redraw only its row.
    function adjust(id, by, wrapRound) {
      const s = app.settings;
      let v;
      if (B.RANGES[id]) {
        const [min, max, stepBy] = B.RANGES[id];
        v = Math.round((Math.max(min, Math.min(max, s[id] + by * stepBy))) * 1000) / 1000;
      } else if (B.CHOICES[id]) {
        const list = B.CHOICES[id];
        const i = list.indexOf(s[id]) + by;
        v = wrapRound ? list[(i + list.length) % list.length] : list[Math.max(0, Math.min(list.length - 1, i))];
      } else v = !s[id];
      if (v === s[id]) return;
      app.change(id, v);
      app.sound('move');
      const row = screenEl.querySelector(`[data-adjust="${id}"]`);
      if (!row) return;
      if (current === screens.settings) {
        const r = ROWS.find((x) => x.id === id);
        const box = document.createElement('div');
        box.innerHTML = rowHtml(r, false);
        row.innerHTML = box.firstElementChild.innerHTML;
        screens.settings.focus(row);
      } else {
        row.querySelector('em').textContent = CUES[s.cues];
        row.querySelector('span').textContent = CUE_TEXT[s.cues];
      }
    }

    // ---- Moving around -----------------------------------------------------------------------------------

    const layer = () => (over ? overlayEl : screenEl);
    const stops = () => [...layer().querySelectorAll('[data-nav]')].filter((n) => !n.hidden && n.offsetParent !== null);

    function focusOn(el) {
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest' });
    }
    function focusFirst() {
      focusOn(layer().querySelector('[data-default]') || stops()[0]);
    }

    // Nearest item in that direction; up and down wrap round at the ends.
    function move(dir) {
      const list = stops();
      const cur = document.activeElement;
      if (!list.includes(cur)) return focusFirst();
      const sideways = dir === 'left' || dir === 'right';
      if (sideways && cur.dataset.adjust) return adjust(cur.dataset.adjust, dir === 'left' ? -1 : 1, false);
      const sign = dir === 'up' || dir === 'left' ? -1 : 1;
      const a = cur.getBoundingClientRect();
      const measure = (n) => {
        const r = n.getBoundingClientRect();
        const ahead = sideways ? (r.left + r.right - a.left - a.right) / 2 : (r.top + r.bottom - a.top - a.bottom) / 2;
        const gap = sideways ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
        return { ahead: ahead * sign, gap };
      };
      let best = null, score = Infinity, far = null, farthest = 0;
      for (const n of list) {
        if (n === cur) continue;
        const { ahead, gap } = measure(n);
        if (ahead > 3 && ahead + gap * 4 < score) { best = n; score = ahead + gap * 4; }
        if (!sideways && gap === 0 && -ahead > farthest) { far = n; farthest = -ahead; }
      }
      const to = best || far;
      if (!to) return;
      app.sound('move');
      focusOn(to);
    }

    function select() {
      const cur = document.activeElement;
      if (!stops().includes(cur)) return focusFirst();
      app.sound('select');
      cur.click();
    }

    function back() {
      if (over) {
        app.sound('back');
        if (over.back) over.back();
        else closeOverlay();
      } else if (current && current.up) {
        app.sound('back');
        app.go(current.up);
      }
    }

    root.addEventListener('click', (e) => {
      const stepper = e.target.closest('[data-step]');
      if (stepper) return adjust(stepper.closest('[data-adjust]').dataset.adjust, +stepper.dataset.step, false);
      const el = e.target.closest('[data-act]');
      if (!el || !layer().contains(el)) return;
      if (current === screens.home && !over) homeLeft = el.dataset.act;
      const [name, arg] = el.dataset.act.split(':');
      act(name, arg, el);
    });
    root.addEventListener('pointermove', (e) => {
      if (e.movementX === 0 && e.movementY === 0) return;
      const el = e.target.closest('[data-nav]');
      if (el && layer().contains(el) && document.activeElement !== el) el.focus({ preventScroll: true });
    });
    root.addEventListener('focusin', (e) => {
      const el = e.target.closest('[data-nav]');
      if (el && !over && current && current.focus) current.focus(el);
    });

    // ---- Showing things ------------------------------------------------------------------------------------

    function show(name, d) {
      closeOverlay(true);
      current = screens[name];
      data = d || null;
      parts = {};
      screenEl.className = 'screen ' + current.theme + (current.yard ? ' yard' : '') + (current.clear ? ' clear' : '') + ' s-' + name;
      put(document.getElementById('scene'), 'class', ''); // a wheel left open does not keep the yard dark
      screenEl.innerHTML = current.html(data);
      if (current.ready) current.ready(data);
      if (current.yard && !current.clear) app.preview([]);
      const left = name === 'home' && homeLeft && screenEl.querySelector(`[data-act="${homeLeft}"]`);
      if (left) focusOn(left);
      else focusFirst();
      if (document.activeElement === document.body && current.focus) focusFirst();
      return current;
    }

    function overlay(name, d) {
      if (!over) cameFrom = document.activeElement;
      over = overlays[name];
      overData = d || {};
      overlayEl.hidden = false;
      overlayEl.className = 'overlay ink o-' + name;
      overlayEl.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${over.html(overData)}</div>`;
      focusFirst();
    }
    function closeOverlay(quiet) {
      if (!over) return;
      over = null;
      overData = null;
      overlayEl.hidden = true;
      overlayEl.innerHTML = '';
      if (!quiet && cameFrom && document.contains(cameFrom)) cameFrom.focus({ preventScroll: true });
    }

    return {
      show, overlay, closeOverlay, move, select, back,
      frame(now) {
        if (current && current.frame) current.frame(now);
        if (over && over.frame) over.frame(now);
      },
      events(list) { if (current && current.events) current.events(list); },
      found(odd) { if (current.found) current.found(odd); },
      captureSays(text) { if (overData) overData.say = text; },
      notice(text) { put(notice, 'hidden', !text); put(notice, 'text', text || ''); },
      key,
      esc,
      fill,
      get usesYard() { return !!(current && current.yard); },
      get overlayName() { return over ? Object.keys(overlays).find((k) => overlays[k] === over) : null; },
      get focused() { const el = document.activeElement; return el && el.dataset && el.dataset.act ? el.dataset.act : null; },
    };
  }

  WT.ui = { createUI };
})();

// Button glyphs, sign icons, and the live drawing of an Xbox controller.
(function () {
  'use strict';
  const B = WT.bindings;

  const ARROW = { up: 0, right: 90, down: 180, left: 270 };

  // A button as it looks on the pad. Size follows the font size of whatever it sits in.
  function glyph(index) {
    const b = B.BUTTONS[index];
    if (!b) return '<span class="key key-plain">?</span>';
    const name = b.name;
    if (b.kind === 'face') return `<span class="key key-face" style="--c:${b.color};--ink-on:${b.ink}" role="img" aria-label="${name}">${name}</span>`;
    if (b.kind === 'dpad') {
      return `<svg class="key key-svg" viewBox="0 0 40 40" role="img" aria-label="${name}"><path class="pad-plus" d="M14 3h12v11h11v12H26v11H14V26H3V14h11z"/><path class="pad-plus-on" transform="rotate(${ARROW[b.dir]} 20 20)" d="M14 3h12v11l-6 5-6-5z"/></svg>`;
    }
    if (b.kind === 'stick') {
      const letter = index === 10 ? 'L' : 'R';
      return `<svg class="key key-svg" viewBox="0 0 40 40" role="img" aria-label="${name}"><circle class="stick-ring" cx="20" cy="22" r="15"/><circle class="stick-cap" cx="20" cy="22" r="10"/><text x="20" y="27" text-anchor="middle">${letter}</text><path class="stick-push" d="M20 13l-5-8h10z"/></svg>`;
    }
    if (b.kind === 'menu') {
      const icon = index === 9 ? '<path d="M11 14h18M11 20h18M11 26h18"/>' : '<path d="M11 12h11v9H11zM18 19h11v9H18z"/>';
      return `<svg class="key key-svg key-menu" viewBox="0 0 40 40" role="img" aria-label="${name}"><circle cx="20" cy="20" r="17"/>${icon}</svg>`;
    }
    return `<span class="key key-plain" role="img" aria-label="${name}">${name}</span>`;
  }

  // A stick pushed one way: up, down, left, right, or a number of degrees clockwise from up.
  function stickGlyph(which, dir) {
    const deg = typeof dir === 'number' ? dir : ARROW[dir];
    const a = (deg * Math.PI) / 180, x = 20 + Math.sin(a) * 6, y = 20 - Math.cos(a) * 6;
    return `<svg class="key key-svg" viewBox="0 0 40 40" role="img" aria-label="${which} stick"><circle class="stick-ring" cx="20" cy="20" r="18"/><circle class="stick-cap" cx="${x}" cy="${y}" r="10.5"/><path class="stick-arrow" transform="rotate(${deg} 20 20)" d="M20 4.5l4.6 8h-9.2z"/></svg>`;
  }

  // Plain pictures of what each sign does: gust, snare, flame, shell, swirl.
  const SIGN_ART = {
    aard: '<path d="M5 13h17a4.5 4.5 0 1 0-4.3-6M5 20h25a4.5 4.5 0 1 1-4.3 6M5 27h12a4 4 0 1 1-3.8 5.2"/>',
    yrden: '<circle cx="20" cy="22" r="14"/><path d="M20 5v12M11 33l5-8M29 33l-5-8"/><circle cx="20" cy="21" r="3"/>',
    igni: '<path d="M20 4c2 7 10 10 10 20a10 10 0 0 1-20 0c0-5 3-7 4-11 2 2 3 3 3 5 2-4 3-8 3-14z"/><path d="M20 23c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z"/>',
    quen: '<path d="M20 4l14 8v12c0 6-6 10-14 13C12 34 6 30 6 24V12z"/><path d="M13 16l7-4 7 4v7c0 3-3 5-7 7-4-2-7-4-7-7z"/>',
    axii: '<path d="M20 20a3 3 0 1 1 3 3 7 7 0 1 1 4-7 11 11 0 1 1-10-7 15 15 0 0 1 14 5"/>',
  };
  const ITEM_ART = {
    crossbow: '<path d="M20 4v32M6 14c5-7 23-7 28 0M6 14l14 8 14-8M15 33h10"/>',
    // A round bomb with a fuse: Samum with a flash, Northern Wind with a frost star.
    samum: '<circle cx="18" cy="24" r="11"/><path d="M25 15l4-5M29 10c2-3 5-2 5 1M18 18v12M12 24h12M14 20l8 8M22 20l-8 8"/>',
    northern: '<circle cx="18" cy="24" r="11"/><path d="M25 15l4-5M29 10c2-3 5-2 5 1M18 17v14M12 20.5l12 7M24 20.5l-12 7"/>',
  };
  const SWORD_ART = '<path d="M32 4l-2 8-15 15-4-4L26 8zM9 21l8 8M11 27l-6 6"/>';
  const art = (inner, label) => `<svg class="art" viewBox="0 0 40 40" role="img" aria-label="${label}">${inner}</svg>`;
  const signIcon = (id) => art(SIGN_ART[id], B.SIGN_BY_ID[id].name);
  const itemIcon = (id) => art(ITEM_ART[id], B.ITEM_BY_ID[id] ? B.ITEM_BY_ID[id].name : id);
  const swordIcon = () => art(SWORD_ART, 'Sword');

  // ---- The live pad ------------------------------------------------------------------------------

  const FACE = { 0: [455, 203], 1: [493, 165], 2: [417, 165], 3: [455, 127] };
  const DPAD = { 12: 0, 15: 90, 13: 180, 14: 270 };

  function padSvg() {
    const face = Object.keys(FACE).map((i) => {
      const b = B.BUTTONS[i], [x, y] = FACE[i];
      return `<g data-b="${i}" class="p-face" style="--c:${b.color};--ink-on:${b.ink}"><circle cx="${x}" cy="${y}" r="19"/><text x="${x}" y="${y + 8}" text-anchor="middle">${b.name}</text></g>`;
    }).join('');
    const plus = Object.keys(DPAD).map((i) => `<path data-b="${i}" class="p-dpad" transform="rotate(${DPAD[i]} 250 252)" d="M238 214h24v25l-12 12-12-12z"/>`).join('');
    const trigger = (i, x, label) => `<g data-b="${i}" class="p-trigger"><path class="p-shell" d="M${x} 58V30c0-16 10-24 26-24h28c16 0 26 8 26 24v28z"/><clipPath id="clip${i}"><path d="M${x} 58V30c0-16 10-24 26-24h28c16 0 26 8 26 24v28z"/></clipPath><rect class="p-pull" clip-path="url(#clip${i})" x="${x}" y="58" width="80" height="0"/><text x="${x + 40}" y="42" text-anchor="middle">${label}</text></g>`;
    const bumper = (i, d, x, label) => `<g data-b="${i}" class="p-bumper"><path d="${d}"/><text x="${x}" y="90" text-anchor="middle">${label}</text></g>`;
    const stick = (i, x, y) => `<g data-b="${i}" class="p-stick"><circle class="p-well" cx="${x}" cy="${y}" r="41"/><circle class="p-cap" data-cap="${i}" cx="${x}" cy="${y}" r="28"/></g>`;
    return `<path class="p-body" d="M178 98c-40 0-68 14-84 52C68 214 38 318 48 376c8 42 52 50 84 18 30-30 52-72 86-82h204c34 10 56 52 86 82 32 32 76 24 84-18 10-58-20-162-46-226-16-38-44-52-84-52z"/>
      ${trigger(6, 146, 'LT')}${trigger(7, 414, 'RT')}
      ${bumper(4, 'M112 100c10-20 32-34 62-34h74c8 0 12 5 12 12v16z', 190, 'LB')}${bumper(5, 'M528 100c-10-20-32-34-62-34h-74c-8 0-12 5-12 12v16z', 450, 'RB')}
      <g class="p-guide"><circle cx="320" cy="122" r="15"/></g>
      <g data-b="8" class="p-small"><circle cx="285" cy="165" r="12"/><path d="M279 160h7v6h-7zM284 164h7v6h-7z"/></g>
      <g data-b="9" class="p-small"><circle cx="355" cy="165" r="12"/><path d="M349 161h12M349 165h12M349 169h12"/></g>
      ${stick(10, 185, 165)}${stick(11, 390, 252)}
      <circle class="p-well" cx="250" cy="252" r="44"/>${plus}${face}`;
  }

  let serial = 0;

  // { el, update(padState) }. padState may be null when nothing is connected.
  function createPadView(className) {
    const el = document.createElement('div');
    el.className = 'pad ' + (className || '');
    const id = ++serial;
    el.innerHTML = `<svg viewBox="30 0 580 420" aria-hidden="true">${padSvg().replace(/clip(6|7)/g, 'clip$1-' + id)}</svg>`;
    return { el, update: live(el) };
  }

  // Returns a function that lights up a pad drawing. Only touches what changed.
  function live(el) {
    const parts = [];
    for (const node of el.querySelectorAll('[data-b]')) parts[+node.dataset.b] = { node, on: false };
    const pulls = { 6: el.querySelector('[data-b="6"] .p-pull'), 7: el.querySelector('[data-b="7"] .p-pull') };
    const caps = { 10: el.querySelector('[data-cap="10"]'), 11: el.querySelector('[data-cap="11"]') };
    const was = {};
    const move = (key, node, value, apply) => {
      if (was[key] === value) return;
      was[key] = value;
      apply(node, value);
    };
    return function update(pad) {
      for (let i = 0; i < 16; i++) {
        const on = !!pad && pad.down[i];
        if (parts[i] && parts[i].on !== on) {
          parts[i].on = on;
          parts[i].node.classList.toggle('on', on);
        }
      }
      for (const i of [6, 7]) {
        const v = pad ? Math.round(pad.values[i] * 20) / 20 : 0;
        move(i, pulls[i], v, (n) => { n.setAttribute('y', 58 - 52 * v); n.setAttribute('height', 52 * v); });
      }
      for (const [i, s] of [[10, pad && pad.left], [11, pad && pad.right]]) {
        const v = s ? `translate(${(s.x * 15).toFixed(1)} ${(s.y * 15).toFixed(1)})` : '';
        move('s' + i, caps[i], v, (n) => { n.setAttribute('transform', v); n.classList.toggle('moved', !!s && s.mag > 0); });
      }
    };
  }

  // ---- Big pad with a label on every input, used by Button check -----------------------------------

  // For each input: text side, text position, and the line from the text to the button.
  // The pad is drawn 330 to the right in a 1300-wide frame. Lines are laid out by hand so none cross.
  const LABELS = {
    6: ['end', 306, 30, 'M318 30H474'], 4: ['end', 306, 88, 'M318 88H448'], 10: ['end', 306, 152, 'M318 160H472'],
    12: ['end', 306, 208, 'M318 216H440L572 224'], 14: ['end', 306, 258, 'M318 256H548'],
    13: ['end', 306, 318, 'M318 316H530L574 286'], 15: ['end', 306, 378, 'M318 376H566L606 334V262'],
    8: ['middle', 580, -30, 'M580 -20V-6L615 20V152'], 9: ['middle', 722, -30, 'M722 -20V-6L685 20V152'],
    7: ['start', 994, 30, 'M982 30H826'], 5: ['start', 994, 88, 'M982 88H852'], 3: ['start', 994, 138, 'M982 134H880L806 127'],
    1: ['start', 994, 184, 'M982 182H880L844 168'], 0: ['start', 994, 232, 'M982 230H860L802 214'], 2: ['start', 994, 292, 'M982 290H870L772 236L753 186'],
    11: ['start', 994, 348, 'M982 346H840L758 268'],
  };

  function createLabelledPad() {
    const el = document.createElement('div');
    el.className = 'bigpad';
    const id = ++serial;
    const labels = Object.keys(LABELS).map((i) => {
      const [anchor, x, y, line] = LABELS[i];
      return `<g class="tag" data-tag="${i}"><path d="${line}"/>
        <text class="tag-name" x="${x}" y="${y + 1}" text-anchor="${anchor}"></text><text class="tag-more" x="${x}" y="${y + 23}" text-anchor="${anchor}"></text></g>`;
    }).join('');
    el.innerHTML = `<svg viewBox="0 -56 1300 486" role="img" aria-label="Xbox controller with the name of what each button does"><g transform="translate(330 0)">${padSvg().replace(/clip(6|7)/g, 'clip$1-' + id)}</g>${labels}</svg>`;
    const update = live(el);
    const tags = {};
    for (const n of el.querySelectorAll('[data-tag]')) tags[n.dataset.tag] = { node: n, name: n.querySelector('.tag-name'), more: n.querySelector('.tag-more') };
    return {
      el,
      // names(i) returns [first line, second line].
      label(names) {
        for (const i of Object.keys(tags)) {
          const [a, b] = names(+i);
          tags[i].name.textContent = a;
          tags[i].more.textContent = b || '';
          tags[i].node.classList.toggle('dim', !a);
        }
      },
      update(pad) {
        update(pad);
        for (const i of Object.keys(tags)) {
          const s = i === '10' ? pad && pad.left.mag > 0 : i === '11' ? pad && pad.right.mag > 0 : false;
          tags[i].node.classList.toggle('on', !!pad && (pad.down[i] || s));
        }
      },
    };
  }

  WT.padview = { glyph, stickGlyph, signIcon, itemIcon, swordIcon, createPadView, createLabelledPad };
})();

// Call-outs: what can be asked, how an answer is judged, which action to ask next, and the saved stats.
// Pure: time (ms) and the random source are passed in.
(function (root, factory) {
  const bindings = typeof require === 'function' ? require('./bindings.js') : root.WT.bindings;
  const api = factory(bindings);
  root.WT = root.WT || {};
  root.WT.drills = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (B) {
  'use strict';

  const SET_LENGTH = 30;
  const CLEAN_MS = 900;        // an answer faster than this counts towards fading the hint
  const WHEEL_CLEAN_MS = 2400; // picking on the wheel takes four movements, so it gets longer
  const CLEAN_TO_FADE = 3;
  const HINT_DELAY_MS = 1500;
  const GAP_MS = 500;
  const KEEP_RESULTS = 30, KEEP_TIMES = 20, KEEP_OFFSETS = 200, KEEP_MIXUPS = 60;

  const DIRS = {
    forward: { label: 'forward', stick: 'up', push: 'forward' },
    back: { label: 'back', stick: 'down', push: 'back' },
    left: { label: 'left', stick: 'left', push: 'left' },
    right: { label: 'right', stick: 'right', push: 'right' },
  };

  // One entry per thing that can be asked or pressed by mistake. `bind` is the action in the binding table.
  const KEYS = {
    fast: { name: 'Fast attack', bind: 'fast' },
    strong: { name: 'Strong attack', bind: 'strong' },
    dodge: { name: 'Dodge', bind: 'dodge', directed: true },
    roll: { name: 'Roll', bind: 'roll', directed: true },
    sprint: { name: 'Sprint', bind: 'roll', how: 'hold' },
    counter: { name: 'Counter', bind: 'guard', how: 'tap' },
    block: { name: 'Block', bind: 'guard', how: 'hold' },
    steel: { name: 'Steel sword', bind: 'steel' },
    silver: { name: 'Silver sword', bind: 'silver' },
    item1: { name: 'Potion 1', bind: 'item1' },
    item2: { name: 'Potion 2', bind: 'item2' },
    quick: { name: 'Quick item', bind: 'quick', how: 'tap' },
    'quick-aim': { name: 'Aim quick item', bind: 'quick', how: 'hold' },
    lock: { name: 'Lock on', bind: 'lock' },
    wheel: { name: 'Quick access wheel', bind: 'wheel', how: 'hold' },
    horse: { name: 'Call horse', bind: 'horse' },
  };
  for (const s of B.SIGNS) {
    KEYS[s.id] = { name: s.name, bind: s.action, sign: s.id, how: 'tap' };
    KEYS[s.id + '-alt'] = { name: s.name + ', held', bind: s.action, sign: s.id, how: 'hold', alt: true };
  }

  const SETS = [
    { id: 'core', name: 'Core combat', about: 'Attacks, dodge, roll, counter and block' },
    { id: 'signs', name: 'Signs', about: 'All five signs, tapped and held' },
    { id: 'tools', name: 'Tools', about: 'Swords, potions, quick item, lock on and the wheel' },
    { id: 'all', name: 'Everything', about: 'All of the above, mixed' },
    { id: 'sequences', name: 'Sequences', about: 'Short combinations, as you use them in a fight' },
  ];

  const step = (key, dir) => ({ key, dir: dir || null, label: KEYS[key].name + (dir ? ' ' + DIRS[dir].label : '') });
  const single = (key, dir) => ({ id: key + (dir ? '-' + dir : ''), steps: [step(key, dir)] });

  function buildPrompts(setId) {
    const core = [single('fast'), single('strong'), single('counter'), single('block')];
    for (const key of ['dodge', 'roll']) for (const dir of Object.keys(DIRS)) core.push(single(key, dir));
    const signs = B.SIGNS.map((s) => single(s.id)).concat(B.SIGNS.map((s) => single(s.id + '-alt')));
    const tools = ['steel', 'silver', 'item1', 'item2', 'quick', 'lock', 'wheel'].map((k) => single(k));
    switch (setId) {
      case 'core': return core;
      case 'signs': return signs;
      case 'tools': return tools;
      case 'all': return core.concat(signs, tools);
      case 'sequences': return [
        { id: 'seq-dodge', steps: [step('dodge', 'back'), step('fast'), step('fast')] },
        { id: 'seq-aard', steps: [step('aard'), step('strong')] },
        { id: 'seq-counter', steps: [step('counter'), step('strong')] },
        { id: 'seq-quen', steps: [step('quen'), step('roll', 'forward'), step('fast'), step('fast')] },
        { id: 'seq-away', steps: [Object.assign(step('roll', 'back'), { label: 'Roll away' }), step('quick')] },
      ];
      default: throw new Error('Unknown set ' + setId);
    }
  }

  // Stick direction in four slices, or null when the stick is near the middle.
  function dirOf(stick) {
    if (!stick || stick.mag < 0.3) return null;
    if (Math.abs(stick.x) > Math.abs(stick.y)) return stick.x < 0 ? 'left' : 'right';
    return stick.y < 0 ? 'forward' : 'back';
  }

  // Which key an input event answers, or null when the event is only part of an action.
  function answerOf(ev) {
    switch (ev.type) {
      case 'fast': case 'strong': case 'lock': case 'steel': case 'silver': case 'item1': case 'item2': case 'horse':
        return { key: ev.type };
      case 'dodge': case 'roll': return { key: ev.type, dir: dirOf(ev.dir) };
      case 'sprintStart': return { key: 'sprint' };
      case 'guardTap': return { key: 'counter' };
      case 'guardHold': return { key: 'block' };
      case 'signCast': return { key: ev.alt ? ev.sign + '-alt' : ev.sign };
      case 'quickItem': return { key: ev.aim ? 'quick-aim' : 'quick' };
      case 'wheelOpen': return { key: 'wheel' };
      default: return null;
    }
  }

  // What the player physically does for a key, as glyph tokens the interface can draw.
  function hintFor(key, dir, settings, selectedSign) {
    const k = KEYS[key];
    const out = [];
    if (dir) out.push({ stick: 'left', dir: DIRS[dir].stick }, { word: '+' });
    if (k.sign && settings.castMode === 'quick') {
      out.push({ action: 'sign', how: 'hold' }, { word: '+' }, { action: k.bind, how: k.how });
    } else if (k.sign) {
      if (selectedSign !== k.sign) {
        out.push({ action: 'wheel', how: 'hold' }, { word: '+' }, { stick: 'left', sign: k.sign }, { word: 'then' });
      }
      out.push({ action: 'sign', how: k.how });
    } else out.push({ action: k.bind, how: k.how });
    return out;
  }

  function pressWords(key, settings) {
    const k = KEYS[key];
    const b = settings.bindings;
    if (k.sign) {
      const held = k.alt ? ' held' : '';
      return settings.castMode === 'quick' ? B.nameOf(b, 'sign') + ' + ' + B.nameOf(b, k.bind) + held : B.nameOf(b, 'sign') + held;
    }
    const name = B.nameOf(b, k.bind);
    if (key === 'counter') return 'a tap of ' + name;
    if (k.how === 'hold') return name + ' held down';
    return name;
  }

  // The sign button on its own, in Quick mode, where the chord was wanted.
  function loneMessage(key, settings) {
    return 'That was ' + B.nameOf(settings.bindings, 'sign') + ' on its own, which casts the sign picked on the wheel. ' + KEYS[key].name + ' is ' + pressWords(key, settings) + '.';
  }

  function wrongMessage(want, got, settings) {
    const k = KEYS[want.key];
    const b = settings.bindings;
    const push = want.dir ? 'Push the left stick ' + DIRS[want.dir].push + ', then press ' + B.nameOf(b, k.bind) + '.' : '';
    if (want.key === got.key) {
      return got.dir
        ? 'That was ' + k.name + ' ' + DIRS[got.dir].label + '. ' + push
        : 'That was ' + k.name + ' with no direction. ' + push;
    }
    const words = pressWords(got.key, settings);
    const said = 'That was ' + words + ', ' + KEYS[got.key].name + '. ';
    if (k.sign && settings.castMode !== 'quick') {
      const sign = KEYS[k.sign].name, cast = B.nameOf(b, 'sign');
      // The right sign was already picked on the wheel; only the tap or the hold was off.
      if (KEYS[got.key].sign === k.sign) return k.alt ? 'Hold ' + cast + ' for the alternate ' + sign + '.' : 'Tap ' + cast + ' for ' + sign + '. Holding it casts the alternate.';
      return said + 'For ' + sign + ', hold ' + B.nameOf(b, 'wheel') + ', pick it, then ' + (k.alt ? 'hold ' : 'press ') + cast + '.';
    }
    const stick = !want.dir ? '' : want.dir === 'back' ? ' with the stick pulled back' : ' with the stick pushed ' + DIRS[want.dir].push;
    return said + k.name + (want.dir ? ' ' + DIRS[want.dir].label : '') + ' is ' + pressWords(want.key, settings) + stick + '.';
  }

  // ---- Stats -------------------------------------------------------------------------------------

  function emptyStats() {
    return { version: 1, checked: false, sets: {}, actions: {}, mixups: [], offsets: [], kinds: {}, reactionRuns: 0, cueRuns: {}, levels: {}, steps: {}, signs: {}, signRuns: {} };
  }

  function cleanStats(raw) {
    const out = emptyStats();
    if (!raw || typeof raw !== 'object' || raw.version !== 1) return out;
    out.checked = raw.checked === true;
    out.reactionRuns = Number.isFinite(raw.reactionRuns) ? raw.reactionRuns : 0;
    for (const f of ['sets', 'kinds', 'levels', 'cueRuns', 'steps', 'signs', 'signRuns']) if (raw[f] && typeof raw[f] === 'object') out[f] = raw[f];
    if (raw.actions && typeof raw.actions === 'object') {
      for (const key of Object.keys(raw.actions)) {
        const a = raw.actions[key];
        if (KEYS[key] && a && Array.isArray(a.recent) && Array.isArray(a.times)) {
          out.actions[key] = { n: a.n || a.recent.length, recent: a.recent, times: a.times, streak: a.streak || 0 };
        }
      }
    }
    if (Array.isArray(raw.mixups)) out.mixups = raw.mixups.filter((m) => Array.isArray(m) && KEYS[m[0]] && KEYS[m[1]]);
    if (Array.isArray(raw.offsets)) out.offsets = raw.offsets.filter(Number.isFinite);
    return out;
  }

  function entry(stats, key) {
    return stats.actions[key] || (stats.actions[key] = { n: 0, recent: [], times: [], streak: 0 });
  }

  function median(list) {
    if (!list.length) return null;
    const s = list.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function accuracyOf(stats, key) {
    const a = stats.actions[key];
    return a && a.recent.length ? a.recent.reduce((x, y) => x + y, 0) / a.recent.length : null;
  }

  function trim(list, max) {
    if (list.length > max) list.splice(0, list.length - max);
  }

  function cleanLimit(key, settings) {
    return KEYS[key].sign && settings.castMode !== 'quick' ? WHEEL_CLEAN_MS : CLEAN_MS;
  }

  function recordMistake(stats, want, got) {
    const a = entry(stats, want);
    a.n++;
    a.recent.push(0);
    a.streak = 0;
    trim(a.recent, KEEP_RESULTS);
    if (got !== want) {
      stats.mixups.push([want, got]);
      trim(stats.mixups, KEEP_MIXUPS);
    }
  }

  function recordRight(stats, key, ms, limit) {
    const a = entry(stats, key);
    a.n++;
    a.recent.push(1);
    a.times.push(Math.round(ms));
    trim(a.recent, KEEP_RESULTS);
    trim(a.times, KEEP_TIMES);
    if (ms < limit) {
      a.streak++;
      // Getting it right three times in a row forgives one old mix-up.
      if (a.streak % CLEAN_TO_FADE === 0) {
        const i = stats.mixups.findIndex((m) => m[0] === key || m[1] === key);
        if (i >= 0) stats.mixups.splice(i, 1);
      }
    }
  }

  // [{ a, b, n }] most frequent first. "Dodge pressed for Roll" and the reverse are the same pair.
  function mixupPairs(mixups) {
    const count = {};
    for (const [want, got] of mixups) {
      const id = [want, got].sort().join('|');
      count[id] = (count[id] || 0) + 1;
    }
    return Object.keys(count)
      .map((id) => ({ a: id.split('|')[0], b: id.split('|')[1], n: count[id] }))
      .sort((x, y) => y.n - x.n || (x.a + x.b < y.a + y.b ? -1 : 1));
  }

  function recordJudged(stats, j) {
    if (j.step) stats.steps[j.step] = (stats.steps[j.step] || 0) + 1;
    const k = stats.kinds[j.kind] || (stats.kinds[j.kind] = { recent: [] });
    k.recent.push(isGood(j) ? 1 : 0);
    trim(k.recent, KEEP_RESULTS);
    if (j.kind === 'parry' && j.answer === 'guard' && j.offsetMs !== null && j.verdict !== 'parried') {
      stats.offsets.push(Math.round(j.offsetMs));
      trim(stats.offsets, KEEP_OFFSETS);
    }
  }

  function isGood(j) {
    return j.verdict === 'counter' || j.verdict === 'parried' || j.verdict === 'dodged' || j.verdict === 'rolled';
  }

  function recordReactions(stats, cues, share) {
    stats.reactionRuns++;
    stats.cueRuns[cues] = Math.round(share * 100);
  }

  function recordLevel(stats, id, result) {
    const l = stats.levels[id] || (stats.levels[id] = { plays: 0, wins: 0 });
    l.plays++;
    if (result.won) {
      l.wins++;
      if (l.bestTime === undefined || result.time < l.bestTime) l.bestTime = Math.round(result.time * 10) / 10;
      if (l.bestHealth === undefined || result.health > l.bestHealth) l.bestHealth = Math.round(result.health);
    }
    if (result.wave && (l.bestWave === undefined || result.wave > l.bestWave)) l.bestWave = result.wave;
  }

  // ---- Choosing the next prompt ------------------------------------------------------------------

  function weightOf(stats, key, settings) {
    const a = stats.actions[key];
    if (!a || !a.recent.length) return 2.5;
    const errors = 1 - accuracyOf(stats, key);
    const limit = cleanLimit(key, settings);
    const slow = a.times.length ? Math.max(0, Math.min(2, median(a.times) / limit - 0.7)) : 1;
    return 1 + 5 * errors + 1.5 * slow;
  }

  // Weighs by action first, then by direction, so four kinds of dodge don't crowd out one kind of counter.
  function pick(prompts, stats, settings, rng, lastId) {
    const groups = new Map();
    for (const p of prompts) {
      if (p.id === lastId) continue;
      const id = p.steps.length > 1 ? p.id : p.steps[0].key;
      if (!groups.has(id)) {
        const w = p.steps.reduce((sum, s) => sum + weightOf(stats, s.key, settings), 0) / p.steps.length;
        groups.set(id, { w, list: [] });
      }
      groups.get(id).list.push(p);
    }
    let total = 0;
    for (const g of groups.values()) total += g.w;
    let roll = rng() * total;
    let chosen = null;
    for (const g of groups.values()) {
      chosen = g;
      roll -= g.w;
      if (roll < 0) break;
    }
    return chosen.list[Math.min(chosen.list.length - 1, Math.floor(rng() * chosen.list.length))];
  }

  // ---- The drill ---------------------------------------------------------------------------------

  function createDrill({ set, settings, stats, rng, now, length = SET_LENGTH }) {
    const prompts = buildPrompts(set);
    const d = {
      set, length, number: 0, prompt: null, stepIndex: 0, hint: false, waiting: false, done: false,
      message: '', tone: '', log: [],
      handle, tick, results,
      get step() { return d.prompt ? d.prompt.steps[d.stepIndex] : null; },
    };
    let stepAt = now;
    let nextAt = 0;
    let missed = false;
    let guardAt = null;

    function show(t) {
      d.prompt = pick(prompts, stats, settings, rng, d.prompt && d.prompt.id);
      d.number++;
      d.stepIndex = 0;
      d.waiting = false;
      d.message = '';
      d.tone = '';
      startStep(t);
    }

    function startStep(t) {
      stepAt = t;
      missed = false;
      guardAt = null;
      d.hint = false;
      tick(t);
    }

    function tick(t) {
      if (d.done) return;
      if (d.waiting) {
        if (t < nextAt) return;
        if (d.number >= length) { d.done = true; return; }
        show(t);
        return;
      }
      const a = stats.actions[d.step.key];
      const delay = !missed && a && a.streak >= CLEAN_TO_FADE ? HINT_DELAY_MS : 0;
      d.hint = t - stepAt >= delay;
    }

    function right(pressT, t) {
      const s = d.step;
      const ms = Math.max(0, pressT - stepAt);
      if (!missed) recordRight(stats, s.key, ms, cleanLimit(s.key, settings));
      d.log.push({ key: s.key, ms, clean: !missed });
      d.message = missed ? 'That\'s it.' : (ms / 1000).toFixed(2) + ' s';
      d.tone = 'right';
      if (d.stepIndex + 1 < d.prompt.steps.length) {
        d.stepIndex++;
        startStep(pressT);
        tick(t);
        return 'step';
      }
      d.waiting = true;
      nextAt = t + GAP_MS;
      return 'right';
    }

    // Returns 'right', 'step' (more of the sequence to go), 'wrong', or null when the event says nothing.
    function handle(ev, t) {
      if (d.done || d.waiting) return null;
      const s = d.step;
      if (ev.type === 'guardDown' && ev.pressT >= stepAt) guardAt = ev.pressT;
      const got = answerOf(ev);
      if (!got || ev.pressT < stepAt) return null;
      // Opening the wheel is part of casting in wheel mode, not an answer.
      if (got.key === 'wheel' && KEYS[s.key].sign && settings.castMode !== 'quick') return null;
      // Quick mode practises the chords; the sign button on its own casts whatever the wheel last picked.
      if (ev.type === 'signCast' && ev.lone && settings.castMode === 'quick' && KEYS[s.key].sign) {
        if (!missed) {
          recordMistake(stats, s.key, got.key);
          missed = true;
          d.log.push({ key: s.key, got: got.key, wrong: true });
        }
        d.message = loneMessage(s.key, settings);
        d.tone = 'wrong';
        d.hint = true;
        return 'wrong';
      }
      if (got.key === s.key && (!s.dir || got.dir === s.dir)) return right(ev.pressT, t);
      // Counter then strike, with the second button down before LT is let go: both were right.
      const next = d.prompt.steps[d.stepIndex + 1];
      if (s.key === 'counter' && guardAt !== null && next && got.key === next.key) {
        right(guardAt, t);
        return right(ev.pressT, t);
      }
      if (!missed) {
        recordMistake(stats, s.key, got.key);
        missed = true;
        d.log.push({ key: s.key, got: got.key, wrong: true });
      }
      d.message = wrongMessage(s, got, settings);
      d.tone = 'wrong';
      d.hint = true;
      return 'wrong';
    }

    function results() {
      const answers = d.log.filter((l) => !l.wrong);
      const clean = answers.filter((l) => l.clean);
      const byKey = {};
      for (const l of clean) (byKey[l.key] = byKey[l.key] || []).push(l.ms);
      return {
        set,
        total: answers.length,
        clean: clean.length,
        accuracy: answers.length ? clean.length / answers.length : 0,
        medianMs: median(clean.map((l) => l.ms)),
        slowest: Object.keys(byKey).map((key) => ({ key, ms: median(byKey[key]) })).sort((a, b) => b.ms - a.ms).slice(0, 3),
        mixups: mixupPairs(d.log.filter((l) => l.wrong && l.got !== l.key).map((l) => [l.key, l.got])),
        missed: [...new Set(d.log.filter((l) => l.wrong).map((l) => l.key))],
      };
    }

    show(now);
    return d;
  }

  function setOf(key) {
    if (KEYS[key].sign) return 'signs';
    return ['fast', 'strong', 'dodge', 'roll', 'sprint', 'counter', 'block'].includes(key) ? 'core' : 'tools';
  }

  // One next step, chosen from what the stats say. Returns { text, go, set?, level? }.
  function suggest(stats, settings, levels) {
    const b = settings.bindings;
    if (!stats.checked) return { text: 'Start with Button check. See what every button does.', go: 'check' };
    if (!stats.sets.core) return { text: 'Do a set of Core combat call-outs. It takes about 2 minutes.', go: 'callouts', set: 'core' };

    const pair = mixupPairs(stats.mixups)[0];
    if (pair && pair.n >= 3) {
      return { text: 'You mix up ' + KEYS[pair.a].name + ' and ' + KEYS[pair.b].name + '. Do 2 minutes of Call-outs.', go: 'callouts', set: setOf(pair.a) };
    }
    const weak = Object.keys(stats.actions)
      .filter((k) => stats.actions[k].recent.length >= 4 && accuracyOf(stats, k) < 0.75)
      .sort((x, y) => accuracyOf(stats, x) - accuracyOf(stats, y))[0];
    if (weak) return { text: KEYS[weak].name + ' is your weakest button. Do a set of Call-outs.', go: 'callouts', set: setOf(weak) };

    if (!stats.reactionRuns) return { text: 'You know the buttons. Now try Reactions against a real swing.', go: 'reactions' };

    const recent = stats.offsets.slice(-12);
    const mid = median(recent);
    if (recent.length >= 6) {
      const window = settings.counterWindow * 1000;
      if (mid < -window) return { text: 'You counter about ' + Math.round(-mid - window) + ' ms too early. Wait longer in Reactions.', go: 'reactions' };
      if (mid > 0) return { text: 'You counter about ' + Math.round(mid) + ' ms too late. Work on it in Reactions.', go: 'reactions' };
    }
    const NAMES = { parry: 'Counters', heavy: 'Heavy swings', wide: 'Charges' };
    const FIX = { parry: 'Tap ' + B.nameOf(b, 'guard'), heavy: 'Press ' + B.nameOf(b, 'dodge'), wide: 'Press ' + B.nameOf(b, 'roll') };
    for (const kind of Object.keys(NAMES)) {
      const k = stats.kinds[kind];
      if (k && k.recent.length >= 5 && k.recent.reduce((x, y) => x + y, 0) / k.recent.length < 0.6) {
        return { text: NAMES[kind] + ' still catch you. ' + FIX[kind] + ' for those in Reactions.', go: 'reactions' };
      }
    }
    // Sign practice: start it once Reactions is under way, and come back to the sign picked wrong most.
    const signs = stats.signs || {};
    if (!Object.keys(signs).length) return { text: 'Casting signs in a fight is next. Try Flicks in Signs.', go: 'signs' };
    const shaky = Object.keys(signs).filter((id) => signs[id].recent.length >= 4)
      .map((id) => ({ id, rate: signs[id].recent.reduce((x, y) => x + y, 0) / signs[id].recent.length }))
      .sort((a, b) => a.rate - b.rate)[0];
    if (shaky && shaky.rate < 0.6) return { text: 'You often miss ' + KEYS[shaky.id].name + '. Do a round of Flicks in Signs.', go: 'signs' };
    if (settings.cues === 'full' && stats.cueRuns.full >= 80) {
      return { text: 'You answered ' + stats.cueRuns.full + '% in Reactions. Set attack cues to Subtle and try again.', go: 'settings' };
    }
    if (settings.cues === 'subtle' && stats.cueRuns.subtle >= 80) {
      return { text: 'You answered ' + stats.cueRuns.subtle + '% on Subtle cues. Turn cues off, like the real game.', go: 'settings' };
    }
    const signsSet = !stats.sets.signs;
    const beaten = levels.filter((l) => stats.levels[l.id] && stats.levels[l.id].wins);
    if (signsSet && beaten.length >= 3) return { text: 'The next fights need signs. Do a set of Signs call-outs.', go: 'callouts', set: 'signs' };
    const next = levels.find((l) => !beaten.includes(l) && !l.endless);
    if (next) return { text: 'Fight level ' + next.n + ' in Sparring: ' + next.name + '.', go: 'sparring', level: next.id };
    return { text: 'You have beaten every level. See how many waves you last in Endless.', go: 'sparring', level: levels[levels.length - 1].id };
  }

  return {
    loneMessage, SET_LENGTH, CLEAN_MS, CLEAN_TO_FADE, HINT_DELAY_MS, DIRS, KEYS, SETS,
    buildPrompts, answerOf, dirOf, hintFor, pressWords, wrongMessage,
    emptyStats, cleanStats, median, accuracyOf, mixupPairs, weightOf, pick,
    recordRight, recordMistake, recordJudged, recordReactions, recordLevel, isGood,
    createDrill, suggest,
  };
});

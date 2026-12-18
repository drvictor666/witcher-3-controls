// Sign practice: Flicks (pick and cast a named sign) and Read the fight (see a situation, choose the sign).
// Pure: time comes in as arguments, the random source is passed in, no DOM.
(function (root, factory) {
  const node = typeof require === 'function';
  const api = factory(node ? require('./bindings.js') : root.WT.bindings);
  root.WT = root.WT || {};
  root.WT.signs = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (B) {
  'use strict';

  const SET_LENGTH = 15;
  const HINT_CLEAN_MS = 1500; // three clean picks faster than this and the wheel stops pointing at the answer
  const HINT_STREAK = 3;
  const GAP_MS = 900;          // pause between reps
  const KEEP = 30;
  const CLOCK = ['12', '1:30', '3', '4:30', '6', '7:30', '9', '10:30'];

  // What each situation looks like and why its sign is the answer. The reasons are what combat.js does.
  const SITUATIONS = [
    { id: 'shield', sign: 'aard', foes: ['shieldbearer'], name: 'Shieldbearer, shield up', says: 'Aard breaks a raised shield.' },
    { id: 'wraith', sign: 'yrden', foes: ['wraith'], name: 'A wraith', says: 'Inside Yrden a wraith becomes solid.' },
    { id: 'drowners', sign: 'igni', foes: ['drowner', 'drowner', 'drowner'], name: 'Three drowners', says: 'Fire makes drowners panic.' },
    { id: 'axeman', sign: 'quen', foes: ['axeman'], name: 'Axeman winding up', says: 'Quen takes the blow you can\'t parry.' },
    { id: 'bandit', sign: 'axii', foes: ['bandit'], name: 'One bandit', says: 'Axii takes one fighter out for a while.' },
  ];

  const median = (list) => {
    if (!list.length) return null;
    const s = list.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const trim = (list) => { if (list.length > KEEP) list.splice(0, list.length - KEEP); };
  const nameOf = (id) => (B.SIGN_BY_ID[id] ? B.SIGN_BY_ID[id].name : id === 'empty' ? 'the empty slot' : 'the ' + B.ITEM_BY_ID[id].name.toLowerCase());
  const where = (id) => CLOCK[B.slotOf(id)] + ' o\'clock';

  // stats.signs[id]: { n, recent: [1|0], select: [ms], cast: [ms], streak, wrong: { otherId: count } }
  function entry(stats, id) {
    return stats.signs[id] || (stats.signs[id] = { n: 0, recent: [], select: [], cast: [], streak: 0, wrong: {} });
  }

  // "want|got" pairs counted: [{ want, got, n }], most frequent first.
  function grouped(pairs) {
    const n = {};
    for (const k of pairs) n[k] = (n[k] || 0) + 1;
    return Object.keys(n).map((k) => ({ want: k.split('|')[0], got: k.split('|')[1], n: n[k] })).sort((a, b) => b.n - a.n);
  }

  // One answer for a sign. clean: right first time. wrong: what was picked or cast instead, if anything.
  function record(stats, id, { clean, selectMs, castMs, wrong }) {
    const a = entry(stats, id);
    a.n++;
    a.recent.push(clean ? 1 : 0);
    trim(a.recent);
    if (Number.isFinite(selectMs)) { a.select.push(Math.round(selectMs)); trim(a.select); }
    if (Number.isFinite(castMs)) { a.cast.push(Math.round(castMs)); trim(a.cast); }
    for (const w of wrong || []) a.wrong[w] = (a.wrong[w] || 0) + 1;
  }

  // Per sign: right rate, median times, the most common wrong pick. Signs never practised are left out.
  function summary(stats) {
    return B.SIGNS.filter((s) => stats.signs[s.id] && stats.signs[s.id].n).map((s) => {
      const a = stats.signs[s.id];
      const worst = Object.keys(a.wrong).sort((x, y) => a.wrong[y] - a.wrong[x])[0] || null;
      return {
        id: s.id, n: a.n, right: a.recent.length ? a.recent.reduce((x, y) => x + y, 0) / a.recent.length : null,
        selectMs: median(a.select), castMs: median(a.cast), wrong: worst, wrongN: worst ? a.wrong[worst] : 0,
      };
    });
  }

  // Weak signs come up more: errors count most, slowness some; never the same sign twice running.
  function weightOf(stats, id) {
    const a = stats.signs[id];
    if (!a || !a.recent.length) return 2.5;
    const errors = 1 - a.recent.reduce((x, y) => x + y, 0) / a.recent.length;
    const t = median(a.select.length ? a.select : a.cast);
    const slow = t === null ? 1 : Math.max(0, Math.min(2, t / HINT_CLEAN_MS - 0.7));
    return 1 + 5 * errors + 1.5 * slow;
  }
  function pickSign(stats, rng, last) {
    const list = B.SIGNS.map((s) => s.id).filter((id) => id !== last);
    let total = 0;
    const w = list.map((id) => (total += weightOf(stats, id)));
    const roll = rng() * total;
    return list[w.findIndex((x) => roll < x)];
  }

  // The wheel stops pointing at a sign once it was picked cleanly and fast three times running.
  const needsHint = (stats, id) => !stats.signs[id] || stats.signs[id].streak < HINT_STREAK;

  // ---- Stage 1: Flicks ---------------------------------------------------------------------------

  // A sign name appears; cast it. In Wheel mode that is: hold the wheel button, pick it, let go, cast.
  // Feed it pad events (times in ms): wheelOpen, wheelClose { chose }, signCast { sign }.
  function createFlicks({ settings, stats, rng, now, length = SET_LENGTH }) {
    const f = { length, number: 0, sign: null, hint: true, waiting: false, done: false, message: '', tone: '', log: [], handle, tick, results };
    let shownAt = 0, openAt = null, choseAt = null, wrong = [], nextAt = 0;
    const wheel = () => settings.castMode !== 'quick';

    function show(t) {
      f.sign = pickSign(stats, rng, f.sign);
      f.number++;
      f.hint = needsHint(stats, f.sign);
      f.waiting = false;
      f.message = '';
      f.tone = '';
      shownAt = t;
      openAt = choseAt = null;
      wrong = [];
    }

    function miss(got, t, text) {
      wrong.push(got);
      f.hint = true;
      f.message = text;
      f.tone = 'wrong';
      return 'wrong';
    }

    // Returns 'right', 'wrong', or null.
    function handle(ev, t) {
      if (f.done || f.waiting) return null;
      if (ev.type === 'wheelOpen') {
        if (openAt === null) openAt = t;
        return null;
      }
      if (ev.type === 'wheelClose') {
        if (ev.cancelled || !ev.chose) return ev.chose === null && !ev.cancelled ? miss('empty', t, 'That was the empty slot. ' + B.SIGN_BY_ID[f.sign].name + ' is at ' + where(f.sign) + '.') : null;
        if (ev.chose === f.sign) {
          if (choseAt === null) choseAt = t;
          return null;
        }
        return miss(ev.chose, t, 'That was ' + nameOf(ev.chose) + '. ' + B.SIGN_BY_ID[f.sign].name + ' is at ' + where(f.sign) + '.');
      }
      if (ev.type !== 'signCast') return null;
      // Quick mode practises the chord; the sign button on its own casts whatever the wheel last picked.
      if (!wheel() && ev.lone) {
        return miss(ev.sign, t, 'That was ' + B.nameOf(settings.bindings, 'sign') + ' on its own. ' + B.SIGN_BY_ID[f.sign].name + ' is ' + B.nameOf(settings.bindings, 'sign') + ' + ' + B.nameOf(settings.bindings, B.SIGN_BY_ID[f.sign].action) + '.');
      }
      if (ev.sign !== f.sign) {
        const how = wheel() ? 'Pick ' + B.SIGN_BY_ID[f.sign].name + ' on the wheel first, at ' + where(f.sign) + '.' : B.SIGN_BY_ID[f.sign].name + ' is ' + B.nameOf(settings.bindings, 'sign') + ' + ' + B.nameOf(settings.bindings, B.SIGN_BY_ID[f.sign].action) + '.';
        return miss(ev.sign, t, 'That cast ' + B.SIGN_BY_ID[ev.sign].name + '. ' + how);
      }
      const castMs = t - shownAt;
      // Time to select is from opening the wheel to the choice; in Quick mode there is no wheel, so it is the cast.
      const selectMs = wheel() && openAt !== null && choseAt !== null ? choseAt - openAt : castMs;
      const clean = wrong.length === 0;
      record(stats, f.sign, { clean, selectMs, castMs, wrong });
      const a = entry(stats, f.sign);
      a.streak = clean && (wheel() ? selectMs : castMs) < HINT_CLEAN_MS ? a.streak + 1 : 0;
      f.log.push({ sign: f.sign, clean, selectMs, castMs, wrong: wrong.slice() });
      f.message = clean ? (castMs / 1000).toFixed(2) + ' s' : 'That\'s it.';
      f.tone = 'right';
      f.waiting = true;
      nextAt = t + GAP_MS;
      return 'right';
    }

    function tick(t) {
      if (f.done || !f.waiting || t < nextAt) return;
      if (f.number >= length) f.done = true;
      else show(t);
    }

    function results() {
      const clean = f.log.filter((l) => l.clean);
      const bySign = {};
      for (const l of f.log) {
        const s = bySign[l.sign] || (bySign[l.sign] = { n: 0, clean: 0, select: [], cast: [] });
        s.n++;
        if (l.clean) { s.clean++; s.select.push(l.selectMs); s.cast.push(l.castMs); }
      }
      const pairs = [];
      for (const l of f.log) for (const w of l.wrong) pairs.push(l.sign + '|' + w);
      return {
        stage: 'flicks',
        total: f.log.length,
        clean: clean.length,
        accuracy: f.log.length ? clean.length / f.log.length : 0,
        selectMs: median(clean.map((l) => l.selectMs)),
        castMs: median(clean.map((l) => l.castMs)),
        signs: Object.keys(bySign).map((id) => ({ id, n: bySign[id].n, clean: bySign[id].clean, selectMs: median(bySign[id].select), castMs: median(bySign[id].cast) })),
        wrong: grouped(pairs),
      };
    }

    show(now);
    return f;
  }

  // ---- Stages 2 and 3: Read the fight, Under pressure -----------------------------------------------

  // The situations in a random order, every one before any repeats, never the same twice running.
  function order(rng, count) {
    const out = [];
    while (out.length < count) {
      const bag = SITUATIONS.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (out.length && bag[0] === out[out.length - 1]) bag.push(bag.shift());
      out.push(...bag);
    }
    return out.slice(0, count);
  }

  // How a rep went. cast: the first sign cast during it, or null. late: the enemy's first blow came first.
  function judgeRead(situation, cast, castMs, late) {
    const sign = B.SIGN_BY_ID[situation.sign].name;
    if (cast === situation.sign && !late) return { verdict: 'right', head: sign + ', right', says: situation.says, ms: castMs };
    if (cast && cast !== situation.sign) return { verdict: 'wrong', head: 'That was ' + B.SIGN_BY_ID[cast].name, says: 'Use ' + sign + '. ' + situation.says, ms: castMs };
    return { verdict: 'late', head: 'Too late', says: 'Cast ' + sign + ' before it attacks. ' + situation.says, ms: null };
  }

  // Drives the reps; the caller stages each situation in the sim and reports what happened.
  // pressure: another enemy keeps attacking, and its blows are judged too.
  function createRead({ stats, rng, pressure = false, length = SET_LENGTH }) {
    const r = {
      stage: pressure ? 'pressure' : 'read', length, number: 0, situation: null, done: false, waiting: false, result: null, log: [],
      next, cast, late, defend, results,
    };
    const plan = order(rng, length);
    let startAt = 0, guard = { good: 0, bad: 0 };

    // Start the next rep; returns its situation, or null when the set is over.
    function next(t) {
      if (r.number >= length) {
        r.done = true;
        r.situation = null;
        return null;
      }
      r.situation = plan[r.number++];
      r.waiting = false;
      r.result = null;
      startAt = t;
      guard = { good: 0, bad: 0 };
      return r.situation;
    }

    function settle(cast, t, isLate) {
      if (r.waiting || !r.situation) return r.result;
      const res = judgeRead(r.situation, cast, cast ? t - startAt : null, isLate);
      res.situation = r.situation.id;
      res.sign = r.situation.sign;
      res.cast = cast;
      if (pressure) res.guard = Object.assign({}, guard);
      r.result = res;
      r.waiting = true;
      r.log.push(res);
      record(stats, r.situation.sign, { clean: res.verdict === 'right', castMs: res.ms, wrong: cast && cast !== r.situation.sign ? [cast] : [] });
      return res;
    }

    // A sign was cast (the first one counts). Returns the result.
    function cast(sign, t) { return settle(sign, t, false); }
    // The situation's enemy reached its first blow before any sign.
    function late(t) { return settle(null, t, true); }
    // Under pressure: how the player answered the other enemy's blows during this rep.
    function defend(verdict) {
      if (r.waiting) return;
      if (['counter', 'parried', 'dodged', 'rolled', 'spaced', 'absorbed'].includes(verdict)) guard.good++;
      else guard.bad++;
    }

    function results() {
      const right = r.log.filter((l) => l.verdict === 'right');
      const bySign = {};
      for (const l of r.log) {
        const s = bySign[l.sign] || (bySign[l.sign] = { n: 0, right: 0, ms: [] });
        s.n++;
        if (l.verdict === 'right') { s.right++; s.ms.push(l.ms); }
      }
      const out = {
        stage: r.stage,
        total: r.log.length,
        right: right.length,
        accuracy: r.log.length ? right.length / r.log.length : 0,
        late: r.log.filter((l) => l.verdict === 'late').length,
        castMs: median(right.map((l) => l.ms)),
        signs: Object.keys(bySign).map((id) => ({ id, n: bySign[id].n, clean: bySign[id].right, castMs: median(bySign[id].ms) })),
        wrong: grouped(r.log.filter((l) => l.verdict === 'wrong').map((l) => l.sign + '|' + l.cast)),
      };
      if (pressure) {
        out.guardGood = r.log.reduce((n, l) => n + l.guard.good, 0);
        out.guardBad = r.log.reduce((n, l) => n + l.guard.bad, 0);
      }
      return out;
    }

    return r;
  }

  return { SET_LENGTH, HINT_CLEAN_MS, HINT_STREAK, GAP_MS, SITUATIONS, CLOCK, createFlicks, createRead, judgeRead, order, summary, record, pickSign, weightOf, needsHint, where };
});

// Boot, saved data, the frame loop, and switching between menus, call-outs and fights.
(function () {
  'use strict';
  const B = WT.bindings, D = WT.drills, E = WT.enemies, C = WT.combat, S = WT.signs;

  const SETTINGS_KEY = 'training-yard.settings', STATS_KEY = 'training-yard.stats';
  const MAX_STEP = 0.1;         // longest slice of time one frame may cover, in seconds
  const RESULT_LOCK_MS = 600;   // a mashed button must not skip the results
  const HIT_STOP = 0.06;
  const READY_MS = 900, RESUME_MS = 700;
  const LEAVE_HOLD_MS = 1000;
  const CAPTURE_MS = 6000;
  const REPEAT_FIRST = 380, REPEAT_NEXT = 130;

  function load(key) {
    try { return JSON.parse(window.localStorage.getItem(key)); } catch (e) { return null; }
  }
  function save(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private window or storage off: carry on without saving */ }
  }

  const settings = B.cleanSettings(load(SETTINGS_KEY));
  const stats = D.cleanStats(load(STATS_KEY));
  const input = WT.input.createPad(settings);
  const poller = WT.input.createPoller(navigator);
  const audio = WT.audio.createAudio(settings);
  const view = WT.render.createView(document.getElementById('scene'), settings);
  const canvas = document.getElementById('scene');
  const STILL = { x: 0, y: 0, mag: 0 };

  let screen = 'connect';
  let session = null;     // what is being played: a drill, reactions or a level
  let paused = null;      // null, 'pause' or 'lost'
  let rawPad = null;
  let now = performance.now();
  let lockUntil = 0;
  let foundAt = 0;
  let capture = null;     // { id, until } while waiting for a new button
  let repeat = { dir: null, at: 0 };
  let wasConnected = false;
  let pendingSwap = null; // { id, button } while asking about a clash
  let noticeUntil = 0;
  const CANT_SWAP = 'Those two can\'t be swapped. Give the other action a new button first.';

  const app = {
    settings, stats,
    kinds: ['parry', 'heavy', 'wide'],
    get pad() { return rawPad ? input.state : null; },
    get session() { return session; },
    get oddPad() { return !!rawPad && rawPad.mapping !== 'standard'; },
    sound: (name) => audio.play(name),
    soundOn: () => audio.on,
    preview: (foes) => view.menuScene(foes),
    leaving: () => (rawPad && input.isHeld(settings.bindings.pause) ? Math.min(1, input.state.holdMs[settings.bindings.pause] / LEAVE_HOLD_MS) : 0),
    go, skip, chooseCasting, suggested, startDrill, startReactions, startLevel, startSigns, toggleKind,
    change, restoreDefaults, resetStats, startCapture, swap, resume, restart, leave,
  };
  const ui = WT.ui.createUI(document.getElementById('app'), app);

  // ---- Getting around ----------------------------------------------------------------------------------

  function go(name, data) {
    if (screen === 'check' && name !== 'check' && !stats.checked) {
      stats.checked = true;
      save(STATS_KEY, stats);
    }
    screen = name;
    paused = null;
    if (name !== 'drill' && name !== 'fight' && name !== 'flicks') session = null;
    input.latch();
    canvas.hidden = false;
    ui.show(name, data);
    canvas.hidden = !ui.usesYard;
  }

  function skip() {
    go(settings.castChosen ? 'home' : 'cast');
  }

  function chooseCasting(mode) {
    settings.castMode = mode;
    settings.castChosen = true;
    save(SETTINGS_KEY, settings);
    go('home');
  }

  function suggested() {
    const s = D.suggest(stats, settings, E.LEVELS);
    if (s.go === 'callouts') startDrill(s.set);
    else if (s.go === 'sparring') startLevel(s.level);
    else go(s.go, s.go === 'settings' ? { row: 'cues' } : undefined);
  }

  function change(id, value) {
    settings[id] = value;
    if (id === 'castMode') settings.castChosen = true;
    save(SETTINGS_KEY, settings);
    if (id === 'sound') audio.unlock();
  }

  function restoreDefaults() {
    const chosen = settings.castChosen;
    Object.assign(settings, B.defaultSettings(), { castChosen: chosen });
    save(SETTINGS_KEY, settings);
  }

  function resetStats() {
    for (const k of Object.keys(stats)) delete stats[k];
    Object.assign(stats, D.emptyStats(), { checked: true });
    save(STATS_KEY, stats);
  }

  function toggleKind(id) {
    const kinds = E.cleanKinds(app.kinds);
    if (id === 'heavy') {
      app.kinds = E.nextHeavy(kinds);
      return;
    }
    const on = kinds.includes(id);
    if (on && kinds.length === 1) return; // something has to swing
    app.kinds = E.cleanKinds(on ? kinds.filter((k) => k !== id) : kinds.concat(id));
  }

  // ---- Remapping -----------------------------------------------------------------------------------------

  function startCapture(id) {
    capture = { id, until: now + CAPTURE_MS };
    input.latch();
    ui.overlay('capture', { id, until: capture.until });
  }

  function watchCapture(pad) {
    if (now >= capture.until) {
      capture = null;
      input.latch();
      ui.closeOverlay();
      return;
    }
    const button = pad ? pad.pressed.indexOf(true) : -1;
    if (button < 0) return;
    const { id } = capture;
    const no = B.refusal(id, button);
    if (no) {
      ui.captureSays(no);
      audio.play('refused');
      capture.until = now + CAPTURE_MS;
      return;
    }
    const others = B.conflicts(settings.bindings, id, button);
    capture = null;
    input.latch();
    if (others.length && settings.bindings[id] !== button) {
      pendingSwap = { id, button };
      ui.overlay('clash', { id, button, others });
    } else bind(id, button);
  }

  function swap() {
    const { id, button } = pendingSwap;
    pendingSwap = null;
    bind(id, button);
  }

  function bind(id, button) {
    const next = B.rebind(settings.bindings, id, button);
    if (next) {
      settings.bindings = next;
      save(SETTINGS_KEY, settings);
      audio.play('select');
    } else {
      audio.play('refused');
      noticeUntil = now + 5000;
    }
    go('remap', { row: id });
  }

  // ---- Starting and ending sessions -----------------------------------------------------------------------

  const seed = () => (Math.random() * 4294967296) >>> 0;

  function begin(s, name) {
    session = Object.assign({ startAt: now, last: now, offset: 0, frozenUntil: 0, stop: 0 }, s);
    go(name);
    if (!rawPad) pause('lost');
  }

  function startDrill(set) {
    begin({ kind: 'drill', set, drill: null, marks: [], again: () => startDrill(set) }, 'drill');
  }

  function startReactions() {
    app.kinds = E.cleanKinds(app.kinds);
    const reactions = C.createReactions({ kinds: app.kinds, rng: C.makeRng(seed()), tune: settings });
    begin({ kind: 'reactions', reactions, combat: reactions.combat, again: startReactions }, 'fight');
    view.enterFight(session.combat);
  }

  function startLevel(id) {
    const level = E.LEVELS.find((l) => l.id === id);
    const combat = C.createCombat({ foes: level.foes, endless: level.endless, attackers: level.attackers, pause: level.pause, rng: C.makeRng(seed()), tune: settings });
    const swords = [...new Set(level.foes.map((f) => E.ENEMIES[f].sword))];
    const sword = swords.length === 1 ? `<span>Draw your ${swords[0]} sword: ${ui.key(swords[0])}</span>` : '<span>Steel for people, silver for monsters: ' + ui.key('steel') + ui.key('silver') + '</span>';
    begin({ kind: 'level', level, combat, again: () => startLevel(id), banner: { html: `<b>${ui.esc(level.name)}</b><span>${ui.fill(level.lesson)}</span>${sword}`, until: now + 3000, lesson: true } }, 'fight');
    view.enterFight(combat);
  }

  // Sign practice. Flicks: an empty yard and a sign's name. Read the fight and Under pressure: one staged situation a rep.
  function startSigns(stage) {
    if (stage === 'flicks') {
      const combat = C.createCombat({ foes: [], rng: C.makeRng(seed()), tune: settings, training: true });
      begin({ kind: 'flicks', stage, combat, flicks: null, again: () => startSigns(stage) }, 'flicks');
      view.enterFight(combat);
      return;
    }
    const read = S.createRead({ stats, rng: C.makeRng(seed()), pressure: stage === 'pressure' });
    begin({ kind: 'read', stage, read, combat: null, again: () => startSigns(stage) }, 'fight');
    nextRep();
  }

  function nextRep() {
    const s = session;
    const sit = s.read.next(now - s.offset);
    if (!sit) return endSigns(s.read.results());
    const pressure = s.read.stage === 'pressure';
    const combat = C.createCombat({
      // The extra attacker is a bandit, or a drowner when a lone bandit is the situation to read.
      foes: pressure ? sit.foes.concat([sit.id === 'bandit' ? 'drowner' : 'bandit']) : sit.foes, attackers: pressure ? 2 : 1, pause: [0.6, 1.4],
      rng: C.makeRng(seed()), tune: settings, training: true, lead: pressure ? 0.6 : 1.2,
    });
    // The situation walks in from 7 m; under pressure a bandit is already on the player.
    const p = combat.player;
    combat.enemies.forEach((e, i) => {
      const extra = pressure && i === combat.enemies.length - 1;
      const n = extra ? 1 : sit.foes.length;
      const a = extra ? -0.7 : (n === 1 ? 0 : -0.45 + (0.9 * i) / (n - 1));
      const d = extra ? 2.8 : 7;
      e.x = p.x + Math.sin(p.h + a) * d;
      e.z = p.z + Math.cos(p.h + a) * d;
      e.h = Math.atan2(p.x - e.x, p.z - e.z);
    });
    s.foes = combat.enemies.filter((e, i) => !(pressure && i === combat.enemies.length - 1)).map((e) => e.id);
    s.combat = combat;
    s.repEndAt = 0;
    s.readVerdict = null;
    s.verdict = null;
    s.lastHit = null; // ids start again in each rep: an old hit must not name the new enemy
    s.banner = { html: '<b>Which sign?</b><span>Read the enemy, then cast.</span>', until: now + 1600 };
    view.enterFight(combat);
  }

  function endSigns(r) {
    stats.signRuns[r.stage] = { accuracy: r.accuracy, castMs: r.castMs };
    audio.play('done');
    finish('signsResults', r);
  }

  function playFlicks(pad, real) {
    const s = session, c = s.combat;
    const t = now - s.offset;
    const dt = real * settings.gameSpeed * c.timeScale();
    c.setMove(STILL, view.yaw);
    c.player.stamina = 100; // practice, not stamina management
    c.advance(dt);
    if (!s.flicks && t - s.startAt >= READY_MS) s.flicks = S.createFlicks({ settings, stats, rng: C.makeRng(seed()), now: t });
    const f = s.flicks;
    for (const ev of pad.events) {
      if (ev.type === 'pause') return pause('pause');
      if (['signCast', 'signEnd', 'wheelOpen', 'wheelClose', 'guardDown', 'guardUp'].includes(ev.type)) c.handle(ev);
      const said = f ? f.handle(ev, ev.t - s.offset) : null;
      if (said === 'wrong') audio.play('wrong');
      else if (said === 'right') audio.play('right');
    }
    for (const ev of c.drain()) onFightEvent(ev);
    view.fight(c, pad.right, dt, real);
    if (!f) return;
    f.tick(t);
    if (f.done) endSigns(f.results());
  }

  function playRead(pad, real) {
    const s = session, c = s.combat;
    const r = s.read;
    let dt = real * settings.gameSpeed * c.timeScale();
    if (s.stop > 0) {
      s.stop -= real;
      dt = 0;
    }
    c.setMove(c.wheel ? STILL : pad.left, view.yaw);
    c.advance(dt);
    for (const ev of pad.events) {
      if (ev.type === 'pause') return pause('pause');
      c.handle(ev);
    }
    const t = now - s.offset;
    for (const ev of c.drain()) {
      onFightEvent(ev);
      if (r.waiting) continue;
      let res = null;
      if (ev.type === 'sign') res = r.cast(ev.sign, t);
      else if (ev.type === 'impact' && s.foes.includes(ev.enemy)) res = r.late(t);
      else if (ev.type === 'judged' && !s.foes.includes(ev.enemyId)) r.defend(ev.verdict);
      if (res) {
        s.readVerdict = { j: { head: res.head, advice: res.says, verdict: res.verdict === 'right' ? 'counter' : res.verdict }, at: now };
        s.repEndAt = now + 2400;
        audio.play(res.verdict === 'right' ? 'right' : 'wrong');
      }
    }
    // The sign's result stays up over the other enemy's blows until the next rep.
    if (s.readVerdict) s.verdict = s.readVerdict;
    view.fight(c, pad.right, dt, real);
    if (s.repEndAt && now >= s.repEndAt) nextRep();
  }

  function finish(name, data) {
    save(STATS_KEY, stats);
    go(name, data);
    lockUntil = now + RESULT_LOCK_MS;
  }

  function pause(how, why) {
    if (!session || paused === how) return;
    paused = how;
    input.latch();
    if (session.combat) session.combat.releaseHeld();
    ui.overlay(how, { why });
  }

  function resume() {
    if (!paused) return;
    if (!rawPad) return pause('lost');
    paused = null;
    input.latch();
    session.frozenUntil = now + RESUME_MS;
    ui.closeOverlay(true);
  }

  function restart() { session.again(); }

  function leave() {
    const kind = session && session.kind;
    save(STATS_KEY, stats);
    go({ drill: 'callouts', reactions: 'reactions', level: 'sparring', flicks: 'signs', read: 'signs' }[kind] || 'home');
  }

  // ---- Playing: one frame ----------------------------------------------------------------------------------

  function playDrill(pad) {
    const s = session;
    const t = now - s.offset;
    if (!s.drill) {
      if (t - s.startAt < READY_MS) return;
      s.drill = D.createDrill({ set: s.set, settings, stats, rng: C.makeRng(seed()), now: t });
    }
    const d = s.drill;
    let wrong = s.missed;
    for (const ev of pad.events) {
      if (ev.type === 'pause') return pause('pause');
      const said = d.handle(Object.assign({}, ev, { t: ev.t - s.offset, pressT: ev.pressT - s.offset }), t);
      if (said === 'wrong') {
        wrong = true;
        audio.play('wrong');
      } else if (said) audio.play(said);
      if (said === 'right') {
        s.marks.push(!wrong);
        wrong = false;
      }
    }
    s.missed = wrong;
    d.tick(t);
    if (!d.done) return;
    const r = d.results();
    const was = stats.sets[s.set] || { runs: 0 };
    stats.sets[s.set] = { runs: was.runs + 1, accuracy: r.accuracy, medianMs: r.medianMs };
    audio.play('done');
    finish('drillResults', r);
  }

  const HIT_SOUND = { fast: 'hit', strong: 'bigHit', bolt: 'hit', friend: 'hit', bomb: null, counter: null };

  function onFightEvent(ev) {
    const s = session;
    view.event(ev, s.combat);
    switch (ev.type) {
      case 'windup':
        if (s.banner && s.banner.lesson) s.banner.until = Math.min(s.banner.until, now); // the lesson gives way to the fight
        audio.play('windup');
        if (settings.cues === 'full') audio.play('tell');
        break;
      case 'attack': audio.play(ev.move === 'strong' ? 'heavySwing' : 'swing'); break;
      case 'impact': if (s.combat.player.act === 'dodge' || s.combat.player.act === 'roll') audio.play('heavySwing'); break;
      case 'dodge': case 'roll': case 'drink': case 'refused': case 'kill': case 'boom': case 'absorb': case 'lock': audio.play(ev.type); break;
      case 'draw': case 'sheathe': audio.play('draw'); break;
      case 'blocked': audio.play('clang'); break;
      case 'shoot': if (ev.item === 'crossbow') audio.play('bolt'); break;
      case 'sign': audio.play(ev.sign); break;
      case 'zap': audio.play('yrden'); break;
      case 'enemyHit':
        if (HIT_SOUND[ev.source]) audio.play(HIT_SOUND[ev.source]);
        if (ev.source !== 'burn') s.lastHit = { id: ev.enemy, at: now };
        break;
      case 'playerHit':
        audio.play('hurt');
        audio.rumble(rawPad, ev.broken || ev.big ? 1 : 0.7, 0.5, ev.broken || ev.big ? 320 : 200);
        break;
      case 'note': s.note = { text: ev.text, at: now }; break;
      case 'wave': s.banner = { html: `<b>Wave ${ev.wave}</b>`, until: Math.max(now + 2200, ev.wave === 1 && s.banner ? s.banner.until : 0) }; break;
      case 'waveDone': s.note = { text: 'Wave cleared. You get 20 health and one of each bomb back.', at: now }; break;
      case 'reactionVerdict': s.verdict = { j: ev.j, at: now }; break;
      case 'judged':
        D.recordJudged(stats, ev);
        s.verdict = { j: ev, at: now };
        if (ev.verdict === 'counter') {
          s.stop = HIT_STOP;
          audio.play('counter');
          audio.rumble(rawPad, 0.35, 0.8, 110);
        } else if (ev.verdict === 'parried') {
          audio.play('clang');
          audio.rumble(rawPad, 0.15, 0.4, 70);
        }
        break;
      default:
    }
  }

  function playFight(pad, real) {
    const s = session, c = s.combat;
    let dt = real * settings.gameSpeed * c.timeScale();
    if (s.stop > 0) {
      s.stop -= real;
      dt = 0;
    }
    // Time first, then presses: a press belongs to the moment this frame stands for.
    c.setMove(c.wheel ? STILL : pad.left, view.yaw);
    c.advance(dt);
    for (const ev of pad.events) {
      if (ev.type === 'pause') return pause('pause');
      c.handle(ev);
    }
    const events = c.drain();
    for (const ev of events) onFightEvent(ev);
    view.fight(c, pad.right, dt, real);

    if (s.reactions) {
      s.reactions.react(events);
      if (s.reactions.done) {
        if (!s.endAt) s.endAt = now + 1300;
        else if (now >= s.endAt) {
          const r = s.reactions.results();
          r.list = s.reactions.list;
          D.recordReactions(stats, settings.cues, r.share);
          audio.play('done');
          finish('reactionResults', r);
        }
      }
    } else if (c.over) {
      const r = { level: s.level, won: c.over === 'won', time: c.t, health: c.player.health, wave: c.wave, tally: c.tally };
      D.recordLevel(stats, s.level.id, r);
      if (r.won) audio.play('done');
      finish('fightResults', r);
    }
  }

  // ---- Menus from the pad -------------------------------------------------------------------------------------

  function menuInput(pad) {
    const b = settings.bindings;
    let dir = null;
    if (pad.down[12]) dir = 'up';
    else if (pad.down[13]) dir = 'down';
    else if (pad.down[14]) dir = 'left';
    else if (pad.down[15]) dir = 'right';
    else if (pad.left.mag > 0.55) dir = Math.abs(pad.left.x) > Math.abs(pad.left.y) ? (pad.left.x < 0 ? 'left' : 'right') : pad.left.y < 0 ? 'up' : 'down';
    if (dir !== repeat.dir) {
      repeat = { dir, at: now + REPEAT_FIRST };
      if (dir) ui.move(dir);
    } else if (dir && now >= repeat.at) {
      repeat.at = now + REPEAT_NEXT;
      ui.move(dir);
    }
    if (pad.pressed[b.select]) ui.select();
    else if (pad.pressed[b.back]) ui.back();
    else if (pad.pressed[b.pause] && paused === 'pause') resume();
  }

  // ---- The frame --------------------------------------------------------------------------------------------------

  function connection() {
    const on = !!rawPad;
    if (screen === 'connect') {
      if (on && !foundAt && input.state.pressed.includes(true)) {
        foundAt = now;
        audio.play('done');
        ui.found(app.oddPad);
      }
      if (foundAt && now - foundAt > (app.oddPad ? 6000 : 1100)) skip();
    }
    if (on !== wasConnected) {
      wasConnected = on;
      if (!on) {
        input.reset();
        if (session && !paused) pause('lost');
      }
    }
    if (on && paused === 'lost' && input.state.pressed.includes(true)) {
      paused = null;
      pause('pause', 'Your controller is back.');
    }
    const missing = !on && screen !== 'connect' && paused !== 'lost';
    ui.notice(missing ? 'No controller. Press any button on it to connect.' : now < noticeUntil ? CANT_SWAP : '');
  }

  function frame(t) {
    window.requestAnimationFrame(frame);
    const gap = Math.max(0, t - now);
    const real = Math.min(MAX_STEP, gap / 1000);
    now = t;
    rawPad = poller.read();
    if (rawPad) input.update(rawPad, now);
    const pad = rawPad ? input.state : null;
    if (pad && pad.pressed.includes(true) && navigator.userActivation && navigator.userActivation.hasBeenActive) audio.unlock();

    if (lockUntil) {
      if (now < lockUntil) input.latch();
      else lockUntil = 0;
    }
    connection();

    const playing = session && !paused && now >= session.frozenUntil;
    if (session && !playing) session.offset += gap;
    if (capture) watchCapture(pad);
    else if (playing && pad) {
      if (session.kind === 'drill') playDrill(pad);
      else if (session.kind === 'flicks') playFlicks(pad, real);
      else if (session.kind === 'read') playRead(pad, real);
      else playFight(pad, real);
    } else if (screen === 'check' && pad) {
      ui.events(pad.events);
      if (app.leaving() >= 1) go('home');
    } else if (pad && (!session || paused) && screen !== 'connect' && !lockUntil) menuInput(pad);

    ui.frame(now);
    if (ui.usesYard) {
      if (!session) view.menu(real);
      view.draw();
    }
  }

  function resize() {
    view.resize(window.innerWidth, window.innerHeight);
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session && !paused) pause('pause', 'You left this page, so everything stopped.');
  });
  window.addEventListener('pointerdown', audio.unlock);
  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  window.addEventListener('keydown', (e) => {
    audio.unlock();
    if (capture || (session && !paused)) return;
    if (ARROWS[e.key]) {
      e.preventDefault();
      ui.move(ARROWS[e.key]);
    } else if (e.key === 'Escape') {
      if (screen === 'check') go('home');
      else ui.back();
    }
  });

  // Read-only window into the running app, used by the browser test.
  const copy = (v) => JSON.parse(JSON.stringify(v));
  window.WT.debug = {
    get screen() { return screen; },
    get overlay() { return ui.overlayName; },
    get focused() { return ui.focused; },
    get connected() { return !!rawPad; },
    get settings() { return copy(settings); },
    get stats() { return copy(stats); },
    get selected() { return copy(input.state.selected); },
    get signs() {
      const s = session;
      if (!s || (s.kind !== 'flicks' && s.kind !== 'read')) return null;
      if (s.kind === 'flicks') {
        const f = s.flicks;
        return f && { stage: 'flicks', number: f.number, length: f.length, sign: f.sign, hint: f.hint, waiting: f.waiting, done: f.done, message: f.message };
      }
      const r = s.read;
      return { stage: r.stage, number: r.number, length: r.length, situation: r.situation && r.situation.id, sign: r.situation && r.situation.sign, waiting: r.waiting, done: r.done, result: r.result && copy(r.result) };
    },
    get drill() {
      const d = session && session.drill;
      return d && { number: d.number, length: d.length, waiting: d.waiting, hint: d.hint, done: d.done, message: d.message, step: d.step && copy(d.step) };
    },
    get fight() {
      const c = session && session.combat;
      if (!c) return null;
      const p = c.player;
      return {
        t: c.t, over: c.over, wave: c.wave, tally: copy(c.tally), count: session.reactions ? session.reactions.list.length : null,
        verdict: session.verdict ? session.verdict.j.verdict : null,
        player: { x: p.x, z: p.z, act: p.act, at: p.at, health: p.health, stamina: p.stamina, sword: p.sword, lock: p.lock, guard: p.guard },
        enemies: c.enemies.map((e) => ({
          id: e.id, type: e.type, state: e.state, health: e.health, x: e.x, z: e.z, sword: e.def.sword,
          swing: e.swing && !e.swing.foe ? { id: e.swing.id, kind: e.swing.kind, attack: e.swing.atk.id, state: e.swing.state, left: c.timeToImpact(e.swing) } : null,
        })),
      };
    },
    get drawing() { return view.info(); },
  };

  resize();
  go('connect');
  window.requestAnimationFrame(frame);
})();

// Synthesised sounds and controller rumble. Nothing is loaded from disk.
// The browser only allows sound after a click or a key press, so everything before that stays quiet.
(function () {
  'use strict';

  function createAudio(settings) {
    let ctx = null, out = null, hiss = null;

    // Only called from a real click or key press, or once the browser says one has happened.
    function unlock() {
      if (ctx || !settings.sound) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      try {
        ctx = new Ctx();
        out = ctx.createDynamicsCompressor();
        const gain = ctx.createGain();
        gain.gain.value = 0.5;
        out.connect(gain).connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) {
        ctx = null;
      }
    }
    const ready = () => ctx && settings.sound && ctx.state === 'running';

    function tone(freq, to, dur, vol, type, delay = 0) {
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    function noise(from, to, dur, vol, q = 1, delay = 0, type = 'bandpass') {
      const t = ctx.currentTime + delay;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = hiss;
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(out);
      s.start(t, Math.random() * 0.5, dur + 0.05);
    }
    // Struck metal: partials that do not line up, decaying at different speeds.
    function metal(base, vol, dur) {
      [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(base * m, base * m * 0.995, dur / (1 + i * 0.5), vol / (1 + i), 'triangle'));
      noise(6000, 3000, 0.05, vol * 0.8, 0.8);
    }

    const SOUNDS = {
      move: () => tone(330, 330, 0.05, 0.08, 'triangle'),
      select: () => { tone(294, 294, 0.07, 0.14, 'triangle'); tone(440, 440, 0.1, 0.12, 'triangle', 0.05); },
      back: () => { tone(330, 330, 0.06, 0.1, 'triangle'); tone(247, 247, 0.1, 0.1, 'triangle', 0.05); },
      right: () => { tone(523, 523, 0.08, 0.16, 'triangle'); tone(784, 784, 0.16, 0.14, 'triangle', 0.05); },
      step: () => tone(523, 523, 0.07, 0.13, 'triangle'),
      wrong: () => { tone(175, 140, 0.2, 0.22, 'triangle'); noise(300, 160, 0.14, 0.12); },
      done: () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.3, 0.13, 'triangle', i * 0.09)),
      swing: () => noise(900, 2600, 0.17, 0.2, 1.4),
      heavySwing: () => noise(400, 1600, 0.3, 0.28, 1.2),
      hit: () => { noise(1400, 300, 0.1, 0.34); tone(150, 70, 0.12, 0.3); },
      bigHit: () => { noise(1200, 200, 0.16, 0.42); tone(120, 46, 0.22, 0.42); },
      clang: () => metal(620, 0.16, 0.4),
      counter: () => { metal(880, 0.22, 0.75); tone(110, 60, 0.16, 0.3); },
      hurt: () => { tone(140, 52, 0.25, 0.45, 'triangle'); noise(700, 180, 0.18, 0.3); },
      dodge: () => noise(500, 1300, 0.16, 0.16, 0.9),
      roll: () => { noise(380, 900, 0.34, 0.2, 0.8); noise(260, 160, 0.2, 0.18, 0.8, 0.22); },
      windup: () => noise(240, 520, 0.3, 0.1, 2.2),
      tell: () => tone(988, 988, 0.12, 0.07, 'sine'),
      aard: () => { noise(250, 1100, 0.5, 0.5, 0.6); tone(90, 40, 0.4, 0.4); },
      igni: () => { noise(700, 1900, 0.6, 0.42, 0.5); noise(160, 400, 0.6, 0.3, 0.6); },
      yrden: () => { tone(196, 392, 0.5, 0.16, 'sawtooth'); tone(294, 588, 0.6, 0.1, 'sine', 0.06); },
      quen: () => { tone(392, 587, 0.5, 0.16); tone(588, 880, 0.6, 0.1, 'sine', 0.05); },
      axii: () => { tone(587, 440, 0.6, 0.14); tone(593, 446, 0.6, 0.12); },
      absorb: () => { tone(880, 220, 0.4, 0.2); noise(3000, 900, 0.3, 0.2); },
      refused: () => tone(160, 130, 0.12, 0.2, 'triangle'),
      bolt: () => { noise(3000, 1400, 0.09, 0.3); tone(300, 120, 0.08, 0.2, 'triangle'); },
      boom: () => { noise(500, 60, 0.7, 0.7, 0.5); tone(80, 30, 0.6, 0.6); },
      drink: () => [0, 0.13, 0.26].forEach((d) => tone(240, 360, 0.09, 0.14, 'sine', d)),
      draw: () => { noise(2600, 5200, 0.22, 0.16, 3); tone(1760, 1900, 0.3, 0.05); },
      kill: () => { tone(110, 45, 0.4, 0.3); noise(500, 120, 0.4, 0.2, 0.8, 0.12); },
      lock: () => tone(660, 660, 0.06, 0.1, 'triangle'),
    };

    function play(name) {
      if (ready()) SOUNDS[name]();
    }

    // Strong = the low motor, weak = the high one, both 0 to 1.
    function rumble(pad, strong, weak, ms) {
      if (!settings.rumble || !pad) return;
      const motor = pad.vibrationActuator;
      if (!motor || !motor.playEffect) return;
      try {
        const p = motor.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak });
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* this pad cannot rumble */ }
    }

    return { unlock, play, rumble, get on() { return !!ready(); }, names: Object.keys(SOUNDS) };
  }

  WT.audio = { createAudio };
})();

// The yard, the figures, their poses, effects and the camera. Reads the combat state, never changes it.
(function () {
  'use strict';
  const T = window.THREE;
  const B = WT.bindings;
  const C = WT.combat;

  const COLOR = { snow: 0xe7ebea, fog: 0xbcc6c6, stone: 0x6d7573, pine: 0x22332d, ink: 0x141b19, danger: 0xc4281c };
  const D = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, u) => a + (b - a) * u;
  const smooth = (u) => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };
  const wrap = C.wrap;

  // ---- Building flat-shaded shapes with the colours baked in -------------------------------------

  const tmpM = new T.Matrix4(), tmpQ = new T.Quaternion(), tmpE = new T.Euler(), tmpV = new T.Vector3(), tmpS = new T.Vector3(), tmpC = new T.Color();

  class Builder {
    constructor(rng) {
      this.rng = rng || C.makeRng(7);
      this.pos = [];
      this.nor = [];
      this.col = [];
    }
    add(geo, color, at, turn, size, jitter = 0.05) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      const [x, y, z] = at || [0, 0, 0];
      const [rx, ry, rz] = turn || [0, 0, 0];
      const [sx, sy, sz] = size || [1, 1, 1];
      tmpM.compose(tmpV.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx * D, ry * D, rz * D)), tmpS.set(sx, sy, sz));
      g.applyMatrix4(tmpM);
      g.computeVertexNormals();
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 9) {
        if (i % 18 === 0) tmpC.set(color).offsetHSL(0, 0, (this.rng() - 0.5) * jitter); // both halves of a flat side match
        for (let k = 0; k < 9; k++) {
          this.pos.push(p[i + k]);
          this.nor.push(n[i + k]);
        }
        for (let k = 0; k < 3; k++) this.col.push(tmpC.r, tmpC.g, tmpC.b);
      }
      g.dispose();
      return this;
    }
    get empty() { return this.pos.length === 0; }
    geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
      return g;
    }
  }

  // A box whose top may be narrower or wider than its bottom. Origin at the centre.
  function taper(wt, dt, wb, db, h) {
    const g = new T.BoxGeometry(1, h, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0;
      p.setX(i, p.getX(i) * (top ? wt : wb));
      p.setZ(i, p.getZ(i) * (top ? dt : db));
    }
    return g;
  }
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const tube = (rt, rb, h, n = 6) => new T.CylinderGeometry(rt, rb, h, n);
  const cone = (r, h, n = 6) => new T.ConeGeometry(r, h, n);
  const ball = (r, d = 1) => new T.IcosahedronGeometry(r, d);

  // ---- The yard ------------------------------------------------------------------------------------

  function noise(x, z) {
    return Math.sin(x * 0.9 + z * 0.37) * 0.5 + Math.sin(z * 1.13 - x * 0.53 + 2) * 0.35 + Math.sin(x * 2.3 + z * 1.9) * 0.15;
  }

  function buildYard(scene) {
    const rng = C.makeRng(20);
    const between = (a, b) => a + (b - a) * rng();
    const ground = new Builder(rng);
    const solid = new Builder(rng);

    // Snow base: gentle, broken into facets.
    const plane = new T.PlaneGeometry(90, 90, 44, 44);
    plane.rotateX(-Math.PI / 2);
    const pp = plane.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i), z = pp.getZ(i), r = Math.hypot(x, z);
      pp.setX(i, x + (r > 12 ? between(-0.5, 0.5) : 0));
      pp.setY(i, r < 13 ? -0.015 : Math.min(0.5, (r - 13) * 0.04) + noise(x, z) * 0.1 - 0.03);
    }
    ground.add(plane, 0xd9e0e2, null, null, null, 0.035);

    // Flagstones show through where the snow has been trodden away.
    const stones = [0x7b8381, 0x6d7573, 0x868e8b, 0x737b78];
    for (let row = -12; row <= 12; row++) {
      let x = -13 + (row % 2) * 0.6;
      while (x < 13) {
        const w = between(0.9, 1.7), z = row * 0.95 + between(-0.02, 0.02);
        const r = Math.hypot(x + w / 2, z);
        const bare = noise(x * 0.55, z * 0.55) + (r < 7 ? 0.45 : r < 10 ? 0.1 : -0.45);
        if (r < 13.2 && bare > 0.06) {
          const edge = bare < 0.22;
          ground.add(box(w - 0.07, 0.1, 0.88), edge ? 0xa9b1af : stones[Math.floor(rng() * 4)], [x + w / 2, -0.035 + between(-0.006, 0.006), z], [between(-0.3, 0.3), between(-1, 1), between(-0.3, 0.3)], null, 0.05);
          if (edge && rng() < 0.6) ground.add(ball(between(0.2, 0.42), 0), 0xe7ebea, [x + between(0, w), -0.01, z + between(-0.3, 0.3)], [0, between(0, 180), 0], [1, 0.12, 0.8], 0.02);
        }
        x += w;
      }
    }

    // Ring wall in fourteen straight lengths. Two are broken, opening the view to the mountains.
    const R = 19.5, N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + 0.22;
      const deg = a / D;
      const len = 2 * R * Math.tan(Math.PI / N) + 0.6;
      const broken = i === 1 || i === 2 || i === 8;
      const h = broken ? (i === 2 ? 1.3 : 2.1) : 4.4;
      const at = (along, y, out) => [Math.sin(a) * (R + out) + Math.cos(a) * along, y, Math.cos(a) * (R + out) - Math.sin(a) * along];
      solid.add(taper(len, 1.1, len, 1.5, h), 0x68706e, at(0, h / 2 - 0.1, 0), [0, deg, 0], null, 0.03);
      // Courses of proud blocks so the wall is not one smooth slab.
      for (let y = 0.35; y < h - 0.2; y += 0.62) {
        let s = -len / 2 + between(0, 0.8);
        while (s < len / 2 - 0.6) {
          const w = between(0.7, 1.5);
          if (rng() < 0.5) solid.add(box(w, 0.5, 0.2), rng() < 0.5 ? 0x79817e : 0x5e6664, at(s + w / 2, y, -0.72 + y * 0.045), [0, deg, 0], null, 0.06);
          s += w + between(0.1, 1.2);
        }
      }
      if (broken) {
        // Ragged top and fallen blocks.
        for (let k = 0; k < 9; k++) solid.add(box(between(0.6, 1.2), between(0.4, 1), 0.9), 0x727a77, at(between(-len / 2, len / 2), h + between(-0.2, 0.3), 0), [between(-8, 8), deg + between(-10, 10), between(-10, 10)]);
        for (let k = 0; k < 7; k++) solid.add(box(between(0.4, 0.9), between(0.3, 0.6), between(0.4, 0.8)), 0x727a77, at(between(-3.5, 3.5), 0.2, -between(1, 2.6)), [between(-25, 25), between(0, 90), between(-25, 25)]);
        solid.add(box(len * 0.9, 0.14, 0.9), 0xe7ebea, at(0, h + 0.1, 0), [0, deg, 0], null, 0.02);
      } else {
        for (let s = -len / 2 + 0.6; s < len / 2 - 0.4; s += 1.55) {
          solid.add(box(0.85, 0.8, 1.1), 0x6f7774, at(s, h + 0.25, 0), [0, deg, 0]);
          solid.add(box(0.9, 0.12, 1.16), 0xe7ebea, at(s, h + 0.7, 0), [0, deg, 0], null, 0.02);
        }
        solid.add(box(len, 0.1, 1), 0xdfe5e5, at(0, h - 0.06, 0), [0, deg, 0], null, 0.02);
      }
      // Drift at the foot.
      solid.add(ball(1, 1), 0xe1e7e6, at(between(-2, 2), 0, -1), [0, deg, 0], [between(3, 4.4), between(0.35, 0.6), 1.2], 0.02);
    }

    // The keep: a square block with a round tower, behind the far wall.
    const keep = (x, z, w, h, d, turn) => {
      solid.add(taper(w * 0.94, d * 0.94, w, d, h), 0x616967, [x, h / 2, z], [0, turn, 0], null, 0.03);
      solid.add(box(w + 0.5, 0.7, d + 0.5), 0x6f7774, [x, h + 0.2, z], [0, turn, 0]);
      solid.add(box(w + 0.4, 0.16, d + 0.4), 0xe7ebea, [x, h + 0.62, z], [0, turn, 0], null, 0.02);
    };
    keep(-9, 25.5, 13, 11, 8, 20);
    solid.add(tube(3, 3.4, 16, 10), 0x68706e, [1.5, 8, 25], null, null, 0.04);
    solid.add(tube(3.5, 3.2, 1, 10), 0x737b78, [1.5, 16, 25]);
    solid.add(cone(3.7, 5, 10), 0x46504e, [1.5, 19, 25], null, null, 0.04);
    solid.add(cone(2.5, 3.4, 10), 0xe1e7e6, [1.5, 19.95, 25], null, null, 0.02);
    for (const [x, y, z, t] of [[-12, 7.4, 21.6, 20], [-8.2, 7.4, 20.8, 20], [-5, 7.4, 20, 20], [0.4, 11.5, 21.7, -15]]) solid.add(box(0.5, 1.5, 0.5), 0x1c2422, [x, y, z], [0, t, 0], null, 0);

    // Pines inside the corners and thick behind the wall.
    const pine = (x, z, h) => {
      const lean = between(-3, 3), turn = between(0, 60);
      solid.add(tube(0.1 * h / 5, 0.16 * h / 5, h * 0.3, 5), 0x3b352f, [x, h * 0.12, z]);
      for (let k = 0; k < 4; k++) {
        const y = h * (0.26 + k * 0.19), r = h * (0.23 - k * 0.048);
        solid.add(cone(r, h * 0.34, 7), k % 2 ? 0x263a33 : 0x22332d, [x, y, z], [lean, turn + k * 25, lean], null, 0.03);
        solid.add(cone(r * 0.72, h * 0.15, 7), 0xd3dbda, [x, y + h * 0.1, z], [lean, turn + k * 25, lean], null, 0.03);
      }
    };
    for (let i = 0; i < 46; i++) {
      const a = between(0, Math.PI * 2), r = between(24, 40);
      if (Math.abs(wrap(a - 0)) < 0.55) continue;
      pine(Math.sin(a) * r, Math.cos(a) * r, between(6, 11));
    }
    for (const [a, r, h] of [[0.75, 16.6, 5.4], [0.9, 17.2, 4], [-2.35, 16.8, 6], [-1.2, 17, 4.6]]) pine(Math.sin(a) * r, Math.cos(a) * r, h);

    // Straw dummies.
    const dummy = (x, z, turn) => {
      const p = (dx, y, dz) => [x + Math.cos(turn * D) * dx + Math.sin(turn * D) * dz, y, z - Math.sin(turn * D) * dx + Math.cos(turn * D) * dz];
      solid.add(box(0.14, 1.9, 0.14), 0x5a4a3a, p(0, 0.95, 0), [0, turn, 0]);
      solid.add(box(1.5, 0.12, 0.12), 0x5a4a3a, p(0, 1.42, 0), [0, turn, 0]);
      solid.add(taper(0.56, 0.36, 0.42, 0.3, 0.8), 0xa58f62, p(0, 1.2, 0), [0, turn, 0], null, 0.12);
      solid.add(taper(0.6, 0.4, 0.58, 0.38, 0.12), 0x4a3c30, p(0, 1.15, 0), [0, turn, 0]);
      solid.add(ball(0.19, 1), 0xb09a6c, p(0, 1.83, 0), null, null, 0.12);
      solid.add(cone(0.26, 0.3, 8), 0x59615f, p(0, 2.04, 0));
      solid.add(box(0.8, 0.1, 0.12), 0x4c3f33, p(0, 0.06, 0), [0, turn + 45, 0]);
      solid.add(box(0.8, 0.1, 0.12), 0x4c3f33, p(0, 0.06, 0), [0, turn - 45, 0]);
    };
    dummy(8.6, 13, 215);
    dummy(11.2, 11.6, 225);
    dummy(13.2, 9.2, 235);

    // Weapon rack: two posts, two rails, a row of blades and shafts.
    const rx = -10.6, rz = 12.4, turn = 140;
    const rk = (dx, y, dz) => [rx + Math.cos(turn * D) * dx + Math.sin(turn * D) * dz, y, rz - Math.sin(turn * D) * dx + Math.cos(turn * D) * dz];
    for (const s of [-1.3, 1.3]) solid.add(box(0.16, 1.7, 0.16), 0x55453a, rk(s, 0.85, 0), [0, turn, 0]);
    solid.add(box(2.9, 0.12, 0.14), 0x55453a, rk(0, 1.35, 0), [0, turn, 0]);
    solid.add(box(2.9, 0.12, 0.3), 0x4c3f33, rk(0, 0.3, 0.05), [0, turn, 0]);
    [-1, -0.6, -0.2, 0.25, 0.65, 1.05].forEach((s, i) => {
      if (i % 3 === 2) {
        solid.add(tube(0.03, 0.03, 2.2, 5), 0x6a5745, rk(s, 1.2, 0.16), [-6, turn, 0]);
        solid.add(cone(0.08, 0.3, 4), 0xaab2b0, rk(s, 2.42, 0.03), [-6, turn, 0]);
      } else {
        solid.add(box(0.07, 1.15, 0.02), 0xaab2b0, rk(s, 0.95, 0.16), [-6, turn, 0]);
        solid.add(box(0.3, 0.05, 0.06), 0x4a4038, rk(s, 1.53, 0.1), [-6, turn, 0]);
        solid.add(box(0.05, 0.24, 0.05), 0x39302a, rk(s, 1.67, 0.09), [-6, turn, 0]);
      }
    });

    // Crates and a barrel by the wall.
    solid.add(box(1, 1, 1), 0x6a5745, [-14.4, 0.5, 7], [0, 25, 0], null, 0.08);
    solid.add(box(0.8, 0.8, 0.8), 0x5f4e3e, [-14.6, 1.4, 7.1], [0, 50, 0], null, 0.08);
    solid.add(box(1.05, 0.08, 1.05), 0xe7ebea, [-14.9, 0.04, 8.4], [0, 10, 0], null, 0.02);
    solid.add(tube(0.42, 0.36, 1.1, 9), 0x665341, [-13.6, 0.55, 8.6], null, null, 0.08);
    solid.add(tube(0.4, 0.4, 0.08, 9), 0xe7ebea, [-13.6, 1.13, 8.6], null, null, 0.02);

    // Brazier: three legs and an iron bowl. The flames are separate, they move.
    const bz = { x: 6.6, z: 14.6 };
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 360;
      solid.add(box(0.08, 1.1, 0.08), 0x2d3331, [bz.x + Math.sin(a * D) * 0.3, 0.5, bz.z + Math.cos(a * D) * 0.3], [14 * Math.cos(a * D), 0, -14 * Math.sin(a * D)]);
    }
    solid.add(tube(0.62, 0.34, 0.42, 9), 0x2d3331, [bz.x, 1.15, bz.z], null, null, 0.04);
    solid.add(tube(0.54, 0.54, 0.06, 9), 0x8a3414, [bz.x, 1.36, bz.z], null, null, 0.2);

    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    const g = new T.Mesh(ground.geometry(), mat);
    g.receiveShadow = true;
    const s = new T.Mesh(solid.geometry(), mat);
    s.receiveShadow = true;
    scene.add(g, s);

    // Peaks: three flat layers, each paler, lit by hand because they sit beyond the fog.
    const far = new Builder(rng);
    for (const [r, n, hMin, hMax, dark, light] of [[150, 13, 46, 80, 0xaebab9, 0xc8d0d0], [110, 14, 24, 48, 0x9dabaa, 0xc3cccc], [78, 16, 8, 20, 0x84938f, 0xa3b0ad]]) {
      for (let i = 0; i < n; i++) {
        const a = ((i + between(-0.3, 0.3)) / n) * Math.PI * 2, h = between(hMin, hMax), w = h * between(0.7, 1.05);
        const c1 = new T.ConeGeometry(w, h, 7, 3).toNonIndexed();
        const q = c1.attributes.position;
        const bend = between(-0.25, 0.25) * w;
        for (let k = 0; k < q.count; k++) if (q.getY(k) > 0) q.setXYZ(k, q.getX(k) + bend, q.getY(k), q.getZ(k) + bend * 0.5);
        const b = new Builder(rng);
        b.add(c1, 0xffffff, [Math.sin(a) * r, h / 2 - 4, Math.cos(a) * r], [0, between(0, 60), 0], null, 0);
        for (let k = 0; k < b.nor.length; k += 3) {
          const lit = clamp(b.nor[k] * 0.6 + b.nor[k + 1] * 0.5 + 0.35, 0, 1);
          tmpC.set(dark).lerp(new T.Color(light), lit);
          b.col[k] = tmpC.r; b.col[k + 1] = tmpC.g; b.col[k + 2] = tmpC.b;
        }
        far.pos.push(...b.pos); far.nor.push(...b.nor); far.col.push(...b.col);
      }
    }
    scene.add(new T.Mesh(far.geometry(), new T.MeshBasicMaterial({ vertexColors: true, fog: false })));

    const flames = [];
    const fire = new T.MeshBasicMaterial({ color: 0xe8822c }), core = new T.MeshBasicMaterial({ color: 0xf6c765 });
    for (let i = 0; i < 5; i++) {
      const f = new T.Mesh(cone(i < 3 ? 0.26 : 0.15, i < 3 ? 0.8 : 0.55, 5), i < 3 ? fire : core);
      const a = i * 2.1;
      f.position.set(bz.x + Math.sin(a) * 0.17, 1.65, bz.z + Math.cos(a) * 0.17);
      scene.add(f);
      flames.push(f);
    }
    return { flames, brazier: bz };
  }

  // ---- Figures -----------------------------------------------------------------------------------

  // Joints of a two-legged figure, in the order of the pose numbers below.
  const POSE = ['y', 'fwd', 'pitch', 'yaw', 'roll', 'tx', 'ty', 'tz', 'hx', 'hy', 'rx', 'ry', 'rz', 're', 'rw', 'lx', 'ly', 'lz', 'le', 'lw', 'rtx', 'rtz', 'rk', 'ltx', 'ltz', 'lk'];
  const POSE_INDEX = {};
  POSE.forEach((k, i) => { POSE_INDEX[k] = i; });

  // Angles in degrees. Arms hang at 0; negative x lifts an arm or thigh forward; r = right side, l = left.
  // ty > 0 turns the chest to the figure's left. re, le bend elbows (negative), rk, lk bend knees (positive).
  function pose(o, from) {
    const p = new Float32Array(POSE.length);
    if (from) p.set(from);
    for (const k of Object.keys(o)) p[POSE_INDEX[k]] = o[k];
    return p;
  }

  const STAND = pose({ rz: -6, lz: 6, re: -12, le: -12, rtz: -3, ltz: 3 });
  const READY = pose({ y: -0.07, ty: -14, tx: 6, hy: 12, rx: -28, rz: -18, re: -38, rw: 38, lx: -18, lz: 24, le: -48, rtx: 12, rtz: -8, rk: 22, ltx: -24, ltz: 8, lk: 24 });
  const FIGHTER = pose({ y: -0.08, ty: -10, tx: 10, hy: 8, rx: -34, rz: -20, re: -52, rw: 22, lx: -30, lz: 22, le: -60, rtx: 16, rtz: -8, rk: 24, ltx: -26, ltz: 8, lk: 26 });

  const HERO = {
    stand: pose({ rz: -8, lz: 9, re: -14, le: -18, rtz: -5, ltz: 5, hx: 2 }),
    ready: READY,
    guard: pose({ y: -0.1, ty: 8, tx: 4, rx: -82, ry: 0, rz: 12, re: -58, rw: 8, lx: -60, lz: -14, le: -78, hx: 4, rtx: 16, rk: 24, ltx: -30, lk: 28 }, READY),
    parry: pose({ y: -0.04, fwd: -0.1, ty: 24, tx: -6, rx: -100, rz: 24, re: -46, rw: 0, lx: -30, lz: 30, le: -50, ltx: -34, lk: 30, rtx: 20, rk: 20 }, READY),
    counter: pose({ y: -0.1, fwd: 0.18, ty: -62, tx: 8, hy: 46, rx: -88, rz: -62, re: -16, rw: 60, lx: -40, lz: 40, le: -40, ltx: -44, lk: 40, rtx: 30, rk: 14 }, READY),
    fastBackR: pose({ ty: -52, tx: 2, hy: 40, rx: -96, rz: -78, re: -64, rw: 20, lx: -40, lz: 16, le: -60 }, READY),
    fastHitR: pose({ y: -0.12, fwd: 0.16, ty: 30, tx: 14, hy: -18, rx: -84, rz: -4, re: -8, rw: 74, lx: 14, lz: 40, le: -40, ltx: -46, lk: 40, rtx: 34, rk: 12 }, READY),
    fastEndR: pose({ y: -0.12, fwd: 0.14, ty: 58, tx: 16, hy: -40, rx: -58, rz: 46, re: -24, rw: 70, lx: 24, lz: 44, le: -40, ltx: -42, lk: 40, rtx: 34, rk: 14 }, READY),
    fastBackL: pose({ ty: 50, tx: 4, hy: -40, rx: -92, rz: 58, re: -72, rw: 30, lx: 20, lz: 40, le: -50 }, READY),
    fastHitL: pose({ y: -0.12, fwd: 0.16, ty: -8, tx: 12, hy: 8, rx: -82, rz: -10, re: -8, rw: 74, lx: 20, lz: 46, le: -36, ltx: -46, lk: 40, rtx: 34, rk: 12 }, READY),
    fastEndL: pose({ y: -0.12, fwd: 0.12, ty: -50, tx: 12, hy: 36, rx: -66, rz: -66, re: -14, rw: 66, lx: -30, lz: 36, le: -50, ltx: -42, lk: 40, rtx: 34, rk: 14 }, READY),
    strongBack: pose({ y: -0.02, fwd: -0.06, ty: -34, tx: -18, hy: 26, hx: 12, rx: -186, rz: -16, re: -74, rw: -10, lx: -172, lz: 2, le: -86, ltx: -12, lk: 12, rtx: 18, rk: 30 }, READY),
    strongHit: pose({ y: -0.24, fwd: 0.3, ty: 10, tx: 40, hx: -20, rx: -72, rz: 10, re: -8, rw: 66, lx: -66, lz: -18, le: -20, ltx: -68, lk: 66, rtx: 44, rk: 18 }, READY),
    strongEnd: pose({ y: -0.28, fwd: 0.3, ty: 18, tx: 52, hx: -30, rx: -34, rz: 14, re: -8, rw: 60, lx: -30, lz: -14, le: -24, ltx: -70, lk: 70, rtx: 44, rk: 20 }, READY),
    cast: pose({ y: -0.12, fwd: 0.08, ty: -34, tx: 10, hy: 30, lx: -92, lz: -12, le: -4, lw: -60, rx: 26, rz: -40, re: -30, rw: 50, ltx: -40, lk: 36, rtx: 30, rk: 14 }, READY),
    castHeld: pose({ y: -0.14, fwd: 0.06, ty: -26, tx: 12, hy: 22, lx: -86, lz: -6, le: -14, lw: -60, rx: 20, rz: -44, re: -34, rw: 50 }, READY),
    bubble: pose({ y: -0.34, ty: -10, tx: 22, hx: 10, lx: -110, lz: 20, le: -80, rx: -20, rz: -30, re: -30, rw: 40, ltx: -76, lk: 92, rtx: 24, rk: 70 }, READY),
    shoot: pose({ y: -0.06, ty: -60, hy: 56, lx: -90, lz: 56, le: -6, lw: 0, rx: 10, rz: -30, re: -40, rw: 50 }, READY),
    throwBack: pose({ ty: 40, hy: -34, lx: -150, lz: 40, le: -70, rx: -10, rz: -30 }, READY),
    throwHit: pose({ ty: -36, tx: 14, hy: 28, lx: -80, lz: -10, le: -10, rx: 24, rz: -40, ltx: -40, lk: 34 }, READY),
    drink: pose({ hx: -24, lx: -112, lz: -20, le: -112, ty: 6 }, READY),
    draw: pose({ ty: -20, hy: 10, rx: -206, rz: -8, re: -96, rw: 40 }, READY),
    hit: pose({ y: -0.1, fwd: -0.16, tx: -24, ty: 24, hx: -16, rx: 10, rz: -46, re: -30, rw: 40, lx: -10, lz: 50, le: -40, ltx: -10, lk: 34, rtx: 20, rk: 30 }, READY),
    stun: pose({ y: -0.44, tx: 34, hx: 24, ty: 8, rx: -20, rz: -20, re: -20, rw: 60, lx: -34, lz: 10, le: -40, ltx: -88, lk: 92, rtx: 10, rk: 92 }, READY),
    dodge: pose({ y: -0.3, tx: 26, hx: -14, rx: 10, rz: -50, re: -50, rw: 50, lx: -20, lz: 44, le: -60, ltx: -62, ltz: 10, lk: 78, rtx: -6, rtz: -16, rk: 58 }, READY),
    // The sidestep is a light skip: dip, a short hop with the arms out, a soft landing on the trailing foot.
    hopDip: pose({ y: -0.16, tx: 14, rk: 44, lk: 46, rtx: 6, ltx: -30, rz: -30, lz: 34 }, READY),
    hopSide: pose({ y: -0.04, tx: 4, ty: 0, hy: 0, rx: -16, rz: -78, re: -28, rw: 30, lx: -12, lz: 78, le: -30, rtx: 4, rtz: -22, rk: 34, ltx: -14, ltz: 20, lk: 40 }, READY),
    hopBack: pose({ y: -0.04, tx: -10, hx: 10, rx: -52, rz: -42, re: -36, rw: 30, lx: -46, lz: 46, le: -40, rtx: -26, rtz: -8, rk: 46, ltx: -40, ltz: 8, lk: 52 }, READY),
    hopLand: pose({ y: -0.15, tx: 16, rk: 30, lk: 58, ltx: -36, rtx: 10, rz: -34, lz: 40 }, READY),
    tuck: pose({ y: -0.5, tx: 62, hx: 34, ty: 0, hy: 0, rx: -60, rz: -10, re: -100, rw: 40, lx: -64, lz: 10, le: -100, ltx: -118, ltz: 4, lk: 128, rtx: -108, rtz: -4, rk: 124 }, READY),
    dead: pose({ y: -0.78, pitch: -84, tx: -4, hx: -10, rx: -30, rz: -70, re: -20, lx: -20, lz: 66, le: -30, ltx: -24, ltz: 12, lk: 40, rtx: -4, rtz: -10, rk: 12 }, STAND),
  };

  // For each enemy attack: where the weapon goes back to, the moment of the blow, and the follow-through.
  const BLOWS = {
    slash: {
      back: pose({ y: -0.04, fwd: -0.14, ty: -56, tx: -8, hy: 46, rx: -128, rz: -56, re: -44, rw: 62, lx: -56, lz: 24, le: -40, ltx: -18, lk: 20, rtx: 24, rk: 34 }, FIGHTER),
      hit: pose({ y: -0.14, fwd: 0.22, ty: 28, tx: 18, hy: -16, rx: -84, rz: -4, re: -6, rw: 76, lx: 20, lz: 40, le: -40, ltx: -50, lk: 46, rtx: 36, rk: 12 }, FIGHTER),
      end: pose({ y: -0.14, fwd: 0.2, ty: 62, tx: 20, hy: -40, rx: -50, rz: 50, re: -20, rw: 70, lx: 26, lz: 40, le: -40, ltx: -48, lk: 46, rtx: 36, rk: 14 }, FIGHTER),
    },
    // Second blow of the pair comes back from the other side.
    slash2: {
      back: pose({ y: -0.06, fwd: 0, ty: 66, tx: 6, hy: -50, rx: -108, rz: 66, re: -70, rw: 20, lx: 20, lz: 46, le: -40 }, FIGHTER),
      hit: pose({ y: -0.14, fwd: 0.24, ty: -10, tx: 16, hy: 6, rx: -82, rz: -14, re: -6, rw: 76, lx: -10, lz: 46, le: -40, ltx: -50, lk: 46, rtx: 36, rk: 12 }, FIGHTER),
      end: pose({ y: -0.12, fwd: 0.2, ty: -58, tx: 14, hy: 40, rx: -62, rz: -70, re: -12, rw: 70, lx: -30, lz: 36, le: -50, ltx: -48, lk: 46, rtx: 36, rk: 14 }, FIGHTER),
    },
    overhead: {
      back: pose({ y: 0.02, fwd: -0.16, ty: 0, tx: -26, hx: 20, hy: 0, rx: -156, rz: -6, re: -34, rw: 84, lx: -152, lz: -10, le: -50, ltx: -20, lk: 14, rtx: 16, rk: 18 }, FIGHTER),
      hit: pose({ y: -0.26, fwd: 0.34, ty: 0, tx: 44, hx: -24, rx: -70, rz: 10, re: -6, rw: 72, lx: -70, lz: -10, le: -6, ltx: -66, lk: 64, rtx: 40, rk: 20 }, FIGHTER),
      end: pose({ y: -0.32, fwd: 0.34, ty: 0, tx: 58, hx: -34, rx: -36, rz: 12, re: -4, rw: 60, lx: -36, lz: -12, le: -4, ltx: -70, lk: 70, rtx: 40, rk: 24 }, FIGHTER),
    },
    sweep: {
      back: pose({ y: -0.16, fwd: -0.08, ty: -66, tx: 10, hy: 56, rx: -84, rz: -34, re: -10, rw: 74, lx: -78, lz: -50, le: -20, ltx: -34, lk: 44, rtx: 10, rtz: -18, rk: 50 }, FIGHTER),
      hit: pose({ y: -0.2, fwd: 0.16, ty: 10, tx: 16, hy: -6, rx: -76, rz: -6, re: -4, rw: 76, lx: -76, lz: -10, le: -20, ltx: -50, lk: 50, rtx: 30, rk: 20 }, FIGHTER),
      end: pose({ y: -0.18, fwd: 0.12, ty: 92, tx: 12, hy: -60, rx: -66, rz: 44, re: -10, rw: 76, lx: -50, lz: 40, le: -40, ltx: -44, lk: 46, rtx: 30, rk: 20 }, FIGHTER),
    },
    stab: {
      back: pose({ y: -0.14, fwd: -0.24, ty: -50, tx: 4, hy: 44, rx: 46, rz: -16, re: -108, rw: -18, lx: -62, lz: -10, le: -84, ltx: -34, lk: 34, rtx: 26, rk: 44 }, FIGHTER),
      hit: pose({ y: -0.18, fwd: 0.4, ty: 34, tx: 22, hy: -24, rx: -84, rz: 4, re: -4, rw: 84, lx: -20, lz: 34, le: -70, ltx: -62, lk: 56, rtx: 44, rk: 8 }, FIGHTER),
      end: pose({ y: -0.18, fwd: 0.36, ty: 34, tx: 24, hy: -24, rx: -78, rz: 4, re: -10, rw: 84, lx: -20, lz: 34, le: -70, ltx: -60, lk: 56, rtx: 44, rk: 8 }, FIGHTER),
    },
    claw: {
      back: pose({ y: -0.2, fwd: -0.1, ty: -54, tx: 16, hx: -10, hy: 44, rx: -150, rz: -50, re: -50, rw: 0, lx: -30, lz: 20, le: -40, ltx: -40, lk: 60, rtx: 10, rk: 60 }),
      hit: pose({ y: -0.26, fwd: 0.3, ty: 40, tx: 46, hx: -34, hy: -20, rx: -84, rz: 10, re: -10, rw: 10, lx: 10, lz: 40, le: -40, ltx: -60, lk: 70, rtx: 30, rk: 40 }),
      end: pose({ y: -0.26, fwd: 0.26, ty: 62, tx: 48, hx: -34, hy: -36, rx: -40, rz: 40, re: -20, rw: 10, lx: 20, lz: 44, le: -40, ltx: -56, lk: 70, rtx: 30, rk: 44 }),
    },
    leap: {
      back: pose({ y: -0.56, fwd: -0.1, tx: 52, hx: -44, rx: 40, rz: -40, re: -50, rw: 0, lx: 40, lz: 40, le: -50, ltx: -104, ltz: 12, lk: 128, rtx: -96, rtz: -12, rk: 124 }),
      air: pose({ y: 0, pitch: 18, tx: 18, hx: -30, rx: -160, rz: -20, re: -20, rw: 0, lx: -160, lz: 20, le: -20, ltx: 20, lk: 50, rtx: 34, rk: 40 }),
      hit: pose({ y: -0.4, fwd: 0.1, tx: 60, hx: -40, rx: -76, rz: -8, re: -10, rw: 0, lx: -76, lz: 8, le: -10, ltx: -96, ltz: 10, lk: 108, rtx: -80, rtz: -10, rk: 104 }),
      end: pose({ y: -0.46, fwd: 0.1, tx: 62, hx: -40, rx: -50, rz: -10, re: -16, rw: 0, lx: -50, lz: 10, le: -16, ltx: -98, ltz: 10, lk: 112, rtx: -84, rtz: -10, rk: 108 }),
    },
    ghost: {
      back: pose({ y: 0.14, fwd: -0.2, ty: 30, tx: -22, hx: 16, rx: -164, rz: -20, re: -24, rw: 74, lx: -120, lz: 60, le: -30 }),
      hit: pose({ y: -0.1, fwd: 0.3, ty: -14, tx: 36, hx: -20, rx: -84, rz: 4, re: -6, rw: 70, lx: 20, lz: 50, le: -30 }),
      end: pose({ y: -0.14, fwd: 0.28, ty: -40, tx: 42, hx: -24, rx: -40, rz: -40, re: -8, rw: 70, lx: 30, lz: 50, le: -30 }),
    },
  };

  const REST = {
    bandit: FIGHTER,
    axeman: pose({ y: -0.06, ty: -20, tx: 8, hy: 16, rx: -52, rz: -18, re: -44, rw: -2, lx: -66, lz: -26, le: -50, rtx: 14, rtz: -10, rk: 20, ltx: -20, ltz: 10, lk: 22 }),
    shieldbearer: pose({ y: -0.1, ty: -24, tx: 8, hy: 22, rx: -8, rz: -24, re: -80, rw: 62, lx: -54, lz: -4, le: -86, rtx: 18, rtz: -8, rk: 28, ltx: -30, ltz: 6, lk: 30 }),
    drowner: pose({ y: -0.2, tx: 44, hx: -40, rx: -50, rz: -22, re: -34, lx: -44, lz: 22, le: -40, ltx: -46, ltz: 8, lk: 66, rtx: -28, rtz: -8, rk: 58 }),
    wraith: pose({ y: 0, tx: 12, hx: 6, rx: -26, rz: -24, re: -30, rw: 30, lx: -56, lz: 30, le: -30 }),
  };
  const FLINCH = pose({ fwd: -0.14, tx: -20, ty: 26, hx: -18, rx: -10, rz: -50, re: -40, rw: 30, lx: -10, lz: 50, le: -50 }, FIGHTER);
  const STAGGER = pose({ y: -0.2, fwd: -0.2, tx: 34, ty: 30, hx: 26, rx: -4, rz: -34, re: -20, rw: 60, lx: -6, lz: 40, le: -20, ltx: -50, ltz: 12, lk: 58, rtx: 6, rtz: -14, rk: 56 }, FIGHTER);
  const DAZED = pose({ y: -0.06, tx: 14, ty: 0, hx: 26, rx: 0, rz: -10, re: -6, rw: 60, lx: 0, lz: 10, le: -6, ltx: -8, lk: 14, rtx: 4, rk: 10 });
  const FALLEN = pose({ y: -0.8, pitch: -86, tx: -6, hx: -14, rx: -60, rz: -80, re: -20, rw: 60, lx: -20, lz: 76, le: -30, ltx: -30, ltz: 16, lk: 44, rtx: -4, rtz: -12, rk: 10 });
  const FLEE = pose({ y: -0.1, tx: 40, hx: -20, rx: -150, rz: -30, re: -60, lx: -150, lz: 30, le: -60, ltx: -30, lk: 40, rtx: -10, rk: 40 });

  // Shapes hung on each joint. Every figure type is built once and its geometry shared.
  const LIMB = { hip: 0.95, torso: 0.56, upper: 0.3, fore: 0.28, thigh: 0.46, shin: 0.46 };

  function limbs(parts, s) {
    const w = s.limb || 1;
    for (const side of ['R', 'L']) {
      parts['arm' + side].add(tube(0.075 * w, 0.06 * w, LIMB.upper, 6), s.sleeve, [0, -LIMB.upper / 2, 0]);
      parts['fore' + side].add(tube(0.062 * w, 0.048 * w, LIMB.fore, 6), s.forearm, [0, -LIMB.fore / 2, 0]);
      parts['hand' + side].add(box(0.085 * w, 0.1 * w, 0.1 * w), s.hand, [0, -0.04, 0]);
      parts['thigh' + side].add(tube(0.105 * w, 0.075 * w, LIMB.thigh, 6), s.trousers, [0, -LIMB.thigh / 2, 0]);
      parts['shin' + side].add(tube(0.08 * w, 0.058 * w, LIMB.shin - 0.06, 6), s.boots, [0, -LIMB.shin / 2 + 0.02, 0]);
      parts['shin' + side].add(taper(0.1 * w, 0.14 * w, 0.12 * w, 0.28 * w, 0.1), s.boots, [0, -LIMB.shin - 0.0, 0.05]);
    }
  }

  function sword(b, blade, guard, length = 1) {
    // Grip runs through the hand; the blade points along +z.
    b.add(box(0.035, 0.035, 0.24), 0x2c231d, [0, -0.05, -0.02]);
    b.add(ball(0.035, 0), guard, [0, -0.05, -0.16]);
    b.add(box(0.26, 0.04, 0.04), guard, [0, -0.05, 0.11]);
    b.add(box(0.055, 0.018, length - 0.12), blade, [0, -0.05, 0.13 + (length - 0.12) / 2], null, null, 0.03);
    b.add(cone(0.03, 0.12, 4), blade, [0, -0.05, 0.07 + length], [90, 45, 0], [1, 1, 0.4], 0.03);
  }

  const BUILD = {
    hero(p) {
      const leather = 0x2b2c2d, dark = 0x1d1f20, strap = 0x4b3b2e, steel = 0x8d9593, hair = 0xdfe3e0;
      limbs(p, { sleeve: leather, forearm: 0x3a3029, hand: 0x2a211b, trousers: 0x33373a, boots: 0x241d18 });
      p.hips.add(taper(0.34, 0.22, 0.4, 0.26, 0.22), leather, [0, 0, 0]);
      p.hips.add(taper(0.36, 0.25, 0.36, 0.25, 0.06), strap, [0, 0.09, 0]);
      for (const s of [-1, 1]) p.hips.add(taper(0.15, 0.05, 0.18, 0.04, 0.3), 0x303335, [0.1 * s, -0.2, 0.12], [-8, 0, 4 * s]);
      p.hips.add(box(0.1, 0.12, 0.07), strap, [0.17, 0.02, 0.1]);
      p.torso.add(taper(0.46, 0.28, 0.34, 0.22, 0.5), leather, [0, 0.3, 0]);
      p.torso.add(taper(0.3, 0.2, 0.46, 0.28, 0.08), 0x37393b, [0, 0.59, 0]);
      for (const x of [-0.13, -0.045, 0.045, 0.13]) for (const y of [0.18, 0.27, 0.36, 0.45]) p.torso.add(box(0.024, 0.024, 0.02), steel, [x * (0.8 + y * 0.5), y, 0.118 + y * 0.055]);
      p.torso.add(box(0.05, 0.64, 0.02), strap, [0.02, 0.32, 0.145], [-5, 0, 36]);
      for (const s of [-1, 1]) {
        p['arm' + (s < 0 ? 'R' : 'L')].add(taper(0.15, 0.17, 0.2, 0.2, 0.15), 0x3a3d3f, [0.02 * s, -0.03, 0], [0, 0, 14 * s]);
        p['fore' + (s < 0 ? 'R' : 'L')].add(tube(0.075, 0.06, 0.16, 6), dark, [0, -0.16, 0]);
      }
      p.head.add(tube(0.06, 0.07, 0.1, 6), 0xc9a68c, [0, 0.02, 0]);
      p.head.add(taper(0.17, 0.19, 0.12, 0.15, 0.23), 0xcfae95, [0, 0.16, 0.01]);
      p.head.add(taper(0.13, 0.05, 0.08, 0.05, 0.08), 0xc9cfcc, [0, 0.08, 0.085]); // beard
      p.head.add(taper(0.17, 0.2, 0.2, 0.23, 0.1), hair, [0, 0.28, -0.015], null, null, 0.04);
      p.head.add(taper(0.2, 0.08, 0.17, 0.07, 0.24), hair, [0, 0.17, -0.095], null, null, 0.04);
      p.head.add(box(0.07, 0.08, 0.1), hair, [0, 0.24, -0.16], null, null, 0.04); // tied back
      p.head.add(taper(0.06, 0.05, 0.03, 0.03, 0.24), hair, [0, 0.12, -0.19], [14, 0, 0], null, 0.04);
      for (const s of [-1, 1]) p.head.add(box(0.03, 0.18, 0.1), hair, [0.095 * s, 0.18, 0.01], null, null, 0.04);
      for (const s of [-1, 1]) p.head.add(box(0.03, 0.014, 0.01), 0xd8a32a, [0.042 * s, 0.175, 0.098], null, null, 0); // eyes
      // Scabbards; the hilts are separate so a drawn sword leaves an empty one.
      for (const s of [0, 1]) p.torso.add(box(0.075, 0.86, 0.04), s ? 0x3a2a20 : 0x23292b, [-0.1 + s * 0.14, 0.24, -0.185 - s * 0.03], [6, 0, -24]);
    },
    bandit(p) {
      const cloth = 0x6a4a38, dark = 0x3d2f27;
      limbs(p, { sleeve: 0x7d6a52, forearm: 0x57432f, hand: 0xb08d74, trousers: 0x4a4238, boots: 0x2e251e });
      p.hips.add(taper(0.36, 0.24, 0.5, 0.36, 0.34), cloth, [0, -0.06, 0]);
      p.hips.add(box(0.38, 0.06, 0.27), 0x2c231d, [0, 0.1, 0]);
      p.torso.add(taper(0.46, 0.28, 0.36, 0.24, 0.52), cloth, [0, 0.3, 0]);
      for (const y of [0.16, 0.28, 0.4]) p.torso.add(box(0.4 + y * 0.12, 0.022, 0.27), dark, [0, y, 0.004]);
      p.torso.add(taper(0.3, 0.26, 0.5, 0.34, 0.16), 0x54624a, [0, 0.56, 0]); // scarf
      p.head.add(taper(0.16, 0.18, 0.13, 0.15, 0.22), 0xb08d74, [0, 0.15, 0.01]);
      p.head.add(taper(0.14, 0.12, 0.24, 0.27, 0.26), 0x54624a, [0, 0.22, -0.03], [-6, 0, 0]); // hood
      p.head.add(cone(0.1, 0.18, 5), 0x54624a, [0, 0.3, -0.13], [-70, 0, 0]);
      p.head.add(box(0.15, 0.08, 0.04), 0x2c2622, [0, 0.1, 0.09]); // face cloth
      sword(p.handR, 0xa9b1ae, 0x5a5046, 0.95);
    },
    axeman(p) {
      limbs(p, { sleeve: 0xa5836a, forearm: 0x4a3b2f, hand: 0xa5836a, trousers: 0x3f3a36, boots: 0x2b241f, limb: 1.5 });
      p.hips.add(taper(0.5, 0.34, 0.56, 0.4, 0.3), 0x4a3f36, [0, -0.02, 0]);
      p.hips.add(box(0.53, 0.09, 0.37), 0x2a2320, [0, 0.11, 0]);
      p.hips.add(box(0.14, 0.12, 0.04), 0x8b8f8a, [0, 0.11, 0.19]);
      p.torso.add(taper(0.74, 0.42, 0.5, 0.36, 0.56), 0x5a4e45, [0, 0.31, 0]);
      p.torso.add(taper(0.3, 0.2, 0.22, 0.1, 0.4), 0x7c6c5c, [0, 0.3, 0.14], [-7, 0, 0]);
      for (let i = 0; i < 9; i++) { // fur mantle
        const a = (i / 9) * 360;
        p.torso.add(cone(0.14, 0.3, 5), i % 2 ? 0x3b332d : 0x4a4038, [Math.sin(a * D) * 0.34, 0.54, Math.cos(a * D) * 0.2], [Math.cos(a * D) * 118, 0, -Math.sin(a * D) * 118], null, 0.08);
      }
      p.head.add(tube(0.1, 0.12, 0.12, 6), 0xa5836a, [0, 0.02, 0]);
      p.head.add(taper(0.17, 0.2, 0.17, 0.19, 0.24), 0xa5836a, [0, 0.17, 0.01]);
      p.head.add(taper(0.18, 0.09, 0.08, 0.06, 0.26), 0x5b2f1c, [0, 0.02, 0.1], [-12, 0, 0], null, 0.08); // beard
      p.head.add(box(0.05, 0.1, 0.22), 0x5b2f1c, [0, 0.32, -0.02], null, null, 0.08); // crest of hair
      // Long axe: the shaft runs along z through the right hand, head at the far end.
      p.handR.add(tube(0.026, 0.026, 1.7, 6), 0x5d4936, [0, -0.05, 0.42], [90, 0, 0]);
      p.handR.add(box(0.07, 0.12, 0.2), 0x4a504e, [0, -0.05, 1.12]);
      p.handR.add(taper(0.02, 0.56, 0.07, 0.2, 0.34), 0x9aa29f, [0, 0.16, 1.12], null, null, 0.04);
      p.handR.add(cone(0.05, 0.24, 4), 0x7b8380, [0, -0.2, 1.12], [180, 0, 0]);
    },
    shieldbearer(p) {
      const mail = 0x747d7c, tabard = 0x3c4f5c;
      limbs(p, { sleeve: mail, forearm: 0x4a3b2f, hand: 0x3a2f27, trousers: 0x4e4a44, boots: 0x2d2620, limb: 1.08 });
      p.hips.add(taper(0.38, 0.26, 0.46, 0.34, 0.36), mail, [0, -0.08, 0], null, null, 0.1);
      p.hips.add(taper(0.24, 0.02, 0.26, 0.02, 0.5), tabard, [0, -0.14, 0.17], [-6, 0, 0]);
      p.hips.add(box(0.4, 0.06, 0.28), 0x2c231d, [0, 0.1, 0]);
      p.torso.add(taper(0.48, 0.3, 0.38, 0.25, 0.52), mail, [0, 0.3, 0], null, null, 0.1);
      p.torso.add(taper(0.3, 0.02, 0.26, 0.02, 0.5), tabard, [0, 0.3, 0.145], [5, 0, 0]);
      p.head.add(taper(0.15, 0.17, 0.12, 0.15, 0.2), 0xb08d74, [0, 0.13, 0.01]);
      p.head.add(taper(0.24, 0.22, 0.28, 0.26, 0.12), mail, [0, 0.04, -0.02], null, null, 0.1);
      p.head.add(tube(0.11, 0.13, 0.14, 8), 0x8d9694, [0, 0.27, 0]); // kettle hat
      p.head.add(tube(0.14, 0.22, 0.05, 8), 0x7c8583, [0, 0.21, 0]);
      p.head.add(ball(0.1, 1), 0x8d9694, [0, 0.33, 0], null, [1, 0.6, 1]);
      // Spear along z.
      p.handR.add(tube(0.022, 0.022, 2.1, 6), 0x6a5745, [0, -0.05, 0.3], [90, 0, 0]);
      p.handR.add(cone(0.055, 0.32, 4), 0xb2bab7, [0, -0.05, 1.5], [90, 45, 0], [1, 1, 0.5], 0.03);
      // Round shield strapped to the left forearm, face outward.
      p.foreL.add(tube(0.44, 0.44, 0.05, 14), 0x7a3b2c, [0.07, -0.16, 0], [0, 0, -90], null, 0.05);
      p.foreL.add(tube(0.47, 0.47, 0.035, 14), 0x4a504e, [0.06, -0.16, 0], [0, 0, -90], null, 0.05);
      p.foreL.add(box(0.03, 0.86, 0.1), 0xc3b9a0, [0.1, -0.16, 0], null, null, 0.04);
      p.foreL.add(box(0.03, 0.1, 0.86), 0xc3b9a0, [0.1, -0.16, 0], null, null, 0.04);
      p.foreL.add(ball(0.11, 1), 0x8d9694, [0.11, -0.16, 0], null, [0.7, 1, 1], 0.04);
    },
    drowner(p) {
      const skin = 0x3f7f7c, pale = 0x79a79b, deep = 0x27524f;
      limbs(p, { sleeve: skin, forearm: skin, hand: deep, trousers: deep, boots: skin, limb: 0.86 });
      for (const side of ['R', 'L']) {
        for (const k of [-1, 0, 1]) p['hand' + side].add(cone(0.02, 0.2, 4), 0xc9cfb8, [0.035 * k, -0.16, 0.02], [172, 0, 8 * k]);
        p['fore' + side].add(taper(0.01, 0.02, 0.02, 0.16, 0.24), pale, [0, -0.14, -0.08], [0, 0, 0]);
        p['shin' + side].add(taper(0.12, 0.1, 0.24, 0.34, 0.05), deep, [0, -0.47, 0.1]);
      }
      p.hips.add(taper(0.28, 0.2, 0.3, 0.22, 0.2), deep, [0, 0, 0]);
      p.hips.add(taper(0.3, 0.06, 0.2, 0.02, 0.34), 0x3b3a2c, [0, -0.18, 0.11], [-8, 0, 0], null, 0.1);
      p.torso.add(taper(0.44, 0.3, 0.26, 0.2, 0.54), skin, [0, 0.3, 0], null, null, 0.08);
      p.torso.add(taper(0.3, 0.04, 0.2, 0.04, 0.46), pale, [0, 0.3, 0.135], [6, 0, 0], null, 0.08);
      for (const [y, h] of [[0.5, 0.26], [0.36, 0.3], [0.2, 0.22]]) p.torso.add(cone(0.06, h, 4), pale, [0, y, -0.22], [-118, 0, 0], [0.4, 1, 1.3], 0.08); // back fin
      p.head.add(taper(0.2, 0.22, 0.17, 0.2, 0.2), skin, [0, 0.14, 0.04], null, null, 0.08);
      p.head.add(taper(0.16, 0.12, 0.13, 0.14, 0.09), pale, [0, 0.05, 0.11], null, null, 0.08); // jaw
      for (const s of [-1, 1]) {
        p.head.add(ball(0.034, 0), 0xe6dc9a, [0.065 * s, 0.17, 0.145], null, null, 0);
        p.head.add(taper(0.01, 0.2, 0.02, 0.06, 0.24), pale, [0.13 * s, 0.17, -0.02], [-20, 0, -38 * s], null, 0.08); // ear fins
      }
      p.head.add(taper(0.02, 0.22, 0.03, 0.12, 0.16), pale, [0, 0.29, -0.04], [-16, 0, 0], null, 0.08);
    },
    wraith(p) {
      const rag = 0x5d777d, deep = 0x34484d, bone = 0xdfe6dc;
      for (const side of ['R', 'L']) {
        p['arm' + side].add(tube(0.07, 0.1, 0.34, 5), rag, [0, -0.15, 0], null, null, 0.1);
        p['fore' + side].add(tube(0.09, 0.15, 0.3, 5), rag, [0, -0.13, 0], null, null, 0.1);
        p['hand' + side].add(box(0.06, 0.14, 0.05), bone, [0, -0.05, 0]);
      }
      p.hips.add(taper(0.34, 0.24, 0.6, 0.5, 0.5), rag, [0, -0.18, 0], null, null, 0.1);
      for (let i = 0; i < 11; i++) { // tattered hem
        const a = (i / 11) * 360, h = 0.5 + (i % 3) * 0.16;
        p.hips.add(cone(0.15, h, 4), i % 2 ? rag : deep, [Math.sin(a * D) * 0.24, -0.42 - h / 2, Math.cos(a * D) * 0.2], [180 - Math.cos(a * D) * 8, 0, Math.sin(a * D) * 8], null, 0.12);
      }
      p.torso.add(taper(0.48, 0.26, 0.34, 0.24, 0.54), rag, [0, 0.3, 0], null, null, 0.1);
      for (const y of [0.22, 0.31, 0.4]) p.torso.add(box(0.26, 0.025, 0.02), bone, [0, y, 0.135]);
      p.torso.add(taper(0.26, 0.22, 0.54, 0.34, 0.16), deep, [0, 0.58, 0]);
      p.head.add(taper(0.17, 0.2, 0.11, 0.14, 0.24), bone, [0, 0.16, 0.02]);
      for (const s of [-1, 1]) p.head.add(box(0.05, 0.05, 0.03), 0x10201f, [0.042 * s, 0.18, 0.115], null, null, 0);
      p.head.add(box(0.07, 0.02, 0.03), 0x10201f, [0, 0.08, 0.1], null, null, 0);
      p.head.add(taper(0.16, 0.16, 0.3, 0.3, 0.32), deep, [0, 0.22, -0.05], [-8, 0, 0], null, 0.1);
      p.head.add(cone(0.12, 0.3, 5), deep, [0, 0.36, -0.14], [-50, 0, 0], null, 0.1);
      sword(p.handR, 0x9fd0cc, 0x55686c, 1.15);
    },
  };

  const JOINTS = {
    hips: [null, 0, LIMB.hip, 0],
    torso: ['hips', 0, 0.08, 0],
    head: ['torso', 0, 0.6, 0],
    armR: ['torso', -0.26, 0.5, 0], foreR: ['armR', 0, -LIMB.upper, 0], handR: ['foreR', 0, -LIMB.fore, 0],
    armL: ['torso', 0.26, 0.5, 0], foreL: ['armL', 0, -LIMB.upper, 0], handL: ['foreL', 0, -LIMB.fore, 0],
    thighR: ['hips', -0.11, -0.04, 0], shinR: ['thighR', 0, -LIMB.thigh, 0],
    thighL: ['hips', 0.11, -0.04, 0], shinL: ['thighL', 0, -LIMB.thigh, 0],
  };

  const geoCache = {};
  function partsFor(type) {
    if (geoCache[type]) return geoCache[type];
    const parts = {};
    for (const j of Object.keys(JOINTS)) parts[j] = new Builder(C.makeRng(type.length * 31));
    BUILD[type](parts);
    const out = {};
    for (const j of Object.keys(parts)) out[j] = parts[j].empty ? null : parts[j].geometry();
    return (geoCache[type] = out);
  }

  const STATURE = { hero: 1, bandit: 1, axeman: 1.16, shieldbearer: 1.02, drowner: 0.98, wraith: 1.1, fiend: 1 };
  const SHOULDERS = { axeman: 0.37 };
  const HEIGHT = { hero: 1.85, bandit: 1.85, axeman: 2.2, shieldbearer: 1.95, drowner: 1.6, wraith: 2.15, fiend: 2.9 };
  const TIP = { bandit: 1.02, axeman: 1.3, shieldbearer: 1.6, wraith: 1.22, hero: 1.02 };

  const WHITE = new T.Color(0xffffff), BLACK = new T.Color(0x000000), RED = new T.Color(COLOR.danger);
  const ICE = new T.Color(0x9fd4ec); // a figure frozen by Northern Wind

  function newMaterial(type) {
    const ghost = type === 'wraith';
    return new T.MeshLambertMaterial({ vertexColors: true, transparent: ghost, opacity: ghost ? 0.7 : 1, emissive: 0x000000 });
  }

  class Humanoid {
    constructor(type) {
      this.type = type;
      this.root = new T.Group();
      this.material = newMaterial(type);
      this.joints = {};
      const parts = partsFor(type);
      for (const name of Object.keys(JOINTS)) {
        const [parent, x, y, z] = JOINTS[name];
        const g = new T.Group();
        const wide = SHOULDERS[type] && (name === 'armR' || name === 'armL') ? SHOULDERS[type] * Math.sign(x) : x;
        g.position.set(wide, y, z);
        if (parts[name]) {
          const m = new T.Mesh(parts[name], this.material);
          m.castShadow = type !== 'wraith';
          g.add(m);
        }
        this.joints[name] = g;
        (parent ? this.joints[parent] : this.root).add(g);
      }
      this.root.scale.setScalar(STATURE[type]);
      this.cur = new Float32Array(REST[type] || HERO.stand);
      this.want = new Float32Array(this.cur);
      this.walkPhase = 0;
      this.walkAmount = 0;
      this.flash = 0;
      this.spin = 0;
      this.height = HEIGHT[type];
      this.trail = TIP[type] ? new Trail() : null;
      this.lastX = this.lastZ = 0;
      this.time = Math.random() * 10;
      if (type === 'hero') this.dressHero();
    }

    dressHero() {
      const make = (blade, guard) => {
        const b = new Builder();
        sword(b, blade, guard, 1);
        const m = new T.Mesh(b.geometry(), this.material);
        m.castShadow = true;
        m.visible = false;
        this.joints.handR.add(m);
        return m;
      };
      const hilt = (x, z, guard) => {
        const b = new Builder();
        b.add(box(0.2, 0.035, 0.05), guard, [0, 0, 0]).add(box(0.036, 0.22, 0.036), 0x2c231d, [0, 0.12, 0]).add(ball(0.034, 0), guard, [0, 0.25, 0]);
        const m = new T.Mesh(b.geometry(), this.material);
        m.position.set(x, 0.68, z);
        m.rotation.set(6 * D, 0, -24 * D);
        m.castShadow = true;
        this.joints.torso.add(m);
        return m;
      };
      this.held = { steel: make(0x7f8886, 0x3b3f40), silver: make(0xe4ebea, 0xb9a36a) };
      this.hilts = { steel: hilt(0.085, -0.14, 0x3b3f40), silver: hilt(0.225, -0.17, 0xb9a36a) };
      const bow = new Builder();
      bow.add(box(0.05, 0.05, 0.42), 0x4a3b2f, [0, -0.08, 0.1]).add(box(0.46, 0.03, 0.04), 0x2d3331, [0, -0.07, 0.28]).add(box(0.02, 0.02, 0.3), 0xc3b9a0, [0, -0.04, 0.2]);
      this.bow = new T.Mesh(bow.geometry(), this.material);
      this.bow.rotation.x = 90 * D;
      this.bow.visible = false;
      this.joints.handL.add(this.bow);
    }

    // Ease towards `want`. `rate` is how sharply: about 10 for walking about, 40 for a blow.
    settle(dt, rate) {
      const k = 1 - Math.exp(-rate * dt);
      for (let i = 0; i < POSE.length; i++) this.cur[i] += (this.want[i] - this.cur[i]) * k;
    }

    aim(a, b, u) {
      if (!b) { this.want.set(a); return; }
      for (let i = 0; i < POSE.length; i++) this.want[i] = a[i] + (b[i] - a[i]) * u;
    }

    // Legs follow the ground actually covered, forwards, backwards or sideways.
    stride(dt, h, x, z, freeze) {
      const dx = x - this.lastX, dz = z - this.lastZ;
      this.lastX = x; this.lastZ = z;
      const speed = dt > 0 ? Math.min(9, Math.hypot(dx, dz) / dt) : 0;
      const amount = freeze ? 0 : clamp(speed / 3, 0, 1.25);
      this.walkAmount += (amount - this.walkAmount) * (1 - Math.exp(-12 * dt));
      this.walkPhase += dt * (3.5 + speed * 2.1) * (speed > 0.15 ? 1 : 0);
      const s = Math.sin(h), c = Math.cos(h);
      const l = Math.hypot(dx, dz) || 1;
      this.goFwd = lerp(this.goFwd || 0, (dx * s + dz * c) / l, 1 - Math.exp(-10 * dt));
      this.goSide = lerp(this.goSide || 0, (dx * c - dz * s) / l, 1 - Math.exp(-10 * dt));
      this.fast = speed;
    }

    apply(dt) {
      const p = this.cur, j = this.joints;
      this.time += dt;
      const w = this.walkAmount, ph = this.walkPhase;
      const sw = Math.sin(ph), cw = Math.cos(ph);
      const breathe = Math.sin(this.time * 1.9) * 1.2;
      const f = this.goFwd || 0, side = this.goSide || 0;
      const g = (k) => p[POSE_INDEX[k]] * D;
      const bob = -Math.abs(cw) * 0.045 * w;
      const ghost = this.type === 'wraith';
      j.hips.position.set(0, LIMB.hip + p[0] + bob + (ghost ? 0.16 + Math.sin(this.time * 2.1) * 0.06 : 0), p[1]);
      j.hips.rotation.set(g('pitch') + this.spin + f * w * 0.1, g('yaw'), g('roll') - side * w * 0.06);
      j.torso.rotation.set(g('tx') + breathe * D + f * w * 0.06, g('ty') + sw * 0.1 * w * f, g('tz'));
      j.head.rotation.set(g('hx') - breathe * 0.5 * D, g('hy'), 0);
      j.armR.rotation.set(g('rx') + sw * 0.28 * w * f, g('ry'), g('rz'));
      j.foreR.rotation.set(g('re'), 0, 0);
      j.handR.rotation.set(g('rw'), 0, 0);
      j.armL.rotation.set(g('lx') - sw * 0.34 * w * f, g('ly'), g('lz'));
      j.foreL.rotation.set(g('le'), 0, 0);
      j.handL.rotation.set(g('lw'), 0, 0);
      if (!ghost) {
        const swing = 0.62 * w;
        j.thighR.rotation.set(g('rtx') * (1 - 0.5 * w) - sw * swing * f, 0, g('rtz') + sw * 0.34 * w * side);
        j.shinR.rotation.set(g('rk') * (1 - 0.4 * w) + Math.max(0, cw) * 0.85 * w, 0, 0);
        j.thighL.rotation.set(g('ltx') * (1 - 0.5 * w) + sw * swing * f, 0, g('ltz') - sw * 0.34 * w * side);
        j.shinL.rotation.set(g('lk') * (1 - 0.4 * w) + Math.max(0, -cw) * 0.85 * w, 0, 0);
      }
      this.flash = Math.max(0, this.flash - dt * 7);
      this.material.emissive.copy(BLACK).lerp(ICE, (this.frost || 0) * 0.42).lerp(this.type === 'hero' ? RED : WHITE, this.flash * (this.type === 'hero' ? 0.12 : 0.2));
    }

    tip(out, along) {
      const hand = this.joints.handR;
      hand.updateWorldMatrix(true, false);
      return out.set(0, -0.05, along).applyMatrix4(hand.matrixWorld);
    }

    reset() {
      this.cur.set(REST[this.type] || HERO.stand);
      this.want.set(this.cur);
      this.flash = this.spin = this.walkAmount = 0;
      if (this.trail) this.trail.clear();
      if (this.type === 'wraith') this.material.opacity = 0.7;
    }

    dispose() {
      this.material.dispose();
      if (this.trail) this.trail.dispose();
    }
  }

  // Huge, four-legged, antlered. Its own rig: body, neck and head, four two-part legs.
  class Fiend {
    constructor() {
      this.type = 'fiend';
      this.root = new T.Group();
      this.material = newMaterial('fiend');
      this.height = HEIGHT.fiend;
      this.flash = 0;
      this.walkPhase = 0;
      this.walkAmount = 0;
      this.lastX = this.lastZ = 0;
      this.time = 0;
      this.trail = null;
      // y, pitch, roll, fwd, neck, neckYaw, frontR thigh, frontR roll, frontR knee, frontL thigh, knee, back thighs, back knees
      this.cur = new Float32Array(13);
      this.want = new Float32Array(13);
      const parts = Fiend.parts();
      const joint = (name, parent, x, y, z) => {
        const g = new T.Group();
        g.position.set(x, y, z);
        const m = new T.Mesh(parts[name.replace(/[RL]$/, '')] || parts[name], this.material);
        m.castShadow = true;
        g.add(m);
        parent.add(g);
        return g;
      };
      this.body = joint('body', this.root, 0, 1.45, 0);
      this.neck = joint('neck', this.body, 0, 0.28, 0.85);
      this.head = joint('head', this.neck, 0, 0.3, 0.6);
      this.legs = [];
      for (const [x, z, front] of [[-0.46, 0.72, true], [0.46, 0.72, true], [-0.4, -0.85, false], [0.4, -0.85, false]]) {
        const up = joint(front ? 'frontUp' : 'backUp', this.body, x, front ? -0.1 : -0.02, z);
        const low = joint(front ? 'frontLow' : 'backLow', up, 0, front ? -0.66 : -0.7, 0);
        this.legs.push({ up, low });
      }
    }
    static parts() {
      if (geoCache.fiend) return geoCache.fiend;
      const fur = 0x3a322c, dark = 0x27221f, mane = 0x57483a, horn = 0xb5a78c, hoof = 0x1c1a19;
      const b = {};
      for (const k of ['body', 'neck', 'head', 'frontUp', 'frontLow', 'backUp', 'backLow']) b[k] = new Builder(C.makeRng(k.length * 17));
      b.body.add(taper(0.95, 1.1, 0.8, 1, 1.05), fur, [0, 0.12, 0.42], [0, 0, 0], null, 0.06);
      b.body.add(taper(0.7, 1.1, 0.72, 1, 0.8), fur, [0, 0.02, -0.55], [0, 0, 0], null, 0.06);
      b.body.add(ball(0.62, 1), mane, [0, 0.5, 0.45], null, [0.95, 0.62, 1.1], 0.08);
      for (let i = 0; i < 16; i++) { // shaggy ridge and belly
        const z = 1 - i * 0.13;
        b.body.add(cone(0.16, 0.5, 4), i % 2 ? mane : dark, [((i % 3) - 1) * 0.18, 0.74 - i * 0.025, z], [-70, 0, ((i % 3) - 1) * 16], null, 0.08);
        b.body.add(cone(0.13, 0.4, 4), i % 2 ? dark : fur, [((i % 4) - 1.5) * 0.22, -0.46, z - 0.1], [176, 0, 0], null, 0.08);
      }
      b.body.add(cone(0.1, 0.7, 5), dark, [0, 0.1, -1.2], [-140, 0, 0]);
      b.neck.add(taper(0.56, 0.5, 0.82, 0.74, 0.9), mane, [0, 0.14, 0.28], [58, 0, 0], null, 0.08);
      for (let i = 0; i < 10; i++) {
        const a = -100 + i * 22;
        b.neck.add(cone(0.15, 0.52, 4), i % 2 ? mane : dark, [Math.sin(a * D) * 0.38, 0.02 + Math.cos(a * D) * 0.3, 0.1], [-120, 0, -a * 0.4], null, 0.08);
      }
      b.head.add(taper(0.42, 0.52, 0.36, 0.44, 0.42), fur, [0, 0.06, 0.1], null, null, 0.06);
      b.head.add(taper(0.24, 0.5, 0.2, 0.46, 0.26), 0x4d4239, [0, -0.06, 0.46], [10, 0, 0], null, 0.06); // muzzle
      b.head.add(box(0.2, 0.06, 0.1), hoof, [0, -0.02, 0.72]);
      for (const s of [-1, 1]) {
        b.head.add(ball(0.045, 0), 0xd98b2b, [0.17 * s, 0.13, 0.35], null, null, 0);
        b.head.add(cone(0.05, 0.18, 4), horn, [0.08 * s, -0.2, 0.62], [180, 0, 0]);
        // Antlers: a main beam out and up, with tines.
        b.head.add(tube(0.05, 0.085, 0.8, 5), horn, [0.46 * s, 0.5, -0.02], [0, 0, -52 * s], null, 0.06);
        b.head.add(tube(0.03, 0.055, 0.72, 5), horn, [0.86 * s, 1.02, 0.02], [8, 0, -14 * s], null, 0.06);
        b.head.add(cone(0.04, 0.5, 5), horn, [0.5 * s, 0.82, 0.08], [16, 0, 8 * s], null, 0.06);
        b.head.add(cone(0.04, 0.46, 5), horn, [1.04 * s, 1.06, 0.06], [10, 0, -62 * s], null, 0.06);
        b.head.add(cone(0.035, 0.4, 5), horn, [0.78 * s, 0.82, 0.22], [58, 0, -10 * s], null, 0.06);
        b.head.add(cone(0.035, 0.34, 5), horn, [0.94 * s, 1.5, 0.05], [4, 0, -20 * s], null, 0.06);
      }
      b.frontUp.add(taper(0.36, 0.44, 0.24, 0.28, 0.8), fur, [0, -0.3, 0], null, null, 0.06);
      b.frontLow.add(taper(0.22, 0.26, 0.2, 0.24, 0.62), dark, [0, -0.28, 0], null, null, 0.06);
      b.frontLow.add(taper(0.26, 0.3, 0.34, 0.44, 0.16), hoof, [0, -0.6, 0.06]);
      for (const k of [-1, 0, 1]) b.frontLow.add(cone(0.05, 0.22, 4), horn, [0.11 * k, -0.6, 0.3], [78, 0, 0]);
      b.backUp.add(taper(0.34, 0.52, 0.22, 0.28, 0.84), fur, [0, -0.32, 0], null, null, 0.06);
      b.backLow.add(taper(0.2, 0.24, 0.16, 0.2, 0.66), dark, [0, -0.3, 0], null, null, 0.06);
      b.backLow.add(taper(0.22, 0.26, 0.3, 0.38, 0.16), hoof, [0, -0.62, 0.04]);
      const out = {};
      for (const k of Object.keys(b)) out[k] = b[k].geometry();
      return (geoCache.fiend = out);
    }
    settle(dt, rate) {
      const k = 1 - Math.exp(-rate * dt);
      for (let i = 0; i < 13; i++) this.cur[i] += (this.want[i] - this.cur[i]) * k;
    }
    stride(dt, h, x, z) {
      const speed = dt > 0 ? Math.min(9, Math.hypot(x - this.lastX, z - this.lastZ) / dt) : 0;
      this.lastX = x; this.lastZ = z;
      this.walkAmount += (clamp(speed / 2.5, 0, 1.4) - this.walkAmount) * (1 - Math.exp(-8 * dt));
      this.walkPhase += dt * (2 + speed * 1.7) * (speed > 0.1 ? 1 : 0);
    }
    apply(dt) {
      this.time += dt;
      const c = this.cur, w = this.walkAmount, ph = this.walkPhase;
      const breathe = Math.sin(this.time * 1.5) * 0.02;
      this.body.position.set(0, 1.45 + c[0] + Math.abs(Math.sin(ph)) * 0.05 * w + breathe, c[3]);
      this.body.rotation.set(c[1] * D, 0, c[2] * D);
      this.neck.rotation.set(c[4] * D + breathe, c[5] * D, 0);
      this.head.rotation.set(-c[4] * 0.45 * D, c[5] * 0.4 * D, 0);
      const s = Math.sin(ph) * 0.5 * w, k = Math.cos(ph);
      const leg = (i, up, roll, low, sw, lift) => {
        this.legs[i].up.rotation.set(up * D - c[1] * D + sw, 0, roll * D);
        this.legs[i].low.rotation.set(low * D + Math.max(0, lift) * 0.7 * w, 0, 0);
      };
      leg(0, c[6], c[7], c[8], s, k);
      leg(1, c[9], 0, c[10], -s, -k);
      leg(2, c[11], 0, c[12], -s, -k);
      leg(3, c[11], 0, c[12], s, k);
      this.flash = Math.max(0, this.flash - dt * 7);
      this.material.emissive.copy(BLACK).lerp(ICE, (this.frost || 0) * 0.42).lerp(WHITE, this.flash * 0.25);
    }
    reset() {
      this.cur.set(FIEND.rest);
      this.want.set(FIEND.rest);
      this.flash = this.walkAmount = 0;
    }
    dispose() { this.material.dispose(); }
  }

  const FIEND = {
    rest: [0, 0, 0, 0, 8, 0, -6, 0, 10, -6, 10, 10, -14],
    swipeBack: [0.16, -16, 12, -0.2, -26, -24, -118, -38, 60, 4, 4, 18, -10],
    swipeHit: [-0.1, 10, -10, 0.3, 18, 22, -62, 34, 8, 6, 12, 2, -18],
    swipeEnd: [-0.14, 12, -14, 0.3, 20, 30, -20, 46, 10, 6, 14, 2, -18],
    chargeBack: [-0.3, 13, 0, -0.4, 52, 0, -30, 0, 70, 14, 16, -34, 40],
    chargeHit: [-0.1, 4, 0, 0.3, 30, 0, -34, 0, 20, 22, 20, 10, -20],
    chargeRear: [0.1, -8, 0, -0.3, -20, 0, -50, 0, 60, -14, 20, 14, -10],
    stagger: [-0.36, 8, 12, -0.2, 30, 30, -50, 14, 80, -10, 40, -20, 30],
    stun: [-0.2, 5, 0, 0, 44, 8, -10, 0, 24, -10, 24, -4, 6],
    dead: [-1.02, 0, 80, 0, 24, 10, -30, 10, 40, -46, 50, 30, -20],
  };

  // Faint ribbon behind a moving blade.
  class Trail {
    constructor() {
      this.n = 8;
      this.pos = new Float32Array(this.n * 6);
      this.geo = new T.BufferGeometry();
      this.geo.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      const idx = [];
      for (let i = 0; i < this.n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      this.geo.setIndex(idx);
      this.mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false });
      this.mesh = new T.Mesh(this.geo, this.mat);
      this.mesh.frustumCulled = false;
      this.mesh.visible = false;
      this.live = 0;
    }
    update(dt, on, base, tip) {
      const a = this.pos;
      if (on && this.live <= 0) {
        for (let i = 0; i < this.n; i++) { base.toArray(a, i * 6); tip.toArray(a, i * 6 + 3); }
        this.live = 1;
      }
      if (this.live <= 0) return;
      this.live = on ? 1 : this.live - dt * 7;
      for (let i = this.n - 1; i > 0; i--) for (let k = 0; k < 6; k++) a[i * 6 + k] = a[(i - 1) * 6 + k];
      base.toArray(a, 0);
      tip.toArray(a, 3);
      this.geo.attributes.position.needsUpdate = true;
      this.mat.opacity = clamp(this.live, 0, 1) * 0.24;
      this.mesh.visible = this.live > 0;
    }
    clear() { this.live = 0; this.mesh.visible = false; }
    dispose() { this.geo.dispose(); this.mat.dispose(); }
  }

  // ---- Particles and sign effects ------------------------------------------------------------------

  class Dust {
    constructor(scene, count, size, opacity) {
      this.count = count;
      this.next = 0;
      this.pos = new Float32Array(count * 3).fill(-50);
      this.col = new Float32Array(count * 3);
      this.vel = new Float32Array(count * 3);
      this.life = new Float32Array(count);
      this.fall = new Float32Array(count);
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      g.setAttribute('color', new T.BufferAttribute(this.col, 3));
      this.points = new T.Points(g, new T.PointsMaterial({ size, vertexColors: true, transparent: opacity < 1, opacity, depthWrite: false }));
      this.points.frustumCulled = false;
      scene.add(this.points);
    }
    emit(x, y, z, vx, vy, vz, color, life, fall) {
      const i = this.next;
      this.next = (i + 1) % this.count;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
      this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
      this.life[i] = life;
      this.fall[i] = fall;
    }
    update(dt) {
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        const k = i * 3;
        if (this.life[i] <= 0) { this.pos[k + 1] = -50; continue; }
        this.vel[k + 1] -= this.fall[i] * dt;
        this.pos[k] += this.vel[k] * dt;
        this.pos[k + 1] = Math.max(0.02, this.pos[k + 1] + this.vel[k + 1] * dt);
        this.pos[k + 2] += this.vel[k + 2] * dt;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }

  // ---- The view ------------------------------------------------------------------------------------

  function createView(canvas, settings) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene();
    scene.background = new T.Color(0xc3cccc);
    scene.fog = new T.Fog(COLOR.fog, 22, 92);
    const camera = new T.PerspectiveCamera(50, 16 / 9, 0.1, 260);

    scene.add(new T.HemisphereLight(0xdfe8f0, 0x7f8587, 2.2));
    const sun = new T.DirectionalLight(0xfff1e4, 1.75);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -12;
    sun.shadow.camera.right = sun.shadow.camera.top = 12;
    sun.shadow.camera.far = 50;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    const yard = buildYard(scene);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Falling snow drifts in a box around the camera.
    const FLAKES = 420;
    const snowPos = new Float32Array(FLAKES * 3);
    const snowRng = C.makeRng(3);
    for (let i = 0; i < FLAKES; i++) {
      snowPos[i * 3] = (snowRng() - 0.5) * 26;
      snowPos[i * 3 + 1] = snowRng() * 12;
      snowPos[i * 3 + 2] = (snowRng() - 0.5) * 26;
    }
    const snowGeo = new T.BufferGeometry();
    snowGeo.setAttribute('position', new T.BufferAttribute(snowPos, 3));
    const snow = new T.Points(snowGeo, new T.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
    snow.frustumCulled = false;
    scene.add(snow);

    const sparks = new Dust(scene, 240, 0.07, 1);
    const puffs = new Dust(scene, 360, 0.24, 0.75);
    const PUFF = new T.Color(0xf3f6f5), SPARK = new T.Color(0xffd98a), BLOOD = new T.Color(0x7a1c14), ICHOR = new T.Color(0x2c4a42), EMBER = new T.Color(0xf08a2c), EMBER2 = new T.Color(0xc4281c), WIND = new T.Color(0xdbe7ea), VIOLET = new T.Color(0x8064b8), MINT = new T.Color(0x9fd6b4);

    const fx = buildSigns(scene);
    const cues = [];
    const textures = {};
    for (let i = 0; i < 4; i++) cues.push(makeCue());
    const lockMark = makeLockMark();
    // After a sidestep: the fast attack's button beside the enemy while its side is open.
    const flankMark = sprite(null);
    let flankButton = -1;

    const hero = new Humanoid('hero');
    scene.add(hero.root, hero.trail.mesh);
    const pool = {};
    const shown = new Map();   // combat enemy id -> figure
    let posed = [];            // figures standing for the menus
    const shots = [];
    for (let i = 0; i < 6; i++) shots.push(makeShot());

    const cam = {
      yaw: 0, pitch: 0.24, dist: 5.2, idle: 9, shake: 0, aim: 0,
      focus: new T.Vector3(0, 0, 0), eye: new T.Vector3(), look: new T.Vector3(),
    };
    const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3();
    const rnd = Math.random;
    let clock = 0;

    function makeShot() {
      const b = new Builder();
      b.add(box(0.03, 0.03, 0.5), 0x4a3b2f, [0, 0, 0]).add(cone(0.035, 0.14, 4), 0xaab2b0, [0, 0, 0.3], [90, 0, 0]);
      const bolt = new T.Mesh(b.geometry(), new T.MeshLambertMaterial({ vertexColors: true }));
      const bomb = new T.Mesh(ball(0.12, 1), new T.MeshLambertMaterial({ color: 0x2b2f2e, flatShading: true }));
      bolt.visible = bomb.visible = false;
      scene.add(bolt, bomb);
      return { bolt, bomb };
    }

    // ---- Attack cues: a ring that closes on the enemy as the blow comes, the button, and a glint.

    function canvasTexture(size, paint) {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      paint(c.getContext('2d'), size);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    }
    const ringTexture = canvasTexture(256, (g, s) => {
      g.lineWidth = 20; g.strokeStyle = '#141b19';
      g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 14, 0, 7); g.stroke();
      g.lineWidth = 11; g.strokeStyle = '#ffffff';
      g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 14, 0, 7); g.stroke();
    });
    // A dark edge keeps a white glint visible against snow and sky; the material tints only the white.
    const starTexture = canvasTexture(128, (g, s) => {
      g.translate(s / 2, s / 2);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 11 : i % 4 ? 38 : 56, a = (i / 8) * Math.PI * 2;
        g.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
      }
      g.closePath();
      g.lineJoin = 'round';
      g.lineWidth = 9;
      g.strokeStyle = '#141b19';
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fill();
    });
    function glyphTexture(index) {
      if (textures[index]) return textures[index];
      const b = B.BUTTONS[index];
      return (textures[index] = canvasTexture(192, (g, s) => {
        const face = b.kind === 'face';
        g.fillStyle = '#141b19';
        g.beginPath();
        if (face) g.arc(s / 2, s / 2, 88, 0, 7); else g.roundRect(8, 34, s - 16, 124, 34);
        g.fill();
        g.fillStyle = b.color || '#ffffff';
        g.beginPath();
        if (face) g.arc(s / 2, s / 2, 76, 0, 7); else g.roundRect(20, 46, s - 40, 100, 24);
        g.fill();
        g.fillStyle = b.color ? b.ink : '#141b19';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const label = b.kind === 'dpad' ? { up: '▲', down: '▼', left: '◀', right: '▶' }[b.dir] : b.kind === 'stick' ? (index === 10 ? 'LS' : 'RS') : b.name;
        g.font = '800 ' + (label.length > 2 ? 52 : face ? 108 : 84) + 'px "Alegreya Sans", sans-serif';
        g.fillText(label, s / 2, s / 2 + 6);
      }));
    }
    function sprite(map) {
      const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }));
      s.visible = false;
      s.renderOrder = 10;
      scene.add(s);
      return s;
    }
    function makeCue() { return { ring: null, glyph: null, star: null }; }
    for (const q of cues) { q.ring = sprite(ringTexture); q.glyph = sprite(null); q.star = sprite(starTexture); }
    const ANSWER = { parry: 'guard', heavy: 'dodge', wide: 'roll' };
    const GLINT = 0.45; // seconds before impact that the glint shows

    function showCue(q, e, fig, c) {
      const sw = e.swing;
      const left = sw.state === 'danger' ? 0 : c.timeToImpact(sw);
      const start = sw.wind / e.slow;
      const answer = ANSWER[sw.kind];
      const button = settings.bindings[answer];
      const win = C.goodWindow(sw.kind, answer, settings.counterWindow);
      const open = -left >= win[0] && -left <= win[1] + 0.02;
      const full = settings.cues === 'full';
      const chest = fig.height * 0.62 + e.y;
      const color = full ? B.BUTTONS[button].color || '#ffffff' : sw.kind === 'parry' ? '#ffffff' : '#c4281c';

      q.ring.visible = full;
      q.glyph.visible = full;
      if (full) {
        const u = clamp(left / start, 0, 1);
        const size = (e.def.big ? 2.3 : 1.35) * (1 + u * 1.1);
        q.ring.position.set(e.x, chest, e.z);
        q.ring.scale.set(size, size, 1);
        q.ring.material.color.set(color);
        q.ring.material.opacity = open ? 1 : 0.55 * smooth((1 - u) * 6);
        q.glyph.material.map = glyphTexture(button);
        q.glyph.position.set(e.x, fig.height + 0.42 + e.y, e.z);
        const g = (open ? 0.6 : 0.46) * (e.def.big ? 1.4 : 1);
        q.glyph.scale.set(g, g, 1);
        q.glyph.material.opacity = open ? 1 : 0.85;
        q.glyph.material.needsUpdate = false;
      }
      // Glint on the weapon, claws or antlers through the last moments of the wind-up, until the blow lands.
      q.star.visible = left <= GLINT;
      if (q.star.visible) {
        if (fig.trail) fig.tip(v1, TIP[fig.type]);
        else if (fig.type === 'fiend') fig.head.getWorldPosition(v1).setY(v1.y + 0.5);
        else fig.joints[sw.atk.id === 'leap' ? 'head' : 'handR'].getWorldPosition(v1);
        q.star.position.copy(v1);
        const s = (0.85 + Math.sin(clock * 16) * 0.08) * (e.def.big ? 1.5 : 1);
        q.star.scale.set(s, s, 1);
        q.star.material.color.set(color);
        q.star.material.opacity = 1;
        q.star.material.rotation = clock * 2;
      }
    }

    function makeLockMark() {
      const g = new T.RingGeometry(0.66, 0.72, 32, 1);
      g.rotateX(-Math.PI / 2);
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: COLOR.ink, transparent: true, opacity: 0.55, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      return m;
    }

    // ---- Figures: choosing a pose from the fight state ---------------------------------------------

    function takeFigure(type) {
      const free = pool[type] && pool[type].pop();
      const f = free || (type === 'fiend' ? new Fiend() : new Humanoid(type));
      if (!free) {
        scene.add(f.root);
        if (f.trail) scene.add(f.trail.mesh);
      }
      f.root.visible = true;
      f.reset();
      return f;
    }
    function giveBack(f) {
      f.root.visible = false;
      if (f.trail) f.trail.clear();
      (pool[f.type] = pool[f.type] || []).push(f);
    }

    function place(f, x, y, z, h) {
      f.root.position.set(x, y, z);
      f.root.rotation.y = h;
    }

    function poseEnemy(f, e, dt) {
      const sw = e.swing;
      const state = e.state;
      f.stride(dt, e.h, e.x, e.z, state === 'stagger' || state === 'flinch' || state === 'dead');
      let rate = 10;
      let trail = false;
      if (f.type === 'fiend') rate = poseFiend(f, e);
      else {
        const rest = REST[f.type];
        if (sw && state === 'wind') {
          const name = sw.atk.pose === 'slash' && sw.i === 1 ? 'slash2' : sw.atk.pose;
          const blow = BLOWS[name];
          const left = (sw.wind - sw.done);
          if (left > 0.13) {
            if (blow.air && left < sw.atk.air) {
              f.aim(blow.air);
              rate = 18;
            } else {
              // Back by 45% of the wind-up, then a slow extra pull while it is held.
              const u = smooth(sw.done / (sw.wind * 0.45));
              const hold = clamp((sw.done - sw.wind * 0.45) / (sw.wind * 0.4), 0, 1);
              f.aim(rest, blow.back, u * (0.94 + hold * 0.1));
              rate = 22;
            }
          } else {
            const u = clamp(1 - left / 0.13, 0, 1);
            f.aim(blow.air || blow.back, blow.hit, u * u);
            rate = 60;
            trail = true;
          }
        } else if (state === 'recover' && e.last && e.at < e.dur * 0.55) {
          f.aim(BLOWS[e.last].hit, BLOWS[e.last].end, smooth(e.at / 0.12));
          rate = e.at < 0.14 ? 45 : 10;
          trail = e.at < 0.1;
        } else if (state === 'flinch') { f.aim(FLINCH); rate = 30; }
        else if (state === 'stagger') { f.aim(STAGGER); rate = 16; }
        else if (state === 'stun') { f.aim(DAZED); rate = 8; }
        else if (state === 'panic') { f.aim(FLEE); rate = 12; }
        else if (state === 'dead') { f.aim(FALLEN); rate = 7; }
        else f.aim(rest);
        if (sw) e.last = sw.atk.pose === 'slash' && sw.i === 1 ? 'slash2' : sw.atk.pose;
        if (f.type === 'wraith') {
          const solid = e.solid ? 0.97 : 0.68;
          const want = state === 'blink' ? clamp(Math.abs(e.at / e.dur - 0.5) * 2, 0, 1) * solid : state === 'dead' ? Math.max(0, 0.6 - e.at * 0.5) : solid;
          f.material.opacity += (want - f.material.opacity) * (1 - Math.exp(-14 * dt));
        }
      }
      f.settle(dt, rate);
      place(f, e.x, e.y + (state === 'dead' ? -Math.max(0, e.at - 1.5) * 0.9 : 0), e.z, e.h);
      f.apply(dt);
      if (f.trail) {
        f.tip(v1, TIP[f.type] * 0.35);
        f.tip(v2, TIP[f.type]);
        f.trail.update(dt, trail, v1, v2);
      }
    }

    function poseFiend(f, e) {
      const sw = e.swing;
      const set = (a, b, u) => { for (let i = 0; i < 13; i++) f.want[i] = b ? lerp(a[i], b[i], u) : a[i]; };
      if (sw && e.state === 'danger') { set(FIEND.chargeHit); return 20; }
      if (sw) {
        const charge = sw.atk.pose === 'charge';
        const left = sw.wind - sw.done;
        if (charge) {
          if (left > 0.45) {
            // Head down, pawing the ground.
            set(FIEND.rest, FIEND.chargeBack, smooth(sw.done / 0.35));
            f.want[6] += Math.sin(sw.done * 16) * 26;
            f.want[8] += Math.cos(sw.done * 16) * 24;
            return 16;
          }
          set(FIEND.chargeBack, FIEND.chargeHit, smooth(1 - left / 0.45));
          return 14;
        }
        if (left > 0.15) { set(FIEND.rest, FIEND.swipeBack, smooth(sw.done / (sw.wind * 0.5))); return 12; }
        const u = clamp(1 - left / 0.15, 0, 1);
        set(FIEND.swipeBack, FIEND.swipeHit, u * u);
        return 50;
      }
      if (e.state === 'recover' && e.at < 0.5 && e.lastPose !== 'charge') { set(FIEND.swipeEnd); return 14; }
      if (e.state === 'stagger') { set(FIEND.stagger); return 10; }
      if (e.state === 'stun') { set(FIEND.stun); return 6; }
      if (e.state === 'dead') { set(FIEND.dead); return 4; }
      set(FIEND.rest);
      return 7;
    }

    function poseHero(c, dt) {
      const p = c.player, f = hero;
      const rolling = p.act === 'roll';
      f.stride(dt, p.h, p.x, p.z, p.act === 'fast' || p.act === 'strong' || p.act === 'dodge' || rolling || p.act === 'dead');
      const drawn = p.sword !== 'none';
      let rate = 14;
      let trail = false;
      let y = 0;
      f.spin = 0;
      const M = C.MOVES;
      const since = c.t - p.flairAt;
      if (p.act === 'fast') {
        const R = p.side > 0 ? 'R' : 'L';
        if (p.at < 0.1) { f.aim(HERO['fastBack' + R]); rate = 38; }
        else if (p.at < M.fast.hitAt) { f.aim(HERO['fastBack' + R], HERO['fastHit' + R], (p.at - 0.1) / 0.08); rate = 60; trail = true; }
        else if (p.at < 0.36) { f.aim(HERO['fastHit' + R], HERO['fastEnd' + R], smooth((p.at - 0.18) / 0.08)); rate = 40; trail = p.at < 0.28; }
        else f.aim(READY);
      } else if (p.act === 'strong') {
        if (p.at < 0.37) { f.aim(HERO.strongBack); rate = 16; }
        else if (p.at < 0.5) { const u = (p.at - 0.37) / 0.13; f.aim(HERO.strongBack, HERO.strongHit, u * u); rate = 60; trail = true; }
        else if (p.at < 0.75) { f.aim(HERO.strongHit, HERO.strongEnd, smooth((p.at - 0.5) / 0.1)); rate = 40; trail = p.at < 0.58; }
        else f.aim(READY);
      } else if (rolling) {
        f.aim(HERO.tuck);
        rate = 26;
        const u = clamp(p.at / 0.66, 0, 1);
        f.spin = smooth(u) * Math.PI * 2;
        y = u < 1 ? Math.sin(u * Math.PI) * 0.08 : 0;
        if (p.at > 0.62) f.aim(HERO.tuck, READY, smooth((p.at - 0.62) / 0.18));
      } else if (p.act === 'dodge') {
        // A skip, not a slide: dip (to 0.08 s), hop with the feet 0.12 m off the ground (to 0.30 s), land soft (to 0.45 s).
        // Sideways and backwards each have their own airborne pose; facing stays on the enemy throughout.
        const side = p.dirX * Math.cos(p.h) - p.dirZ * Math.sin(p.h), fwd = p.dirX * Math.sin(p.h) + p.dirZ * Math.cos(p.h);
        const air = Math.abs(side) > Math.abs(fwd) ? HERO.hopSide : HERO.hopBack;
        const t = p.at;
        if (t < 0.08) { f.aim(READY, HERO.hopDip, smooth(t / 0.08)); rate = 60; }
        else if (t < 0.3) {
          const u = (t - 0.08) / 0.22;
          f.aim(HERO.hopDip, air, smooth(u * 2.5));
          y = Math.sin(u * Math.PI) * 0.12;
          f.want[POSE_INDEX.roll] = -side * 14 * Math.sin(u * Math.PI);
          f.want[POSE_INDEX.pitch] = fwd * 12 * Math.sin(u * Math.PI);
          rate = 40;
        } else { f.aim(HERO.hopLand, READY, smooth((t - 0.3) / 0.15)); rate = 34; }
        if (t >= 0.3 && !f.landed) {
          f.landed = true;
          burst(puffs, p.x, 0.06, p.z, 9, 1.1, PUFF, 0.45, 0.4, 0.15);
        }
      } else if (p.act === 'cast') { f.aim(HERO.cast); rate = 26; }
      else if (p.act === 'stream') f.aim(HERO.castHeld);
      else if (p.act === 'bubble') f.aim(HERO.bubble);
      else if (p.act === 'aim') f.aim(p.aimItem !== 'crossbow' ? HERO.throwBack : HERO.shoot);
      else if (p.act === 'shoot') {
        if (p.aimItem !== 'crossbow') f.aim(p.at < 0.16 ? HERO.throwBack : HERO.throwHit);
        else f.aim(HERO.shoot);
        rate = 28;
      } else if (p.act === 'hit') { f.aim(HERO.hit); rate = 30; }
      else if (p.act === 'stun') { f.aim(HERO.stun); rate = 12; }
      else if (p.act === 'dead') { f.aim(HERO.dead); rate = 6; }
      else if (p.flair === 'counter' && since < 0.34) { f.aim(HERO.counter); rate = 46; trail = since < 0.16; }
      else if (p.flair === 'parry' && since < 0.26) { f.aim(HERO.parry); rate = 46; }
      else if (p.guard) { f.aim(HERO.guard); rate = 34; }
      else if (p.flair === 'draw' && since < 0.18) { f.aim(HERO.draw); rate = 26; }
      else if (p.flair === 'drink' && since < 0.8) f.aim(HERO.drink);
      else f.aim(drawn ? READY : HERO.stand);

      for (const k of ['steel', 'silver']) {
        f.held[k].visible = p.sword === k && !(p.flair === 'draw' && since < 0.08);
        f.hilts[k].visible = p.sword !== k;
      }
      if (p.act !== 'dodge' || p.at < 0.3) f.landed = false;
      f.bow.visible = (p.act === 'aim' || p.act === 'shoot') && p.aimItem === 'crossbow';
      f.settle(dt, rate);
      // A somersault turns about the middle of the body, not the feet.
      place(f, p.x, y, p.z, p.h);
      f.apply(dt);
      if (f.spin) {
        const r = 0.42;
        f.joints.hips.position.y = 0.5 - Math.cos(f.spin) * 0.06;
        f.joints.hips.position.z += Math.sin(f.spin) * r * 0.2;
      }
      f.tip(v1, 0.3);
      f.tip(v2, TIP.hero);
      f.trail.update(dt, trail && drawn, v1, v2);
    }

    // ---- Effects from events -------------------------------------------------------------------------

    function burst(dust, x, y, z, n, speed, color, life, fall, up = 0.5) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, b = rnd() * Math.PI - Math.PI / 2, s = speed * (0.4 + rnd() * 0.6);
        dust.emit(x, y, z, Math.cos(a) * Math.cos(b) * s, (Math.sin(b) + up) * s, Math.sin(a) * Math.cos(b) * s, color, life * (0.6 + rnd() * 0.5), fall);
      }
    }

    function event(ev, c) {
      const p = c.player;
      const e = ev.enemy !== undefined ? c.enemies.find((o) => o.id === (ev.enemyId || ev.enemy)) : null;
      const f = e && shown.get(e.id);
      switch (ev.type) {
        case 'judged':
          if ((ev.verdict === 'counter' || ev.verdict === 'parried') && e) {
            const x = lerp(p.x, e.x, 0.45), z = lerp(p.z, e.z, 0.45);
            burst(sparks, x, 1.35, z, ev.verdict === 'counter' ? 34 : 14, ev.verdict === 'counter' ? 6 : 4, SPARK, 0.45, 12);
          }
          break;
        case 'enemyHit':
          if (!e) break;
          if (f) f.flash = ev.source === 'burn' ? 0.3 : 1;
          if (ev.source === 'fast' || ev.source === 'strong' || ev.source === 'bolt' || ev.source === 'counter' || ev.source === 'friend') {
            const n = ev.source === 'strong' ? 14 : 8;
            burst(sparks, e.x, e.def.big ? 1.5 : 1.25, e.z, n, 3, e.type === 'wraith' ? WIND : e.def.sword === 'silver' ? ICHOR : BLOOD, 0.5, 11);
          }
          if (ev.source === 'igni') burst(puffs, e.x, 1.1, e.z, 4, 1.6, EMBER, 0.4, -2);
          break;
        case 'blocked': if (e) burst(sparks, lerp(p.x, e.x, 0.7), 1.2, lerp(p.z, e.z, 0.7), 12, 4, SPARK, 0.35, 12); break;
        case 'kill':
        case 'leave': {
          const g = shown.get(ev.enemy);
          if (g) burst(puffs, g.root.position.x, 0.6, g.root.position.z, g.type === 'wraith' || ev.type === 'leave' ? 26 : 12, 2, PUFF, 0.8, 1.5);
          break;
        }
        case 'blink': if (e) burst(puffs, e.x, 1.1, e.z, 14, 1.6, WIND, 0.6, 0); break;
        case 'regroup': // Reactions put the player back on the mark: cut to it rather than swoop
          cam.focus.set(p.x, 0, p.z);
          cam.yaw = p.h;
          hero.lastX = p.x; hero.lastZ = p.z;
          break;
        case 'playerHit': cam.shake = ev.big || ev.broken ? 1 : 0.6; burst(sparks, p.x, 1.3, p.z, 10, 3, BLOOD, 0.45, 11); hero.flash = 1; break;
        case 'impact': if (e && (ev.attack === 'overhead' || ev.attack === 'leap' || ev.attack === 'charge' || ev.attack === 'swipe')) {
          const d = ev.attack === 'overhead' ? 1.9 : 1;
          burst(puffs, e.x + Math.sin(e.h) * d, 0.1, e.z + Math.cos(e.h) * d, 16, 2.6, PUFF, 0.6, 5);
        } break;
        case 'dodge': burst(puffs, ev.x, 0.08, ev.z, 8, 1.6, PUFF, 0.45, 3); break;
        case 'roll': burst(puffs, ev.x, 0.1, ev.z, 16, 2, PUFF, 0.6, 3); break;
        case 'absorb': fx.quenBurst(p); burst(sparks, p.x, 1.1, p.z, 26, 5, SPARK, 0.5, 6); break;
        case 'boom':
          burst(puffs, ev.x, 0.5, ev.z, 40, 6, PUFF, 0.7, 5);
          burst(sparks, ev.x, 0.5, ev.z, 40, 8, EMBER, 0.5, 8);
          cam.shake = Math.max(cam.shake, 0.4);
          break;
        case 'zap': if (e) fx.zap(ev.x, ev.z, e); break;
        case 'sign':
          fx.cast(ev);
          if (ev.sign === 'aard') for (let i = 0; i < 46; i++) {
            const a = ev.h + (ev.alt ? rnd() * Math.PI * 2 : (rnd() - 0.5) * 1.2), s = 7 + rnd() * 7;
            puffs.emit(ev.x + Math.sin(a) * 0.8, 0.2 + rnd() * 1.4, ev.z + Math.cos(a) * 0.8, Math.sin(a) * s, rnd() * 1.6, Math.cos(a) * s, i % 3 ? PUFF : WIND, 0.35 + rnd() * 0.3, 2);
          }
          if (ev.sign === 'igni' && !ev.alt) for (let i = 0; i < 70; i++) flame(ev.x, ev.z, ev.h, 0.62, 9);
          break;
        default:
      }
    }

    function flame(x, z, h, spread, speed) {
      const a = h + (rnd() - 0.5) * 2 * spread, s = speed * (0.4 + rnd() * 0.7);
      puffs.emit(x + Math.sin(h) * 0.7, 1.25 + (rnd() - 0.5) * 0.2, z + Math.cos(h) * 0.7, Math.sin(a) * s, (rnd() - 0.3) * 1.8, Math.cos(a) * s, rnd() < 0.3 ? EMBER2 : rnd() < 0.5 ? SPARK : EMBER, 0.3 + rnd() * 0.3, -1);
    }

    // ---- Camera ----------------------------------------------------------------------------------------

    function steer(c, stick, dt) {
      const p = c.player;
      const k = 1 - Math.exp(-11 * dt);
      cam.focus.x += (p.x - cam.focus.x) * k;
      cam.focus.z += (p.z - cam.focus.z) * k;
      const foe = c.locked();
      const moving = stick.mag > 0 && !c.wheel;
      cam.idle = moving ? 0 : cam.idle + dt;
      let dist = 4.2, height = 1.35, side = -0.6;
      const aiming = p.act === 'aim';
      cam.aim += ((aiming ? 1 : 0) - cam.aim) * (1 - Math.exp(-9 * dt));

      if (moving && (!foe || aiming)) {
        const s = settings.stickSensitivity * (aiming ? 1.4 : 2.9);
        cam.yaw -= stick.x * Math.abs(stick.x) ** 0.4 * s * dt;
        cam.pitch += stick.y * (settings.invertY ? -1 : 1) * s * 0.6 * dt;
      }
      if (foe && !aiming) {
        // Look over the left shoulder: the enemy stands clear, and so does its weapon arm.
        const to = Math.atan2(foe.x - p.x, foe.z - p.z);
        const d = Math.hypot(foe.x - p.x, foe.z - p.z);
        const off = -lerp(0.62, 0.2, clamp((d - 1.5) / 3.5, 0, 1));
        const delta = wrap(to + off - cam.yaw);
        cam.yaw += delta * (1 - Math.exp(-5.5 * dt));
        cam.pitch += (0.15 - cam.pitch) * (1 - Math.exp(-4 * dt));
        dist = 3.1 + d * 0.3 + (foe.def.big ? 1.9 : 0);
        height = foe.def.big ? 1.55 : 1.25;
      } else if (!aiming && cam.idle > 1) {
        // No lock and nothing on the right stick: frame the player and the nearest threat the way lock-on does,
        // only slower and a little wider, so the player never stands in front of the enemy.
        let want = null, best = Infinity;
        for (const e of c.enemies) {
          if (e.state === 'dead') continue;
          const s = Math.hypot(e.x - p.x, e.z - p.z) - (e.swing ? 4 : 0);
          if (s < best && s < 10) { best = s; want = e; }
        }
        if (want) {
          const to = Math.atan2(want.x - p.x, want.z - p.z);
          const d = Math.hypot(want.x - p.x, want.z - p.z);
          const delta = wrap(to - lerp(0.55, 0.22, clamp((d - 1.5) / 3.5, 0, 1)) - cam.yaw);
          if (Math.abs(delta) > 0.05) cam.yaw += delta * (1 - Math.exp(-2.4 * dt));
          dist = Math.max(dist, 3.4 + d * 0.3 + (want.def.big ? 1.9 : 0));
          if (want.def.big) height = 1.55;
        } else if (p.speed > 0.6) cam.yaw += clamp(wrap(p.h - cam.yaw), -1, 1) * 0.7 * dt;
      }
      cam.yaw = wrap(cam.yaw);
      cam.pitch = clamp(cam.pitch, -0.08, 0.95);
      dist = lerp(dist, 2.7, cam.aim);
      side = lerp(side, -0.75, cam.aim);
      cam.dist += (dist - cam.dist) * (1 - Math.exp(-4 * dt));

      const fx2 = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), cp = Math.cos(cam.pitch);
      // Right of the view direction is (-cos, sin).
      const ox = cam.focus.x - fz * side, oz = cam.focus.z + fx2 * side;
      cam.eye.set(ox - fx2 * cp * cam.dist, height + 0.3 + Math.sin(cam.pitch) * cam.dist, oz - fz * cp * cam.dist);
      const r = Math.hypot(cam.eye.x, cam.eye.z);
      if (r > 15.4) { cam.eye.x *= 15.4 / r; cam.eye.z *= 15.4 / r; }
      cam.eye.y = Math.max(0.5, cam.eye.y);
      cam.look.set(ox + fx2 * 3, height - Math.sin(cam.pitch) * 3 + 0.1, oz + fz * 3);
      finishCamera(dt);
    }

    function finishCamera(dt) {
      camera.position.copy(cam.eye);
      if (cam.shake > 0) {
        cam.shake = Math.max(0, cam.shake - dt * 3.2);
        if (!calm.matches) {
          const s = cam.shake * cam.shake * 0.13;
          camera.position.x += Math.sin(clock * 71) * s;
          camera.position.y += Math.sin(clock * 87 + 1) * s;
          camera.position.z += Math.cos(clock * 79) * s;
        }
      }
      camera.lookAt(cam.look);
    }

    // ---- Public: fight, menu scene, drawing --------------------------------------------------------

    function enterFight(c) {
      clearFigures();
      hero.root.visible = true;
      hero.reset();
      const p = c.player;
      cam.focus.set(p.x, 0, p.z);
      cam.yaw = p.h;
      cam.pitch = 0.18;
      cam.dist = 4.4;
      cam.idle = 9;
      cam.shake = 0;
      hero.lastX = p.x; hero.lastZ = p.z;
      fx.clear();
    }

    function clearFigures() {
      for (const f of shown.values()) giveBack(f);
      shown.clear();
      for (const o of posed) giveBack(o.fig);
      posed = [];
      for (const q of cues) q.ring.visible = q.glyph.visible = q.star.visible = false;
      lockMark.visible = false;
      for (const s of shots) s.bolt.visible = s.bomb.visible = false;
      flankMark.visible = false;
    }

    // Draw the fight. `dt` is fight time, already slowed or stopped; `real` is wall time for camera and snow.
    function fight(c, stick, dt, real) {
      clock += real;
      for (const e of c.enemies) {
        let f = shown.get(e.id);
        if (!f) {
          f = takeFigure(e.type);
          f.lastX = e.x; f.lastZ = e.z;
          shown.set(e.id, f);
        }
        if (e.swing) e.lastPose = e.swing.atk.pose;
        f.frost = e.frozenUntil > c.t && e.state !== 'dead' ? 1 : 0;
        poseEnemy(f, e, dt);
      }
      for (const [id, f] of shown) {
        if (!c.enemies.some((e) => e.id === id)) {
          giveBack(f);
          shown.delete(id);
        }
      }
      poseHero(c, dt);

      let used = 0;
      if (settings.cues !== 'none') {
        for (const e of c.enemies) {
          if (e.swing && !e.swing.foe && e.swing.state === 'wind' && used < cues.length) showCue(cues[used++], e, shown.get(e.id), c);
        }
      }
      for (; used < cues.length; used++) cues[used].ring.visible = cues[used].glyph.visible = cues[used].star.visible = false;

      let open = null;
      for (const e of c.enemies) if (e.flankUntil > c.t && e.state !== 'dead') open = e;
      flankMark.visible = !!open && !!shown.get(open.id);
      if (flankMark.visible) {
        if (flankButton !== settings.bindings.fast) {
          flankButton = settings.bindings.fast;
          flankMark.material.map = glyphTexture(flankButton);
          flankMark.material.needsUpdate = true;
        }
        const fig = shown.get(open.id);
        const toP = Math.atan2(c.player.x - open.x, c.player.z - open.z);
        flankMark.position.set(open.x + Math.sin(toP) * open.r, fig.height * 0.75 + open.y, open.z + Math.cos(toP) * open.r);
        const g = (0.5 + Math.sin(clock * 14) * 0.04) * (open.def.big ? 1.4 : 1);
        flankMark.scale.set(g, g, 1);
      }

      const foe = c.locked();
      lockMark.visible = !!foe;
      if (foe) {
        lockMark.position.set(foe.x, 0.05, foe.z);
        lockMark.scale.setScalar(foe.r * 2);
      }
      for (let i = 0; i < shots.length; i++) {
        const s = c.shots[i], o = shots[i];
        o.bolt.visible = !!s && !s.bomb;
        o.bomb.visible = !!(s && s.bomb);
        if (s) {
          const m = s.bomb ? o.bomb : o.bolt;
          m.position.set(s.x, s.y, s.z);
          m.rotation.y = s.bomb ? clock * 9 : s.h;
        }
      }
      if (c.player.act === 'stream' && dt > 0) for (let i = 0; i < 5; i++) flame(c.player.x, c.player.z, c.player.h, 0.32, 10);
      for (const e of c.enemies) {
        if (e.burnUntil > c.t && e.state !== 'dead' && dt > 0 && rnd() < 0.5) puffs.emit(e.x + (rnd() - 0.5) * e.r, 0.6 + rnd() * 0.9, e.z + (rnd() - 0.5) * e.r, 0, 1.4, 0, EMBER, 0.35, -1);
      }
      fx.update(c, dt, hero, shown, (x, y, z, color) => puffs.emit(x, y, z, 0, 0.7, 0, color, 0.6, 0), VIOLET, MINT);
      steer(c, stick, real);
      ambient(dt, real, cam.focus);
    }

    // Menu scene: the swordsman in front of the breach in the wall, or the opponents the menu is about.
    const STAGE = { x: 5.7, z: 11.1, h: -2.22 };
    function menuScene(types) {
      clearFigures();
      fx.clear();
      const list = types || [];
      hero.root.visible = !list.length;
      hero.reset();
      hero.held.steel.visible = hero.held.silver.visible = hero.bow.visible = false;
      hero.hilts.steel.visible = hero.hilts.silver.visible = true;
      place(hero, STAGE.x, 0, STAGE.z, STAGE.h);
      hero.lastX = STAGE.x; hero.lastZ = STAGE.z;
      list.forEach((type, i) => {
        const fig = takeFigure(type);
        const s = (i - (list.length - 1) / 2) * 1.9;
        const x = STAGE.x + s * 0.62, z = STAGE.z - s * 0.79;
        place(fig, x, 0, z, STAGE.h);
        fig.lastX = x; fig.lastZ = z;
        posed.push({ fig });
      });
      cam.shake = 0;
    }

    function menu(dt) {
      clock += dt;
      if (hero.root.visible) {
        hero.stride(dt, hero.root.rotation.y, hero.root.position.x, hero.root.position.z);
        hero.aim(HERO.stand);
        hero.settle(dt, 8);
        hero.apply(dt);
      }
      for (const { fig } of posed) {
        if (fig.type === 'fiend') fig.want.set(FIEND.rest);
        else fig.aim(REST[fig.type]);
        fig.settle(dt, 8);
        fig.apply(dt);
      }
      // The menu column covers the left third, so the subject sits right of centre.
      const sway = calm.matches ? 0 : Math.sin(clock * 0.16) * 0.14;
      const big = posed.some((o) => o.fig.type === 'fiend');
      const away = big ? 2.3 : posed.length === 3 ? 1.9 : posed.length === 2 ? 1 : 0;
      cam.eye.set(1.5 - away * 0.85 + sway, big ? 1.8 : 1.5, 7.9 - away * 0.55 - sway);
      cam.look.set(7, big ? 1.6 : 1.3, 10.2);
      finishCamera(dt);
      fx.hide();
      ambient(dt, dt, v3.set(STAGE.x, 0, STAGE.z));
    }

    function ambient(dt, real, around) {
      sun.position.set(around.x - 9, 17, around.z - 8);
      sun.target.position.set(around.x, 0, around.z);
      for (let i = 0; i < yard.flames.length; i++) {
        const f = yard.flames[i], s = 0.8 + Math.sin(clock * (7 + i * 1.7) + i) * 0.22;
        f.scale.set(1, s, 1);
        f.position.y = 1.38 + 0.36 * s * (i < 3 ? 1 : 0.8);
        f.rotation.y = clock * (1 + i * 0.3);
      }
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < FLAKES; i++) {
        const k = i * 3;
        snowPos[k] += (0.35 + Math.sin(clock + i) * 0.25) * real;
        snowPos[k + 1] -= (0.75 + (i % 5) * 0.12) * real;
        if (snowPos[k + 1] < 0) snowPos[k + 1] += 12;
        if (snowPos[k] - cx > 13) snowPos[k] -= 26; else if (snowPos[k] - cx < -13) snowPos[k] += 26;
        if (snowPos[k + 2] - cz > 13) snowPos[k + 2] -= 26; else if (snowPos[k + 2] - cz < -13) snowPos[k + 2] += 26;
        // A flake right at the lens would fill the screen. Send it up and away.
        if (Math.abs(snowPos[k] - cx) < 2.4 && Math.abs(snowPos[k + 2] - cz) < 2.4) snowPos[k] += snowPos[k] > cx ? 4 : -4;
      }
      snowGeo.attributes.position.needsUpdate = true;
      sparks.update(dt);
      puffs.update(dt);
    }

    function resize(w, h) {
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the same width of yard in view on narrow windows.
      camera.fov = camera.aspect > 1.5 ? 50 : clamp(50 * (1.5 / camera.aspect), 50, 75);
      camera.updateProjectionMatrix();
    }

    // Pixel position of an enemy's head, for the floating health bar. Null when behind the camera.
    function screenOf(id, w, h) {
      const f = shown.get(id);
      if (!f) return null;
      v1.copy(f.root.position).setY(f.root.position.y + f.height + 0.25).project(camera);
      return v1.z > 1 ? null : { x: (v1.x * 0.5 + 0.5) * w, y: (-v1.y * 0.5 + 0.5) * h };
    }

    return {
      resize, enterFight, fight, menuScene, menu, event, screenOf,
      draw: () => renderer.render(scene, camera),
      get yaw() { return cam.yaw; },
      info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    };
  }

  // Meshes for the five signs. Simple original shapes.
  function buildSigns(scene) {
    const add = (geo, color, opacity, side) => {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, side: side || T.DoubleSide, depthWrite: false, fog: false }));
      m.visible = false;
      scene.add(m);
      return m;
    };
    // Aard: three standing arcs that rush outward.
    const waves = [];
    for (let i = 0; i < 3; i++) {
      const cone1 = new T.CylinderGeometry(1, 1, 1.3 - i * 0.2, 14, 1, true, -0.6, 1.2);
      const ring = new T.CylinderGeometry(1, 1, 1.1 - i * 0.2, 28, 1, true);
      waves.push({ cone: add(cone1, 0xeaf2f4, 0.4), ring: add(ring, 0xeaf2f4, 0.4) });
    }
    let wave = null;

    // Yrden: a ring on the ground with five marks.
    const circle = new T.Group();
    const violet = new T.MeshBasicMaterial({ color: 0x6a4fa8, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false });
    const flat = (g) => { g.rotateX(-Math.PI / 2); return g; };
    circle.add(new T.Mesh(flat(new T.RingGeometry(3.82, 4, 48)), violet), new T.Mesh(flat(new T.RingGeometry(3.5, 3.56, 48)), violet));
    const floor = new T.Mesh(flat(new T.CircleGeometry(3.9, 40)), new T.MeshBasicMaterial({ color: 0x8064b8, transparent: true, opacity: 0.16, depthWrite: false }));
    circle.add(floor);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const mark = new T.Mesh(flat(new T.RingGeometry(0.28, 0.4, 3)), violet);
      mark.position.set(Math.sin(a) * 3.05, 0.005, Math.cos(a) * 3.05);
      mark.rotation.y = a;
      circle.add(mark);
    }
    const crystal = new T.Mesh(new T.OctahedronGeometry(0.28, 0), new T.MeshBasicMaterial({ color: 0x8e74c6 }));
    crystal.scale.y = 1.8;
    crystal.position.y = 0.9;
    circle.add(crystal);
    circle.visible = false;
    scene.add(circle);
    const bolt = add(new T.BoxGeometry(0.05, 0.05, 1), 0xb7a0ea, 0.95);
    let boltLife = 0;

    // Quen: a faceted shell.
    const shellGeo = new T.IcosahedronGeometry(1.12, 1);
    const shell = add(shellGeo, 0xe0a83c, 0.13, T.FrontSide);
    const edges = new T.LineSegments(new T.EdgesGeometry(shellGeo), new T.LineBasicMaterial({ color: 0xd9962a, transparent: true, opacity: 0.55, depthWrite: false }));
    shell.add(edges);
    let shellPop = 0;

    // Axii: two thin rings turning above the target's head.
    const halo = new T.Group();
    for (const r of [0.34, 0.24]) {
      const m = new T.Mesh(new T.TorusGeometry(r, 0.022, 4, 20), new T.MeshBasicMaterial({ color: 0x4f9a74 }));
      m.rotation.x = Math.PI / 2;
      m.position.y = r === 0.24 ? 0.14 : 0;
      halo.add(m);
    }
    halo.visible = false;
    scene.add(halo);

    function cast(ev) {
      if (ev.sign === 'aard') wave = { t: 0, x: ev.x, z: ev.z, h: ev.h, alt: ev.alt };
    }
    function update(c, dt, hero, figures, puff, violetColor, mint) {
      if (wave) {
        wave.t += dt;
        waves.forEach((w, i) => {
          const u = (wave.t - i * 0.06) / 0.42;
          const m = wave.alt ? w.ring : w.cone;
          (wave.alt ? w.cone : w.ring).visible = false;
          m.visible = u > 0 && u < 1;
          if (!m.visible) return;
          const r = 0.6 + u * (wave.alt ? 4 : 5.6);
          m.position.set(wave.x, 0.75, wave.z);
          m.rotation.y = wave.h;
          m.scale.set(r, 1 + u * 0.5, r);
          m.material.opacity = (1 - u) * 0.5;
        });
        if (wave.t > 0.62) wave = null;
      }
      const z = c.zones[c.zones.length - 1];
      circle.visible = !!z;
      if (z) {
        const age = c.t - z.born, end = z.until - c.t;
        circle.position.set(z.x, 0.04, z.z);
        const s = Math.min(1, age * 5);
        circle.scale.set(s, 1, s);
        circle.rotation.y = c.t * 0.25;
        violet.opacity = 0.8 * Math.min(1, end);
        floor.material.opacity = 0.16 * Math.min(1, end);
        crystal.visible = !!z.alt;
        crystal.rotation.y = c.t * 3;
        if (dt > 0 && Math.random() < 0.35) {
          const a = Math.random() * 6.28;
          puff(z.x + Math.sin(a) * 3.9, 0.1, z.z + Math.cos(a) * 3.9, violetColor);
        }
      }
      boltLife -= dt;
      bolt.visible = boltLife > 0;

      const p = c.player;
      const on = p.quenUntil > c.t || p.act === 'bubble';
      shellPop = Math.max(0, shellPop - dt * 3);
      shell.visible = on || shellPop > 0;
      if (shell.visible) {
        const big = p.act === 'bubble' ? 1.16 : 1;
        shell.position.set(p.x, 0.98, p.z);
        shell.rotation.y = c.t * 0.5;
        shell.scale.setScalar(on ? big : big + (1 - shellPop) * 0.8);
        shell.material.opacity = on ? (p.act === 'bubble' ? 0.26 : 0.12) : shellPop * 0.3;
        edges.material.opacity = on ? 0.5 : shellPop * 0.8;
      }
      const held = c.enemies.find((e) => e.state === 'stun' || e.charmUntil > c.t);
      const f = held && figures.get(held.id);
      halo.visible = !!f && held.state !== 'dead';
      if (halo.visible) {
        halo.position.set(held.x, f.height + 0.2, held.z);
        halo.rotation.y = c.t * 4;
        halo.rotation.z = Math.sin(c.t * 3) * 0.2;
        if (dt > 0 && Math.random() < 0.1) puff(held.x, f.height, held.z, mint);
      }
    }
    function zap(x, z, e) {
      const d = Math.hypot(e.x - x, e.z - z);
      bolt.position.set((x + e.x) / 2, 1.05, (z + e.z) / 2);
      bolt.scale.set(1, 1, Math.max(0.1, d));
      bolt.rotation.y = Math.atan2(e.x - x, e.z - z);
      boltLife = 0.14;
    }
    function hide() {
      circle.visible = shell.visible = halo.visible = bolt.visible = false;
      for (const w of waves) w.cone.visible = w.ring.visible = false;
    }
    return { cast, update, zap, hide, quenBurst: () => { shellPop = 1; }, clear() { wave = null; boltLife = shellPop = 0; hide(); } };
  }

  WT.render = { createView };
})();

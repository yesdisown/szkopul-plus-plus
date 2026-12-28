/* szkopul++ — interactive snow for the home page.
 * Faithful port of Claude's snow engine (drift / pile / ball / plop / bank / hand / renderers)
 * adapted to the szkopul home page search bar and the extension's white native palette.
 * Classic script: sets globalThis.SzkopulPPSnow = { create }.
 */
(function () {
  'use strict';

  /* =====================================================================
     Constants (Claude names in comments)
     ===================================================================== */

  const HEAD_DELAY = 0.25;            // x    — secondsAsHead before a face appears
  const HAS_SNOW = 0.15;              // K    — depth threshold for "has snow"
  const MAX_BALL_MASS = 5300;         // U
  const CRUMB_COST = 1.3;             // l    — mass per crumb cluster
  const CRUMB_SWIRL = 1.6;            // u
  const TUG_A = 2;                    // V.a
  const TUG_B = 2;                    // V.b
  const BOUNCE_V = Math.sqrt(10800);  // B

  // Claude also grows a snow bank along the viewport bottom edge, fed by digging the
  // bottom of the screen. Disabled by default for the szkopul hero layout.
  const ENABLE_GROUND_PILE = false;
  // Claude starts with a bare prompt and fills the drift in (`buildUp`, tau = 38 s).
  // A non-zero fill keeps the snow cap immediately visible & grabbable on page load.
  const INITIAL_SNOW_FILL = 0.8;

  const SNOWMAN_TIMING = { a: 0.55, b: -0.35, c: 1.35, d: 0.7 }; // S in fc2e

  const COAL = '#3d3d3a';
  const CARROT = '#d97757';
  const EYE_A = [
    [-1, 0.35], [-0.25, 1.1], [0.85, 0.75], [1, -0.45], [0.1, -1.05], [-0.85, -0.7],
  ];
  const EYE_B = [
    [-0.85, 0.85], [0.5, 1.05], [1.1, -0.1], [0.4, -1.05], [-0.95, -0.55],
  ];
  const NOSE = [
    [28.8, 3.3], [22.4, 3.4], [19.6, 3.5], [12.8, 4.3], [0.2, 4.7], [-3.1, 3],
    [-5, 0.6], [-4.7, -1.5], [0.4, -4.6], [7.2, -3.8], [23.2, -1.8], [28.6, -1],
  ];

  // Our white native palette injected into Claude's look structure.
  const LOOK = {
    flake: '#ffffff',
    farAlpha: 0.42,
    nearAlpha: 0.72,
    spray: '#ffffff',
    wisp: '#dedede',
    clump: '#ffffff',
    body: '#ffffff',
    edge: 'rgba(120,120,120,0.06)',
    outline: 'rgba(120,120,120,0.32)',
    ink: [120, 120, 120],
    inkAlpha: 0.24,
    shadeSpread: 2.37,
    grain: 0.55,
    crumbStroke: 'rgba(120,120,120,0.34)',
  };

  /* =====================================================================
     Small math helpers (shared / d198 / fc2e)
     ===================================================================== */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // d198 r(a, b, v): smoothstep ramp on an arbitrary [a, b] range (not 0..1).
  function smoothstep(a, b, v) {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // d198 n(x, y)
  function hash2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 0x4bf19f61);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  }

  // d198 i(x, seed): 1D value noise in [-1, 1]
  function noise1(x, seed) {
    const i = Math.floor(x);
    const a = hash2(i, seed);
    return (a + (hash2(i + 1, seed) - a) * smoothstep(0, 1, x - i)) * 2 - 1;
  }

  // d198 a(x, y, period): periodic 2D value noise in [0, 1)
  function noise2(x, y, period) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(0, 1, x - ix);
    const at = (yy) => hash2(ix % period, yy % period) * (1 - fx) + hash2((ix + 1) % period, yy % period) * fx;
    const c = at(iy);
    return c + (at(iy + 1) - c) * smoothstep(0, 1, y - iy);
  }

  // d198 d(e, t): edge taper profile
  function taper(d, r) {
    const t = Math.min(1, d / r);
    return Math.sqrt(t * (2 - t));
  }

  // d198 T(e): max scanning from the end
  function maxArray(arr) {
    let m = -Infinity;
    for (let i = arr.length - 1; i >= 0; i--) m = Math.max(m, arr[i]);
    return m;
  }

  // fc2e q(e, t): clamped linear lookup
  function sampleArray(arr, t) {
    const n = arr.length - 1;
    if (t <= 0 || t >= n) return arr[t <= 0 ? 0 : n];
    const i = t | 0;
    return arr[i] + (arr[i + 1] - arr[i]) * (t - i);
  }

  // fc2e J(e, n): double box blur with clamped edges
  function boxSmooth(arr, radius) {
    const pass = (src) => src.map((_, i) => {
      let sum = 0;
      for (let j = i - radius; j <= i + radius; j++) sum += src[clamp(j, 0, src.length - 1)];
      return sum / (2 * radius + 1);
    });
    return pass(pass(arr));
  }

  // Array.prototype.at for non-negative indices, without allocating
  function atOrUndefined(arr, index) {
    if (!arr) return undefined;
    const i = Math.trunc(index);
    return arr[i];
  }

  function makeCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
      try {
        return new OffscreenCanvas(width, height);
      } catch (err) {
        /* fall through to DOM canvas */
      }
    }
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }

  function canvasContext(canvas, options) {
    try {
      return canvas.getContext('2d', options);
    } catch (err) {
      return null;
    }
  }

  /* =====================================================================
     Stipple LUT (fc2e p / h generator, minus the flake sheet)
     ===================================================================== */

  const STIPPLE_PERIOD = 158 / 256;
  let stippleNoise = null;

  function getStippleNoise() {
    if (stippleNoise) return stippleNoise;
    const m = new Uint8Array(65536);
    for (let a = 0; a < 65536; a++) {
      const x = a % 256;
      const y = (a / 256) | 0;
      m[a] = smoothstep(0.12, 0.88, noise2(x * STIPPLE_PERIOD, y * STIPPLE_PERIOD, 158)) * 127;
    }
    stippleNoise = m;
    return m;
  }

  // Returns the stipple(x, y, shade) lookup from Claude's flake-sheet generator.
  function makeStipple(look) {
    const spread = look.shadeSpread ?? 3;
    const grain = look.grain ?? 1;
    const pixels = new Uint8ClampedArray(16384 * 4);
    for (let o = 0; o < 16384; o++) {
      const s = Math.floor(o / 128) / 128;
      const n = (o % 128) / 128;
      const t = Math.min(1, s * spread);
      const tone = clamp((t - n) * 5 + 0.2, 0, 1);
      const v = grain * tone + (1 - grain) * t;
      pixels[o * 4] = look.ink[0];
      pixels[o * 4 + 1] = look.ink[1];
      pixels[o * 4 + 2] = look.ink[2];
      pixels[o * 4 + 3] = 255 * look.inkAlpha * v;
    }
    const table = new Uint32Array(pixels.buffer);
    const noise = getStippleNoise();
    return (x, y, shade) => table[Math.min(127, Math.floor(shade * 128)) * 128 + noise[(y & 255) * 256 + (x & 255)]];
  }

  function compileLook(look) {
    return { look, stipple: makeStipple(look) };
  }

  /* =====================================================================
     Crumb / spray shapes (d198 o / s / c)
     ===================================================================== */

  function makeCluster(area) {
    if (area < 2) return undefined;
    return {
      shape: Math.floor(Math.random() * 12),
      size: Math.sqrt(area) * 1.55 * 2 ** (0.35 * (2 * Math.random() - 1)),
    };
  }

  function drawClusterShape(ctx, x, y, scale, cluster) {
    const size = scale * cluster.size;
    if (size < 1.5) {
      ctx.fillRect(x, y, size, size);
      return;
    }
    ctx.beginPath();
    for (let a = 0; a < 2 * Math.PI; a += 0.3) {
      let radius = 1;
      for (const c of [2, 3, 5]) radius += (0.2 / c) * Math.sin(c * a + hash2(cluster.shape, c) * 7);
      radius *= size * 0.56;
      ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawGrainBlob(ctx, x, y, radius, seed, angle, k) {
    ctx.beginPath();
    for (let s = 0; s < 14; s++) {
      const a = (s / 14) * 2 * Math.PI;
      const r = radius * (1 + k * (0.26 * Math.sin(2 * a + seed * 9) + 0.2 * Math.sin(seed * 31) * Math.sin(3 * a + seed * 17)));
      ctx.lineTo(x + Math.cos(a + angle) * r, y + Math.sin(a + angle) * r);
    }
    ctx.fill();
  }

  /* =====================================================================
     Ball contact / chain helpers (fc2e d / f / R / I / L / ae / oe / se / z / ce)
     ===================================================================== */

  function snowRadius(ball) {
    return Math.sqrt(ball.mass / 1.6 / Math.PI);
  }

  // fc2e f(e, t): contact distance
  function contactDist(a, b) {
    const settled = (a.z > b.z ? a : b).settled ?? 0;
    return (snowRadius(a) + snowRadius(b)) * lerp(0.88, 0.81, settled);
  }

  // fc2e R(e): sum of contact distances along the chain
  function reachSum(ball) {
    let sum = 0;
    for (const b of chainOf(ball)) if (b.on) sum += contactDist(b, b.on);
    return sum;
  }

  // fc2e L(e)
  function chainOf(ball) {
    const chain = [ball];
    for (let b = ball.on; b && !chain.includes(b); b = b.on) chain.unshift(b);
    return chain;
  }

  // fc2e I(e, t, n)
  function orbitBall(ball, parent, angle) {
    const distance = contactDist(ball, parent);
    ball.x = parent.x + Math.sin(angle) * distance;
    ball.z = parent.z + Math.cos(angle) * distance;
    ball.vx = 0;
    ball.vz = 0;
  }

  // fc2e ae(e, t): settle spacing
  function settle(dt, all) {
    const before = all.map(reachSum);
    for (const ball of all) {
      const settled = ball.settled ?? 0;
      ball.settled = settled + (((ball.on ?? ball.carrying) ? 1 : 0) - settled) * 14 * dt;
    }
    const after = all.map(reachSum);
    for (let i = 0; i < all.length; i++) all[i].z += after[i] - before[i];
  }

  // fc2e oe(e, t, n): riding wobble
  function ridingUpdate(dt, all, held) {
    for (const ball of all) {
      const riding = ball.riding;
      const on = ball.on;
      if (riding && on?.mass && ball !== held && riding.seconds < 1.3) {
        riding.seconds += dt;
        orbitBall(ball, on, riding.lean * Math.exp(-2.6 * riding.seconds) * Math.cos(12 * riding.seconds ** 2));
      } else {
        ball.riding = undefined;
      }
    }
  }

  // fc2e se(t, n, r, i)
  function carryOne(ball, parent, angle, dt) {
    ball.carried ??= { lean: Math.atan2(ball.x - parent.x, ball.z - parent.z), spin: 0 };
    const carried = ball.carried;
    const target = angle + (parent.carried?.lean ?? 0) * 0.55;
    carried.spin += ((target - carried.lean) * 170 - carried.spin * 8) * dt;
    carried.lean = clamp(carried.lean + carried.spin * dt, -0.55, 0.55);
    orbitBall(ball, parent, carried.lean);
    ball.vx = parent.vx * 0.9;
    ball.vz = parent.vz;
  }

  // fc2e z(t, n, r, i = 0)
  function propagateCarrying(dt, all, held, tugLean = 0) {
    const childrenOf = (parent) => all.filter((b) => b.on === parent && b !== held);
    if (held && childrenOf(held).length) held.carrying = { held: true, secondsDown: 0 };
    const visited = new Set();
    const walk = (parent, angle) => {
      for (const child of childrenOf(parent)) {
        if (visited.has(child)) continue;
        visited.add(child);
        carryOne(child, parent, angle, dt);
        walk(child, angle);
      }
    };
    for (const ball of all) {
      const carrying = ball.carrying;
      if (!carrying) continue;
      const isHeld = ball === held;
      const flung = carrying.held && !isHeld && Math.hypot(ball.vx, ball.vz) > 1000;
      const supported = !isHeld && (!!(ball.on ?? ball.wedged) || ball.grounded);
      carrying.held = isHeld;
      carrying.secondsDown = supported ? carrying.secondsDown + dt : 0;
      if (supported) ball.vx *= Math.exp(-22 * dt);
      if (flung || carrying.secondsDown > 0.7 || !childrenOf(ball).length || ball.riding) {
        ball.carrying = undefined;
      } else {
        walk(ball, clamp(-ball.vx / 900, -0.2, 0.2) + (isHeld ? tugLean : 0));
      }
    }
    for (const ball of all) if (!visited.has(ball)) ball.carried = undefined;
  }

  // fc2e ce(e, t, n)
  function mergeBall(from, into, dt) {
    const amount = from.mass < 30 ? from.mass : from.mass * 11 * dt;
    from.mass -= amount;
    into.mass += amount;
    from.x += (into.vx * 0.6 + (into.x - from.x) * 2) * dt;
  }

  // fc2e W(e, t, n)
  function separateBall(ball, other, distance) {
    const dx = ball.x - other.x;
    const dz = ball.z - other.z;
    const dist = Math.hypot(dx, dz);
    if (!dist || dist >= distance) return 0;
    const nx = dx / dist;
    const nz = dz / dist;
    const impact = Math.max(0, -ball.vx * nx - ball.vz * nz);
    ball.x = other.x + nx * distance;
    ball.z = other.z + nz * distance;
    ball.vx += impact * nx;
    ball.vz += impact * nz;
    return impact;
  }

  /* =====================================================================
     SnowDrift (d198 f)
     ===================================================================== */

  class SnowDrift {
    constructor(width, radius, fill) {
      this.crumbs = [];
      this.unthrownMass = 0;
      this.clusterSize = 6;
      this.seconds = 0;
      this.width = Math.max(0, Math.floor(width) - 6 + 1);
      const edge = Float64Array.from({ length: this.width }, (_, i) => Math.min(i, this.width - 1 - i));
      this.floor = edge.map((e) => 1 - radius + Math.sqrt(Math.max(0, radius * radius - Math.max(0, radius - 3 - e) ** 2)));
      this.fullDepth = edge.map((e, i) => 10 * (0.72 + (0.16 * Math.sin(i / 31) + 0.09 * Math.sin(i / 13 + 2) + 0.03 * Math.sin(i / 5.3))) * taper(e, 26));
      this.depth = this.fullDepth.map((e) => e * fill);
      this.mass = this.depth.slice();
      this.loose = new Float64Array(this.width);
    }

    fill() {
      let sum = 0;
      let full = 0;
      for (let i = 0; i < this.width; i++) {
        sum += this.depth[i];
        full += this.fullDepth[i];
      }
      return Math.min(1, sum / (full || 1));
    }

    has(x) {
      return x >= 0 && x < this.width;
    }

    depthAt(x) {
      const i = Math.round(x);
      return this.has(i) ? this.depth[i] : 0;
    }

    packedDepth(i) {
      return Math.min(this.depth[i], this.mass[i] / 3.4);
    }

    around(x, radius, fn) {
      const end = Math.min(this.width, x + radius);
      for (let i = Math.max(0, Math.ceil(x - radius)); i < end; i++) fn(i);
    }

    cut(i, maxDepth, loose = 0) {
      const cutBy = this.depth[i] - Math.max(0, maxDepth);
      if (cutBy <= 0) return 0;
      const mass = (this.mass[i] * cutBy) / this.depth[i];
      this.depth[i] -= cutBy;
      this.mass[i] -= mass;
      this.loose[i] = Math.max(this.loose[i], loose);
      return mass;
    }

    pack(i, top) {
      const cutBy = Math.max(0, this.depth[i] - Math.max(top, this.packedDepth(i)));
      this.depth[i] -= cutBy;
      return cutBy;
    }

    add(i, depth, massFactor) {
      this.depth[i] += depth;
      this.mass[i] += depth * massFactor;
    }

    heap(amount, center, radius, massFactor) {
      const height = (amount * 15) / (16 * radius * massFactor);
      this.around(center, radius, (i) => {
        this.add(i, height * (1 - ((i - center) / radius) ** 2) ** 2, massFactor);
      });
    }

    spray(amount, origin, spread, speed) {
      this.unthrownMass += amount * 0.14;
      while (this.unthrownMass >= this.clusterSize * CRUMB_COST) {
        const angle = Math.random() * 2 * Math.PI;
        const rad = Math.sqrt(Math.random());
        const cos = Math.cos(angle) * rad;
        const sin = Math.sin(angle) * rad;
        const vx = origin.vx * (0.5 + Math.random() * 0.6) + cos * speed;
        const vz = origin.vz * (0.4 + Math.random() * 0.8) + sin * speed;
        const cluster = makeCluster(Math.min(this.clusterSize, 2500 - this.crumbs.length));
        if (cluster) {
          this.crumbs.push({
            ...cluster,
            x: origin.x + cos * spread,
            z: origin.z + sin * spread,
            vx: vx * 0.32,
            vz: vz * 0.32,
          });
        }
        this.unthrownMass -= this.clusterSize * CRUMB_COST;
        this.clusterSize = Math.floor(2 + Math.random() ** 2 * 13);
      }
    }

    stepCrumbs(dt, hand) {
      this.seconds += dt;
      this.crumbs = this.crumbs.filter((crumb) => {
        const oldZ = crumb.z;
        let influence = 1 - ((crumb.x - hand.x) ** 2 + (oldZ - hand.z) ** 2) / 3600;
        influence = Math.max(0, influence) / 2;
        const swirl = CRUMB_SWIRL * Math.sin(this.seconds * 2.4);
        crumb.vx += (hand.vx * influence + swirl - crumb.vx) * CRUMB_SWIRL * dt;
        crumb.vz += ((hand.vz * influence - crumb.vz) * CRUMB_SWIRL - 780) * dt;
        crumb.x += crumb.vx * dt;
        crumb.z += crumb.vz * dt;
        const col = Math.round(crumb.x);
        if (this.has(col) && oldZ < this.floor[col] - 8) {
          crumb.x = col < this.width / 2 ? -4 : this.width + 3;
          crumb.vx *= -0.2;
        } else if (this.has(col) && crumb.vz < 0 && crumb.z < this.floor[col] + this.depth[col]) {
          this.heap(CRUMB_COST * 0.6, clamp(col, 11, this.width - 12), 9, 1);
          return false;
        }
        return crumb.z > -110;
      });
    }

    round(dt) {
      const { loose, depth, mass } = this;
      const first = loose.findIndex((v) => v > 0);
      if (first < 0) return false;
      let last = -1;
      for (let i = loose.length - 1; i >= 0; i--) {
        if (loose[i] > 0) {
          last = i;
          break;
        }
      }
      for (let i = first; i <= last; i++) loose[i] = Math.max(0, loose[i] - dt * 4);
      for (let s = Math.round(dt * 240); s > 0; s--) {
        for (let i = Math.max(1, first - 1); i <= Math.min(last, this.width - 3); i++) {
          const support = Math.max(loose[i], loose[i + 1]);
          const higher = depth[i] > depth[i + 1] ? i : i + 1;
          const lower = 2 * i + 1 - higher;
          const move = (depth[higher] - depth[lower]) * 0.2 * support;
          if (move > 0.05) loose[lower] = Math.max(loose[lower], support * 0.9);
          mass[lower] += this.cut(higher, depth[higher] - move);
          depth[lower] += move;
        }
      }
      return true;
    }

    buildUp(dt) {
      const grow = 1 - Math.exp(-dt / 38);
      for (let i = 0; i < this.width; i++) {
        this.add(i, Math.max(0, this.fullDepth[i] - this.depth[i]) * grow, 1);
      }
    }
  }

  /* =====================================================================
     Pile profiles & Pile (d198 b / x / S / y / C / w / T / E / D)
     ===================================================================== */

  const BOX_BUMPS = [
    { at: 0.13, a: 0.27, b: 50 },
    { at: 0.43, a: 0.28, b: 68 },
    { at: 0.79, a: 0.33, b: 82 },
  ];

  const GROUND_BUMPS = [
    { at: 0.04, a: 0.155, b: 0.22, c: 0.135, d: -0.2, e: 0.026, f: 0.034, g: 0.22, h: 0.95, i: 0.2, j: 0.006 },
    { at: 0.335, a: 0.062, b: 0.13, c: 0.075, d: 0.9, e: 0.016, f: 0.012, g: 0.11, h: 0.95, i: 0.1, j: 0.007 },
    { at: 0.425, a: 0.037, b: 0.06, c: 0.05, d: 0.3, e: 0.008, f: 0.008, g: 0.17, h: 0.8, i: 0.045, j: 5e-3 },
    { at: 0.56, a: 0.006, b: 0.1, c: 0.1, d: 3, e: 0, f: 1, g: 0.24, h: 0.45, i: 0.08, j: 0.07 },
    { at: 0.795, a: 0.128, b: 0.115, c: 0.2, d: 0.72, e: 0.03, f: 0.027, g: 0.19, h: 1.05, i: 0.26, j: 5e-3 },
    { at: 0.972, a: 0.19, b: 0.14, c: 0.16, d: 0.12, e: -0.017, f: 0.03, g: 0.13, h: 0.85, i: 0.16, j: 0.009 },
  ];

  function logSumExp(values, temp) {
    let sum = 0;
    for (const v of values) sum += Math.exp(v / temp);
    return temp * Math.log(sum);
  }

  // d198 S(x, width, stage): snow pile profile on top of the search box
  function boxProfile(x, width, stage) {
    const base = logSumExp(
      BOX_BUMPS.map(({ at, a, b }) => b * (1 - ((x / width - at) / a) ** 2)),
      15
    );
    const height = (base + (44 + 4 * Math.sin(x / 41 + 0.4) + 4 * Math.sin(x / 97 + 2.6) - base) * 0.55 * (1 - stage)) * stage ** 0.8;
    return height * taper(Math.min(x, width - 1 - x), 12 + height * 1.1);
  }

  // d198 C(x, width): viewport-bottom snow bank profile
  function groundProfile(x, width) {
    return (1.39 * (0.032 + logSumExp(
      GROUND_BUMPS.map((bump) => {
        const rel = x / width - bump.at;
        return 0.85 * bump.a * Math.exp(-((rel / (rel < 0 ? bump.b : bump.c)) ** 2));
      }),
      0.011
    ))) / 0.23;
  }

  // d198 w(out, row, depths, pageHeight): soft lumps for the ground bank shadow
  function groundShadeRows(out, rowY, depths, pageHeight) {
    const len = depths.length;
    for (const bump of GROUND_BUMPS) {
      const rel = Math.max(0, depths[Math.floor(bump.at * len)] - rowY) / pageHeight;
      const s = len * (bump.at + bump.e * Math.sin(rel / bump.f) - bump.d * rel);
      const c = bump.h / (1 + (rel / bump.i) ** 3);
      const l = len * bump.g;
      const a = len * bump.j * (1 + rel * 9);
      const end = Math.min(len, s + l);
      for (let u = Math.max(0, Math.ceil(s)); u < end; u++) {
        const d = 1 - (u - s) / l;
        out[u] += c * d * (0.6 + 0.4 * d) * Math.min(1, (u - s) / a);
      }
    }
  }

  // d198 E(stage, slopes): lower convex envelope rounding after digs
  function roundEnvelope(arr, slopes) {
    const len = arr.length;
    const n = new Float64Array(len);
    for (let i = 2; i < len; i++) n[i] = 2 * n[i - 1] - n[i - 2] + slopes[i - 1];
    const r = arr.map((v, i) => v + n[i]);
    const slope = (a, b) => (r[b] - r[a]) / (b - a);
    const prev = new Int32Array(len);
    for (let a = 1; a < len; a++) {
      let o = a - 1;
      while (o > 0 && slope(prev[o], o) > slope(o, a)) o = prev[o];
      prev[a] = o;
    }
    for (let a = len - 1; a > 0; a = prev[a]) {
      const o = prev[a];
      for (let s = o + 1; s < a; s++) arr[s] = r[o] + slope(o, a) * (s - o) - n[s];
    }
  }

  // d198 D
  class Pile {
    constructor(width, profile, prev) {
      this.width = width;
      this.depth = new Float64Array(width);
      this.fallSpeed = new Float64Array(width);
      this.cutTo = new Float64Array(width).fill(Infinity);
      const mapOld = (t) => (t * (prev?.width ?? 0)) / width;
      this.stage = this.depth.map((_, col) => {
        const e = mapOld(col);
        const a = atOrUndefined(prev?.stage, e) ?? 0;
        const b = atOrUndefined(prev?.stage, e + 1) ?? a;
        return lerp(a, b, e % 1);
      });
      this.scale = this.depth.map((_, col) => atOrUndefined(prev?.scale, mapOld(col)) ?? 1);
      this.depthByStage = Array.from({ length: width }, (_, col) => {
        const arr = new Float64Array(33);
        for (let r = 1; r <= 32; r++) arr[r] = Math.max(arr[r - 1] + 1e-4, profile(col, r / 32));
        return arr;
      });
      this.fullDepth = this.depth.map((_, col) => this.depthByStage[col][32]);
      this.roundDugSnow();
      this.grow(0);
    }

    peak(start = 0, end = this.width) {
      return Math.max(1, maxArray(this.fullDepth.subarray(Math.max(0, start), Math.max(0, end))));
    }

    scaleToward(targetFn, dt, rate) {
      const down = 1 - Math.exp(-dt / 0.04);
      const up = 1 - Math.exp(-dt / rate);
      let changed = false;
      for (let x = 0; x < this.width; x++) {
        const delta = clamp(targetFn(x), 1e-4, 1) - this.scale[x];
        changed ||= delta > this.scale[x] * 0.02;
        this.scale[x] += delta * (delta < 0 ? down : up);
      }
      if (changed) this.roundDugSnow();
    }

    grow(dt) {
      for (let x = 0; x < this.width; x++) {
        const list = this.depthByStage[x];
        this.stage[x] += (32 - this.stage[x]) * dt;
        const i = Math.min(31, Math.floor(this.stage[x]));
        this.depth[x] = this.scale[x] * (list[i] + (list[i + 1] - list[i]) * (this.stage[x] - i));
      }
    }

    dig(x0, x1, depth) {
      const sub = this.depth.subarray(Math.max(0, x0 - 14), Math.max(0, x1 + 14));
      if (depth < -14 || !sub.some((v) => v > Math.max(0.5, depth - 12))) return;
      for (let col = 0; col < this.width; col++) {
        const outer = Math.max(x0 - 10 - col, col - x1 - 10, 0);
        const level = Math.max(0, depth - 26) + 1.5 * (Math.hypot(outer, 9) - 9);
        if (level < this.depth[col]) this.cutTo[col] = Math.min(this.cutTo[col], level);
      }
    }

    spare(x, radius, floorZ) {
      for (let col = 0; col < this.width; col++) {
        const outer = Math.max(0, Math.abs(col - x) - radius);
        this.cutTo[col] = Math.max(this.cutTo[col], floorZ - 0.9 * outer);
      }
    }

    caveIn(dt, emit) {
      const { depth, cutTo, fallSpeed } = this;
      const start = cutTo.findIndex(Number.isFinite);
      if (start < 0) return;
      let last = -1;
      for (let i = cutTo.length - 1; i >= 0; i--) {
        if (Number.isFinite(cutTo[i])) {
          last = i;
          break;
        }
      }
      for (let col = start; col <= last; col++) {
        const c = depth[col] - cutTo[col];
        fallSpeed[col] += 4200 * dt;
        const l = Math.min(c, (170 + fallSpeed[col]) * dt);
        if (l > 0) {
          emit(col, l, depth[col], c * 0.7);
          depth[col] -= l;
        }
        if (l >= c) {
          cutTo[col] = Infinity;
          fallSpeed[col] = 0;
        }
      }
      const end = Math.min(this.width - 1, last + 50);
      for (let k = 0; k < 144; k++) {
        for (let col = Math.max(1, start - 50); col < end; col++) {
          depth[col] = Math.min(depth[col], (depth[col - 1] + depth[col + 1]) / 2 + 0.012);
        }
      }
      for (let col = 0; col < this.width; col++) this.lower(col, depth[col]);
    }

    take(col, amount) {
      const removed = Math.min(amount, this.depth[col]);
      if (removed <= 0) return 0;
      this.lower(col, this.depth[col] - removed);
      return removed;
    }

    add(col, amount) {
      const room = this.fullDepth[col] * this.scale[col] - this.depth[col];
      this.stage[col] = 32;
      this.lower(col, this.depth[col] + Math.min(room, amount * Math.min(1, room / 20)));
    }

    roundDugSnow() {
      roundEnvelope(this.stage, this.fullDepth.map((v, i) => 32 / (v * this.scale[i] * 24)));
    }

    lower(col, amount) {
      const list = this.depthByStage[col];
      const r = amount / this.scale[col];
      let i = Math.min(31, Math.floor(this.stage[col]));
      while (i > 0 && list[i] > r) i--;
      this.stage[col] = i + Math.max(0, r - list[i]) / (list[i + 1] - list[i]);
      this.depth[col] = amount;
    }
  }

  /* =====================================================================
     Env (d198 O): onBox pile, optional ground pile, dig hand, grains
     ===================================================================== */

  class SnowEnv {
    constructor() {
      this.onBox = new Pile(0, () => 0);
      this.ground = new Pile(0, () => 0);
      this.grains = [];
      this.groundDepth = 0;
      this.hand = { x: 0, y: 0, vx: 0, vy: 0, at: 0 };
      this.unthrownArea = 0;
    }

    fitBox(width) {
      this.onBox = new Pile(width, (x, f) => boxProfile(x, width, f), this.onBox);
    }

    fitGround(width, minDim) {
      const depth = Math.round(minDim * 0.23);
      if (width !== this.ground.width || depth !== this.groundDepth) {
        this.groundDepth = depth;
        const shapes = Array.from({ length: width }, (_, i) => groundProfile(i, width));
        this.ground = new Pile(width, (x, f) => depth * shapes[x] * f, this.ground);
      }
    }

    keepWithin({ aboveBox, belowContent, recents }, dt, instant) {
      const { onBox, ground } = this;
      const target = (aboveBox - 20) / onBox.peak();
      onBox.scaleToward(() => target, dt, 10);
      const u = belowContent < 24 ? 0 : Math.min(1, (belowContent - 12) / ground.peak());
      const left = (recents?.left ?? 0) * ground.width;
      const right = (recents?.right ?? 0) * ground.width;
      const below = recents?.below ?? Infinity;
      const p = clamp((below - 12) / ground.peak(left, right), 0, u);
      ground.scaleToward((x) => p + (u - p) * smoothstep(0, 220, Math.max(left - x, x - right)), dt, instant ? Infinity : 20);
    }

    grow(dt, elapsed) {
      const g = clamp(elapsed - 600, 0, dt);
      this.onBox.grow(1 - Math.exp(-dt / 360));
      this.ground.grow(1 - Math.exp(-g / 1080));
    }

    dig(x0, point, timestamp, origin, viewportHeight, pushedX) {
      const hand = this.hand;
      const c = Math.max(4, timestamp - hand.at);
      const smooth = (v, delta) => (c > 200 ? 0 : v + (clamp((delta / c) * 1000, -1500, 1500) - v) * (1 - Math.exp(-c / 30)));
      this.hand = {
        ...point,
        at: timestamp,
        vx: smooth(hand.vx, point.x - hand.x),
        vy: smooth(hand.vy, point.y - hand.y),
      };
      const xa = Math.min(x0, point.x);
      const xb = Math.max(x0, point.x);
      this.onBox.dig(
        Math.min(xa - origin.x, pushedX ?? Infinity),
        Math.max(xb - origin.x, pushedX ?? -Infinity),
        origin.y - point.y + (pushedX === undefined ? 0 : 14)
      );
      this.ground.dig(xa, xb, viewportHeight - point.y);
    }

    step(dt, time, origin, viewportHeight, isBlocked) {
      const a = Math.min(dt, 1 / 30);
      this.onBox.caveIn(a, (col, amount, depth, spread) => {
        this.throw(amount, { x: origin.x + col, y: origin.y - 7 - depth }, spread);
      });
      this.ground.caveIn(a, (col, amount, depth, spread) => {
        this.throw(amount, { x: col, y: viewportHeight - depth }, spread);
      });
      this.grains = this.grains.filter((g) => {
        g.vx += (34 * Math.sin(g.y / 37 + time * 1.7) - g.vx) * g.drag * a;
        g.vy += ((26 * Math.sin(g.x / 43 - time) - g.vy) * g.drag + 430) * a;
        g.x += g.vx * a;
        g.y += g.vy * a;
        g.secondsLeft -= a;
        return g.secondsLeft > 0 && !isBlocked(g.x, g.y);
      });
    }

    throw(amount, at, spread) {
      const { hand, grains } = this;
      const speed = Math.hypot(hand.vx, hand.vy);
      this.unthrownArea += amount * 0.14;
      while (this.unthrownArea > 0 && grains.length < 7000) {
        const area = Math.floor(1 + Math.random() ** 3 * 12);
        const s = 0.2 + Math.random() * 0.6;
        const y = at.y + Math.random() * spread;
        const vx = hand.vx * s + (at.x - hand.x) * 1.1 + (Math.random() - 0.5) * 70;
        const vy = Math.min(0, hand.vy) * s - (50 + speed * 0.36) * (0.25 + Math.random() * 0.75);
        const cluster = makeCluster(area);
        if (cluster) {
          grains.push({
            ...cluster,
            x: at.x,
            y,
            vx: vx * 0.32,
            vy: vy * 0.32,
            drag: area < 3 ? 4 + Math.random() * 4 : 2.2 + Math.random() * 0.5,
            secondsLeft: 0.32 + Math.random() * 0.4 + Math.random() * 0.11,
          });
        }
        this.unthrownArea -= area * 5;
      }
      this.unthrownArea = Math.min(this.unthrownArea, 0);
    }
  }

  /* =====================================================================
     Tug (fc2e H) and Plop (fc2e B)
     ===================================================================== */

  class Tug {
    constructor(stack, ball) {
      this.seconds = 0;
      this.lean = 0;
      this.atEnd = false;
      this.stack = stack;
      this.from = { x: ball.x, z: ball.z };
      this.giveX = Math.min(TUG_A * 0.75, snowRadius(ball) / 2);
    }

    isOver() {
      return this.atEnd || this.seconds > 0.06;
    }

    step(dt, pointer, driftWidth) {
      const from = this.from;
      this.pointerFrom ??= pointer;
      const dx = pointer.x - this.pointerFrom.x;
      const dz = pointer.z - this.pointerFrom.z;
      if (this.seconds || Math.abs(dx) > TUG_A || Math.abs(dz) > TUG_B) this.seconds += dt;
      const lean = Math.tanh(dx / TUG_A);
      const x = from.x + lean * this.giveX;
      this.lean = -lean * 0.26;
      this.atEnd = this.seconds > 0 && Math.min(x, driftWidth - x) < 70;
      return { x, z: from.z + clamp(dz, -TUG_B, TUG_B) };
    }
  }

  class Plop {
    constructor(ballsList, drift, pile) {
      this.slumped = 0;
      this.secondsLanded = 0;
      this.fallSpeed = 0;
      const spread = ballsList[ballsList.length - 1].x - ballsList[0].x;
      const shift = clamp(ballsList[0].vx, -300, 300) / 9;
      this.balls = ballsList.map((b) => ({ ...b }));
      this.middle = clamp(ballsList[0].x + spread + shift, 44, drift.width - 44);
      this.radius = Math.max(...ballsList.map(snowRadius));
      this.reach = this.radius * 3.2;
      this.drift = drift;
      this.pile = pile;
      this.ground = this.topAt(this.middle);
    }

    topAt(x) {
      const pileDepth = this.pile.depth[Math.round(x)] || 0;
      return pileDepth + lerp(this.drift.depthAt(x), 7, Math.min(1, pileDepth / 30));
    }

    step(dt) {
      const balls = this.balls;
      if (!this.secondsLanded) {
        if (balls[0].z - snowRadius(balls[0]) > this.topAt(balls[0].x) + 2) {
          this.fallSpeed += 1100 * dt;
          for (const b of balls) b.z -= this.fallSpeed * dt;
          return true;
        }
        this.splash();
      }
      this.secondsLanded += dt;
      const t = this.secondsLanded;
      const progress = 1 - (1 + 7.8 * t) * Math.exp(-9 * t);
      const amount = balls.reduce((acc, b, i) => acc + snowRadius(b) * 0.85 ** i, 0);
      this.heap(amount * (progress - this.slumped));
      this.slumped = progress;
      return t < 1;
    }

    splash() {
      const { middle, radius } = this;
      for (const side of [-1, 1]) {
        this.drift.spray(
          radius * 26,
          {
            x: middle + side * radius * 1.3,
            z: this.topAt(middle) + radius * 0.8,
            vx: side * 520,
            vz: 560,
          },
          8,
          170
        );
      }
    }

    heap(amount) {
      const { drift, pile, middle, reach } = this;
      drift.around(middle, reach, (col) => {
        const s = amount * (1 - ((col - middle) / reach) ** 2) ** 2 * taper(Math.min(col, drift.width - 1 - col), 40);
        const intoPile = s * smoothstep(8, 22, pile.depth[col]);
        const intoDrift = 1 - smoothstep(38, 60, drift.depth[col]);
        pile.add(col, intoPile);
        drift.add(col, (s - intoPile) * intoDrift, 0.6);
      });
    }
  }

  /* =====================================================================
     Ball manager (fc2e le)
     ===================================================================== */

  class BallManager {
    constructor(drift, pile) {
      this.all = [];
      this.plops = [];
      this.ploppedInHand = false;
      this.pushWay = 1;
      this.pushed = undefined;
      this.held = undefined;
      this.tug = undefined;
      this.drift = drift;
      this.pile = pile;
      this.view = { barLeft: 0, anchorTop: 0, vw: 0, vh: 0 };
      this.barRect = { width: 0, height: 0 };
    }

    takeFrom(other) {
      this.all = other.all;
      const shift = this.drift.width - other.drift.width;
      const span = Math.max(1, other.drift.width - 80);
      for (const ball of this.all) ball.x += shift * clamp((ball.x - 40) / span, 0, 1);
    }

    make(pos, mass, flatness) {
      const ball = {
        ...pos,
        mass,
        angle: Math.random() * 6,
        flatness,
        secondsAsHead: 0,
        gaze: { x: 0, z: 0 },
      };
      // Claude bursts all[0] past 12 balls; intentionally removed (infinite snowman height).
      this.all.push(ball);
      return ball;
    }

    near(point, extra) {
      const { x, z } = point;
      for (let i = this.all.length - 1; i >= 0; i--) {
        const b = this.all[i];
        if (Math.hypot(b.x - x, b.z - z) < snowRadius(b) + extra) return b;
      }
      return undefined;
    }

    isSlumpingAt(x) {
      return this.plops.some((p) => Math.abs(p.middle - x) < p.radius * 4);
    }

    push(ball, way) {
      this.pushed = ball;
      this.pushWay = way;
    }

    hold(ball) {
      this.tug = this.tugOn(ball);
      this.held = ball;
      propagateCarrying(0, this.all, ball);
    }

    isPlanted(ball) {
      return ball !== this.held && this.carries(ball);
    }

    drop() {
      this.ploppedInHand = false;
      if (this.held && this.held.mass < 20) this.burst(this.held, 0);
      this.held = undefined;
    }

    sinkWithPile(pileBefore) {
      const drops = this.all.map((ball) => {
        const base = chainOf(ball)[0];
        const col = Math.round(base.x);
        if (!base.grounded || !this.drift.has(col)) return 0;
        const bottom = Math.min(base.z - snowRadius(base), pileBefore[col]);
        return Math.max(0, bottom - this.pile.depth[col]);
      });
      for (let i = 0; i < this.all.length; i++) this.all[i].z -= drops[i];
    }

    wobbleHeads(dir) {
      for (const ball of this.all) {
        if (ball.secondsAsHead && !ball.carried && !ball.riding) {
          ball.riding = { lean: dir * 0.1, seconds: -0.36 };
        }
      }
    }

    followHand(pointer, hand, delta) {
      const pushed = this.pushed;
      if (pushed) {
        const r = snowRadius(pushed);
        const inZ = pointer.z > -20 && pointer.z < pushed.z + r + 40;
        const inX = Math.abs((pushed.x - pointer.x) * this.pushWay + 10) < r + 32;
        if (!this.held && pushed.mass && pushed.z > -6 && inZ && inX) return;
        this.pushed = undefined;
      }
      if (this.held || Math.abs(delta.x) <= Math.abs(delta.z) || pointer.z < -9) return;
      const way = Math.sign(delta.x);
      const target = this.all.find((b) => {
        const r = snowRadius(b);
        const ahead = (b.x - hand.x) * way;
        return (
          !b.on &&
          !this.carries(b) &&
          b.grounded &&
          pointer.z > b.z - r - 20 &&
          pointer.z < b.z + r &&
          ahead > 0 &&
          ahead < r + 3 + Math.abs(delta.x)
        );
      });
      this.push(target, way);
    }

    burst(ball, heapFactor) {
      const r = snowRadius(ball);
      if (heapFactor) this.drift.heap(ball.mass * heapFactor, ball.x, r * 2.1, 1.2);
      this.drift.spray(ball.mass * (1 - heapFactor), { x: ball.x, z: ball.z + 2, vx: ball.vx / 2, vz: 110 }, r, 170);
      ball.mass = 0;
    }

    shove(ball, other, penetration) {
      const vertical = ball.z - snowRadius(ball) - (other.z - snowRadius(other));
      if (Math.abs(vertical) >= Math.min(snowRadius(ball), snowRadius(other)) * 0.9) return false;
      if (!ball.grounded && !other.grounded) return false;
      const dir = ball.x < other.x ? -1 : 1;
      const heavier = ball.mass > other.mass * 3;
      const active = ball === this.held || ball === this.pushed;
      const planted = this.isPlanted(other);
      if (planted && ball === this.pushed) this.pushed = undefined;
      if (heavier && !ball.carrying && !planted && other !== this.held && ball.vx * dir < (active ? -20 : -90)) {
        other.mergingInto = ball;
        other.on = undefined;
        this.drift.spray(14, { x: other.x, z: other.z + 4, vx: ball.vx * 0.6, vz: 80 }, 4, 45);
        return true;
      }
      const share = other.mass > ball.mass * 3 ? 1 : other.mass / (ball.mass + other.mass);
      const move = heavier ? 0 : share;
      const massShare = planted === this.isPlanted(ball) ? move : Number(planted);
      const rel = Math.min(0, (ball.vx - other.vx) * dir);
      ball.x += dir * penetration * massShare;
      other.x -= dir * penetration * (1 - massShare);
      ball.vx -= dir * rel * massShare;
      other.vx += dir * rel * (1 - massShare);
      return true;
    }

    // Search input as a solid, immovable obstacle (world coords: x [-3, barW - 3], z [-barH, 0]).
    resolveBar(ball) {
      const r = snowRadius(ball);
      const left = -3;
      const right = this.barRect.width - 3;
      const bottom = -this.barRect.height;
      const top = 0;
      if (right <= left || top <= bottom) return;
      const cx = clamp(ball.x, left, right);
      const cz = clamp(ball.z, bottom, top);
      const dx = ball.x - cx;
      const dz = ball.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return;
      if (d2 > 1e-9) {
        const dist = Math.sqrt(d2);
        const nx = dx / dist;
        const nz = dz / dist;
        const push = r - dist;
        ball.x += nx * push;
        ball.z += nz * push;
        const vn = ball.vx * nx + ball.vz * nz;
        if (vn < 0) {
          ball.vx -= vn * nx;
          ball.vz -= vn * nz;
        }
        return;
      }
      // Center is inside the rectangle: push out through the nearest face.
      const dl = ball.x - left;
      const dr = right - ball.x;
      const dt = top - ball.z;
      const db = ball.z - bottom;
      const m = Math.min(dl, dr, dt, db);
      if (m === dt) {
        ball.z = top + r;
        if (ball.vz < 0) ball.vz = 0;
      } else if (m === db) {
        ball.z = bottom - r;
        if (ball.vz > 0) ball.vz = 0;
      } else if (m === dl) {
        ball.x = left - r;
        if (ball.vx > 0) ball.vx = 0;
      } else {
        ball.x = right + r;
        if (ball.vx < 0) ball.vx = 0;
      }
    }

    meetDrift(ball, col, dt, old) {
      const drift = this.drift;
      const r = snowRadius(ball);
      const notHeld = ball !== this.held;
      const movedX = Math.abs(ball.x - old.x);
      const surface = drift.floor[col] + drift.packedDepth(col) + r - 1;
      const pileSupport = Math.min(this.pile.depth[col], Math.max(0, old.z - surface) + movedX * 1.2);
      const restAt = surface + (ball.on ? 0 : pileSupport);
      if (ball === this.pushed) {
        const packed = Math.min(1, drift.depthAt(ball.x + this.pushWay * (r + 2)) / 7);
        ball.mass += movedX * (3 - 2.2 * packed) * Math.max(0, 1 - ball.mass / 2500);
      }
      if (ball.z < restAt) {
        ball.z = restAt;
        ball.grounded = true;
        if (notHeld && !ball.carrying && ball.vz < -470) {
          this.burst(ball, 0.45);
          return;
        }
        ball.vz = 0;
        if (notHeld) {
          const slope = drift.floor[Math.min(drift.width - 1, col + 1)] - drift.floor[Math.max(0, col - 1)];
          ball.vx -= clamp(ball.vx, -90 * dt, 90 * dt) + slope * 400 * dt;
        }
      }
      const rolling = !ball.carrying && Math.abs(ball.vx) > 25;
      let gained = 0;
      drift.around(ball.x, r, (i) => {
        const under = ball.z - Math.sqrt(Math.max(0, r * r - (i - ball.x) ** 2)) - drift.floor[i];
        if (rolling) gained += drift.cut(i, Math.max(0.25, under - 1), 0.5);
        else drift.pack(i, under + 1.5);
      });
      ball.vx *= ball.mass / (ball.mass + gained);
      ball.mass += gained;
    }

    meetOthers(ball, oldX, dt) {
      const free = ball !== this.held;
      const skip = ball.on && ball.on !== this.held ? this.held : undefined;
      ball.on = undefined;
      let wedged = false;
      for (const other of this.all) {
        const dx = ball.x - other.x;
        const dz = ball.z - other.z;
        const dist = Math.hypot(dx, dz);
        const contact = contactDist(ball, other);
        if (
          other === ball ||
          other === skip ||
          !ball.mass ||
          !other.mass ||
          other.carried ||
          other.carrying?.held ||
          other.mergingInto ||
          dist >= contact ||
          dz < -dist / 2
        ) {
          continue;
        }
        if (
          free &&
          other !== this.held &&
          !ball.carrying &&
          !other.carrying &&
          Math.hypot(ball.vx - other.vx, ball.vz - other.vz) > 470
        ) {
          this.burst(other, 0);
          this.burst(ball, 0);
          return;
        }
        if (this.shove(ball, other, contact - dist)) continue;
        separateBall(ball, other, contact);
        wedged ||= free && dz > 0;
        if (free && dz > 0.6 * dist && !this.carries(other) && !other.wedged) {
          ball.x = oldX - dx * 6 * dt;
          ball.vx = 0;
          ball.vz = 0;
          ball.on = other;
        }
      }
      ball.wedged = wedged && !ball.on && !ball.grounded;
    }

    move(ball, dt, hand) {
      const drift = this.drift;
      const old = { x: ball.x, z: ball.z };
      const r = snowRadius(ball);
      const held = ball === this.held;
      ball.grounded = false;
      if (held) {
        const k = 1700 / (1 + ball.mass / 600);
        const damp = 1.7 * Math.sqrt(k);
        ball.vx += ((hand.x - ball.x) * k - ball.vx * damp) * dt;
        ball.vz += ((hand.z - ball.z) * k - ball.vz * damp) * dt;
      } else if (ball === this.pushed) {
        const k = 1500 / (1 + ball.mass / 1500);
        const reach = Math.max(0, (hand.x - ball.x) * this.pushWay + r + 3);
        ball.vx += (this.pushWay * reach * k - ball.vx * 1.8 * Math.sqrt(k)) * dt;
      } else {
        ball.vx -= ball.vx * 0.5 * dt;
      }
      ball.vz -= 1500 * dt;
      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;
      ball.flatness *= 1 - 7 * dt;
      if (held && ball.mass < 230 && Math.abs(ball.z) < 26) {
        drift.around(ball.x, 22, (col) => {
          ball.mass += drift.cut(col, drift.depth[col] - 60 * dt * (1 - ((col - ball.x) / 22) ** 2), 0.4);
        });
      }
      const col = Math.round(ball.x);
      if (drift.has(col) && old.z > drift.floor[col] - 3) {
        this.meetDrift(ball, col, dt, old);
      }
      // Claude clamps to invisible walls here; replaced by the solid search-input obstacle.
      this.resolveBar(ball);
      this.meetOthers(ball, old.x, dt);
      if (!ball.carrying) {
        ball.angle += ((ball.x - old.x) / Math.max(r, 6)) * (ball.grounded ? 1 : 0.15);
      }
    }

    isOnScreen(ball) {
      const view = this.view;
      const sx = view.barLeft + 3 + ball.x;
      const sy = view.anchorTop - ball.z;
      const margin = 200;
      return sx > -margin && sx < view.vw + margin && sy < view.vh + margin && sy > -4000;
    }

    step(dt, pointer) {
      const old = this.all.map(({ x, z }) => ({ x, z }));
      if (!this.held && !this.tug?.seconds) this.tug = undefined;
      this.tug ??= this.held && this.tugOn(this.held);
      const hand = this.tug ? this.tug.step(dt, pointer, this.drift.width) : pointer;
      const steps = Math.ceil(dt * 240);
      for (let s = 0; s < steps; s++) {
        for (const ball of this.all) {
          if (ball.mergingInto?.mass) {
            mergeBall(ball, ball.mergingInto, dt / steps);
          } else if (ball.mass && (ball === this.held || !(ball.carried ?? ball.riding))) {
            ball.mergingInto = undefined;
            this.move(ball, dt / steps, hand);
          }
        }
      }
      this.stepPlops(dt);
      let changed = this.all.some(
        (ball, i) =>
          ball.flatness > 0.01 ||
          !!(ball.mergingInto ?? ball.carrying ?? ball.riding) ||
          Math.hypot(ball.x - old[i].x, ball.z - old[i].z) > dt
      );
      this.all = this.all.filter((ball) => ball.mass && (this.isOnScreen(ball) || chainOf(ball)[0] === this.held));
      settle(dt, this.all);
      ridingUpdate(dt, this.all, this.held);
      propagateCarrying(dt, this.all, this.held, this.tug?.lean);
      for (const ball of this.all) {
        if (ball.grounded && this.isPlanted(ball)) this.pile.spare(ball.x, snowRadius(ball) + 8, ball.z - snowRadius(ball) - 1);
      }
      for (const ball of this.all) {
        const top = ball.on && !this.carries(ball);
        const age = top && (ball.secondsAsHead > 0 || snowRadius(chainOf(ball)[0]) >= 10.5)
          ? Math.min(2.2, ball.secondsAsHead + dt)
          : 0;
        changed ||= age !== ball.secondsAsHead;
        ball.secondsAsHead = age;
        ball.secondsFaceless = (ball.wedged && Math.hypot(ball.vx, ball.vz) < 25) || (top && !age)
          ? (ball.secondsFaceless ?? 0) + dt
          : 0;
        if (age && ball.on) {
          ball.mass += Math.max(0, ball.on.mass * 0.45 - ball.mass) * 7 * dt;
          const eyeZ = ball.z + snowRadius(ball) / 4;
          const gx = clamp((pointer.x - ball.x) / 60, -1, 1) - ball.gaze.x;
          const gz = clamp((pointer.z - eyeZ) / 70, -1, 1) - ball.gaze.z;
          changed ||= Math.hypot(gx, gz) > 0.02;
          ball.gaze.x += gx * 9 * dt;
          ball.gaze.z += gz * 9 * dt;
        }
      }
      return changed || this.plops.length > 0;
    }

    countNewSnowman() {
      const chain = this.all
        .filter((b) => b.secondsAsHead > 0.5)
        .map(chainOf)
        .find((c) => !c.some((b) => b.counted));
      if (!chain) return false;
      for (const b of chain) b.counted = true;
      return true;
    }

    snowmen() {
      return this.all.filter((b) => b.on && b.secondsAsHead).map(chainOf);
    }

    tugOn(ball) {
      const stack = this.snowmen().find((s) => s.slice(0, -1).includes(ball));
      return stack && new Tug(stack, ball);
    }

    stepPlops(dt) {
      if (this.tug?.isOver()) {
        this.plop(this.tug.stack);
        this.tug = undefined;
      }
      for (const ball of this.all.filter((b) => !this.carries(b))) {
        const stack = chainOf(ball);
        const bigger = ball.on && ball.on !== this.held && snowRadius(ball) > snowRadius(ball.on) * 1.2 && ball.on.mass > 0;
        const faceless = (ball.secondsFaceless ?? 0) > 0.1;
        // Claude also plops stacks longer than 3 balls; intentionally removed (infinite snowman height).
        if (bigger || faceless) this.plop(stack);
      }
      for (const stack of this.snowmen()) {
        if (!this.drift.has(Math.round(stack[0].x))) this.plop(stack);
      }
      for (const ball of this.all.filter((b) => b.mass >= MAX_BALL_MASS)) {
        ball.mass = MAX_BALL_MASS;
        if (ball.grounded && !this.carries(ball)) this.plop([ball]);
      }
      this.plops = this.plops.filter((p) => p.step(dt));
    }

    plop(stack) {
      const live = stack.filter((b) => b.mass);
      if (!live.length) return;
      this.plops.push(new Plop(live, this.drift, this.pile));
      for (const b of live) {
        b.mass = 0;
        if (b === this.held) {
          this.held = undefined;
          this.ploppedInHand = true;
        }
      }
    }

    carries(ball) {
      return this.all.some((b) => b.on === ball);
    }

    reachAbove(ball) {
      const above = this.all.find((b) => b.carried && b.on === ball);
      return above ? contactDist(ball, above) + this.reachAbove(above) : snowRadius(ball);
    }
  }

  /* =====================================================================
     SnowBank (fc2e ie)
     ===================================================================== */

  class SnowBank {
    constructor(drift) {
      this.mass = 0;
      this.way = 1;
      this.back = 0;
      this.halfWidth = 0;
      this.height = 0;
      this.depthAhead = 0;
      this.lumpShift = 0;
      this.strain = 0;
      this.jolt = 0;
      this.squash = 0;
      this.drift = drift;
      this.depth = new Float64Array(drift.width);
    }

    clear() {
      this.depth.fill(0);
      this.mass = 0;
      this.height = 0;
      this.halfWidth = 0;
    }

    letGo() {
      if (!this.mass) return;
      for (let i = 0; i < this.depth.length; i++) {
        if (this.drift.has(i)) this.drift.add(i, Math.max(0, this.depth[i] - this.drift.depth[i]), 1.2);
      }
      this.clear();
    }

    touch(point, step, speed) {
      const heavy = this.mass > 40;
      if (point.z < (heavy ? -20 : -9) || point.z > 38) {
        this.letGo();
        return;
      }
      if (!heavy && -step.z > Math.abs(step.x) * 1.5) {
        this.dent(point);
        return;
      }
      if ((point.x - this.back) * this.way < -5) this.letGo();
      if (!this.mass) {
        this.way = step.x < 0 ? -1 : 1;
        this.back = point.x - step.x;
        this.depthAhead = Math.min(8, this.drift.depthAt(point.x + this.way * 8));
      }
      const along = (point.x - this.back) * this.way;
      if (along > 0) this.plow(point, along, Math.min(1100, speed));
    }

    dent({ x, z }) {
      const drift = this.drift;
      drift.around(x, 11, (col) => {
        this.strain += 2.5 * drift.pack(col, z + ((col - x) / 5.6) ** 4 - drift.floor[col]);
      });
      if (this.strain > 80) {
        this.strain = 0;
        drift.spray(7, { x, z: z + 7, vx: 0, vz: 70 }, 6, 40);
      }
    }

    plow({ x, z }, along, speed) {
      const drift = this.drift;
      const way = this.way;
      const leave = Math.max(0, Math.min(z - 7, 30 - this.mass * 0.4));
      let taken = 0;
      drift.around(x, 12, (col) => {
        taken += drift.cut(col, Math.max(0.9, leave - drift.floor[col]) + (col - x) ** 2 * 0.22);
      });
      this.back = x;
      this.lumpShift += along * 0.16;
      this.mass += taken * Math.max(0, 1 - this.mass / 1100);
      if (!this.mass) return;
      let edgeX = x + way * this.halfWidth * 1.8;
      this.depthAhead += (Math.min(8, drift.depthAt(edgeX + way * 4)) - this.depthAhead) * along * 0.03;
      let lost = this.mass * along * 0.035 * clamp((speed - 450) / 650, 0, 1) ** 2;
      this.mass -= lost;
      drift.spray(lost, { x: x + way * this.halfWidth, z: this.height, vx: way * speed * 0.6, vz: 70 + speed * 0.2 }, 4, 40);
      if ((way > 0 && edgeX > drift.width) || (way < 0 && edgeX < 0)) {
        edgeX = way > 0 ? drift.width : 0;
        lost = Math.min(this.mass, along * (3 + this.mass / Math.max(8, (edgeX - x) * way)));
        this.mass -= lost;
        drift.spray(lost, { x: edgeX + way * 10, z: this.height * 0.35, vx: way * Math.min(150, 30 + speed / 2), vz: 0 }, 6, 14);
      }
      this.strain += taken + (along * this.mass) / 250;
      if (this.strain > 80) {
        const strength = 0.3 + Math.min(0.7, this.mass / 900);
        this.strain = Math.random() * 45;
        this.jolt = 1;
        drift.spray(5 + strength * 12, { x: x + way * this.halfWidth * 1.4, z: this.height * 0.9 + 1, vx: way * (speed * 1.15 + 30), vz: 75 }, 3, 25);
      }
      if (this.mass < 0.01) this.clear();
    }

    shape(dt) {
      this.jolt *= Math.exp(-14 * dt);
      this.squash += (this.jolt - this.squash) * (1 - Math.exp(-30 * dt));
      if (!this.mass) return false;
      const drift = this.drift;
      const fullness = Math.min(1, this.mass / 30);
      const areaRad = Math.sqrt(this.mass * 0.2);
      this.height = (this.depthAhead * 0.75 * fullness + areaRad) * (1 - 0.1 * this.squash);
      this.halfWidth = (4 * fullness + areaRad * 1.25) * (1 + 0.08 * this.squash);
      const center = this.back + this.way * (2 + this.halfWidth);
      this.depth.fill(0);
      drift.around(center, this.halfWidth, (col) => {
        const a = Math.max(0, 1 - Math.abs((col - center) / this.halfWidth) ** 2.3) ** 0.6;
        const shifted = (col - center) * this.way - this.lumpShift;
        const lump = Math.abs(Math.sin(shifted / 3.7 + Math.sin(shifted / 7.3)));
        const ripple = Math.abs(Math.sin(shifted / 1.45 + 1.7 * Math.sin(shifted / 4.1)));
        const bump = (1.9 * lump + 0.8 * ripple - 1.5) * Math.min(1, areaRad / 7);
        this.depth[col] = (this.height * a + bump * Math.sqrt(a)) * taper(Math.min(col, drift.width - 1 - col), 12);
      });
      return this.squash > 0.01;
    }
  }

  /* =====================================================================
     Hand controller (fc2e ue)
     ===================================================================== */

  class SnowHand {
    constructor(drift, pile) {
      this.pointer = { x: 0, z: 1e3 };
      this.lastPointer = this.pointer;
      this.hand = this.pointer;
      this.speed = 0;
      this.gathered = 0;
      this.drift = drift;
      this.pile = pile;
      this.bank = new SnowBank(drift);
      this.balls = new BallManager(drift, pile);
    }

    point(pointer, reset) {
      this.pointer = pointer;
      if (reset) {
        this.bank.letGo();
        this.balls.pushed = undefined;
        this.hand = pointer;
        this.lastPointer = pointer;
      }
    }

    isOverBall() {
      return !!this.balls.near(this.pointer, 0);
    }

    ballUnderFinger() {
      const { x, z } = this.pointer;
      const gap = (b) => Math.max(0, Math.hypot(b.x - x, b.z - z) - snowRadius(b));
      const sorted = this.balls.all.slice().sort((a, b) => gap(a) - gap(b) || b.z - a.z);
      return sorted.find((b) => gap(b) < 14);
    }

    canGrab() {
      const { pointer, balls, drift } = this;
      const nearSnow = [-20, 0, 20].some((off) => drift.depthAt(pointer.x + off) > Math.max(1.5, pointer.z - 12));
      return !!(balls.near(pointer, 5) ?? balls.pushed) || (pointer.z > -4 && nearSnow);
    }

    grab() {
      const { pointer, balls } = this;
      this.bank.letGo();
      const under = balls.near(pointer, 5) && this.ballUnderFinger();
      balls.hold(under ?? balls.pushed ?? balls.make({ ...pointer, vx: 0, vz: 0 }, 0.01, 0));
    }

    step(dtIn) {
      const { pointer, hand, drift, bank, balls } = this;
      const dt = clamp(dtIn, 0.002, 1 / 30);
      const dxRaw = pointer.x - hand.x;
      const delta = {
        x: dxRaw * (bank.mass && dxRaw * bank.way > 0 ? 1 - Math.exp(-dt / (0.008 + bank.mass / 16000)) : 1),
        z: pointer.z - hand.z,
      };
      const rawSpeed = Math.hypot(pointer.x - this.lastPointer.x, pointer.z - this.lastPointer.z) / dt;
      this.speed += (Math.min(1500, rawSpeed) - this.speed) * 20 * dt;
      this.lastPointer = pointer;
      balls.followHand(pointer, hand, delta);
      if (balls.held ?? balls.pushed ?? (balls.ploppedInHand || balls.isSlumpingAt(pointer.x))) {
        bank.letGo();
      } else if (!balls.near(pointer, 8)) {
        const count = Math.ceil(Math.hypot(delta.x, delta.z) / 2);
        const stepX = delta.x / count;
        const stepZ = delta.z / count;
        for (let d = 1; d <= count; d++) {
          bank.touch(
            { x: hand.x + stepX * d, z: hand.z + stepZ * d },
            { x: stepX, z: stepZ },
            this.speed
          );
        }
      }
      this.gather(delta);
      this.hand = { x: hand.x + delta.x, z: pointer.z };
      if (bank.mass > 300 && this.speed < 600) this.curl();
      let changed = balls.step(dt, pointer);
      drift.stepCrumbs(dt, {
        ...this.hand,
        vx: clamp(delta.x / dt, -900, 900),
        vz: clamp(delta.z / dt, -900, 900),
      });
      changed = bank.shape(dt) || changed;
      changed = drift.round(dt) || changed;
      changed ||= bank.mass > 0 && Math.abs(dxRaw) > 0.05;
      changed ||= drift.crumbs.length > 0;
      return changed;
    }

    gather(delta) {
      if (Math.abs(delta.x) < 0.05) return;
      const { pointer, drift, bank, balls } = this;
      const way = Math.sign(delta.x);
      const depthAt = (off) => this.pile.depth[clamp(Math.round(pointer.x + way * off), 0, drift.width - 1)];
      const nearSnow = drift.has(pointer.x) && pointer.z > -10 && Math.max(depthAt(12), depthAt(40)) > pointer.z - 22;
      const blocker = balls.pushed ?? balls.held ?? balls.near(pointer, 30);
      const plantedAhead = balls.all.some((b) => {
        const ahead = (b.x - pointer.x) * way;
        return ahead > 0 && ahead < 110 && balls.isPlanted(b);
      });
      if (blocker || balls.ploppedInHand || balls.isSlumpingAt(pointer.x) || plantedAhead || !nearSnow || this.speed > 600 || this.gathered * way < 0) {
        this.gathered = 0;
        return;
      }
      if (Math.abs(delta.z) <= Math.abs(delta.x) * 1.5) this.gathered += delta.x;
      if (Math.abs(this.gathered) >= 44) {
        const mass = Math.max(bank.mass + 40, 90 + Math.min(110, depthAt(40) * 10));
        const pos = {
          x: pointer.x + way * 10,
          z: depthAt(10) + snowRadius({ mass }) + 1,
          vx: way * this.speed,
          vz: 0,
        };
        balls.push(balls.make(pos, mass, 1), way);
        bank.clear();
        this.gathered = 0;
      }
    }

    curl() {
      const { drift, bank, balls } = this;
      const radius = 2 + bank.halfWidth;
      const pos = {
        x: bank.back + bank.way * radius,
        z: 7.5,
        vx: bank.way * this.speed,
        vz: 0,
      };
      balls.push(balls.make(pos, bank.mass + 90, 1), bank.way);
      drift.around(bank.back + (bank.way * (radius - 6)) / 2, (radius + 6) / 2, (col) => drift.cut(col, 0.9));
      bank.clear();
    }
  }

  /* =====================================================================
     Crumb clumps shed on bounce (167c _e) & blowing wisps (fc2e he)
     ===================================================================== */

  const CLUMP_RADII = [1, 0.7, 0.5, 0.4];
  const CLUMP_DRAG = 2.4;

  class ShedClumps {
    constructor() {
      this.all = [];
    }

    shed(dir, depths) {
      const col = dir < 0 ? 14 : depths.length - 1 - 14;
      const depth = depths[col] ?? 0;
      if (depth < 0.5) return;
      for (let r = 0; r < CLUMP_RADII.length; r++) {
        this.all.push({
          x: col + dir * (8 - r * 5 - Math.random() * 2),
          z: -Infinity,
          vx: dir * (54 - r * 4 + Math.random() * 10),
          vz: 0,
          radius: CLUMP_RADII[r] * (1.8 + 1.4 * smoothstep(0, 10, depth)),
          angle: Math.random() * 6,
          secondsLeft: 1.2 + r * 0.1,
        });
      }
    }

    step(dt, floor, depths) {
      this.all = this.all.filter((p) => {
        const col = Math.round(p.x);
        p.vz -= (300 + p.vz * CLUMP_DRAG) * dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.angle += (p.vx * dt) / 6;
        if (col >= 0 && col < depths.length) {
          p.z = Math.max(p.z, floor[col] + depths[col] + p.radius / 2);
        } else {
          p.vx -= p.vx * CLUMP_DRAG * dt;
        }
        p.secondsLeft -= dt;
        return p.secondsLeft > 0;
      });
    }

    draw(ctx, look) {
      ctx.fillStyle = look.clump;
      ctx.strokeStyle = look.crumbStroke;
      ctx.lineWidth = 0.9;
      for (const p of this.all) {
        const r = p.radius * smoothstep(0, 0.5, p.secondsLeft);
        ctx.beginPath();
        for (let a = 0; a < 2 * Math.PI; a += 0.4) {
          const o = a + p.angle;
          const rr = r * (1 + 0.14 * Math.sin(2 * o) + 0.1 * Math.sin(3 * o + 1));
          ctx.lineTo(p.x + Math.cos(a) * rr, p.z + Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  class Wisps {
    constructor() {
      this.all = [];
    }

    step(depths, dtIn, time) {
      const dt = Math.min(dtIn, 0.05);
      const peak = maxArray(depths);
      const base = peak > 28 ? clamp(-0.3, 1, Math.sin(time * 0.9)) : 0;
      let n = dt * 18 * base;
      while (Math.random() < n) {
        const col = Math.max(0, Math.floor(depths.indexOf(peak) - Math.random() * 16));
        this.all.push({
          x: col,
          z: depths[col] + 1,
          vx: 22 + Math.random() * 36,
          vz: 2 + Math.random() * 12,
          secondsLeft: 0.6 + Math.random() * 1.7,
          seed: Math.random(),
        });
        n--;
      }
      this.all = this.all.filter((p) => {
        p.vz -= 13 * dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.secondsLeft -= dt;
        return p.secondsLeft > 0;
      });
    }

    draw(ctx, color, alpha) {
      ctx.fillStyle = color;
      for (const p of this.all) {
        ctx.globalAlpha = Math.min(0.9, p.secondsLeft) * alpha;
        drawGrainBlob(ctx, p.x, p.z, 0.54 * 2 ** (1.6 * p.seed), p.seed * 7, p.secondsLeft * (p.seed - 0.5) * 8.4, 1.3);
      }
      ctx.globalAlpha = 1;
    }
  }

  /* =====================================================================
     Layout bounce (167c be)
     ===================================================================== */

  class LayoutBounce {
    constructor() {
      this.height = 0;
      this.speed = 0;
      this.squashLeft = 0;
    }

    moveGround(delta) {
      this.height -= delta;
      this.speed = Math.min(this.speed, BOUNCE_V);
    }

    isMoving() {
      return this.height !== 0 || this.squashLeft > 0;
    }

    heightScale() {
      return 1 - 0.06 * Math.sin(this.squashLeft ** 2 * Math.PI);
    }

    step(dt) {
      this.squashLeft = Math.max(0, this.squashLeft - dt / 0.26);
      const steps = Math.ceil(dt * 240);
      const h = dt / steps;
      for (let n = 0; n < steps && this.height !== 0; n++) {
        this.speed = this.height < 0 ? BOUNCE_V - this.height / 0.04 : this.speed - 900 * h;
        this.height += this.speed * h;
        if (this.speed < 0 && this.height <= 0) {
          this.height = 0;
          this.speed = 0;
          this.squashLeft = 1;
          return true;
        }
      }
      return false;
    }
  }

  /* =====================================================================
     Rendering helpers (fc2e C / m / T / E / O / k / A / te / ne / M / N / j)
     ===================================================================== */

  function fillSmoothPoly(ctx, corners, rounding, mapPoint) {
    const pts = corners.map(([x, y]) => mapPoint(x, y));
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      const corner = (offset) => {
        const [nx, ny] = pts[(i + offset + pts.length) % pts.length];
        return [x + ((nx - x) * rounding) / 2, y + ((ny - y) * rounding) / 2];
      };
      ctx.lineTo(...corner(-1));
      ctx.quadraticCurveTo(x, y, ...corner(1));
    }
    ctx.fill();
  }

  function strokeOutline(ctx, look) {
    if (look.edge) {
      ctx.strokeStyle = look.edge;
      ctx.lineJoin = 'round';
      for (const width of [13, 7]) {
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    if (look.outline) {
      ctx.strokeStyle = look.outline;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  // fc2e T: contact angles for the flattened bottom of a ball resting on another
  function contactParams(base, support) {
    if (!base?.settled || !support) return { at: -2, a: 1 };
    const n = snowRadius(base);
    const r = (n + snowRadius(support)) * 0.87;
    const cos = (snowRadius(support) ** 2 - r ** 2 - n ** 2) / (2 * r * n);
    return { at: Math.min(-0.3, cos), a: 1 - 0.5 * base.settled };
  }

  // fc2e D(f)
  function ballLump(angle) {
    return 1 + 0.025 * Math.sin(3 * angle) + 0.018 * Math.sin(5 * angle + 1);
  }

  const ballTextureCache = new WeakMap();

  // fc2e E: cached stippled fill texture for one ball
  function getBallTexture(ball, above, compiled) {
    const { look, stipple } = compiled;
    const r = Math.max(1, Math.ceil(snowRadius(ball)));
    const o = above ? Math.round(snowRadius(above)) : 0;
    const s = above ? Math.round(contactDist(above, ball)) : 0;
    const t = contactParams(above, ball);
    const key = `${r} ${o} ${s} ${Math.round(t.a * 20)} ${look.body}`;
    const cached = ballTextureCache.get(ball);
    if (cached?.key === key) return cached.canvas;
    const size = r * 4 + 16;
    let data;
    if (typeof ImageData !== 'undefined') {
      data = new ImageData(size, size);
      const px = new Uint32Array(data.data.buffer);
      for (let p = 0; p < px.length; p++) {
        const m = ((p % size) - size / 2) / 2;
        const h = (Math.floor(p / size) - size / 2) / 2;
        let g = Math.hypot(m / r + 0.36, h / r - 0.27);
        g = 0.22 * smoothstep(0.92, 1.14, g) + 0.16 * smoothstep(1.05, 1.4, g);
        let shade = (h - s + 2.5 * (1 - t.a)) / o;
        shade = Math.min(shade, t.at + (shade - t.at) / t.a);
        shade = Math.hypot(m - o * 0.2, shade * o);
        shade = o ? 0.42 * (1 - smoothstep(1.12, 1.34, shade / o)) : 0;
        px[p] = stipple(m * 2, h * 2, 0.012 + Math.max(g, shade));
      }
    }
    const canvas = makeCanvas(size, size);
    const c2d = canvasContext(canvas);
    if (c2d && data) c2d.putImageData(data, 0, 0);
    ballTextureCache.set(ball, { key, canvas });
    return canvas;
  }

  // fc2e O
  function drawBall(ctx, compiled, ball, above, below = ball.on) {
    const radius = snowRadius(ball);
    const contact = contactParams(ball, below);
    const outline = [];
    ctx.beginPath();
    for (let f = 0; f < 2 * Math.PI; f += 0.15) {
      const lumped = radius * ballLump(f + ball.angle);
      const sinF = Math.sin(f);
      const rise = contact.at * radius - sinF * lumped;
      const squash = Math.max(0, rise) * (1 - contact.a);
      const px = ball.x + Math.cos(f) * lumped * (1 + ball.flatness * 0.35 * (1 - sinF));
      const pz = ball.z + sinF * lumped + squash - ball.flatness * 2.4 * (1 + sinF);
      ctx.lineTo(px, pz);
      if (rise > -0.1 * radius) outline.push({ a: px, b: pz });
    }
    ctx.closePath();
    ctx.fillStyle = compiled.look.body;
    ctx.fill();
    const tex = getBallTexture(ball, above, compiled);
    const half = tex.width / 2;
    ctx.save();
    ctx.clip();
    strokeOutline(ctx, compiled.look);
    ctx.globalAlpha = 0.82;
    ctx.imageSmoothingEnabled = ctx.getTransform ? ctx.getTransform().a !== 2 : true;
    ctx.drawImage(tex, ball.x - half / 2, ball.z - half / 2, half, half);
    const { ink, inkAlpha } = compiled.look;
    ctx.beginPath();
    for (const pt of outline) ctx.lineTo(pt.a, pt.b);
    ctx.strokeStyle = `rgb(${ink.join(' ')} / ${(0.25 + inkAlpha) * (1 - contact.a)})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // fc2e k: plop-fall clip/transform applied around every face feature
  function applyPlopTransform(ctx, plop, point, dirSign) {
    const { middle, radius, ground, secondsLanded } = plop;
    const dir = Math.sign(dirSign);
    ctx.beginPath();
    ctx.rect(middle - 2000, ground + 2, 4000, 2000);
    ctx.clip();
    ctx.translate(
      point.a + (dir * 70 + dirSign * Math.min(radius, 22)) * secondsLanded,
      point.b - 210 * secondsLanded - 40 * secondsLanded ** 2
    );
    ctx.rotate(-dir * 8 * secondsLanded);
    ctx.translate(-point.a, -point.b);
  }

  // fc2e A — coal eyes, clay-orange carrot, twig arms. Scarf rendering intentionally removed.
  function drawSnowmanFace(ctx, head, below, plop) {
    ctx.save();
    const at = (x, z, dir) => {
      ctx.restore();
      ctx.save();
      if (plop) applyPlopTransform(ctx, plop, { a: x, b: z }, dir);
    };
    const age = head.secondsAsHead - HEAD_DELAY;
    const pop = 1 - Math.exp(-7 * age) * Math.cos(14 * age);
    const c = snowRadius(head);
    const look = { a: 0.6 + (head.gaze.x - 0.6) * 0.79, b: head.gaze.z * 0.79 };
    const u = head.x + look.a * c * 0.25;
    const eyeSize = Math.min(c, 6 + c * 0.45) * pop;
    const eyeRadius = eyeSize * 0.125 * (1 - smoothstep(0, 0.12, plop?.slumped ?? 0));
    const eyeZ = head.z + c * (0.34 + 0.11 * look.b);
    for (const side of [-1, 1]) {
      at(u + side * c * 0.32, eyeZ, side * SNOWMAN_TIMING.d);
      ctx.fillStyle = COAL;
      fillSmoothPoly(ctx, side < 0 ? EYE_A : EYE_B, 0.7, (ex, ez) => [u + side * c * 0.32 + ex * eyeRadius, eyeZ + ez * eyeRadius]);
    }
    const carrotLen = eyeSize * 0.03;
    const carrotZ = head.z + c * (0.12 * look.b + 0.02);
    const carrotDir = look.a < 0 ? -1 : 1;
    const carrotX = Math.max(0.14, Math.abs(look.a), plop?.slumped ?? 0);
    at(u, carrotZ, SNOWMAN_TIMING.a);
    ctx.fillStyle = CARROT;
    fillSmoothPoly(ctx, NOSE, 0.7, (ex, ez) => [
      u + carrotDir * ex * (ex > 0 ? carrotX : 1) * carrotLen,
      carrotZ + (ez + ex * (0.07 + 0.16 * look.b)) * carrotLen,
    ]);
    // scarf block skipped intentionally (no scarves on szkopul).
    const baseR = snowRadius(below);
    const armLen = (4.05 + baseR * 0.37) * pop;
    const wave = Math.sin(Math.min(1, age / 1.9) * Math.PI) * (0.3 + 0.27 * Math.sin(age * 15));
    for (const side of [-1, 1]) {
      const startAngle = 0.52 + (side > 0 ? wave : 0);
      const armPoint = (t, extra = 0) => {
        const a = 0.145 * (t - 0.8) + 0.038 * Math.sin(t * 9 + side);
        const ang = startAngle + extra + a;
        return [
          below.x + side * (baseR * 0.85 + Math.cos(ang) * armLen * t),
          below.z + baseR * 0.24 + Math.sin(ang) * armLen * t,
        ];
      };
      at(...armPoint(0), side * SNOWMAN_TIMING.c);
      ctx.beginPath();
      ctx.moveTo(...armPoint(0));
      for (let f = 1; f <= 12; f++) ctx.lineTo(...armPoint(f / 12));
      ctx.moveTo(...armPoint(0.65));
      ctx.lineTo(...armPoint(0.9, 0.28));
      ctx.strokeStyle = COAL;
      ctx.lineWidth = 1.75;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  // fc2e ee
  function drawCrumbs(ctx, look, drift) {
    ctx.fillStyle = look.spray;
    ctx.strokeStyle = look.crumbStroke;
    ctx.lineWidth = 0.75;
    for (const crumb of drift.crumbs) {
      const scale = 0.95 * Math.min(1, 1 + crumb.z / 110);
      drawClusterShape(ctx, crumb.x, crumb.z, scale, crumb);
      if (scale * crumb.size >= 1.5) ctx.stroke();
    }
  }

  // fc2e te: collapsed snowman mound
  function drawSlumped(ctx, compiled, plop, width) {
    const { balls, middle, radius, reach, slumped } = plop;
    const minZ = Math.min(...balls.map((b) => b.z - snowRadius(b)));
    const maxZ = Math.max(...balls.map((b) => b.z + snowRadius(b)));
    const h = smoothstep(0, 0.5, slumped);
    const spread = lerp(radius * 2.2, reach * 0.95, h);
    const softClamp = (e, t) => e / (1 + (e / t) ** 4) ** 0.25;
    let baseZ = lerp(minZ, Math.min(minZ, plop.topAt(middle - spread), plop.topAt(middle + spread)) - 6, h);
    let topZ = lerp(maxZ, plop.topAt(middle) - 3, slumped ** 0.8);
    const left = [];
    const right = [];
    for (let y = 0; y <= 80; y++) {
      const b = smoothstep(0, 80, y);
      const z = lerp(minZ + 0.01, maxZ - 0.01, b);
      const xs = balls.flatMap((ball) => {
        const rr = snowRadius(ball) ** 2 - (z - ball.z) ** 2;
        return rr > 0 ? [ball.x - Math.sqrt(rr), ball.x + Math.sqrt(rr)] : [];
      });
      if (xs.length) {
        const halfWidth = spread * Math.sqrt(1 - b ** 0.75);
        const level = lerp(baseZ, topZ, b);
        left.push({ a: lerp(Math.min(...xs), middle - softClamp(halfWidth, Math.max(1, middle - 4)), h), b: level });
        right.unshift({ a: lerp(Math.max(...xs), middle + softClamp(halfWidth, Math.max(1, width - middle - 4)), h), b: level });
      }
    }
    ctx.beginPath();
    for (const pt of [...left, ...right]) ctx.lineTo(pt.a, pt.b);
    const { look } = compiled;
    const { ink: inkColor, inkAlpha } = look;
    ctx.fillStyle = look.body;
    ctx.fill();
    ctx.clip();
    strokeOutline(ctx, look);
    const grad = ctx.createLinearGradient(middle - spread * 0.2, 0, middle + spread * 0.3, 0);
    grad.addColorStop(0, `rgb(${inkColor.join(' ')} / 0.02)`);
    grad.addColorStop(1, `rgb(${inkColor.join(' ')} / ${inkAlpha})`);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // fc2e ne
  function drawPlop(ctx, compiled, plop, width) {
    const { balls, middle } = plop;
    ctx.save();
    ctx.beginPath();
    ctx.rect(middle - 2000, 0, 4000, 4000);
    ctx.clip();
    if (plop.slumped) {
      drawSlumped(ctx, compiled, plop, width);
    } else {
      balls.forEach((ball, i) => drawBall(ctx, compiled, ball, balls[i + 1], balls[i - 1]));
    }
    ctx.restore();
  }

  // fc2e M
  function drawPlopFaces(ctx, plop) {
    const idx = plop.balls.findIndex((b) => b.secondsAsHead > HEAD_DELAY);
    if (idx > 0) drawSnowmanFace(ctx, plop.balls[idx], plop.balls[idx - 1], plop);
  }

  // fc2e N (+ M)
  function drawSnowScene(ctx, compiled, hand) {
    const balls = hand.balls.all;
    const all = balls;
    for (const plop of hand.balls.plops) drawPlop(ctx, compiled, plop, hand.drift.width);
    for (const ball of all.slice().sort((a, b) => a.z - b.z)) {
      drawBall(ctx, compiled, ball, all.find((b) => b.on === ball));
    }
    for (const ball of all) {
      if (ball.on && ball.secondsAsHead > HEAD_DELAY) drawSnowmanFace(ctx, ball, ball.on);
    }
    for (const plop of hand.balls.plops) drawPlopFaces(ctx, plop);
  }

  // fc2e j: combine drift, bank and pile heights
  function combineDepths(hand, pileDepth) {
    const drift = hand.drift;
    const bank = hand.bank;
    return pileDepth.map((pd, col) => {
      const base = Math.max(drift.depth[col], bank.depth[col]);
      return base + (7 * taper(Math.min(col, drift.width - 1 - col), 26) - base) * Math.min(1, pd / 30) + pd;
    });
  }

  /* ---------- Cap silhouette + stipple shadow (fc2e Y / X / de / fe / pe / me) ---------- */

  // fc2e Z
  function windAmount(v) {
    return 0.55 * smoothstep(2.5, 12, v) + 0.45 * smoothstep(10, 30, v);
  }

  // fc2e Y
  function lumpDepths(depths, amp) {
    const bumps = boxSmooth(
      depths.map((_, i) => {
        const u = i / amp + 0.42 * noise1(i / amp / 1.5, 3) + 5;
        const f = Math.floor(u);
        return (0.4 + 0.6 * hash2(f, 11)) * Math.sin((u - f) * Math.PI) ** 0.8 - 0.42;
      }),
      2
    );
    return depths.map((v, i) => {
      const r = 0.7 * noise1(i / 13, 21) + 0.3 * noise1(i / 5.5, 22);
      return (
        v +
        Math.sin(i / 19 + 1.4 * Math.sin(i / 53)) * smoothstep(2, 24, v) * (2 - 1.5 * smoothstep(40, 70, v)) +
        bumps[i] * 0.6 * Math.tanh(v / 9) +
        r * 0.34 * smoothstep(0, 12, v)
      );
    });
  }

  // fc2e X
  function subdivideLoop(points) {
    return points.flatMap((t, n) => {
      const r = points[(n + 1) % points.length];
      const cuts = Math.hypot(r.x - t.x, r.z - t.z) > 3 ? [0.25, 0.75] : [0.5];
      return cuts.map((f) => ({ x: t.x + (r.x - t.x) * f, z: t.z + (r.z - t.z) * f }));
    });
  }

  // fc2e de
  function outlineCap(points, boxFloor) {
    const last = points.length - 1;
    const smooth = boxSmooth(points, 9);
    const onBox = +!!boxFloor;
    const top = [];
    const bottom = [];
    for (let l = 0; l <= last; l += Math.min(l, last - l) < 24 ? 1 : 2) {
      const d = Math.min(l, last - l);
      const dir = l < last / 2 ? -1 : 1;
      const p = boxFloor?.[l] ?? 0;
      const m = smooth[clamp(dir < 0 ? 34 : last - 34, 0, last)];
      const h0 = Math.sin(clamp(points[l] / (m * 1.15 + 1), 0, 1) ** 0.62 * Math.PI);
      const h = dir * onBox * (1 - smoothstep(0, 90, d)) * (3 * smoothstep(3, 20, m) + m * 0.11 * h0);
      const g0 = onBox * windAmount(m);
      const fx = l + dir * 5.5 * g0 * (1 - smoothstep(0, 46, d));
      const g = 9.5 * g0 * taper(d, 14);
      const d2 =
        g +
        (onBox * windAmount(Math.max(smooth[l], m * (1 - smoothstep(0, 20, d)))) *
          (5.46 + 1.76 * Math.sin(l / 21 + 1.3 * Math.sin(l / 67) + 1.9) + 1.1 * Math.sin(l / 47 + 2.4)) -
          g) *
          smoothstep(8, 62, d);
      top.push({ x: fx + h * 0.26, z: p + points[l] });
      bottom.push({ x: fx + h * 0.06, z: p - Math.min(1, points[l] / 2) - d2 });
    }
    const ring = [...top, ...[...bottom].reverse().slice(1, -1)];
    return boxFloor ? subdivideLoop(subdivideLoop(ring)) : ring;
  }

  // fc2e fe
  function slopeFactor(heights, threshold) {
    const n = heights.length - 1;
    let streak = 0;
    let acc = 0;
    return heights.map((_, s) => {
      let o = (heights[Math.max(0, s - 2)] - heights[Math.min(n, s + 2)]) / 4;
      o = smoothstep(-0.02, 0.1, o - threshold);
      streak = o > 0.5 ? streak + 1 : streak * 0.9;
      acc = Math.max(acc * 0.972, o * (0.45 + 0.55 * Math.exp(-streak / 40)));
      return acc;
    });
  }

  // fc2e pe
  function paintShadow(shade, compiled, depths, { boxFloor, pageHeight }) {
    const l = shade.width;
    const u = shade.height;
    const stipple = compiled.stipple;
    const out = new Uint32Array(shade.data.buffer);
    out.fill(0);
    const last = depths.length - 1;
    const f = boxSmooth(depths, 7);
    const p = slopeFactor(f, boxFloor ? 0 : 0.8);
    const m = boxFloor ? f.map((v, i) => Math.max(v, f[clamp(i, Math.min(26, last), last - 26)])) : f;
    const h = Float64Array.from({ length: Math.floor(u / 2) }, (_, t) => t * 0.7 + t * t * 0.009 - 17 * Math.sin(t / 13) * Math.exp(-t / 60));
    const g = new Float64Array(depths.length);
    const row = new Float64Array(Math.ceil(l / 2 / 23) + 1);
    const colBase = Float64Array.from({ length: Math.floor(l / 2) }, (_, t) => {
      const e = t / 23;
      return Math.floor(e) + smoothstep(0, 1, e % 1);
    });
    for (let y = -18; y < u / 2 - 30; y++) {
      if (pageHeight) groundShadeRows(g.fill(0), y, f, pageHeight);
      const b = (y + 30) * 2;
      for (let x = 0; x < row.length; x++) row[x] = 0.54 * (noise2(x, (y + 99) / 13, 4096) - 0.5);
      for (let x = 0; x < l; x += 2) {
        const col = clamp(x / 2 - 30, 0, last);
        const C = m[col];
        if (y > Math.max(C, depths[col]) + 8) continue;
        let w = Math.max(0, C - y);
        const T = sampleArray(row, colBase[x / 2]);
        w = sampleArray(p, col + (sampleArray(h, w) + T * 46)) / (1 + (w * w) / 4500);
        const T2 = 1 - smoothstep(-10, 4 + C * (boxFloor ? 0.42 : 0.8), y + T * 12);
        const S = smoothstep(3, 26, C) * (0.54 * Math.max(g[col], w) + 0.16 * T2) + 0.012;
        for (let yy = b; yy < b + 2; yy++) {
          for (let xx = x; xx < x + 2; xx++) out[yy * l + xx] = stipple(xx, yy, S);
        }
      }
    }
  }

  // fc2e me
  class PileRenderer {
    constructor() {
      const sheetCanvas = makeCanvas(1, 1);
      const shadowCanvas = makeCanvas(1, 1);
      this.sheet = canvasContext(sheetCanvas);
      this.shadow = canvasContext(shadowCanvas, { willReadFrequently: true });
      this.shade = null;
      this.painted = new Float64Array(0);
      this.showing = false;
    }

    hasChanged(depths, opts) {
      const has = depths.some((v) => v > HAS_SNOW);
      return has ? !this.showing || this.isStale(depths, opts) : this.showing;
    }

    draw(ctx, compiled, depths, opts) {
      this.showing = depths.some((v) => v > HAS_SNOW);
      if (this.sheet && this.showing) {
        if (this.isStale(depths, opts)) {
          this.painted = depths.slice();
          this.repaint(compiled, depths, opts);
        }
        ctx.imageSmoothingEnabled = ctx.getTransform ? ctx.getTransform().a !== 2 : true;
        ctx.drawImage(this.sheet.canvas, -30, -30, this.sheet.canvas.width / 2, this.sheet.canvas.height / 2);
      }
    }

    isStale(depths, opts) {
      const tol = opts.boxFloor ? HAS_SNOW : 0.75;
      const painted = this.painted;
      if (depths.length !== painted.length) return true;
      for (let i = 0; i < depths.length; i++) {
        if (Math.abs(depths[i] - painted[i]) > tol) return true;
      }
      return false;
    }

    repaint(compiled, depths, opts) {
      const { sheet, shadow } = this;
      if (!sheet || !shadow || typeof ImageData === 'undefined') return;
      const w = depths.length + 60;
      const h = (Math.ceil((Math.max(...depths) + 8) / 30) + 1) * 30;
      if (!this.shade || this.shade.width !== w * 2 || this.shade.height !== h * 2) {
        this.shade = new ImageData(w * 2, h * 2);
        for (const c of [sheet, shadow]) {
          c.canvas.width = w * 2;
          c.canvas.height = h * 2;
        }
      }
      paintShadow(this.shade, compiled, depths, opts);
      shadow.putImageData(this.shade, 0, 0);
      const pts = outlineCap(lumpDepths(depths, opts.boxFloor ? 38 : 68.4), opts.boxFloor);
      sheet.setTransform(2, 0, 0, 2, 60, 60);
      sheet.globalCompositeOperation = 'source-over';
      sheet.clearRect(-30, -30, w, h);
      sheet.beginPath();
      for (const pt of pts) sheet.lineTo(pt.x, pt.z);
      sheet.fillStyle = compiled.look.body;
      sheet.fill();
      sheet.globalCompositeOperation = 'source-atop';
      sheet.drawImage(shadow.canvas, -30, -30, w, h);
      strokeOutline(sheet, compiled.look);
    }
  }

  function drawGrains(ctx, look, grains) {
    ctx.fillStyle = look.spray;
    ctx.strokeStyle = look.crumbStroke;
    ctx.lineWidth = 0.75;
    for (const grain of grains) {
      const scale = Math.min(1.25, grain.secondsLeft * 3);
      drawClusterShape(ctx, grain.x, grain.y, scale, grain);
      if (scale * grain.size >= 1.5) ctx.stroke();
    }
  }

  /* =====================================================================
     create(canvas)
     ===================================================================== */

  /* =====================================================================
     Native szkopul++ snow rendering (clean white style, not Claude's look)
     ===================================================================== */

  function drawNativeCap(ctx, depths) {
    const n = depths.length;
    if (!n) return;
    const baseZ = -2;
    const stride = Math.max(1, Math.floor(n / 160));
    const points = [];
    for (let i = 0; i < n; i += stride) points.push([i, Math.max(0, depths[i])]);
    if ((n - 1) % stride !== 0) points.push([n - 1, Math.max(0, depths[n - 1])]);
    let maxH = 1;
    for (const p of points) if (p[1] > maxH) maxH = p[1];

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, baseZ);
    ctx.lineTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i][0] + points[i + 1][0]) / 2;
      const yc = (points[i][1] + points[i + 1][1]) / 2;
      ctx.quadraticCurveTo(points[i][0], points[i][1], xc, yc);
    }
    const last = points[points.length - 1];
    ctx.quadraticCurveTo(last[0], last[1], n - 1, last[1]);
    ctx.lineTo(n - 1, baseZ);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, baseZ, 0, maxH);
    grad.addColorStop(0, '#f2f2f2');
    grad.addColorStop(0.45, '#ffffff');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(120,120,120,0.42)';
    ctx.stroke();

    ctx.clip();
    ctx.fillStyle = 'rgba(120,120,120,0.12)';
    for (let i = 2; i < n - 2; i += 9) {
      const h = depths[i];
      if (h < 3) continue;
      const seed = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
      const fy = seed - Math.floor(seed);
      ctx.beginPath();
      ctx.arc(i + (fy - 0.5) * 2, h * (0.15 + 0.7 * fy), 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawNativeFace(ctx, head, below) {
    const age = head.secondsAsHead - HEAD_DELAY;
    const scale = clamp(1 - Math.exp(-7 * age) * Math.cos(14 * age), 0, 1.12);
    if (scale <= 0.02) return;
    const r = snowRadius(head);
    const gazex = head.gaze?.x ?? 0;
    const gazez = head.gaze?.z ?? 0;
    const fx = head.x + gazex * r * 0.12;
    const fz = head.z + gazez * r * 0.1;

    ctx.fillStyle = '#262626';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + side * r * 0.27 * scale, fz + r * 0.12 * scale, Math.max(1.1, r * 0.09 * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    const dir = gazex < -0.05 ? -1 : 1;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(fx + dir * r * 0.05 * scale, fz + r * 0.13 * scale);
    ctx.lineTo(fx + dir * r * 0.66 * scale, fz + r * 0.02 * scale);
    ctx.lineTo(fx + dir * r * 0.08 * scale, fz - r * 0.1 * scale);
    ctx.closePath();
    ctx.fill();

    const br = snowRadius(below);
    const armLen = br * 1.05 * scale;
    if (armLen > 0.5) {
      ctx.save();
      ctx.strokeStyle = '#6b4226';
      ctx.lineWidth = Math.max(1.3, br * 0.08);
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const ax = below.x + side * br * 0.8;
        const az = below.z + br * 0.08;
        ctx.beginPath();
        ctx.moveTo(ax, az);
        ctx.quadraticCurveTo(ax + side * armLen * 0.55, az + armLen * 0.1, ax + side * armLen, az + armLen * 0.38);
        ctx.moveTo(ax + side * armLen * 0.5, az + armLen * 0.15);
        ctx.lineTo(ax + side * armLen * 0.64, az + armLen * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawNativeBalls(ctx, hand) {
    const balls = hand.balls.all.filter((b) => b.mass > 0).sort((a, b) => a.z - b.z);
    for (const ball of balls) {
      const r = snowRadius(ball);
      ctx.beginPath();
      ctx.arc(ball.x, ball.z, r, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(ball.x - r * 0.32, ball.z + r * 0.34, r * 0.1, ball.x, ball.z, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.68, '#ffffff');
      grad.addColorStop(1, '#ededed');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(120,120,120,0.38)';
      ctx.stroke();
      if (ball.on && ball.secondsAsHead > HEAD_DELAY) drawNativeFace(ctx, ball, ball.on);
    }
  }

  function drawNativeCrumbs(ctx, drift) {
    for (const crumb of drift.crumbs) {
      const radius = Math.max(0.8, crumb.size * 0.55);
      ctx.beginPath();
      ctx.arc(crumb.x, crumb.z, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(120,120,120,0.35)';
      ctx.stroke();
    }
  }

  function create(canvas) {
    const ctx = canvasContext(canvas);
    const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (!ctx) return { setEnabled() {} };

    const root = document.documentElement;
    const compiled = compileLook(LOOK);

    let active = false;
    let wanted = false;
    let rafId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let lastInputMs = -Infinity;
    let vw = 0;
    let vh = 0;
    let dpr = 1;

    // flakes (our native white snowfall)
    let flakes = [];
    let isDark = false;

    // world
    let env = null;
    let drift = null;
    let hand = null;
    let bounce = null;
    let clumps = null;
    let wisps = null;
    let pileRenderer = null;
    let groundRenderer = null;
    let depths = null;
    let worldWidth = -1;
    let worldReady = false;
    let layoutPrev = null;
    let lastGroundFit = 0;
    let capClipTop = 1000;

    // geometry cached from the last frame
    let bar = null;
    let anchorLeft = 0;
    let anchorTop = 0;

    // pointer state
    let pointerInside = false;
    let pointerLocal = { x: 0, z: 1e3 };
    let lastPointerX;
    let lastClientX = 0;
    let lastClientY = 0;
    let lastTarget = null;
    let dragging = false;
    let dragPointerId = null;
    let suppressClickUntil = 0;
    let hoverOn = false;

    function detectDark() {
      return root.getAttribute('data-darkreader-scheme') === 'dark';
    }

    /* ---------- Flakes (existing native style) ---------- */

    function makeFlake(initial, W, H) {
      const depth = Math.random();
      return {
        x: Math.random() * W,
        y: initial ? Math.random() * H : -12 - Math.random() * 30,
        r: 0.6 + depth * 1.9,
        speed: 12 + depth * 38 + Math.random() * 10,
        drift: (Math.random() - 0.5) * 10,
        wobble: 4 + Math.random() * 12,
        phase: Math.random() * Math.PI * 2,
        swaySpeed: 0.0006 + Math.random() * 0.0009,
        depth,
        alpha: 0.22 + depth * 0.48,
      };
    }

    function seedFlakes() {
      const count = clamp(Math.round((vw * vh) / 12000), 55, 180);
      flakes = [];
      for (let i = 0; i < count; i++) flakes.push(makeFlake(true, vw, vh));
    }

    function ensureFlakes() {
      const count = clamp(Math.round((vw * vh) / 12000), 55, 180);
      while (flakes.length < count) flakes.push(makeFlake(true, vw, vh));
      if (flakes.length > count) flakes.length = count;
    }

    function updateFlakes(dt, timeMs) {
      const wind = 11 + Math.sin(timeMs * 0.00025) * 8 + Math.sin(timeMs * 0.00067 + 1.7) * 4;
      for (const flake of flakes) {
        const sway = Math.sin(timeMs * flake.swaySpeed + flake.phase) * flake.wobble;
        flake.y += flake.speed * dt;
        flake.x += (wind * flake.depth + flake.drift + sway) * dt;
        if (flake.y > vh + 10) {
          flake.y = -12 - Math.random() * 24;
          flake.x = Math.random() * (vw + 40) - 20;
        }
        if (flake.x < -16) flake.x = vw + 14;
        else if (flake.x > vw + 16) flake.x = -14;
      }
    }

    function drawFlakes(timeMs) {
      for (const flake of flakes) {
        const twinkle = Math.sin(timeMs * 0.0014 + flake.phase) * 0.1;
        const alpha = clamp(flake.alpha + twinkle, 0.08, 0.9);
        ctx.fillStyle = isDark
          ? `rgba(255,255,255,${(alpha * 0.16).toFixed(3)})`
          : `rgba(110,110,110,${(alpha * 0.18).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(flake.x + (isDark ? 0 : 0.5), flake.y + (isDark ? 0 : 0.7), flake.r * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* ---------- World / layout ---------- */

    function readBar() {
      const el = document.getElementById('szkpp-search-input');
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 100 || r.height < 10) return null;
      if (r.bottom < 0 || r.top > vh) return null;
      return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
    }

    function readLayout() {
      let topLimit = 0;
      const logo = document.querySelector('.szkpp-brand');
      if (logo && !logo.hidden && logo.getClientRects().length) {
        const lr = logo.getBoundingClientRect();
        if (lr.height > 0 && lr.bottom < bar.top) topLimit = lr.bottom;
      }
      const spaceAbove = Math.max(0, bar.top - topLimit);
      let belowContent = 0;
      if (ENABLE_GROUND_PILE) {
        const scroller = document.scrollingElement || document.documentElement;
        const scrollable = scroller.scrollHeight > scroller.clientHeight + 1;
        if (!scrollable) {
          const home = document.querySelector('.szkpp-home');
          if (home) belowContent = Math.max(0, vh - home.getBoundingClientRect().bottom);
        }
      }
      // keepWithin allows peak <= aboveBox - 20; leave ~10 px for the drift layer on
      // top of the pile so the cap stays under the logo without being clipped flat.
      const peakBudget = Math.max(0, spaceAbove - 10);
      return { aboveBox: peakBudget + 20, belowContent, recents: undefined, capTop: spaceAbove };
    }

    function initWorld() {
      env = new SnowEnv();
      drift = null;
      hand = null;
      worldWidth = -1;
      worldReady = false;
      layoutPrev = null;
      lastGroundFit = 0;
      depths = null;
      clumps = new ShedClumps();
      wisps = new Wisps();
      pileRenderer = new PileRenderer();
      groundRenderer = new PileRenderer();
    }

    function fitWorld() {
      const widthKey = Math.floor(bar.width);
      if (hand && widthKey === worldWidth) return true;
      const newWidth = Math.floor(bar.width) - 5;
      if (newWidth < 88) return false; // Plop's middle clamp needs 44 px on both sides
      if (dragging) releaseDrag();
      worldWidth = widthKey;
      env.fitBox(newWidth);
      const inputEl = document.getElementById('szkpp-search-input');
      let radius = 6;
      if (inputEl) {
        const parsed = parseFloat(getComputedStyle(inputEl).borderTopLeftRadius);
        if (Number.isFinite(parsed)) radius = parsed;
      }
      const oldBalls = hand ? hand.balls : null;
      const oldFill = drift ? drift.fill() : INITIAL_SNOW_FILL;
      drift = new SnowDrift(bar.width, radius, oldFill);
      hand = new SnowHand(drift, env.onBox);
      if (oldBalls) hand.balls.takeFrom(oldBalls);
      bounce = new LayoutBounce();
      layoutPrev = null;
      worldReady = true;
      if (pointerInside) {
        pointerLocal = { x: lastClientX - (bar.left + 3), z: bar.top - lastClientY };
        hand.point(pointerLocal, true);
      }
      depths = combineDepths(hand, env.onBox.depth);
      return true;
    }

    /* ---------- Pointer handling ---------- */

    function isInteractiveTarget(target) {
      return !!(target && typeof target.closest === 'function' && target.closest(
        'a, button, input, textarea, select, label, [contenteditable="true"], [role="button"], [tabindex="0"]'
      ));
    }

    function setHover(on) {
      if (dragging || !active) on = false;
      if (on === hoverOn) return;
      hoverOn = on;
      root.classList.toggle('szkpp-snow-hover', on);
    }

    function updatePointerFromEvent(e, dig) {
      if (typeof e.clientX !== 'number') return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastTarget = e.target || null;
      pointerInside = true;
      if (!worldReady || !hand || !bar) return;
      anchorLeft = bar.left + 3;
      anchorTop = bar.top - bounce.height;
      pointerLocal = { x: e.clientX - anchorLeft, z: anchorTop - e.clientY };
      const reset = lastPointerX === undefined;
      hand.point(pointerLocal, reset);
      if (dig && env) {
        env.dig(
          lastPointerX === undefined ? e.clientX : lastPointerX,
          { x: e.clientX, y: e.clientY },
          e.timeStamp,
          { x: anchorLeft, y: anchorTop },
          vh,
          hand.balls.pushed?.x
        );
      }
      lastPointerX = e.clientX;
    }

    function releaseDrag() {
      if (!dragging) return;
      dragging = false;
      if (dragPointerId !== null) {
        try {
          if (root.releasePointerCapture) root.releasePointerCapture(dragPointerId);
        } catch (err) {
          /* ignore */
        }
      }
      dragPointerId = null;
      if (hand) hand.balls.drop();
      root.classList.remove('szkpp-snow-dragging');
      suppressClickUntil = performance.now() + 350;
    }

    function onPointerMove(e) {
      if (!active) return;
      updatePointerFromEvent(e, true);
      if (dragging && e.cancelable) e.preventDefault();
    }

    function onPointerDown(e) {
      if (!active) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.isPrimary === false) return;
      updatePointerFromEvent(e, true);
      if (!worldReady || !hand || !bar) return;
      if (isInteractiveTarget(e.target) && !hand.isOverBall()) return;
      if (!hand.canGrab()) return;
      e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      dragging = true;
      dragPointerId = e.pointerId ?? null;
      if (dragPointerId !== null) {
        try {
          if (root.setPointerCapture) root.setPointerCapture(dragPointerId);
        } catch (err) {
          /* ignore */
        }
      }
      hand.grab();
      root.classList.add('szkpp-snow-dragging');
      setHover(false);
      suppressClickUntil = performance.now() + 350;
    }

    function onPointerUp(e) {
      if (!active) return;
      if (dragging && (dragPointerId === null || e.pointerId === dragPointerId || e.pointerId === undefined)) {
        if (e.cancelable) e.preventDefault();
        releaseDrag();
      }
    }

    function onPointerCancel(e) {
      if (!active) return;
      if (dragging) releaseDrag();
    }

    function onClickCapture(e) {
      if (!active || performance.now() >= suppressClickUntil) return;
      suppressClickUntil = 0;
      e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }

    function onPointerLeave() {
      pointerInside = false;
      lastTarget = null;
      if (!dragging) lastPointerX = undefined;
      setHover(false);
    }

    function onScroll() {
      lastPointerX = undefined;
    }

    function onBlur() {
      pointerInside = false;
      releaseDrag();
      lastPointerX = undefined;
    }

    function onInput() {
      lastInputMs = performance.now();
    }

    function onVisibilityChange() {
      if (!active) return;
      if (document.hidden) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!rafId) {
        lastFrame = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    }

    /* ---------- Frame loop ---------- */

    function drawWorld(timeMs, dt) {
      const viewBits = readLayout();
      capClipTop = viewBits.capTop;

      // Layout-shift bounce, tracked in document coordinates so page scrolling
      // (which moves the search bar relative to the viewport) does not bounce it.
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const docTop = bar.top + scrollY;
      const docBottom = docTop + bar.height;
      if (layoutPrev) {
        if (bounce.height !== 0 || Math.abs(docBottom - layoutPrev.docBottom) > 4) {
          bounce.moveGround(Math.round(layoutPrev.docTop - docTop));
        }
      }
      layoutPrev = { docTop, docBottom };

      const bounced = bounce.step(dt);
      anchorLeft = bar.left + 3;
      anchorTop = bar.top - bounce.height;
      hand.balls.view = { barLeft: bar.left, anchorTop, vw, vh };
      hand.balls.barRect = { width: bar.width, height: bar.height };

      if (bounced) {
        hand.balls.wobbleHeads(-1);
      }

      const instant = timeMs - lastInputMs < 600;

      if (ENABLE_GROUND_PILE && elapsed > 600 && elapsed - lastGroundFit > 0.5) {
        lastGroundFit = elapsed;
        env.fitGround(Math.ceil(vw) + 3, Math.min(vw, vh));
      }

      // Ue: accumulation / scale / growth / sink
      drift.buildUp(Math.min(dt, 1));
      const pileBefore = env.onBox.depth.slice();
      env.keepWithin(viewBits, Math.min(dt, 1), instant);
      env.grow(Math.min(dt, 1), elapsed);
      hand.balls.sinkWithPile(pileBefore);

      // Env step (cave-ins, grains)
      env.step(dt, elapsed, { x: anchorLeft, y: anchorTop }, vh, (x, y) => (
        x > bar.left && x < bar.left + bar.width && y > anchorTop && y < anchorTop + bar.height + 34
      ));

      // Hand + balls + bank + drift
      hand.step(dt);
      depths = combineDepths(hand, env.onBox.depth);

      // Snow world draw (our own clean white look; no wisps/smoke, no Claude plop silhouette)
      ctx.save();
      ctx.translate(anchorLeft, anchorTop);
      ctx.scale(1, -1);
      ctx.scale(1, bounce.heightScale());
      drawNativeBalls(ctx, hand);
      drawNativeCap(ctx, depths);
      drawNativeCrumbs(ctx, drift);
      ctx.restore();

      // Hover cursor
      const overBall = hand.isOverBall();
      const canHover = pointerInside && !dragging && hand.canGrab() && !(isInteractiveTarget(lastTarget) && !overBall);
      setHover(canHover);
    }

    function frame(now) {
      if (!active) return;
      rafId = requestAnimationFrame(frame);
      if (!lastFrame) lastFrame = now;
      const rawDt = Math.max(0, (now - lastFrame) / 1000);
      lastFrame = now;
      const dt = Math.min(0.25, rawDt);
      elapsed += Math.min(rawDt, 1);
      isDark = detectDark();

      // Canvas sizing (viewport-fixed overlay at devicePixelRatio, max 2x)
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      const nextDpr = Math.min(2, window.devicePixelRatio || 1);
      if (nextW !== vw || nextH !== vh || nextDpr !== dpr) {
        vw = nextW;
        vh = nextH;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(vw * dpr));
        canvas.height = Math.max(1, Math.round(vh * dpr));
        if (active && !flakes.length) seedFlakes();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, vw, vh);

      // Flakes
      ensureFlakes();
      updateFlakes(dt, now);
      drawFlakes(now);

      // World
      const nextBar = readBar();
      if (!nextBar) {
        bar = null;
        layoutPrev = null;
        lastPointerX = undefined;
        if (dragging) releaseDrag();
        setHover(false);
        return;
      }
      bar = nextBar;

      if (!env) initWorld();
      if (!fitWorld()) {
        setHover(false);
        return;
      }
      drawWorld(now, dt);
    }

    /* ---------- Lifecycle ---------- */

    const listeners = [
      ['pointermove', onPointerMove, { passive: false }],
      ['pointerdown', onPointerDown, { capture: true }],
      ['pointerup', onPointerUp, { capture: true }],
      ['pointercancel', onPointerCancel, { capture: true }],
      ['click', onClickCapture, { capture: true }],
      ['blur', onBlur, {}],
      ['scroll', onScroll, { passive: true }],
      ['input', onInput, { capture: true }],
    ];

    function addListeners() {
      for (const [type, fn, opts] of listeners) window.addEventListener(type, fn, opts);
      document.addEventListener('pointerleave', onPointerLeave);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      for (const [type, fn, opts] of listeners) window.removeEventListener(type, fn, opts);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      env = null;
      drift = null;
      hand = null;
      bounce = null;
      clumps = null;
      wisps = null;
      pileRenderer = null;
      groundRenderer = null;
      depths = null;
      worldWidth = -1;
      worldReady = false;
      layoutPrev = null;
      lastGroundFit = 0;
      bar = null;
      anchorLeft = 0;
      anchorTop = 0;
      pointerInside = false;
      pointerLocal = { x: 0, z: 1e3 };
      lastPointerX = undefined;
      lastTarget = null;
      dragging = false;
      dragPointerId = null;
      hoverOn = false;
      flakes = [];
      elapsed = 0;
      capClipTop = 1000;
    }

    function start() {
      active = true;
      canvas.hidden = false;
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
      seedFlakes();
      lastFrame = performance.now();
      lastInputMs = -Infinity;
      addListeners();
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      releaseDrag();
      removeListeners();
      root.classList.remove('szkpp-snow-hover', 'szkpp-snow-dragging');
      hoverOn = false;
      resetState();
      canvas.hidden = true;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function onReducedMotionChange() {
      if (!wanted) return;
      if (reduceMotion && reduceMotion.matches) {
        if (active) stop();
        else canvas.hidden = true;
      } else if (!active) {
        start();
      }
    }

    if (reduceMotion && reduceMotion.addEventListener) {
      reduceMotion.addEventListener('change', onReducedMotionChange);
    }

    function setEnabled(value) {
      wanted = !!value;
      if (value) {
        if (active) return;
        if (reduceMotion && reduceMotion.matches) {
          canvas.hidden = true;
          return;
        }
        start();
      } else if (active) {
        stop();
      } else {
        canvas.hidden = true;
      }
    }

    return { setEnabled };
  }

  globalThis.SzkopulPPSnow = { create };
})();

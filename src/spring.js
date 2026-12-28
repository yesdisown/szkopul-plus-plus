/* szkopul++ — interactive spring garden for the home page.
 * Lightweight canvas layer: swaying grass, blooming flowers, dandelion seeds,
 * drifting pollen and butterflies that react to the pointer.
 * Classic script: sets globalThis.SzkopulPPSpring = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 2.1);

  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const FLOWERS = [
    {
      id: 'daisy',
      petals: 12,
      petalLen: 1.02,
      petalW: 0.28,
      tip: 0.3,
      centerR: 0.27,
      center: '#f0b429',
      colors: ['#f7f1e4', '#fbf7ee', '#efe6d3'],
      size: [11, 14.5],
      height: [42, 80],
    },
    {
      id: 'cosmos',
      petals: 8,
      petalLen: 1.05,
      petalW: 0.42,
      tip: 0.42,
      centerR: 0.23,
      center: '#f5c04a',
      colors: ['#f472a6', '#f9a8c4', '#e85d9a', '#fbc4d8', '#ec6f9e'],
      size: [12, 16],
      height: [46, 88],
    },
    {
      id: 'buttercup',
      petals: 5,
      petalLen: 0.88,
      petalW: 0.5,
      tip: 0.5,
      centerR: 0.2,
      center: '#d99a1f',
      colors: ['#f6cf3f', '#fbdc5e', '#eabf2a'],
      size: [11, 14],
      height: [37, 70],
    },
    {
      id: 'cornflower',
      petals: 14,
      petalLen: 0.98,
      petalW: 0.2,
      tip: 0.06,
      centerR: 0.17,
      center: '#4d5ad6',
      colors: ['#7c8cf8', '#9aa7ff', '#6775e8'],
      size: [11, 14],
      height: [44, 86],
    },
    {
      id: 'poppy',
      petals: 4,
      petalLen: 1.0,
      petalW: 0.78,
      tip: 0.72,
      centerR: 0.21,
      center: '#2f2926',
      colors: ['#ef5d4f', '#f47c62', '#e64a3e'],
      size: [13, 17],
      height: [46, 88],
    },
    {
      id: 'tulip',
      petals: 3,
      petalLen: 1.0,
      petalW: 0.6,
      tip: 0.5,
      centerR: 0.18,
      center: '#e3a91f',
      colors: ['#ef4444', '#f472b6', '#facc15', '#c084fc', '#fb923c'],
      size: [12, 15],
      height: [42, 82],
      tulip: true,
    },
    {
      id: 'dandelion',
      petals: 22,
      petalLen: 0.82,
      petalW: 0.13,
      tip: 0.05,
      centerR: 0.14,
      center: '#e3a91f',
      colors: ['#f8c93a', '#ffd95a'],
      size: [10, 13],
      height: [38, 74],
      dandelion: true,
    },
  ];

  const GRASS_LIGHT = ['#3f8b4c', '#4e9a57', '#5ea765', '#357a45', '#6eb873', '#458f50'];
  const GRASS_DARK = ['#448250', '#53955d', '#356b42', '#62a36b', '#4b8a56'];
  const BUTTERFLY_COLORS = ['#f59e0b', '#fb7185', '#60a5fa', '#facc15', '#c084fc', '#f97316'];

  function create(canvas) {
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { setEnabled() {} };

    const root = document.documentElement;
    const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    let active = false;
    let wanted = false;
    let rafId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let isDark = false;
    let hiddenPaused = false;

    let blades = [];
    let flowers = [];
    let motes = [];
    let butterflies = [];
    let seeds = [];

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      inside: false,
      lastTime: 0,
    };

    function detectDark() {
      return root.getAttribute('data-darkreader-scheme') === 'dark';
    }

    function randPick(rng, list) {
      return list[Math.floor(rng() * list.length) % list.length];
    }

    function makeBlade(rng, front, i) {
      const x = rng() * (vw + 30) - 15;
      return {
        x,
        y: vh + 3 + rng() * 3,
        h: front ? 20 + rng() * 46 : 10 + rng() * 30,
        w: front ? 2.8 + rng() * 2.3 : 1.7 + rng() * 1.5,
        lean: (rng() - 0.5) * 0.35,
        flex: 0.65 + rng() * 0.7,
        phase: rng() * TAU,
        speed: 0.7 + rng() * 0.6,
        colorIndex: Math.floor(rng() * GRASS_LIGHT.length),
        alpha: front ? 0.88 + rng() * 0.12 : 0.42 + rng() * 0.18,
        front,
        seed: i,
      };
    }

    function makeFlower(rng, kind, x, index) {
      const size = lerp(kind.size[0], kind.size[1], rng());
      const height = lerp(kind.height[0], kind.height[1], rng());
      const dandelion = !!kind.dandelion;
      return {
        kind,
        index,
        x,
        height,
        size,
        color: randPick(rng, kind.colors),
        petalPhase: rng() * TAU,
        lean: (rng() - 0.5) * 0.24,
        flex: 0.7 + rng() * 0.65,
        phase: rng() * TAU,
        speed: 0.65 + rng() * 0.55,
        growth: 0.5 + rng() * 0.45,
        growthSpeed: 0.65 + rng() * 0.4,
        bloom: 0.45 + rng() * 0.35,
        growDelay: rng() * 0.7,
        touched: 0,
        bend: 0,
        headX: x,
        headY: vh - height * 0.7,
        puff: dandelion ? (rng() < 0.6 ? 0.65 + rng() * 0.35 : 0) : 0,
        emit: 0,
        leafSeed: rng() * 10,
        headScale: 1,
      };
    }

    function makeMote(rng) {
      return {
        x: rng() * (vw + 40) - 20,
        y: vh - 30 - rng() * Math.min(300, vh * 0.42),
        size: 1.15 + rng() * 1.9,
        drift: 5 + rng() * 13,
        rise: 2 + rng() * 7,
        phase: rng() * TAU,
        speed: 0.6 + rng() * 0.8,
        alpha: 0.2 + rng() * 0.45,
      };
    }

    function makeButterfly(rng, index) {
      return {
        index,
        color: randPick(rng, BUTTERFLY_COLORS),
        x: rng() * vw,
        y: vh - 90 - rng() * Math.min(210, vh * 0.28),
        vx: 0,
        vy: 0,
        target: null,
        waypointTimer: 0,
        rest: 0,
        state: 'fly',
        phase: rng() * TAU,
        flap: rng() * TAU,
        scale: 1.35 + rng() * 0.65,
        angle: 0,
        speed: 44 + rng() * 26,
      };
    }

    function buildGarden() {
      const rng = makeRng(0x5eed1 + Math.floor(vw * 13) + Math.floor(vh * 7));
      blades = [];
      flowers = [];
      motes = [];
      butterflies = [];
      seeds = [];

      const backCount = clamp(Math.round(vw / 7.5), 90, 260);
      for (let i = 0; i < backCount; i++) blades.push(makeBlade(rng, false, i));
      const frontCount = clamp(Math.round(vw / 10), 70, 200);
      for (let i = 0; i < frontCount; i++) blades.push(makeBlade(rng, true, i));

      const flowerCount = clamp(Math.round(vw / 64), 10, 22);
      const margin = Math.min(40, vw * 0.05);
      const usable = Math.max(1, vw - margin * 2);
      const kindsPool = [];
      for (const kind of FLOWERS) kindsPool.push(kind);
      for (let i = kindsPool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [kindsPool[i], kindsPool[j]] = [kindsPool[j], kindsPool[i]];
      }
      for (let i = 0; i < flowerCount; i++) {
        let kind = kindsPool[i % kindsPool.length];
        if (kind.id === 'dandelion' && i > flowerCount - 3) kind = kindsPool[0];
        const x = margin + ((i + 0.5) / flowerCount) * usable + (rng() - 0.5) * (usable / flowerCount) * 0.55;
        flowers.push(makeFlower(rng, kind, x, i));
      }
      flowers.sort((a, b) => a.height - b.height);
      for (let i = flowers.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [flowers[i], flowers[j]] = [flowers[j], flowers[i]];
      }

      const moteCount = clamp(Math.round(vw / 32), 22, 46);
      for (let i = 0; i < moteCount; i++) motes.push(makeMote(rng));

      const butterflyCount = clamp(Math.round(vw / 360), 2, 4);
      for (let i = 0; i < butterflyCount; i++) butterflies.push(makeButterfly(rng, i));
    }

    function windAt(time) {
      const t = time * 0.001;
      return (
        Math.sin(t * 0.72) * 0.55 +
        Math.sin(t * 1.63 + 1.2) * 0.22 +
        Math.sin(t * 0.31 + 0.4) * 0.25
      );
    }

    function pointerGust(px, py, time, strength) {
      if (!pointer.inside) return 0;
      const dx = px - pointer.x;
      const dy = py - pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 170) return 0;
      const falloff = Math.pow(1 - dist / 170, 2);
      const dir = dx === 0 ? (pointer.vx >= 0 ? 1 : -1) : Math.sign(dx);
      const speed = clamp(Math.abs(pointer.vx), 0, 1400);
      return dir * falloff * strength * (0.55 + Math.min(1.3, speed / 520));
    }

    function updatePointer(dt, time) {
      if (pointer.inside) {
        const idle = time - pointer.lastTime;
        pointer.vx *= Math.exp(-dt * 9);
        pointer.vy *= Math.exp(-dt * 9);
        if (idle > 160) {
          pointer.vx = 0;
          pointer.vy = 0;
        }
      }
    }

    function drawGround() {
      const g = ctx.createLinearGradient(0, vh - 34, 0, vh + 8);
      if (isDark) {
        g.addColorStop(0, 'rgba(10, 26, 16, 0)');
        g.addColorStop(0.7, 'rgba(12, 30, 18, 0.24)');
        g.addColorStop(1, 'rgba(8, 22, 13, 0.46)');
      } else {
        g.addColorStop(0, 'rgba(46, 106, 58, 0)');
        g.addColorStop(0.68, 'rgba(46, 106, 58, 0.06)');
        g.addColorStop(1, 'rgba(40, 96, 52, 0.16)');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, vh - 36, vw, 40);
    }

    function bladeCurve(blade, time) {
      const t = time * 0.001;
      const wind = windAt(time);
      const h = blade.h;
      const sway =
        Math.sin(t * blade.speed + blade.phase) * 0.18 * blade.flex +
        Math.sin(t * blade.speed * 0.57 + blade.phase * 1.7) * 0.1 * blade.flex;
      const tipX = blade.x + (blade.lean + wind * 0.42 * blade.flex + sway) * h;
      const tipY = blade.y - h;
      const midX = blade.x + (blade.lean * 0.35 + wind * 0.16 * blade.flex + sway * 0.35) * h;
      const midY = blade.y - h * 0.56;
      const gust = pointerGust(blade.x, blade.y - h * 0.42, time, 30 * blade.flex);
      return {
        tipX: tipX + gust * 0.95,
        tipY: tipY + Math.abs(gust) * 0.07,
        ctrlX: midX + gust * 0.5,
        ctrlY: midY,
      };
    }

    function drawBlade(blade, time) {
      const curve = bladeCurve(blade, time);
      const palette = isDark ? GRASS_DARK : GRASS_LIGHT;
      ctx.fillStyle = palette[blade.colorIndex % palette.length];
      ctx.globalAlpha = blade.alpha;
      ctx.beginPath();
      ctx.moveTo(blade.x - blade.w, blade.y);
      ctx.quadraticCurveTo(curve.ctrlX - blade.w * 0.45, curve.ctrlY, curve.tipX, curve.tipY);
      ctx.quadraticCurveTo(curve.ctrlX + blade.w * 0.55, curve.ctrlY + 1.5, blade.x + blade.w, blade.y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function qPoint(x0, y0, cx, cy, x1, y1, t) {
      const mt = 1 - t;
      return {
        x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
        y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
      };
    }

    function drawLeaf(x, y, angle, len, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.25, -len * 0.36, len * 0.75, -len * 0.32, len, 0);
      ctx.bezierCurveTo(len * 0.72, len * 0.24, len * 0.26, len * 0.22, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawPetal(bound, len, width, tip) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.2, -width, len * 0.82, -width, len, -width * tip);
      ctx.quadraticCurveTo(len * 1.08, 0, len, width * tip);
      ctx.bezierCurveTo(len * 0.82, width, len * 0.2, width, 0, 0);
      ctx.closePath();
    }

    function drawDandelion(flower, radius, bloomScale) {
      const puff = clamp(flower.puff, 0, 1);
      const yellow = 1 - smoothstep(0.08, 0.6, puff);
      if (yellow > 0.02) {
        const kind = flower.kind;
        const petalLen = radius * kind.petalLen * bloomScale * (0.55 + 0.45 * yellow);
        const petalW = radius * kind.petalW * bloomScale;
        ctx.globalAlpha = yellow;
        ctx.fillStyle = flower.color;
        for (let i = 0; i < kind.petals; i++) {
          const a = (i / kind.petals) * TAU + flower.petalPhase;
          ctx.save();
          ctx.rotate(a);
          drawPetal(null, petalLen, petalW, kind.tip);
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = kind.center;
        ctx.beginPath();
        ctx.arc(0, 0, radius * kind.centerR * bloomScale, 0, TAU);
        ctx.fill();
      }

      if (puff > 0.04) {
        const n = 26;
        const fluffScale = radius * (0.25 + 0.9 * puff) * bloomScale;
        ctx.globalAlpha = clamp(0.35 + puff * 0.6, 0, 1);
        ctx.strokeStyle = isDark ? 'rgba(240,246,238,0.72)' : 'rgba(120,112,92,0.44)';
        ctx.lineWidth = 0.85;
        ctx.fillStyle = isDark ? 'rgba(255,255,250,0.95)' : 'rgba(252,250,242,0.95)';
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + flower.phase * 0.04;
          const len = fluffScale * (0.74 + 0.28 * Math.sin(i * 2.37 + flower.index));
          const sx = Math.cos(a) * len;
          const sy = Math.sin(a) * len;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * radius * 0.18, Math.sin(a) * radius * 0.18);
          ctx.lineTo(sx, sy);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(sx, sy, 1.15, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = isDark ? '#7fae72' : '#5f8f55';
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.2, 0, TAU);
        ctx.fill();
      } else if (yellow <= 0.02) {
        ctx.fillStyle = isDark ? '#6f9a64' : '#5b864f';
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.2, 0, TAU);
        ctx.fill();
      }
    }

    function drawFlowerHead(flower, radius) {
      const kind = flower.kind;
      const bloomScale = smoothstep(0, 1, flower.bloom);
      if (bloomScale <= 0.02) {
        // Closed bud: small green/pink teardrop.
        ctx.fillStyle = isDark ? '#79a86d' : '#5a9254';
        ctx.beginPath();
        ctx.moveTo(0, -radius * 0.55);
        ctx.quadraticCurveTo(radius * 0.5, 0, 0, radius * 0.45);
        ctx.quadraticCurveTo(-radius * 0.5, 0, 0, -radius * 0.55);
        ctx.fill();
        return;
      }
      if (kind.dandelion) {
        drawDandelion(flower, radius, bloomScale);
        return;
      }
      if (kind.tulip) {
        const s = radius / 13;
        ctx.save();
        ctx.scale(s * (0.72 + 0.28 * bloomScale), s * (0.72 + 0.28 * bloomScale));
        const stroke = isDark ? 'rgba(25,30,22,0.22)' : 'rgba(96,82,64,0.18)';
        for (const side of [-1, 0, 1]) {
          ctx.save();
          ctx.translate(side * 4.4, side === 0 ? 0 : 1.5);
          ctx.rotate(side * 0.34);
          ctx.fillStyle = side === 0 ? shade(flower.color, 0.05) : shade(flower.color, side > 0 ? 0.08 : -0.06);
          ctx.beginPath();
          ctx.moveTo(0, 10);
          ctx.bezierCurveTo(-7.5, 4, -7, -10, 0, -15);
          ctx.bezierCurveTo(7, -10, 7.5, 4, 0, 10);
          ctx.closePath();
          ctx.fill();
          if (!isDark) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.fillStyle = isDark ? '#6f9a64' : '#4b844f';
        ctx.beginPath();
        ctx.ellipse(0, 10.5, 4.2, 2.6, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        return;
      }

      const n = kind.petals;
      const petalLen = radius * kind.petalLen * bloomScale;
      const petalW = radius * kind.petalW * (0.55 + 0.45 * bloomScale);
      const stroke = isDark ? 'rgba(25,30,22,0.2)' : 'rgba(96,82,64,0.14)';

      for (let ring = 0; ring < 2; ring++) {
        const inner = ring === 0;
        const count = inner ? n : n;
        const scale = inner ? 0.88 : 1;
        for (let i = 0; i < count; i++) {
          const a = (i / n) * TAU + flower.petalPhase + (inner ? Math.PI / n : 0);
          ctx.save();
          ctx.rotate(a);
          const jitter = 0.9 + 0.1 * Math.sin(i * 3.7 + flower.index);
          drawPetal(null, petalLen * scale * jitter, petalW * scale, kind.tip);
          ctx.globalAlpha = inner ? 0.92 : 1;
          ctx.fillStyle = inner ? shade(flower.color, inner ? -0.06 : 0.06) : flower.color;
          ctx.fill();
          if (!isDark) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 0.55;
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = kind.center;
      ctx.beginPath();
      ctx.arc(0, 0, radius * kind.centerR * (0.75 + 0.25 * bloomScale), 0, TAU);
      ctx.fill();
      if (kind.id === 'daisy' || kind.id === 'cosmos') {
        ctx.fillStyle = isDark ? 'rgba(90,60,20,0.35)' : 'rgba(130,82,12,0.28)';
        ctx.beginPath();
        ctx.arc(radius * 0.06, radius * 0.06, radius * kind.centerR * 0.45, 0, TAU);
        ctx.fill();
      }
    }

    function shade(hex, amount) {
      const s = hex.replace('#', '');
      const n = parseInt(s.length === 3 ? s.replace(/(.)/g, '$1$1') : s, 16);
      let r = (n >> 16) & 255;
      let g = (n >> 8) & 255;
      let b = n & 255;
      const f = amount < 0 ? 1 + amount : 1;
      const add = amount > 0 ? 255 * amount : 0;
      r = clamp(Math.round(r * f + add), 0, 255);
      g = clamp(Math.round(g * f + add), 0, 255);
      b = clamp(Math.round(b * f + add), 0, 255);
      return `rgb(${r},${g},${b})`;
    }

    function updateFlowers(dt, time) {
      for (const flower of flowers) {
        if (flower.growDelay > 0) {
          flower.growDelay -= dt;
        } else {
          flower.growth = Math.min(1, flower.growth + dt * flower.growthSpeed);
        }

        const grow = easeOut(flower.growth);
        const h = flower.height * grow;
        const topX = flower.x + flower.bend;
        const topY = vh + 1 - h;
        const distToHead = pointer.inside ? Math.hypot(topX - pointer.x, topY - pointer.y) : 9999;
        const nearHead = distToHead < 105;
        const nearStem = pointer.inside ? Math.hypot(flower.x - pointer.x, vh - h * 0.45 - pointer.y) < 130 : false;

        if (nearHead) {
          flower.touched = 1;
          flower.bloom = Math.min(1, flower.bloom + dt * 2.1);
        } else {
          const target = flower.touched > 0 ? 1 : 0.97;
          flower.bloom += (target - flower.bloom) * (1 - Math.exp(-dt * (flower.touched > 0 ? 1.4 : 0.95)));
          flower.touched = Math.max(0, flower.touched - dt * 0.02);
        }

        const targetBloom = flower.kind.dandelion && flower.bloom > 0.78 ? 1 : flower.bloom;
        const wind = windAt(time);
        const sway =
          Math.sin(time * 0.001 * flower.speed + flower.phase) * 0.1 * flower.flex +
          Math.sin(time * 0.001 * flower.speed * 0.53 + flower.phase * 1.6) * 0.05 * flower.flex;
        let targetBend = (flower.lean + wind * 0.45 * flower.flex + sway) * h;
        targetBend += pointerGust(flower.x, vh - h * 0.7, time, 34 * flower.flex);
        if (nearStem || nearHead) {
          const dx = flower.x + flower.bend / 2 - pointer.x;
          const dir = dx === 0 ? (pointer.vx >= 0 ? 1 : -1) : Math.sign(dx);
          const strength = nearHead ? 1 : 0.45;
          targetBend += dir * strength * (10 + Math.min(26, Math.abs(pointer.vx) * 0.04));
        }
        flower.bend += (targetBend - flower.bend) * (1 - Math.exp(-dt * 6.5));
        flower.headX = flower.x + flower.bend;
        flower.headY = vh + 1 - h;
        flower.headTilt = flower.bend * 0.0045;
        flower.headScale = 0.35 + 0.65 * smoothstep(0, 1, flower.growth);

        if (flower.kind.dandelion) {
          const canPuff = flower.bloom > 0.7;
          if (canPuff && flower.puff < 1) {
            if (!nearHead) flower.puff = Math.min(1, flower.puff + dt * 0.18);
            else flower.puff = Math.min(1, flower.puff + dt * 0.07);
          }
          if (canPuff && nearHead && flower.puff > 0.3) {
            const rate = 5.5 + Math.min(6, Math.abs(pointer.vx) * 0.014);
            flower.emit += dt * rate;
            while (flower.emit >= 1 && flower.puff > 0.08) {
              flower.emit -= 1;
              flower.puff = Math.max(0.04, flower.puff - 0.022);
              emitSeed(flower, time);
            }
          } else {
            flower.emit = 0;
          }
        }

        // Store for butterflies.
        flower._bloom = flower.bloom;
        flower._targetBloom = targetBloom;
      }
    }

    function drawFlowers(time, layer) {
      for (const flower of flowers) {
        if (layer === 'back' && flower.height > 66) continue;
        if (layer === 'front' && flower.height <= 66) continue;
        const grow = easeOut(flower.growth);
        if (grow <= 0.02) continue;
        const h = flower.height * grow;
        const baseX = flower.x;
        const baseY = vh + 2;
        const headX = flower.headX;
        const headY = flower.headY;
        const ctrlX = baseX + flower.bend * 0.28;
        const ctrlY = baseY - h * 0.58;
        const stemColor = isDark ? '#5f9a64' : '#3e7d48';
        const leafColor = isDark ? '#4d8b55' : '#3b7c47';

        ctx.strokeStyle = stemColor;
        ctx.lineWidth = Math.max(1.4, 2.1 * (0.6 + 0.4 * grow));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, headX, headY);
        ctx.stroke();

        const leafLen = clamp(flower.size * 1.35, 9, 21) * (0.4 + 0.6 * grow);
        const p1 = qPoint(baseX, baseY, ctrlX, ctrlY, headX, headY, 0.3 + 0.05 * Math.sin(flower.leafSeed));
        drawLeaf(p1.x, p1.y, Math.PI + 0.62 + flower.headTilt, leafLen, leafColor);
        const p2 = qPoint(baseX, baseY, ctrlX, ctrlY, headX, headY, 0.55);
        drawLeaf(p2.x, p2.y, Math.PI - 0.58 + flower.headTilt, leafLen * 0.84, leafColor);
        if (h > 62) {
          const p3 = qPoint(baseX, baseY, ctrlX, ctrlY, headX, headY, 0.42);
          drawLeaf(p3.x, p3.y, Math.PI + 0.56, leafLen * 0.65, leafColor);
        }

        ctx.save();
        ctx.translate(headX, headY);
        ctx.rotate(flower.headTilt + Math.sin(time * 0.001 + flower.phase) * 0.04);
        ctx.scale(flower.headScale, flower.headScale);
        drawFlowerHead(flower, flower.size);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }

    function emitSeed(flower, time) {
      if (seeds.length > 150) return;
      const a = Math.random() * TAU;
      const dist = flower.size * (0.5 + Math.random() * 0.6) * flower.headScale;
      const sx = flower.headX + Math.cos(a) * dist;
      const sy = flower.headY + Math.sin(a) * dist;
      const wind = windAt(time);
      seeds.push({
        x: sx,
        y: sy,
        vx: Math.cos(a) * (18 + Math.random() * 30) + wind * 28,
        vy: Math.sin(a) * (14 + Math.random() * 24) - 16 - Math.random() * 18,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 2.4,
        size: 1.05 + Math.random() * 0.55,
        life: 0,
        maxLife: 2.8 + Math.random() * 2.6,
        phase: Math.random() * TAU,
      });
    }

    function updateSeeds(dt, time) {
      const wind = windAt(time);
      for (let i = seeds.length - 1; i >= 0; i--) {
        const s = seeds[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          seeds.splice(i, 1);
          continue;
        }
        s.vx += (wind * 34 - s.vx) * dt * 0.7;
        s.vy += (-12 - s.vy) * dt * 0.55 + Math.sin(time * 0.002 + s.phase) * 4 * dt;
        if (pointer.inside) {
          const dx = s.x - pointer.x;
          const dy = s.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 120 && d > 0.01) {
            const f = (1 - d / 120) * 150 * dt;
            s.vx += (dx / d) * f + pointer.vx * 0.3 * dt;
            s.vy += (dy / d) * f + pointer.vy * 0.2 * dt;
          }
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        if (s.x < -30) s.x = vw + 25;
        else if (s.x > vw + 30) s.x = -25;
      }
    }

    function drawSeeds() {
      for (const s of seeds) {
        const t = s.life / s.maxLife;
        const alpha = (t < 0.12 ? t / 0.12 : 1 - smoothstep(0.72, 1, t)) * 0.9;
        if (alpha <= 0.01) continue;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = alpha;
        const fluff = isDark ? 'rgba(255,255,250,0.9)' : 'rgba(108,92,64,0.72)';
        ctx.strokeStyle = fluff;
        ctx.lineWidth = 0.8 * s.size;
        const len = 5.8 * s.size;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();
        for (let i = -2; i <= 2; i++) {
          const a = (i / 2) * 0.65;
          ctx.beginPath();
          ctx.moveTo(len, 0);
          ctx.lineTo(len + Math.cos(a) * 2.9 * s.size, Math.sin(a) * 2.9 * s.size);
          ctx.stroke();
        }
        ctx.fillStyle = isDark ? 'rgba(255,255,250,0.95)' : 'rgba(252,249,240,0.95)';
        ctx.strokeStyle = isDark ? 'rgba(120,110,90,0.5)' : 'rgba(108,92,64,0.55)';
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.arc(len, 0, 1.15 * s.size, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDark ? '#9c7c4e' : '#7c5f3c';
        ctx.beginPath();
        ctx.ellipse(-0.6, 0, 1.4 * s.size, 0.75 * s.size, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function updateMotes(dt, time) {
      const wind = windAt(time);
      for (const m of motes) {
        const t = time * 0.001;
        m.x += (wind * 11 + m.drift + Math.sin(t * m.speed + m.phase) * 8) * dt;
        m.y += (Math.sin(t * m.speed * 0.8 + m.phase * 1.3) * 4 - m.rise) * dt;
        if (pointer.inside) {
          const dx = m.x - pointer.x;
          const dy = m.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 150 && d > 0.01) {
            const f = (1 - d / 150) * (80 + Math.min(220, Math.abs(pointer.vx) * 0.18)) * dt;
            m.x += (dx / d) * f;
            m.y += (dy / d) * f;
          }
        }
        if (m.x < -20) m.x = vw + 15;
        else if (m.x > vw + 20) m.x = -15;
        if (m.y < vh - 360) m.y = vh - 20 - Math.random() * 30;
        if (m.y > vh + 10) m.y = vh - 60 - Math.random() * 120;
      }
    }

    function drawMotes(time) {
      for (const m of motes) {
        const twinkle = 0.65 + 0.35 * Math.sin(time * 0.0015 * m.speed + m.phase);
        const alpha = m.alpha * twinkle;
        const col = isDark ? '255,246,204' : '203,154,42';
        ctx.fillStyle = `rgba(${col},${(alpha * 0.32).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 2.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, TAU);
        ctx.fill();
      }
    }

    function pickFlowerTarget() {
      const bloomed = flowers.filter((f) => f.growth > 0.45 && f.bloom > 0.35);
      if (!bloomed.length) return null;
      return bloomed[Math.floor(Math.random() * bloomed.length)];
    }

    function makeWaypoint(bf) {
      return {
        x: clamp(bf.x + (Math.random() - 0.5) * vw * 0.5, 40, vw - 40),
        y: clamp(vh - 70 - Math.random() * Math.min(260, vh * 0.34), 60, vh - 60),
        flower: null,
      };
    }

    function chooseTarget(bf) {
      if (Math.random() < 0.58) {
        const flower = pickFlowerTarget();
        if (flower) {
          bf.target = { x: flower.headX, y: flower.headY, flower };
          return;
        }
      }
      bf.target = makeWaypoint(bf);
    }

    function updateButterflies(dt, time) {
      for (const bf of butterflies) {
        bf.flap += dt * (bf.state === 'rest' ? 5 : 22);
        if (pointer.inside) {
          const dx = bf.x - pointer.x;
          const dy = bf.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 82 && d > 0.01) {
            if (bf.state === 'rest') {
              bf.state = 'fly';
              bf.rest = 0;
              bf.target = null;
              bf.vx += (dx / d) * 120;
              bf.vy += (dy / d) * 90 - 20;
            } else {
              const f = (1 - d / 82) * 260;
              bf.vx += (dx / d) * f * dt;
              bf.vy += (dy / d) * f * dt;
            }
          }
        }

        if (bf.state === 'rest') {
          const flower = bf.target && bf.target.flower;
          if (!flower || flower.growth < 0.4 || flower.bloom < 0.25) {
            bf.state = 'fly';
            bf.target = null;
          } else {
            bf.x = flower.headX + 1.5;
            bf.y = flower.headY - flower.size * 0.55 * flower.headScale - 2;
            bf.angle = -Math.PI / 2 + flower.headTilt;
            bf.rest -= dt;
            if (bf.rest <= 0) {
              bf.state = 'fly';
              bf.target = null;
            }
            continue;
          }
        }

        if (!bf.target) chooseTarget(bf);
        if (bf.target && bf.target.flower) {
          bf.target.x = bf.target.flower.headX;
          bf.target.y = bf.target.flower.headY - bf.target.flower.size * 0.55 * bf.target.flower.headScale;
        }
        if (bf.target && Math.random() < dt * 0.06) chooseTarget(bf);

        const tx = bf.target ? bf.target.x : vw / 2;
        const ty = bf.target ? bf.target.y : vh / 2;
        let dx = tx - bf.x;
        let dy = ty - bf.y;
        const dist = Math.hypot(dx, dy) || 1;
        const wobble = Math.sin(time * 0.004 + bf.phase) * 30;
        const desiredX = (dx / dist) * bf.speed - (dy / dist) * wobble * 0.35;
        const desiredY = (dy / dist) * bf.speed + (dx / dist) * wobble * 0.35;
        bf.vx += (desiredX - bf.vx) * Math.min(1, dt * 2.2);
        bf.vy += (desiredY - bf.vy) * Math.min(1, dt * 2.2);
        bf.x += bf.vx * dt;
        bf.y += bf.vy * dt;
        bf.x = clamp(bf.x, 16, vw - 16);
        bf.y = clamp(bf.y, 60, vh - 30);
        if (Math.hypot(bf.vx, bf.vy) > 4) bf.angle = Math.atan2(bf.vy, bf.vx) + Math.PI / 2;

        if (bf.target && bf.target.flower && dist < 9) {
          bf.state = 'rest';
          bf.rest = 2.5 + Math.random() * 4.5;
        } else if (bf.target && !bf.target.flower && dist < 22) {
          bf.target = null;
        }
      }
    }

    function drawButterflies(time) {
      for (const bf of butterflies) {
        const spread = bf.state === 'rest' ? 0.35 + 0.65 * Math.abs(Math.sin(bf.flap * 0.35)) : 0.25 + 0.75 * Math.abs(Math.sin(bf.flap));
        ctx.save();
        ctx.translate(bf.x, bf.y);
        ctx.rotate(bf.angle);
        ctx.scale(bf.scale, bf.scale);
        ctx.globalAlpha = 0.9;
        const wingColor = bf.color;
        const edge = isDark ? 'rgba(18,18,18,0.38)' : 'rgba(60,40,20,0.28)';
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side * spread, 1);
          ctx.fillStyle = wingColor;
          ctx.strokeStyle = edge;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(3, -7, 10, -8, 10.5, -2.5);
          ctx.bezierCurveTo(10.6, 0.6, 6, 1.8, 0, 1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, 0.8);
          ctx.bezierCurveTo(4, 1.8, 7.2, 4.2, 6.2, 6.4);
          ctx.bezierCurveTo(5, 8.2, 2, 6.2, 0, 2.2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(6.3, -4.1, 1.2, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = isDark ? '#2a2520' : '#2d2620';
        ctx.beginPath();
        ctx.ellipse(0, 1.2, 1.1, 4.2, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = isDark ? '#2a2520' : '#2d2620';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(-0.5, -2.8);
        ctx.quadraticCurveTo(-2.2, -5.6, -3.4, -5.2);
        ctx.moveTo(0.5, -2.8);
        ctx.quadraticCurveTo(2.2, -5.6, 3.4, -5.2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function drawBackGrass(time) {
      for (const blade of blades) if (!blade.front) drawBlade(blade, time);
    }

    function drawFrontGrass(time) {
      for (const blade of blades) if (blade.front) drawBlade(blade, time);
    }

    function frame(now) {
      if (!active) return;
      rafId = requestAnimationFrame(frame);
      if (hiddenPaused) {
        lastFrame = now;
        return;
      }
      if (!lastFrame) lastFrame = now;
      const rawDt = Math.max(0, (now - lastFrame) / 1000);
      lastFrame = now;
      const dt = Math.min(0.05, rawDt);
      elapsed += Math.min(rawDt, 0.25);
      isDark = detectDark();

      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      const nextDpr = Math.min(2, window.devicePixelRatio || 1);
      if (nextW !== vw || nextH !== vh || nextDpr !== dpr) {
        vw = nextW;
        vh = nextH;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(vw * dpr));
        canvas.height = Math.max(1, Math.round(vh * dpr));
        buildGarden();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, vw, vh);

      updatePointer(dt, now);
      drawGround();
      drawBackGrass(now);
      updateFlowers(dt, now);
      updateSeeds(dt, now);
      updateButterflies(dt, now);
      updateMotes(dt, now);

      drawFlowers(now, 'back');
      drawFrontGrass(now);
      drawFlowers(now, 'front');
      drawMotes(now);
      drawSeeds();
      drawButterflies(now);
    }

    function onPointerMove(event) {
      const now = performance.now();
      const dt = Math.max(0.008, (now - (pointer.lastTime || now)) / 1000);
      const nx = event.clientX;
      const ny = event.clientY;
      if (pointer.inside) {
        const vx = clamp((nx - pointer.x) / dt, -1800, 1800);
        const vy = clamp((ny - pointer.y) / dt, -1800, 1800);
        pointer.vx = lerp(pointer.vx, vx, 0.3);
        pointer.vy = lerp(pointer.vy, vy, 0.3);
      } else {
        pointer.vx = 0;
        pointer.vy = 0;
      }
      pointer.x = nx;
      pointer.y = ny;
      pointer.lastTime = now;
      pointer.inside = true;
    }

    function onPointerLeave() {
      pointer.inside = false;
      pointer.vx = 0;
      pointer.vy = 0;
    }

    function onVisibilityChange() {
      hiddenPaused = document.hidden;
      if (!hiddenPaused) lastFrame = 0;
    }

    function addListeners() {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onPointerLeave);
      window.addEventListener('blur', onPointerLeave);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      blades = [];
      flowers = [];
      motes = [];
      butterflies = [];
      seeds = [];
      pointer.inside = false;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.x = -9999;
      pointer.y = -9999;
      pointer.lastTime = 0;
      hiddenPaused = false;
      elapsed = 0;
    }

    function start() {
      active = true;
      canvas.hidden = false;
      lastFrame = 0;
      hiddenPaused = document.hidden;
      addListeners();
      rafId = requestAnimationFrame((now) => {
        vw = window.innerWidth;
        vh = window.innerHeight;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(vw * dpr));
        canvas.height = Math.max(1, Math.round(vh * dpr));
        buildGarden();
        lastFrame = now;
        frame(now);
      });
    }

    function stop() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      removeListeners();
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

  globalThis.SzkopulPPSpring = { create };
})();

/* szkopul++ — New Year's Eve fireworks for the home page.
 * Pitch-black night sky rendered behind the home content, with automatic
 * rockets, several burst shapes, lingering trails and click-to-launch.
 * Classic script: sets globalThis.SzkopulPPFireworks = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const PALETTE = [
    [255, 198, 92],
    [255, 92, 104],
    [255, 118, 184],
    [116, 220, 255],
    [126, 255, 166],
    [194, 144, 255],
    [255, 255, 255],
    [255, 148, 64],
    [122, 170, 255],
  ];

  const MAX_PARTICLES = 1900;

  function rgba(color, alpha) {
    return `rgba(${color[0]},${color[1]},${color[2]},${alpha.toFixed(3)})`;
  }

  function jitterColor(color, amount) {
    const d = (Math.random() - 0.5) * 2 * amount;
    return [
      clamp(Math.round(color[0] + d), 0, 255),
      clamp(Math.round(color[1] + d * 0.7), 0, 255),
      clamp(Math.round(color[2] + d * 0.8), 0, 255),
    ];
  }

  function create(canvas) {
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { setEnabled() {} };

    const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    let active = false;
    let wanted = false;
    let rafId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let nextLaunch = 0;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let hiddenPaused = false;

    let rockets = [];
    let particles = [];
    let flashes = [];

    function resizeCanvas() {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
    }

    function paintNight() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    function spawnParticle(x, y, vx, vy, color, life, size, gravity, drag, kind) {
      if (particles.length >= MAX_PARTICLES) {
        particles.shift();
      }
      particles.push({
        x,
        y,
        px: x,
        py: y,
        vx,
        vy,
        color,
        life: 0,
        maxLife: life,
        size,
        gravity,
        drag,
        kind,
        flicker: Math.random() * TAU,
      });
    }

    function addFlash(x, y, color, radius) {
      flashes.push({ x, y, color, radius, life: 0, maxLife: 0.34 });
    }

    function burstAt(x, y, color, type) {
      const scale = clamp(Math.max(vw, vh) / 900, 0.72, 1.35);
      addFlash(x, y, color, (type === 'ring' ? 80 : 95) * scale);
      const baseSpeed = rand(150, 235) * scale;

      if (type === 'ring') {
        const count = Math.round(86 * clamp(vw / 1200, 0.8, 1.25));
        const tilt = rand(-0.55, 0.55);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU;
          const speed = baseSpeed * rand(0.96, 1.05);
          const ex = Math.cos(a) * speed;
          const ey = Math.sin(a) * speed;
          const vx = ex * Math.cos(tilt) - ey * Math.sin(tilt);
          const vy = ex * Math.sin(tilt) + ey * Math.cos(tilt);
          spawnParticle(x, y, vx, vy, jitterColor(color, 22), rand(1.25, 1.65), rand(1.4, 2.3), 62, 1.15, 'ring');
        }
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * TAU;
          const speed = baseSpeed * rand(0.18, 0.42);
          spawnParticle(x, y, Math.cos(a) * speed, Math.sin(a) * speed, jitterColor(color, 26), rand(0.7, 1.1), rand(1, 1.6), 50, 1.4, 'ring');
        }
        return;
      }

      if (type === 'willow') {
        const count = 104;
        const gold = [255, 204, 104];
        for (let i = 0; i < count; i++) {
          const a = Math.random() * TAU;
          const speed = baseSpeed * rand(0.45, 0.95);
          const c = Math.random() < 0.72 ? jitterColor(gold, 18) : jitterColor(color, 22);
          spawnParticle(
            x,
            y,
            Math.cos(a) * speed,
            Math.sin(a) * speed - rand(4, 26),
            c,
            rand(2.1, 3.15),
            rand(1.25, 2.05),
            rand(86, 118),
            1.0,
            'willow'
          );
        }
        return;
      }

      if (type === 'chrysanthemum') {
        const inner = [255, 255, 255];
        for (let layer = 0; layer < 2; layer++) {
          const count = layer === 0 ? 98 : 64;
          const speedMin = layer === 0 ? 0.52 : 0.22;
          const speedMax = layer === 0 ? 1.0 : 0.55;
          const c = layer === 0 ? color : inner;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * TAU + rand(-0.08, 0.08);
            const speed = baseSpeed * rand(speedMin, speedMax);
            spawnParticle(
              x,
              y,
              Math.cos(a) * speed,
              Math.sin(a) * speed,
              jitterColor(c, layer === 0 ? 22 : 8),
              rand(1.35, 1.95),
              rand(1.35, 2.25),
              rand(58, 84),
              1.2,
              'chrysanthemum'
            );
          }
        }
        return;
      }

      // Peony: full round burst with a bright inner core.
      const count = 112;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const speed = baseSpeed * Math.pow(Math.random(), 0.55) * rand(0.45, 1.02);
        const c = Math.random() < 0.16 ? [255, 250, 235] : jitterColor(color, 26);
        spawnParticle(
          x,
          y,
          Math.cos(a) * speed,
          Math.sin(a) * speed,
          c,
          rand(1.2, 1.9),
          rand(1.25, 2.15),
          rand(56, 82),
          1.24,
          'peony'
        );
      }
    }

    function launchRocket(originX, targetY) {
      const x = clamp(originX === undefined ? rand(vw * 0.1, vw * 0.9) : originX, 18, vw - 18);
      const floor = vh + 8;
      const ty = clamp(targetY === undefined ? rand(vh * 0.14, vh * 0.48) : targetY, 48, vh * 0.64);
      const gravity = 560;
      const rise = Math.max(60, floor - ty);
      const vy = -Math.sqrt(2 * gravity * rise);
      rockets.push({
        x,
        y: floor,
        px: x,
        py: floor,
        vx: rand(-24, 24),
        vy,
        gravity,
        targetY: ty,
        color: pick(PALETTE),
        type: pick(['peony', 'peony', 'ring', 'willow', 'chrysanthemum']),
        trail: 0,
      });
    }

    function spawnRocketSpark(rocket) {
      if (particles.length >= MAX_PARTICLES) return;
      const color = rocket.color;
      const c = Math.random() < 0.55 ? [255, 214, 150] : jitterColor(color, 30);
      const x = rocket.x + rand(-1.5, 1.5);
      const y = rocket.y + rand(-1, 3);
      particles.push({
        x,
        y,
        px: x,
        py: y,
        vx: rand(-22, 22) - rocket.vx * 0.18,
        vy: rand(18, 66),
        color: c,
        life: 0,
        maxLife: rand(0.32, 0.62),
        size: rand(0.8, 1.45),
        gravity: 42,
        drag: 2.4,
        kind: 'spark',
        flicker: Math.random() * TAU,
      });
    }

    function updateRockets(dt) {
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.px = r.x;
        r.py = r.y;
        r.vy += r.gravity * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.trail += dt;
        while (r.trail >= 0.016) {
          r.trail -= 0.016;
          spawnRocketSpark(r);
        }
        if (r.vy >= -26 || r.y <= r.targetY) {
          burstAt(r.x, r.y, r.color, r.type);
          rockets.splice(i, 1);
        }
      }
    }

    function updateParticles(dt, time) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.px = p.x;
        p.py = p.y;
        const drag = Math.exp(-p.drag * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > vh + 20 && p.kind !== 'spark') {
          particles.splice(i, 1);
        }
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        flashes[i].life += dt;
        if (flashes[i].life >= flashes[i].maxLife) flashes.splice(i, 1);
      }
    }

    function drawFlashes() {
      for (const f of flashes) {
        const t = f.life / f.maxLife;
        const alpha = Math.pow(1 - t, 2) * 0.46;
        if (alpha <= 0.005) continue;
        const radius = f.radius * (0.45 + t * 0.95);
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, radius);
        g.addColorStop(0, rgba(f.color, alpha));
        g.addColorStop(0.35, rgba(f.color, alpha * 0.4));
        g.addColorStop(1, rgba(f.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, radius, 0, TAU);
        ctx.fill();
      }
    }

    function drawParticles() {
      ctx.lineCap = 'round';
      for (const p of particles) {
        const t = p.life / p.maxLife;
        let alpha = Math.pow(1 - t, 0.85) * 0.96;
        if (p.kind === 'willow') {
          alpha *= 0.88 + 0.12 * Math.sin(p.life * 18 + p.flicker);
        } else if (t > 0.66) {
          alpha *= 0.62 + 0.38 * Math.sin(p.life * 34 + p.flicker);
        }
        if (alpha <= 0.015) continue;
        const { x, y, px, py } = p;
        const width = p.size * (0.72 + (1 - t) * 0.82);
        if (p.kind === 'spark') {
          ctx.strokeStyle = rgba(p.color, alpha * 0.9);
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();
          continue;
        }
        const dx = x - px;
        const dy = y - py;
        const speed = Math.hypot(dx, dy);
        const trail = clamp(speed * 0.014, 0, 15);
        const nx = speed > 0.001 ? dx / speed : 0;
        const ny = speed > 0.001 ? dy / speed : 0;
        ctx.strokeStyle = rgba(p.color, alpha);
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x - nx * trail, y - ny * trail);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (t < 0.22) {
          ctx.fillStyle = rgba([255, 252, 240], alpha * 0.6);
          ctx.beginPath();
          ctx.arc(x, y, width * 0.5, 0, TAU);
          ctx.fill();
        }
      }
    }

    function drawRockets() {
      ctx.lineCap = 'round';
      for (const r of rockets) {
        const dx = r.x - r.px;
        const dy = r.y - r.py;
        ctx.strokeStyle = 'rgba(255, 244, 214, 0.95)';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(r.px - dx * 1.3, r.py - dy * 1.3);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.beginPath();
        ctx.arc(r.x, r.y, 1.9, 0, TAU);
        ctx.fill();
      }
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

      if (window.innerWidth !== vw || window.innerHeight !== vh) {
        resizeCanvas();
        paintNight();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(0, 0, vw, vh);

      if (elapsed >= nextLaunch) {
        launchRocket();
        if (Math.random() < 0.2) launchRocket();
        nextLaunch = elapsed + rand(0.42, 0.9);
      }

      updateRockets(dt);
      updateParticles(dt, now);

      ctx.globalCompositeOperation = 'lighter';
      drawFlashes();
      drawParticles();
      drawRockets();
      ctx.globalCompositeOperation = 'source-over';
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button > 0) return;
      const x = event.clientX;
      const y = event.clientY;
      if (x < 0 || y < 0 || x > vw || y > vh) return;
      const targetY = y < vh * 0.66 ? y : rand(vh * 0.16, vh * 0.44);
      launchRocket(x, targetY);
    }

    function onVisibilityChange() {
      hiddenPaused = document.hidden;
      if (!hiddenPaused) lastFrame = 0;
    }

    function addListeners() {
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      rockets = [];
      particles = [];
      flashes = [];
      elapsed = 0;
      nextLaunch = 0;
      hiddenPaused = false;
    }

    function start() {
      active = true;
      canvas.hidden = false;
      hiddenPaused = document.hidden;
      resizeCanvas();
      paintNight();
      resetState();
      addListeners();
      const openingColor = pick(PALETTE);
      burstAt(vw * rand(0.22, 0.34), vh * rand(0.2, 0.34), openingColor, 'chrysanthemum');
      burstAt(vw * rand(0.64, 0.78), vh * rand(0.18, 0.34), pick(PALETTE), 'peony');
      burstAt(vw * rand(0.43, 0.57), vh * rand(0.13, 0.23), pick(PALETTE), 'ring');
      launchRocket(vw * 0.5, vh * 0.27);
      nextLaunch = elapsed + 0.28;
      lastFrame = 0;
      rafId = requestAnimationFrame(frame);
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

  globalThis.SzkopulPPFireworks = { create };
})();

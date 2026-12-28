/* szkopul++ — New Year's Eve fireworks for the home page.
 * Transparent canvas over the pitch-black New Year theme: automatic rockets,
 * several burst shapes, lingering trails, cursor sparkler trail, click-to-launch
 * rockets and drag-to-burst fireworks.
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

    function clearCanvas() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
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

    function launchRocket(originX, targetY, flightTime) {
      const x = clamp(originX === undefined ? rand(vw * 0.1, vw * 0.9) : originX, 18, vw - 18);
      const floor = vh + 8;
      const ty = clamp(targetY === undefined ? rand(vh * 0.14, vh * 0.48) : targetY, 48, vh - 60);
      const gravity = 560;
      const flight = flightTime || rand(1.0, 1.38);
      const vy = (ty - floor - 0.5 * gravity * flight * flight) / flight;
      rockets.push({
        x,
        y: floor,
        px: x,
        py: floor,
        vx: rand(-24, 24),
        vy,
        gravity,
        flight,
        age: 0,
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
        r.age += dt;
        r.trail += dt;
        while (r.trail >= 0.016) {
          r.trail -= 0.016;
          spawnRocketSpark(r);
        }
        if (r.age >= r.flight) {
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
        if (p.kind === 'spark' || p.kind === 'sparkler') {
          if (p.kind === 'sparkler') alpha *= 0.82 + 0.18 * Math.sin(p.life * 46 + p.flicker);
          ctx.strokeStyle = rgba(p.color, alpha * 0.95);
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();
          if (p.kind === 'sparkler' && t < 0.6) {
            ctx.fillStyle = rgba([255, 252, 235], alpha * 0.7);
            ctx.beginPath();
            ctx.arc(x, y, width * 0.45, 0, TAU);
            ctx.fill();
          }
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

    const warmSparks = [
      [255, 238, 184],
      [255, 204, 112],
      [255, 250, 232],
      [255, 172, 86],
    ];

    const pointerState = {
      x: 0,
      y: 0,
      lastX: 0,
      lastY: 0,
      lastTime: 0,
      vx: 0,
      vy: 0,
      down: false,
      id: null,
      startX: 0,
      startY: 0,
      dragDist: 0,
      lastEmit: 0,
    };

    function emitSparkler(x, y, vx, vy, count, colored) {
      for (let i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) return;
        const c = colored ? jitterColor(pick(PALETTE), 26) : pick(warmSparks);
        const a = Math.random() * TAU;
        const sp = rand(8, colored ? 86 : 48);
        const spawnX = x + rand(-2.5, 2.5);
        const spawnY = y + rand(-2.5, 2.5);
        particles.push({
          x: spawnX,
          y: spawnY,
          px: spawnX,
          py: spawnY,
          vx: -vx * rand(0.04, 0.13) + Math.cos(a) * sp,
          vy: -vy * rand(0.04, 0.13) + Math.sin(a) * sp - rand(4, 26),
          color: c,
          life: 0,
          maxLife: rand(0.26, 0.62),
          size: rand(0.85, 1.55),
          gravity: 48,
          drag: 2.2,
          kind: 'sparkler',
          flicker: Math.random() * TAU,
        });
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
        clearCanvas();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, 0, vw, vh);

      // Holding the pointer down keeps a sparkler burning at the cursor.
      if (pointerState.down && now - pointerState.lastEmit > 34) {
        pointerState.lastEmit = now;
        emitSparkler(pointerState.x, pointerState.y, 0, 0, 2, true);
      }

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
      const now = performance.now();
      pointerState.down = true;
      pointerState.id = event.pointerId;
      pointerState.startX = x;
      pointerState.startY = y;
      pointerState.x = x;
      pointerState.y = y;
      pointerState.vx = 0;
      pointerState.vy = 0;
      pointerState.dragDist = 0;
      pointerState.lastEmit = now;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + rand(-0.2, 0.2);
        const sp = rand(28, 70);
        emitSparkler(x, y, -Math.cos(a) * sp * 0.25, -Math.sin(a) * sp * 0.25, 1, true);
      }
    }

    function onPointerMove(event) {
      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;
      const moved = Math.hypot(x - pointerState.lastX, y - pointerState.lastY);
      if (pointerState.lastTime > 0) {
        const pdt = Math.max(8, now - pointerState.lastTime) / 1000;
        pointerState.vx = clamp((x - pointerState.lastX) / pdt, -1700, 1700);
        pointerState.vy = clamp((y - pointerState.lastY) / pdt, -1700, 1700);
      } else {
        pointerState.vx = 0;
        pointerState.vy = 0;
      }
      pointerState.x = x;
      pointerState.y = y;
      pointerState.lastX = x;
      pointerState.lastY = y;
      pointerState.lastTime = now;
      if (pointerState.down && event.pointerId === pointerState.id) {
        pointerState.dragDist += moved;
      }
      if (now - pointerState.lastEmit > (pointerState.down ? 18 : 26) && (moved > 0.8 || pointerState.down)) {
        pointerState.lastEmit = now;
        const count = pointerState.down ? 3 : moved > 16 ? 2 : 1;
        emitSparkler(x, y, pointerState.vx, pointerState.vy, count, pointerState.down);
      }
    }

    function finishPointer(event) {
      if (!pointerState.down) return;
      if (event && event.pointerId !== undefined && pointerState.id !== null && event.pointerId !== pointerState.id) return;
      const wasDrag = pointerState.dragDist > 34;
      const x = clamp(event && typeof event.clientX === 'number' ? event.clientX : pointerState.x, 18, vw - 18);
      const y = clamp(event && typeof event.clientY === 'number' ? event.clientY : pointerState.y, 26, vh - 26);
      pointerState.down = false;
      pointerState.id = null;
      if (wasDrag) {
        const color = pick(PALETTE);
        const type = pick(['peony', 'ring', 'willow', 'chrysanthemum']);
        burstAt(x, y, color, type);
        if (pointerState.dragDist > 130) {
          addFlash(x, y, jitterColor(color, 30), 105);
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * TAU;
            const sp = rand(70, 160);
            spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, pick(warmSparks), rand(0.5, 1.0), rand(1.1, 1.9), 70, 1.6, 'peony');
          }
        }
      } else {
        launchRocket(x, y, 0.62);
      }
    }

    function onPointerUp(event) {
      finishPointer(event);
    }

    function onPointerCancel(event) {
      if (!pointerState.down) return;
      if (event && event.pointerId !== undefined && pointerState.id !== null && event.pointerId !== pointerState.id) return;
      pointerState.down = false;
      pointerState.id = null;
    }

    function onVisibilityChange() {
      hiddenPaused = document.hidden;
      if (!hiddenPaused) lastFrame = 0;
    }

    function addListeners() {
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('pointercancel', onPointerCancel, { passive: true });
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      rockets = [];
      particles = [];
      flashes = [];
      elapsed = 0;
      nextLaunch = 0;
      hiddenPaused = false;
      pointerState.down = false;
      pointerState.id = null;
      pointerState.lastTime = 0;
      pointerState.dragDist = 0;
      pointerState.vx = 0;
      pointerState.vy = 0;
    }

    function start() {
      active = true;
      canvas.hidden = false;
      hiddenPaused = document.hidden;
      resizeCanvas();
      clearCanvas();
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

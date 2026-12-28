/* szkopul++ — interactive summer soap bubbles for the home page.
 * Translucent iridescent bubbles drift upward from the bottom, react to the
 * pointer and pop with a small splash when clicked.
 * Classic script: sets globalThis.SzkopulPPSummer = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);

  const IRIDESCENT_DARK = [
    'rgba(255,138,208,',
    'rgba(116,226,255,',
    'rgba(255,238,158,',
    'rgba(184,154,255,',
    'rgba(142,255,206,',
  ];
  const IRIDESCENT_LIGHT = [
    'rgba(224,64,156,',
    'rgba(14,165,233,',
    'rgba(202,138,4,',
    'rgba(124,58,237,',
    'rgba(5,150,105,',
  ];

  function create(canvas) {
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { setEnabled() {} };

    const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const root = document.documentElement;

    let active = false;
    let wanted = false;
    let rafId = 0;
    let lastFrame = 0;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let isDark = false;
    let hiddenPaused = false;

    let bubbles = [];
    let drops = [];
    let rings = [];
    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      inside: false,
      lastX: 0,
      lastY: 0,
      lastTime: 0,
    };

    function createBubble(initial) {
      const depth = rand(0.35, 1);
      const r = 5 + depth * depth * 26;
      return {
        x: rand(-10, vw + 10),
        y: initial ? rand(-20, vh + 20) : vh + r + rand(5, 160),
        r,
        depth,
        speed: 12 + depth * 34,
        phase: rand(0, TAU),
        swayPhase: rand(0, TAU),
        swaySpeed: rand(0.00055, 0.00135),
        swayAmp: rand(10, 30) * (0.6 + depth * 0.6),
        vx: 0,
        vy: 0,
        alpha: 0.42 + depth * 0.42,
        hueOffset: rand(0, TAU),
        wobble: rand(0, TAU),
      };
    }

    function buildBubbles() {
      bubbles = [];
      drops = [];
      rings = [];
      const count = clamp(Math.round(vw / 58), 14, 40);
      for (let i = 0; i < count; i++) bubbles.push(createBubble(true));
      bubbles.sort((a, b) => a.depth - b.depth);
    }

    function popBubble(index, forceX, forceY) {
      const b = bubbles[index];
      if (!b) return;
      bubbles.splice(index, 1);
      rings.push({ x: b.x, y: b.y, r: b.r * 0.72, life: 0, maxLife: 0.42, color: b.depth > 0.7 ? 'rgba(235,250,255,' : 'rgba(120,210,240,' });
      const count = Math.round(5 + b.r * 0.45);
      const dirX = forceX === undefined ? 0 : forceX;
      const dirY = forceY === undefined ? 0 : forceY;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const sp = rand(24, 105) * (0.75 + b.depth * 0.5);
        drops.push({
          x: b.x + Math.cos(a) * b.r * 0.5,
          y: b.y + Math.sin(a) * b.r * 0.5,
          vx: Math.cos(a) * sp + dirX * 0.18,
          vy: Math.sin(a) * sp + dirY * 0.18 - rand(12, 48),
          r: rand(0.9, 2.5),
          life: 0,
          maxLife: rand(0.32, 0.72),
          color: b.depth > 0.7 ? 'rgba(230,248,255,' : 'rgba(97,194,228,',
        });
      }
      // Keep the population steady; a fresh bubble enters from below.
      bubbles.push(createBubble(false));
    }

    function updatePointer(dt, time) {
      if (!pointer.inside) return;
      const idle = time - pointer.lastTime;
      if (idle > 160) {
        pointer.vx *= Math.exp(-dt * 8);
        pointer.vy *= Math.exp(-dt * 8);
      }
    }

    function updateBubbles(dt, time) {
      const t = time * 0.001;
      const wind = Math.sin(t * 0.37) * 8 + Math.sin(t * 0.91 + 1.2) * 4;
      for (const b of bubbles) {
        const sway = Math.sin(time * b.swaySpeed + b.swayPhase) * b.swayAmp;
        b.x += (wind * (0.5 + b.depth * 0.6) + sway) * dt;
        b.y -= b.speed * dt;

        if (pointer.inside) {
          const dx = b.x - pointer.x;
          const dy = b.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          const reach = 90 + b.r * 2.2;
          if (dist < reach && dist > 0.01) {
            const f = Math.pow(1 - dist / reach, 2);
            const push = (120 + Math.min(220, Math.abs(pointer.vx) * 0.22)) * f * dt;
            b.vx += (dx / dist) * push + pointer.vx * 0.05 * f * dt;
            b.vy += (dy / dist) * push + pointer.vy * 0.05 * f * dt;
          }
        }

        b.vx *= Math.exp(-dt * 1.5);
        b.vy *= Math.exp(-dt * 1.5);
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.x < -b.r * 2.5) b.x = vw + b.r * 2;
        else if (b.x > vw + b.r * 2.5) b.x = -b.r * 2;
        if (b.y < -b.r - 20) {
          Object.assign(b, createBubble(false));
          b.y = vh + b.r + rand(5, 80);
        } else if (b.y > vh + 320) {
          b.y = vh + b.r + rand(10, 120);
        }
        b.wobble += dt * (4 + b.depth * 5);
      }

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life += dt;
        if (d.life >= d.maxLife) {
          drops.splice(i, 1);
          continue;
        }
        d.vy += 170 * dt;
        d.vx *= Math.exp(-dt * 1.8);
        d.vy *= Math.exp(-dt * 0.8);
        d.x += d.vx * dt;
        d.y += d.vy * dt;
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life += dt;
        if (r.life >= r.maxLife) rings.splice(i, 1);
      }
    }

    function drawBubble(b, time) {
      const r = b.r;
      const alpha = b.alpha;
      const grad = ctx.createRadialGradient(
        b.x - r * 0.32,
        b.y - r * 0.38,
        r * 0.08,
        b.x,
        b.y,
        r
      );
      if (isDark) {
        grad.addColorStop(0, `rgba(255,255,255,${(alpha * 0.05).toFixed(3)})`);
        grad.addColorStop(0.58, `rgba(142,215,255,${(alpha * 0.08).toFixed(3)})`);
        grad.addColorStop(0.88, `rgba(182,150,255,${(alpha * 0.22).toFixed(3)})`);
        grad.addColorStop(1, `rgba(255,236,252,${(alpha * 0.48).toFixed(3)})`);
      } else {
        grad.addColorStop(0, `rgba(255,255,255,${(alpha * 0.06).toFixed(3)})`);
        grad.addColorStop(0.56, `rgba(80,190,235,${(alpha * 0.12).toFixed(3)})`);
        grad.addColorStop(0.88, `rgba(124,150,255,${(alpha * 0.26).toFixed(3)})`);
        grad.addColorStop(1, `rgba(10,132,184,${(alpha * 0.46).toFixed(3)})`);
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, TAU);
      ctx.fill();

      // Iridescent rim arcs that slowly drift as the bubble wobbles.
      const arcs = isDark ? IRIDESCENT_DARK : IRIDESCENT_LIGHT;
      ctx.lineCap = 'round';
      const rot = time * 0.00035 + b.hueOffset;
      for (let i = 0; i < 3; i++) {
        const start = rot + i * (TAU / 3) + Math.sin(b.wobble + i) * 0.12;
        const span = 0.72 + 0.22 * Math.sin(rot * 1.7 + i);
        ctx.strokeStyle = arcs[(i + Math.floor(b.hueOffset)) % arcs.length] + (alpha * (isDark ? 0.62 : 0.55)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(0.85, r * 0.1);
        ctx.beginPath();
        ctx.arc(b.x, b.y, r * 0.9, start, start + span);
        ctx.stroke();
      }

      ctx.strokeStyle = isDark
        ? `rgba(240,248,255,${(alpha * 0.28).toFixed(3)})`
        : `rgba(6,118,164,${(alpha * 0.34).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.75, r * 0.045);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r - 0.5, 0, TAU);
      ctx.stroke();

      // Soft highlight.
      ctx.save();
      ctx.translate(b.x - r * 0.37, b.y - r * 0.4);
      ctx.rotate(-0.62);
      ctx.fillStyle = `rgba(255,255,255,${(alpha * (isDark ? 0.72 : 0.58)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.3, r * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = `rgba(255,255,255,${(alpha * (isDark ? 0.55 : 0.45)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(b.x + r * 0.45, b.y + r * 0.42, Math.max(0.7, r * 0.07), 0, TAU);
      ctx.fill();
    }

    function drawEffects() {
      for (const r of rings) {
        const t = r.life / r.maxLife;
        const rad = r.r + t * r.r * 0.9;
        const alpha = Math.pow(1 - t, 1.5) * 0.55;
        ctx.strokeStyle = r.color + alpha.toFixed(3) + ')';
        ctx.lineWidth = Math.max(0.8, 2.1 * (1 - t));
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, TAU);
        ctx.stroke();
      }
      for (const d of drops) {
        const t = d.life / d.maxLife;
        const alpha = (1 - t) * 0.8;
        ctx.fillStyle = d.color + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * (1 - t * 0.35), 0, TAU);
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
      isDark = root.getAttribute('data-darkreader-scheme') === 'dark';

      if (window.innerWidth !== vw || window.innerHeight !== vh) {
        vw = window.innerWidth;
        vh = window.innerHeight;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(vw * dpr));
        canvas.height = Math.max(1, Math.round(vh * dpr));
        buildBubbles();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      updatePointer(dt, now);
      updateBubbles(dt, now);
      drawEffects();
      for (const b of bubbles) drawBubble(b, now);
    }

    function onPointerMove(event) {
      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;
      const dt = Math.max(0.008, (now - (pointer.lastTime || now)) / 1000);
      if (pointer.inside) {
        pointer.vx = clamp((x - pointer.x) / dt, -1500, 1500);
        pointer.vy = clamp((y - pointer.y) / dt, -1500, 1500);
      } else {
        pointer.vx = 0;
        pointer.vy = 0;
      }
      pointer.x = x;
      pointer.y = y;
      pointer.lastTime = now;
      pointer.inside = true;
    }

    function onPointerLeave() {
      pointer.inside = false;
      pointer.vx = 0;
      pointer.vy = 0;
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button > 0) return;
      const x = event.clientX;
      const y = event.clientY;
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        const dist = Math.hypot(b.x - x, b.y - y);
        if (dist < b.r + 12 && dist < bestDist) {
          best = i;
          bestDist = dist;
        }
      }
      if (best >= 0) {
        popBubble(best, pointer.vx, pointer.vy);
      }
    }

    function onVisibilityChange() {
      hiddenPaused = document.hidden;
      if (!hiddenPaused) lastFrame = 0;
    }

    function addListeners() {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      document.addEventListener('pointerleave', onPointerLeave);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      bubbles = [];
      drops = [];
      rings = [];
      pointer.inside = false;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.lastTime = 0;
      hiddenPaused = false;
    }

    function start() {
      active = true;
      canvas.hidden = false;
      hiddenPaused = document.hidden;
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
      resetState();
      buildBubbles();
      addListeners();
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

  globalThis.SzkopulPPSummer = { create };
})();

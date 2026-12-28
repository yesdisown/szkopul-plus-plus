/* szkopul++ — Programmer's Day (256th day of the year) code rain.
 * Falling columns of digits, brackets and code punctuation; the pointer nudges
 * and glitches nearby glyphs, and clicking sends out a glitch pulse.
 * Classic script: sets globalThis.SzkopulPPProgrammer = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const CODE_CHARS = '01{}[]()<>;:=+-*/#&|^~!?%$@_abcxyz01{}[]'.split('');
  const PALETTE_DARK = [
    [92, 255, 170],
    [94, 234, 255],
    [128, 255, 204],
    [114, 190, 255],
    [58, 224, 140],
  ];
  const PALETTE_LIGHT = [
    [8, 122, 84],
    [0, 126, 128],
    [12, 104, 128],
    [22, 101, 52],
    [8, 116, 102],
    [14, 98, 160],
  ];

  function rgba(color, alpha) {
    return `rgba(${color[0]},${color[1]},${color[2]},${alpha.toFixed(3)})`;
  }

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

    let columns = [];
    let pulses = [];
    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      inside: false,
      lastTime: 0,
    };

    function palette() {
      return isDark ? PALETTE_DARK : PALETTE_LIGHT;
    }

    function randomChar() {
      return pick(CODE_CHARS);
    }

    function seedColumn(col) {
      col.cell = rand(15, 18.5);
      col.size = rand(11, 14);
      col.len = randInt(5, 13);
      col.speed = rand(30, 82);
      col.alpha = rand(0.55, 0.95);
      col.color = pick(palette());
      col.chars = Array.from({ length: col.len }, randomChar);
      col.timer = rand(0.2, 1.0);
      col.boost = 1;
      col.seed = Math.floor(Math.random() * 10000);
    }

    function buildColumns() {
      columns = [];
      pulses = [];
      const margin = 26;
      const spacing = clamp(vw / 50, 17, 25);
      const count = Math.max(16, Math.floor((vw - margin * 2) / spacing));
      const usable = vw - margin * 2;
      for (let i = 0; i < count; i++) {
        const col = { index: i };
        seedColumn(col);
        col.x = margin + ((i + 0.5) / count) * usable + rand(-2.5, 2.5);
        col.y = rand(-col.cell * 2.5, vh + 24);
        if (Math.random() < 0.45) col.speed *= 0.72;
        columns.push(col);
      }
    }

    function resetColumn(col) {
      seedColumn(col);
      col.y = -col.len * col.cell - rand(10, 110);
      col.x = clamp(col.x + rand(-4, 4), 18, vw - 18);
    }

    function glitchChar(col, j, time) {
      const step = Math.floor(time / 72);
      const idx = (col.seed + j * 31 + step * 7 + col.index * 13) % CODE_CHARS.length;
      return CODE_CHARS[idx];
    }

    function updateColumns(dt, time) {
      for (const col of columns) {
        col.boost += (1 - col.boost) * Math.min(1, dt * 2.2);
        col.y += col.speed * col.boost * dt;
        if (col.y - col.len * col.cell > vh + 24) resetColumn(col);
        col.timer -= dt;
        if (col.timer <= 0) {
          col.timer = rand(0.22, 1.1);
          if (col.chars.length) {
            col.chars[randInt(0, col.chars.length - 1)] = randomChar();
          }
        }
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        pulses[i].life += dt;
        if (pulses[i].life >= pulses[i].duration) {
          pulses.splice(i, 1);
        } else {
          const t = pulses[i].life / pulses[i].duration;
          pulses[i].r = pulses[i].maxR * (1 - Math.pow(1 - t, 2.2));
        }
      }
    }

    function drawColumns(time) {
      const dark = isDark;
      const headColor = dark ? [228, 255, 242] : [2, 78, 56];
      const pulseColor = dark ? [100, 255, 190] : [10, 130, 96];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      for (const col of columns) {
        ctx.font = `600 ${col.size.toFixed(1)}px "JetBrains Mono", "Fira Code", ui-monospace, monospace`;
        for (let j = 0; j < col.len; j++) {
          let gx = col.x;
          let gy = col.y - j * col.cell;
          if (gy < -col.cell || gy > vh + col.cell) continue;

          let char = col.chars[j];
          let glitch = 0;
          if (pointer.inside) {
            const dx = gx - pointer.x;
            const dy = gy - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 105 && dist > 0.01) {
              const f = Math.pow(1 - dist / 105, 2);
              gx += (dx / dist) * f * 24;
              gy += (dy / dist) * f * 16;
              glitch = Math.max(glitch, f);
            }
          }
          for (const p of pulses) {
            const dx = gx - p.x;
            const dy = gy - p.y;
            const dist = Math.hypot(dx, dy);
            if (Math.abs(dist - p.r) < 26 && dist > 0.01) {
              const f = (1 - Math.abs(dist - p.r) / 26) * (1 - p.life / p.duration) * 0.9;
              gx += (dx / dist) * f * 26;
              gy += (dy / dist) * f * 20;
              glitch = Math.max(glitch, f * 1.15);
            }
            if (dist < 22) {
              glitch = Math.max(glitch, (1 - p.life / p.duration) * 0.7);
            }
          }

          if (glitch > 0.22) char = glitchChar(col, j, time);
          const along = 1 - j / col.len;
          let alpha = (0.13 + 0.87 * Math.pow(along, 1.5)) * col.alpha * (dark ? 0.94 : 0.78);
          const flicker = 0.88 + 0.12 * Math.sin(time * 0.003 + col.seed + j * 1.7);
          alpha *= flicker;
          if (glitch > 0.05) alpha = Math.min(dark ? 0.98 : 0.74, alpha + glitch * 0.42);
          if (j === 0) alpha = Math.min(dark ? 1 : 0.8, alpha * 1.35 + 0.12);
          if (alpha <= 0.025) continue;

          if (j === 0 || glitch > 0.35) {
            ctx.fillStyle = rgba(glitch > 0.35 ? pulseColor : headColor, alpha);
          } else {
            ctx.fillStyle = rgba(col.color, alpha);
          }
          ctx.fillText(char, gx, gy);
        }
      }

      for (const p of pulses) {
        const life = p.life / p.duration;
        const alpha = (1 - life) * (dark ? 0.24 : 0.2);
        if (alpha <= 0.005) continue;
        ctx.strokeStyle = rgba(pulseColor, alpha);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.stroke();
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
        buildColumns();
      }

      if (pointer.inside) {
        const idle = now - pointer.lastTime;
        if (idle > 150) {
          pointer.vx *= Math.exp(-dt * 8);
          pointer.vy *= Math.exp(-dt * 8);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      updateColumns(dt, now);
      drawColumns(now);
    }

    function onPointerMove(event) {
      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;
      const dt = Math.max(0.008, (now - (pointer.lastTime || now)) / 1000);
      if (pointer.inside) {
        pointer.vx = clamp((x - pointer.x) / dt, -1700, 1700);
        pointer.vy = clamp((y - pointer.y) / dt, -1700, 1700);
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
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button > 0) return;
      const x = event.clientX;
      const y = event.clientY;
      if (x < 0 || y < 0 || x > vw || y > vh) return;
      if (pulses.length >= 5) pulses.shift();
      pulses.push({ x, y, r: 0, maxR: 230, life: 0, duration: 0.72 });
      for (const col of columns) {
        if (Math.abs(col.x - x) < 110) {
          col.boost = Math.max(col.boost, 1.7);
          col.timer = Math.min(col.timer, 0.05);
        }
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
      columns = [];
      pulses = [];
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
      isDark = root.getAttribute('data-darkreader-scheme') === 'dark';
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
      resetState();
      buildColumns();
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

  globalThis.SzkopulPPProgrammer = { create };
})();

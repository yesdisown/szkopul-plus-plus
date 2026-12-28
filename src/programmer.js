/* szkopul++ — Programmer's Day (256th day of the year) Matrix-style code rain.
 * Dense falling columns of glyphs with bright heads and long fading trails.
 * The pointer glitches nearby columns; clicking sends a bright ripple through it.
 * Classic script: sets globalThis.SzkopulPPProgrammer = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const GLYPHS = '01{}[]()<>;:=+-*/#&|^~!?%$@_abcxyz0123456789ABCDEF{}[];'.split('');

  const DARK_TRAIL = [
    [44, 255, 123],
    [33, 232, 145],
    [80, 255, 170],
    [28, 214, 168],
    [64, 242, 108],
  ];
  const DARK_HEAD = [222, 255, 235];

  const LIGHT_TRAIL = [
    [4, 120, 80],
    [2, 104, 86],
    [8, 134, 92],
    [6, 108, 72],
    [0, 112, 112],
  ];
  const LIGHT_HEAD = [2, 58, 40];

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
      inside: false,
      lastTime: 0,
    };

    function seedColumn(col) {
      col.cell = rand(14.5, 16.2);
      col.size = rand(12, 13.8);
      col.len = randInt(14, 34);
      col.speed = rand(46, 124);
      col.alpha = rand(0.62, 1);
      col.color = pick(isDark ? DARK_TRAIL : LIGHT_TRAIL);
      col.chars = Array.from({ length: col.len }, () => pick(GLYPHS));
      col.tick = rand(0, 0.06);
      col.boost = 1;
      col.seed = Math.floor(Math.random() * 9999);
      col.glitch = 0;
    }

    function buildColumns() {
      columns = [];
      pulses = [];
      const margin = 10;
      const spacing = clamp(vw / 64, 15, 18.5);
      const count = Math.max(20, Math.floor((vw - margin * 2) / spacing));
      const usable = vw - margin * 2;
      for (let i = 0; i < count; i++) {
        const col = { index: i, layer: Math.random() < 0.34 ? 0 : 1 };
        seedColumn(col);
        col.x = margin + ((i + 0.5) / count) * usable;
        col.y = rand(-col.len * col.cell * 0.25, vh + col.len * col.cell * 0.45);
        if (col.layer === 0) {
          col.speed *= 0.72;
          col.alpha *= 0.72;
          col.size *= 0.92;
        }
        columns.push(col);
      }
      columns.sort((a, b) => a.layer - b.layer);
    }

    function resetColumn(col) {
      seedColumn(col);
      col.y = -rand(0, col.cell * 1.5);
      if (col.layer === 0) {
        col.speed *= 0.72;
        col.alpha *= 0.72;
        col.size *= 0.92;
      }
    }

    function glyphAt(col, j, time) {
      if (col.glitch > 0.16) {
        const step = Math.floor(time / 64 + j * 0.37);
        const idx = (col.seed + j * 31 + step * 7 + col.index * 13) % GLYPHS.length;
        return GLYPHS[idx];
      }
      return col.chars[j];
    }

    function updateColumns(dt, time) {
      for (const col of columns) {
        col.boost += (1 - col.boost) * Math.min(1, dt * 2.4);
        col.y += col.speed * col.boost * dt;
        col.glitch *= Math.exp(-dt * (4.5 + col.index % 3));
        if (col.y - col.len * col.cell > vh + 26) resetColumn(col);
        col.tick -= dt;
        if (col.tick <= 0) {
          col.tick = rand(0.045, 0.105);
          if (col.chars.length) {
            col.chars[0] = pick(GLYPHS);
            const changes = randInt(1, 3);
            for (let k = 0; k < changes; k++) {
              col.chars[randInt(1, col.chars.length - 1)] = pick(GLYPHS);
            }
          }
        }
      }

      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.life += dt;
        if (p.life >= p.duration) {
          pulses.splice(i, 1);
        } else {
          const t = p.life / p.duration;
          p.r = p.maxR * (1 - Math.pow(1 - t, 2.1));
          for (const col of columns) {
            const dx = col.x - p.x;
            const dy = clamp(col.y - p.y, -p.r, p.r);
            const dist = Math.hypot(dx, dy - 40);
            if (Math.abs(dist - p.r) < 44 && Math.abs(dx) < 160) {
              col.glitch = Math.max(col.glitch, (1 - p.life / p.duration) * 0.9);
              col.boost = Math.max(col.boost, 1 + (1 - p.life / p.duration) * 0.8);
            }
          }
        }
      }
    }

    function drawColumns(time) {
      const dark = isDark;
      const headColor = dark ? DARK_HEAD : LIGHT_HEAD;
      const pulseColor = dark ? [100, 255, 190] : [4, 96, 76];

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineCap = 'round';

      for (const col of columns) {
        ctx.font = `600 ${col.size.toFixed(1)}px "JetBrains Mono", "Fira Code", ui-monospace, monospace`;
        const len = col.len;
        for (let j = 0; j < len; j++) {
          let gy = col.y - j * col.cell;
          if (gy < -col.cell * 1.2 || gy > vh + col.cell * 1.2) continue;
          let gx = col.x;
          let glitch = col.glitch;
          let char = glyphAt(col, j, time);

          if (pointer.inside) {
            const dx = gx - pointer.x;
            const dy = gy - pointer.y;
            if (Math.abs(dx) < 72 && Math.abs(dy) < 76) {
              const dist = Math.hypot(dx, dy);
              if (dist < 88) {
                const f = Math.pow(1 - dist / 88, 1.6);
                gx += (dx >= 0 ? 1 : -1) * f * 7;
                gy += (dy >= 0 ? 1 : -1) * f * 5;
                glitch = Math.max(glitch, f * 0.85);
                char = glyphAt({ ...col, glitch: f }, j, time);
              }
            }
          }

          let alpha;
          let color = col.color;
          if (j === 0) {
            alpha = Math.min(1, 0.98 + glitch * 0.2);
            color = headColor;
          } else if (j <= 3) {
            const headFade = 1 - (j - 1) * 0.09;
            alpha = Math.min(1, (0.92 * headFade + glitch * 0.3) * col.alpha + 0.05);
          } else {
            const k = (j - 4) / Math.max(1, len - 4);
            alpha = Math.pow(1 - k, 1.55) * 0.64 * col.alpha + 0.03;
          }
          const flicker = 0.92 + 0.08 * Math.sin(time * 0.0038 + col.seed + j * 1.53);
          alpha *= flicker;
          if (glitch > 0.08) alpha = Math.min(dark ? 1 : 0.95, alpha + glitch * 0.34);
          if (alpha <= 0.02) continue;
          if (glitch > 0.42) color = pulseColor;
          ctx.fillStyle = rgba(color, alpha);
          ctx.fillText(char, gx, gy);
        }
      }

      for (const p of pulses) {
        const life = p.life / p.duration;
        const alpha = (1 - life) * (dark ? 0.14 : 0.13);
        if (alpha <= 0.004) continue;
        ctx.strokeStyle = rgba(pulseColor, alpha);
        ctx.lineWidth = 1;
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
      if (pointer.inside) {
        const idle = now - pointer.lastTime;
        if (idle > 140) pointer.inside = false;
      }

      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      const nextDpr = Math.min(2, window.devicePixelRatio || 1);
      if (nextW !== vw || nextH !== vh || nextDpr !== dpr) {
        vw = nextW;
        vh = nextH;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(vw * dpr));
        canvas.height = Math.max(1, Math.round(vh * dpr));
        buildColumns();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      updateColumns(dt, now);
      drawColumns(now);
    }

    function onPointerMove(event) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.lastTime = performance.now();
      pointer.inside = true;
      for (const col of columns) {
        const dx = col.x - pointer.x;
        const dy = clamp(pointer.y - (col.y - col.cell * 3), -120, 120);
        const dist = Math.hypot(dx, dy * 0.55);
        if (dist < 76) {
          col.glitch = Math.max(col.glitch, (1 - dist / 76) * 0.8);
        }
      }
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
      pulses.push({ x, y, r: 0, maxR: 260, life: 0, duration: 0.8 });
      for (const col of columns) {
        if (Math.abs(col.x - x) < 110) {
          col.glitch = Math.max(col.glitch, 0.9);
          col.boost = Math.max(col.boost, 1.75);
          col.tick = Math.min(col.tick, 0.02);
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

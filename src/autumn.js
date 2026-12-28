/* szkopul++ — interactive autumn leaves for the home page.
 * Tumbling maple, oak and birch leaves fall with the wind, settle into a thin
 * pile along the bottom edge. Move the pointer to stir them, hold to swirl a
 * small updraft vortex, and release to fling them away.
 * Classic script: sets globalThis.SzkopulPPAutumn = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const PALETTE_LIGHT = ['#d94f2b', '#e07a2d', '#e6a532', '#c23b2a', '#d4832a', '#b85c27', '#e5c341', '#cf6b2b'];
  const PALETTE_DARK = ['#f06a42', '#f29a4a', '#f2b84b', '#e4573e', '#e89a4a', '#cf7a3f', '#f2d35e', '#e9864a'];
  const KIND_POOL = ['maple', 'maple', 'oak', 'oak', 'birch', 'birch', 'maple', 'oak'];
  const LITTER_MAX = 95;
  const LEAF_MAX = 120;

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

    let leaves = [];
    let litter = [];
    let lastLitterKick = 0;

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      inside: false,
      down: false,
      id: null,
      lastTime: 0,
    };
    let vortexTimer = 0;

    function colorFor() {
      return pick(isDark ? PALETTE_DARK : PALETTE_LIGHT);
    }

    function makeLeaf(initial) {
      const depth = rand(0.55, 1.15);
      const size = rand(9, 18) * depth;
      return {
        x: rand(-20, vw + 20),
        y: initial ? rand(-vh * 0.15, vh * 0.95) : -rand(24, 120) - size,
        vx: 0,
        vy: 0,
        rot: rand(0, TAU),
        vr: rand(-2.2, 2.2),
        size,
        depth,
        kind: pick(KIND_POOL),
        color: colorFor(),
        flip: rand(0.35, 1),
        flipPhase: rand(0, TAU),
        flipSpeed: rand(1.1, 2.5),
        phase: rand(0, TAU),
        swayAmp: rand(12, 36) * depth,
        swaySpeed: rand(0.0009, 0.0022),
        fall: rand(22, 46) + depth * 14,
        alpha: 0.78 + depth * 0.17,
      };
    }

    function buildLeaves() {
      leaves = [];
      litter = [];
      const count = clamp(Math.round(vw / 28), 24, 64);
      for (let i = 0; i < count; i++) leaves.push(makeLeaf(true));
      // Seed a small existing leaf litter so the bottom edge already feels autumnal.
      const seedLitter = clamp(Math.round(vw / 52), 10, 34);
      for (let i = 0; i < seedLitter; i++) {
        const kind = pick(KIND_POOL);
        litter.push({
          x: rand(0, vw),
          y: vh - rand(0, 11) + 3,
          rot: rand(-0.9, 0.9) + (Math.random() < 0.4 ? Math.PI : 0),
          size: rand(7, 13),
          kind,
          color: colorFor(),
          flip: rand(0.45, 1),
          alpha: rand(0.6, 0.9),
          swayPhase: rand(0, TAU),
        });
      }
    }

    function respawnLeaf(leaf, fromTop) {
      const fresh = makeLeaf(true);
      fresh.y = fromTop ? -rand(30, 120) : rand(-vh * 0.15, vh * 0.9);
      fresh.x = rand(-20, vw + 20);
      Object.assign(leaf, fresh);
    }

    function liftLitter(index, dirX, dirY, power) {
      if (leaves.length >= LEAF_MAX) return;
      const l = litter.splice(index, 1)[0];
      if (!l) return;
      const angle = Math.atan2(dirY || -1, dirX || (Math.random() - 0.5)) + rand(-0.55, 0.55);
      const speed = rand(100, 250) * power;
      leaves.push({
        x: l.x,
        y: l.y,
        vx: Math.cos(angle) * speed * 0.9,
        vy: Math.sin(angle) * speed * 0.55 - rand(50, 120),
        rot: l.rot,
        vr: rand(-1, 1) > 0 ? rand(2.5, 6) : -rand(2.5, 6),
        size: l.size,
        depth: rand(0.75, 1.05),
        kind: l.kind,
        color: l.color,
        flip: rand(0.35, 1),
        flipPhase: rand(0, TAU),
        flipSpeed: rand(1.2, 2.7),
        phase: rand(0, TAU),
        swayAmp: rand(10, 26),
        swaySpeed: rand(0.001, 0.002),
        fall: rand(24, 42),
        alpha: rand(0.85, 0.97),
        lifted: true,
      });
    }

    function launchLitter(index, vx, vy) {
      if (leaves.length >= LEAF_MAX) return;
      const l = litter.splice(index, 1)[0];
      if (!l) return;
      leaves.push({
        x: l.x,
        y: l.y,
        vx,
        vy,
        rot: l.rot,
        vr: (Math.random() - 0.5) * 10,
        size: l.size,
        depth: rand(0.75, 1.05),
        kind: l.kind,
        color: l.color,
        flip: rand(-1, 1),
        flipPhase: rand(0, TAU),
        flipSpeed: rand(1.2, 2.7),
        phase: rand(0, TAU),
        swayAmp: rand(10, 26),
        swaySpeed: rand(0.001, 0.002),
        fall: rand(24, 42),
        alpha: rand(0.85, 0.97),
        lifted: true,
      });
    }

    function scatterAt(x, y, radius, force) {
      for (const leaf of leaves) {
        const dx = leaf.x - x;
        const dy = leaf.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist >= radius || dist < 0.01) continue;
        const f = Math.pow(1 - dist / radius, 1.5);
        leaf.vx += (dx / dist) * force * f;
        leaf.vy += (dy / dist) * force * f - force * 0.22 * f;
        leaf.vr += (Math.random() - 0.5) * 9 * f;
        leaf.flipSpeed = clamp(leaf.flipSpeed + f * 4, 2, 14);
      }
      let lifted = 0;
      for (let i = litter.length - 1; i >= 0 && lifted < 24; i--) {
        const l = litter[i];
        const dx = l.x - x;
        const dy = l.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius * 0.7) {
          liftLitter(i, dx || rand(-1, 1), -1, Math.min(1.35, 0.65 + force / 420));
          lifted++;
        }
      }
    }

    function drawMaplePath() {
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0.18, -0.58);
      ctx.lineTo(0.58, -0.82);
      ctx.lineTo(0.48, -0.38);
      ctx.lineTo(1, -0.42);
      ctx.lineTo(0.62, -0.06);
      ctx.lineTo(0.84, 0.28);
      ctx.lineTo(0.38, 0.24);
      ctx.lineTo(0.26, 0.58);
      ctx.lineTo(0.08, 0.42);
      ctx.lineTo(0.06, 0.88);
      ctx.lineTo(-0.06, 0.88);
      ctx.lineTo(-0.08, 0.42);
      ctx.lineTo(-0.26, 0.58);
      ctx.lineTo(-0.38, 0.24);
      ctx.lineTo(-0.84, 0.28);
      ctx.lineTo(-0.62, -0.06);
      ctx.lineTo(-1, -0.42);
      ctx.lineTo(-0.48, -0.38);
      ctx.lineTo(-0.58, -0.82);
      ctx.lineTo(-0.18, -0.58);
      ctx.closePath();
    }

    function drawOakPath() {
      ctx.beginPath();
      ctx.moveTo(0, -0.96);
      ctx.bezierCurveTo(0.34, -0.96, 0.52, -0.7, 0.36, -0.48);
      ctx.bezierCurveTo(0.76, -0.5, 0.86, -0.14, 0.52, -0.02);
      ctx.bezierCurveTo(0.88, 0.06, 0.82, 0.46, 0.42, 0.44);
      ctx.bezierCurveTo(0.56, 0.66, 0.34, 0.9, 0, 0.86);
      ctx.bezierCurveTo(-0.34, 0.9, -0.56, 0.66, -0.42, 0.44);
      ctx.bezierCurveTo(-0.82, 0.46, -0.88, 0.06, -0.52, -0.02);
      ctx.bezierCurveTo(-0.86, -0.14, -0.76, -0.5, -0.36, -0.48);
      ctx.bezierCurveTo(-0.52, -0.7, -0.34, -0.96, 0, -0.96);
      ctx.closePath();
    }

    function drawBirchPath() {
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.bezierCurveTo(0.62, -0.5, 0.58, 0.55, 0, 0.92);
      ctx.bezierCurveTo(-0.58, 0.55, -0.62, -0.5, 0, -1);
      ctx.closePath();
    }

    function drawLeafShape(kind, half, color, alpha) {
      const vein = isDark ? 'rgba(40,20,8,0.42)' : 'rgba(88,40,16,0.4)';
      const edge = isDark ? 'rgba(15,8,4,0.26)' : 'rgba(84,38,14,0.18)';
      ctx.save();
      ctx.scale(half, half);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.lineJoin = 'round';
      if (kind === 'maple') drawMaplePath();
      else if (kind === 'oak') drawOakPath();
      else drawBirchPath();
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 0.065;
      ctx.stroke();

      ctx.strokeStyle = vein;
      ctx.lineWidth = 0.075;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (kind === 'maple') {
        ctx.moveTo(0, 0.84);
        ctx.lineTo(0, -0.65);
        ctx.moveTo(0, 0.18);
        ctx.lineTo(0.46, -0.66);
        ctx.moveTo(0, 0.18);
        ctx.lineTo(-0.46, -0.66);
        ctx.moveTo(0, 0.28);
        ctx.lineTo(0.74, 0.16);
        ctx.moveTo(0, 0.28);
        ctx.lineTo(-0.74, 0.16);
        ctx.moveTo(0, 0.35);
        ctx.lineTo(0.24, 0.48);
        ctx.moveTo(0, 0.35);
        ctx.lineTo(-0.24, 0.48);
      } else if (kind === 'oak') {
        ctx.moveTo(0, 0.96);
        ctx.lineTo(0, -0.72);
        for (const [y, side, len] of [
          [-0.42, 1, 0.3],
          [-0.42, -1, 0.3],
          [-0.08, 1, 0.44],
          [-0.08, -1, 0.44],
          [0.28, 1, 0.36],
          [0.28, -1, 0.36],
        ]) {
          ctx.moveTo(0, y);
          ctx.lineTo(side * len, y - 0.22);
        }
      } else {
        ctx.moveTo(0, 1.02);
        ctx.lineTo(0, -0.8);
        for (const [y, side, len] of [
          [-0.42, 1, 0.28],
          [-0.42, -1, 0.28],
          [0, 1, 0.36],
          [0, -1, 0.36],
          [0.4, 1, 0.28],
          [0.4, -1, 0.28],
        ]) {
          ctx.moveTo(0, y);
          ctx.lineTo(side * len, y - 0.28);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    function updatePointer(dt, time) {
      if (!pointer.inside) return;
      const idle = time - pointer.lastTime;
      if (idle > 150) {
        pointer.vx *= Math.exp(-dt * 9);
        pointer.vy *= Math.exp(-dt * 9);
      }
    }

    function updateLitter(dt, time) {
      const t = time * 0.001;
      for (const l of litter) {
        l.rot += Math.sin(t * 0.7 + l.swayPhase) * 0.002;
      }
      if (pointer.down) {
        vortexTimer -= dt;
        if (vortexTimer <= 0) {
          vortexTimer = 0.038;
          let best = -1;
          let bestDist = Infinity;
          for (let i = 0; i < litter.length; i++) {
            const dx = litter[i].x - pointer.x;
            const dy = litter[i].y - pointer.y;
            const d = Math.hypot(dx, dy);
            if (d < 310 && d < bestDist) {
              best = i;
              bestDist = d;
            }
          }
          if (best >= 0) {
            const l = litter[best];
            const dx = l.x - pointer.x;
            const dy = l.y - pointer.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            const f = 1 - d / 310;
            launchLitter(best, (-dy / d) * 240 * (0.6 + f), (dx / d) * 190 * (0.6 + f) - rand(110, 220) * f);
          }
        }
      }
      if (pointer.inside && !pointer.down) {
        const speed = Math.hypot(pointer.vx, pointer.vy);
        if (speed > 260 && pointer.y > vh - 150 && time - lastLitterKick > 95) {
          let best = -1;
          let bestDist = Infinity;
          for (let i = 0; i < litter.length; i++) {
            const d = Math.hypot(litter[i].x - pointer.x, litter[i].y - pointer.y);
            if (d < 72 && d < bestDist) {
              best = i;
              bestDist = d;
            }
          }
          if (best >= 0) {
            lastLitterKick = time;
            liftLitter(best, pointer.vx, pointer.vy, clamp(speed / 520, 0.55, 1.2));
          }
        }
      }
    }

    function updateLeaves(dt, time) {
      const t = time * 0.001;
      const wind = Math.sin(t * 0.48) * 30 + Math.sin(t * 1.17 + 1.4) * 13;
      for (let i = leaves.length - 1; i >= 0; i--) {
        const leaf = leaves[i];
        const sway = Math.sin(time * leaf.swaySpeed + leaf.phase) * leaf.swayAmp;
        leaf.x += (wind * (0.55 + leaf.depth * 0.55) + sway + leaf.vx) * dt;
        leaf.y += (leaf.fall + leaf.vy) * dt;

        if (pointer.inside) {
          const dx = leaf.x - pointer.x;
          const dy = leaf.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 220 && dist > 0.01) {
            const f = Math.pow(1 - dist / 220, 1.5);
            const nx = dx / dist;
            const ny = dy / dist;
            const speed = clamp(Math.hypot(pointer.vx, pointer.vy), 0, 1500);
            const push = (125 + speed * 0.26) * f;
            const swirlDir = pointer.vx * ny - pointer.vy * nx >= 0 ? 1 : -1;
            leaf.vx += (nx * push + pointer.vx * 0.15 + -ny * swirlDir * (55 + speed * 0.05)) * f * dt;
            leaf.vy += (ny * push * 0.55 + pointer.vy * 0.1 + nx * swirlDir * (55 + speed * 0.05)) * f * dt;
            leaf.vr += swirlDir * f * 5 * dt;
          }
        }
        if (pointer.down) {
          const dx = leaf.x - pointer.x;
          const dy = leaf.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          const reach = 315;
          if (dist < reach && dist > 0.01) {
            const f = Math.pow(1 - dist / reach, 1.0);
            const nx = dx / dist;
            const ny = dy / dist;
            // Clockwise swirl with a gentle inward pull and updraft.
            leaf.vx += (-ny * 720 * f + nx * 150 * f) * dt;
            leaf.vy += (nx * 720 * f + ny * 150 * f - 220 * f) * dt;
            leaf.vr += 8 * f * dt;
            leaf.vx = clamp(leaf.vx, -880, 880);
            leaf.vy = clamp(leaf.vy, -620, 480);
          }
        }

        const damp = Math.exp(-dt * 1.25);
        leaf.vx *= damp;
        leaf.vy *= damp;
        leaf.rot += (leaf.vr + wind * 0.012 + Math.sin(time * 0.0016 + leaf.phase) * 0.55) * dt;
        leaf.flipPhase += leaf.flipSpeed * dt;
        leaf.flip = Math.cos(leaf.flipPhase);
        if (Math.abs(leaf.flip) < 0.14) leaf.flip = leaf.flip < 0 ? -0.14 : 0.14;

        if (leaf.x < -40) leaf.x = vw + 30;
        else if (leaf.x > vw + 40) leaf.x = -30;

        if (leaf.y > vh - leaf.size * 0.25 - 4 && leaf.vy >= -12) {
          if (litter.length >= LITTER_MAX) litter.shift();
          litter.push({
            x: clamp(leaf.x, 4, vw - 4),
            y: vh - rand(0, 10) + 4,
            rot: leaf.rot,
            size: leaf.size * 0.86,
            kind: leaf.kind,
            color: leaf.color,
            flip: 0.45 + 0.45 * Math.abs(Math.cos(leaf.flipPhase)),
            alpha: rand(0.62, 0.9),
            swayPhase: rand(0, TAU),
          });
          respawnLeaf(leaf, true);
        } else if (leaf.y > vh + 80) {
          respawnLeaf(leaf, true);
        }
      }
      // Trim any overflow created by lifted leaves.
      if (leaves.length > LEAF_MAX) leaves.length = LEAF_MAX;
      updateLitter(dt, time);
    }

    function drawLitter(time) {
      const t = time * 0.001;
      for (const l of litter) {
        ctx.save();
        ctx.translate(l.x, l.y + Math.sin(t * 0.7 + l.swayPhase) * 0.5);
        ctx.rotate(l.rot);
        ctx.scale(l.flip, 0.82);
        drawLeafShape(l.kind, l.size, l.color, l.alpha);
        ctx.restore();
      }
    }

    function drawLeaves(time) {
      for (const leaf of leaves) {
        if (leaf.y < -leaf.size * 1.8 || leaf.y > vh + leaf.size * 1.8) continue;
        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.rot);
        ctx.scale(leaf.flip, 1);
        drawLeafShape(leaf.kind, leaf.size, leaf.color, leaf.alpha);
        ctx.restore();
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
        buildLeaves();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      updatePointer(dt, now);
      updateLeaves(dt, now);
      drawLitter(now);
      drawLeaves(now);
      if (pointer.down) drawVortex(now);
    }

    function drawVortex(time) {
      ctx.save();
      ctx.translate(pointer.x, pointer.y);
      ctx.rotate(time * 0.006);
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = isDark
          ? `rgba(255, 198, 132, ${0.38 - i * 0.065})`
          : `rgba(176, 82, 24, ${0.3 - i * 0.052})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 30 + i * 24, i * 1.75, i * 1.75 + 1.35);
        ctx.stroke();
      }
      ctx.restore();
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
      pointer.down = false;
      pointer.id = null;
      pointer.vx = 0;
      pointer.vy = 0;
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button > 0) return;
      const x = event.clientX;
      const y = event.clientY;
      if (x < 0 || y < 0 || x > vw || y > vh) return;
      pointer.down = true;
      pointer.id = event.pointerId;
      pointer.x = x;
      pointer.y = y;
      pointer.inside = true;
      vortexTimer = 0;
      scatterAt(x, y, 230, 290);
    }

    function onPointerUp(event) {
      if (!pointer.down) return;
      if (event && event.pointerId !== undefined && pointer.id !== null && event.pointerId !== pointer.id) return;
      const x = clamp(event && typeof event.clientX === 'number' ? event.clientX : pointer.x, 0, vw);
      const y = clamp(event && typeof event.clientY === 'number' ? event.clientY : pointer.y, 0, vh);
      pointer.down = false;
      pointer.id = null;
      scatterAt(x, y, 320, 470);
    }

    function onPointerCancel() {
      pointer.down = false;
      pointer.id = null;
    }

    function onVisibilityChange() {
      hiddenPaused = document.hidden;
      if (!hiddenPaused) lastFrame = 0;
    }

    function addListeners() {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('pointercancel', onPointerCancel, { passive: true });
      document.addEventListener('pointerleave', onPointerLeave);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function resetState() {
      leaves = [];
      litter = [];
      pointer.inside = false;
      pointer.down = false;
      pointer.id = null;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.lastTime = 0;
      vortexTimer = 0;
      lastLitterKick = 0;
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
      buildLeaves();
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

  globalThis.SzkopulPPAutumn = { create };
})();

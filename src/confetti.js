/* szkopul++ — one-shot confetti burst for finishing the home todo list.
 * Classic script: sets globalThis.SzkopulPPConfetti = { create }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const COLORS = ['#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#facc15', '#8b5cf6', '#14b8a6', '#f97316'];

  function create(canvas) {
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { celebrate() {} };

    const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    let active = false;
    let rafId = 0;
    let lastFrame = 0;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let pieces = [];
    let sparks = [];

    function resize() {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(vw * dpr));
      canvas.height = Math.max(1, Math.round(vh * dpr));
    }

    function addPiece(x, y, vx, vy, opts = {}) {
      const shapeRoll = Math.random();
      const shape = shapeRoll < 0.56 ? 'rect' : shapeRoll < 0.84 ? 'ribbon' : 'circle';
      const text = opts.text || (Math.random() < 0.07 ? 'AC' : '');
      pieces.push({
        x,
        y,
        px: x,
        py: y,
        vx,
        vy,
        color: pick(COLORS),
        w: shape === 'circle' ? rand(4, 7) : rand(5, 9.5),
        h: shape === 'circle' ? 0 : shape === 'ribbon' ? rand(9, 16) : rand(4, 8),
        shape,
        text,
        angle: rand(0, TAU),
        spin: rand(-9, 9),
        flipPhase: rand(0, TAU),
        flipSpeed: rand(6, 14),
        flutter: rand(14, 42),
        flutterSpeed: rand(0.008, 0.016),
        gravity: rand(360, 520),
        drag: rand(0.85, 1.25),
        life: 0,
        maxLife: rand(3.0, 4.6),
      });
    }

    function addSpark(x, y, vx, vy) {
      sparks.push({
        x,
        y,
        px: x,
        py: y,
        vx,
        vy,
        color: pick(COLORS),
        size: rand(1.1, 2.4),
        life: 0,
        maxLife: rand(0.45, 0.95),
        gravity: 180,
        drag: 1.8,
      });
    }

    function spawnCannons() {
      const leftShots = 58;
      const rightShots = 58;
      for (let i = 0; i < leftShots; i++) {
        const ang = rand(-1.25, -0.42);
        const speed = rand(520, 1180);
        addPiece(
          vw * rand(0.05, 0.16),
          vh * rand(0.82, 0.94),
          Math.cos(ang) * speed + rand(-50, 50),
          Math.sin(ang) * speed + rand(-40, 40)
        );
      }
      for (let i = 0; i < rightShots; i++) {
        const ang = Math.PI - rand(-1.25, -0.42);
        const speed = rand(520, 1180);
        addPiece(
          vw * rand(0.84, 0.95),
          vh * rand(0.82, 0.94),
          Math.cos(ang) * speed + rand(-50, 50),
          Math.sin(ang) * speed + rand(-40, 40)
        );
      }
      for (let i = 0; i < 26; i++) {
        addPiece(vw * rand(0.2, 0.8), rand(-40, -4), rand(-90, 90), rand(40, 170));
      }
      for (let i = 0; i < 42; i++) {
        const side = Math.random() < 0.5;
        const x = side ? vw * rand(0.05, 0.16) : vw * rand(0.84, 0.95);
        const y = vh * rand(0.82, 0.94);
        const ang = side ? rand(-1.25, -0.42) : Math.PI - rand(-1.25, -0.42);
        const speed = rand(340, 860);
        addSpark(x, y, Math.cos(ang) * speed, Math.sin(ang) * speed);
      }
    }

    function update(dt, time) {
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y > vh + 80) {
          pieces.splice(i, 1);
          continue;
        }
        p.px = p.x;
        p.py = p.y;
        const drag = Math.exp(-p.drag * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * dt;
        p.x += (p.vx + Math.sin(time * p.flutterSpeed + p.flipPhase) * p.flutter) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        p.flipPhase += p.flipSpeed * dt;
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        s.px = s.x;
        s.py = s.y;
        const drag = Math.exp(-s.drag * dt);
        s.vx *= drag;
        s.vy = s.vy * drag + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }
    }

    function draw(time) {
      for (const s of sparks) {
        const t = s.life / s.maxLife;
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.lineWidth = s.size * (1 - t * 0.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      for (const p of pieces) {
        const t = p.life / p.maxLife;
        const alpha = t < 0.08 ? t / 0.08 : t > 0.78 ? clamp((1 - t) / 0.22, 0, 1) : 1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        const flip = 0.22 + 0.78 * Math.abs(Math.cos(p.flipPhase));
        if (p.text) {
          ctx.scale(flip, 1);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.font = '700 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.text, 0, 0);
        } else if (p.shape === 'circle') {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.62, 0, TAU);
          ctx.fill();
        } else {
          ctx.scale(p.shape === 'ribbon' ? flip : 1, p.shape === 'ribbon' ? 1 : flip);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      if (!active) return;
      rafId = requestAnimationFrame(frame);
      if (!lastFrame) lastFrame = now;
      const rawDt = Math.max(0, (now - lastFrame) / 1000);
      lastFrame = now;
      const dt = Math.min(0.05, rawDt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      update(dt, now);
      draw(now);

      if (!pieces.length && !sparks.length) finish();
    }

    function finish() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      pieces = [];
      sparks = [];
      canvas.hidden = true;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function celebrate() {
      if (reduceMotion && reduceMotion.matches) return;
      if (active) return;
      active = true;
      canvas.hidden = false;
      resize();
      pieces = [];
      sparks = [];
      spawnCannons();
      lastFrame = 0;
      rafId = requestAnimationFrame(frame);
    }

    return { celebrate };
  }

  globalThis.SzkopulPPConfetti = { create };
})();

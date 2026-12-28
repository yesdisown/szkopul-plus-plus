/* szkopul++ — interactive snowfall for the home page. */
(function () {
  'use strict';

  const COLS = 160;
  const MAX_SNOW = 18;
  const MAX_DRIFT = 26;
  const MAX_BALL_R = 26;
  const GRAVITY = 980;
  const HOVER_RADIUS = 5.5;
  const HOVER_START_TRAVEL = 52;
  const THROW_SPEED = 220;
  const SCARF_BALLS = 3;
  const COLORS = {
    coal: '#3d3d3a',
    carrot: '#d97757',
    scarfTail: '#c66146',
    scarf: '#d97757',
  };

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!ctx) return { setEnabled() {} };

    let active = false;
    let rafId = 0;
    let lastTime = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let isDark = false;

    let snow = new Float32Array(COLS);
    let snowPhase = Math.random() * 100;
    let flakes = [];
    let balls = [];
    let snowmen = [];
    let puffs = [];
    let collapses = [];
    let held = null;
    let pointer = null;
    let hoverBall = null;
    let hoverTargetX = 0;
    let hoverTravel = 0;
    let hoverTravelLastX = null;
    let hoverTravelLastT = 0;
    let ledgePrev = null;
    let suppressClickUntil = 0;
    let hoverCursor = false;

    const root = document.documentElement;

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function detectDark() {
      return root.getAttribute('data-darkreader-scheme') === 'dark';
    }

    /* ---------- Flakes ---------- */

    function makeFlake(initial) {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -12 - Math.random() * 30,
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
      const count = clamp(Math.round((width * height) / 12000), 55, 180);
      flakes = [];
      for (let i = 0; i < count; i++) flakes.push(makeFlake(true));
    }

    function updateFlakes(dt, t) {
      const wind = 11 + Math.sin(t * 0.00025) * 8 + Math.sin(t * 0.00067 + 1.7) * 4;
      for (const flake of flakes) {
        const sway = Math.sin(t * flake.swaySpeed + flake.phase) * flake.wobble;
        flake.y += flake.speed * dt;
        flake.x += (wind * flake.depth + flake.drift + sway) * dt;
        if (flake.y > height + 10) {
          flake.y = -12 - Math.random() * 24;
          flake.x = Math.random() * (width + 40) - 20;
        }
        if (flake.x < -16) flake.x = width + 14;
        else if (flake.x > width + 16) flake.x = -14;
      }
    }

    function drawFlakes(t) {
      ctx.save();
      for (const flake of flakes) {
        const twinkle = Math.sin(t * 0.0014 + flake.phase) * 0.1;
        const alpha = clamp(flake.alpha + twinkle, 0.08, 0.9);
        // Soft neutral shadow keeps white flakes readable on a white page.
        ctx.fillStyle = isDark
          ? 'rgba(255,255,255,' + (alpha * 0.16).toFixed(3) + ')'
          : 'rgba(110,110,110,' + (alpha * 0.18).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(flake.x + (isDark ? 0 : 0.5), flake.y + (isDark ? 0 : 0.7), flake.r * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /* ---------- Snow pile ---------- */

    function snowEdge(t) {
      const edge = Math.min(1, t / 0.06, (1 - t) / 0.06);
      const c = Math.max(0, edge);
      return c * c * (3 - 2 * c);
    }

    function snowCap(i) {
      const t = i / (COLS - 1);
      const edge = snowEdge(t);
      return edge * (12 + 3 * Math.sin(t * 14 + snowPhase) + 1.8 * Math.sin(t * 31 + snowPhase * 1.7));
    }

    function seedSnow() {
      snow = new Float32Array(COLS);
      for (let i = 0; i < COLS; i++) {
        const t = i / (COLS - 1);
        const edge = snowEdge(t);
        const base = 7 + 2.8 * Math.sin(t * 11 + snowPhase) + 1.6 * Math.sin(t * 27 + snowPhase * 1.9);
        snow[i] = clamp(edge * (base + Math.random() * 2), 0, MAX_SNOW);
      }
    }

    function refillSnow(dt) {
      for (let i = 0; i < COLS; i++) {
        const cap = Math.max(0, snowCap(i));
        if (snow[i] < cap) snow[i] = Math.min(cap, snow[i] + dt * 0.28);
      }
    }

    function snowHeightAt(x, rect) {
      if (!rect || x <= rect.left || x >= rect.right || rect.width <= 0) return 0;
      const t = (x - rect.left) / rect.width;
      const f = clamp(t * (COLS - 1), 0, COLS - 1);
      const i = Math.floor(f);
      const j = Math.min(COLS - 1, i + 1);
      const k = f - i;
      return snow[i] * (1 - k) + snow[j] * k;
    }

    function consumeSnow(ball, rect, amount) {
      if (!rect || amount <= 0) return 0;
      const center = ((ball.x - rect.left) / rect.width) * (COLS - 1);
      const span = Math.max(1.2, (ball.r / rect.width) * (COLS - 1) * 1.2);
      let consumed = 0;
      const start = Math.max(0, Math.floor(center - span));
      const end = Math.min(COLS - 1, Math.ceil(center + span));
      for (let i = start; i <= end; i++) {
        const d = Math.abs(i - center) / span;
        const w = Math.max(0, 1 - d * d);
        if (w <= 0) continue;
        const take = Math.min(snow[i], amount * w);
        snow[i] -= take;
        consumed += take * w;
      }
      if (consumed > 0 && ball.r < MAX_BALL_R) {
        const area = Math.PI * ball.r * ball.r + consumed * 8;
        ball.r = Math.min(MAX_BALL_R, Math.sqrt(area / Math.PI));
      }
      if (consumed > 0.08 && Math.random() < Math.min(0.7, consumed * 0.28)) {
        const surfaceY = rect.top - snowHeightAt(ball.x, rect);
        spawnPuffs(ball.x + (Math.random() - 0.5) * ball.r, surfaceY, 1, 55 + ball.r * 2.5, ball.r * 0.5);
      }
      return consumed;
    }

    function moundDeltas(x, rect, spreadRadius, area) {
      const deltas = [];
      if (!rect || area <= 0) return deltas;
      const center = ((x - rect.left) / rect.width) * (COLS - 1);
      const span = Math.max(2.2, (spreadRadius / rect.width) * (COLS - 1));
      const start = Math.max(0, Math.floor(center - span));
      const end = Math.min(COLS - 1, Math.ceil(center + span));
      const weights = [];
      let sum = 0;
      for (let i = start; i <= end; i++) {
        const d = Math.abs(i - center) / span;
        if (d >= 1) continue;
        const w = (1 - d * d) * (1 - d * d);
        weights.push([i, w]);
        sum += w;
      }
      if (!sum) return deltas;
      const colWidth = rect.width / (COLS - 1);
      let scale = area / (sum * colWidth);
      for (const [i, w] of weights) {
        const room = Math.max(0, MAX_DRIFT - snow[i]);
        if (w > 0) scale = Math.min(scale, room / w);
      }
      for (const [i, w] of weights) {
        const delta = w * scale;
        if (delta > 0) deltas.push([i, delta]);
      }
      return deltas;
    }

    function drawSnowPile(rect) {
      const baseY = rect.top + 1.5;
      const left = rect.left;
      const right = rect.right;
      const w = rect.width;
      const pts = [];
      for (let i = 0; i < COLS; i++) {
        pts.push([left + (i / (COLS - 1)) * w, baseY - Math.max(0, snow[i])]);
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(left, baseY);
      ctx.lineTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < COLS - 1; i++) {
        const xc = (pts[i][0] + pts[i + 1][0]) / 2;
        const yc = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
      }
      const last = pts[COLS - 1];
      ctx.quadraticCurveTo(last[0], last[1], right, last[1]);
      ctx.lineTo(right, baseY);
      ctx.closePath();

      ctx.shadowColor = isDark ? 'rgba(0,0,0,0.5)' : 'rgba(90,90,90,0.28)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      const grad = ctx.createLinearGradient(0, baseY - MAX_SNOW, 0, baseY);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.6, '#ffffff');
      grad.addColorStop(1, isDark ? '#ececec' : '#f0f0f0');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(120,120,120,0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- Snow dust ---------- */

    function spawnPuffs(x, y, count, energy, spread) {
      for (let i = 0; i < count && puffs.length < 200; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = energy * (0.25 + Math.random() * 0.75);
        const life = 0.35 + Math.random() * 0.55;
        puffs.push({
          x: x + (Math.random() - 0.5) * spread,
          y: y + (Math.random() - 0.5) * spread * 0.45,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - energy * 0.35,
          r: 0.7 + Math.random() * 1.8,
          life,
          maxLife: life,
        });
      }
    }

    function updatePuffs(dt) {
      for (let i = puffs.length - 1; i >= 0; i--) {
        const puff = puffs[i];
        puff.life -= dt;
        if (puff.life <= 0) {
          puffs.splice(i, 1);
          continue;
        }
        puff.vy += GRAVITY * 0.52 * dt;
        puff.vx *= Math.pow(0.35, dt);
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
      }
    }

    function updateCollapses(dt) {
      for (let i = collapses.length - 1; i >= 0; i--) {
        const collapse = collapses[i];
        collapse.elapsed += dt;
        const p = Math.min(1, collapse.elapsed / collapse.duration);
        const q = p <= 0.1 ? 0 : (p - 0.1) / 0.9;
        const eased = q <= 0 ? 0 : (1 - (1 + 7.8 * q) * Math.exp(-9 * q)) / 0.9989;
        const diff = eased - collapse.lastEase;
        if (diff > 0) {
          for (const [idx, delta] of collapse.deltas) {
            snow[idx] = Math.min(MAX_DRIFT, snow[idx] + delta * diff);
          }
        }
        collapse.lastEase = eased;
        const rect = ledgePrev;
        if (rect && p < 0.92 && Math.random() < dt * 14) {
          const top = rect.top - snowHeightAt(collapse.x, rect);
          spawnPuffs(collapse.x + (Math.random() - 0.5) * 42, top, 1, 42, 12);
        }
        if (p >= 1) collapses.splice(i, 1);
      }
    }

    function drawPuffs() {
      for (const puff of puffs) {
        const alpha = Math.max(0, puff.life / puff.maxLife);
        ctx.fillStyle = isDark
          ? 'rgba(255,255,255,' + (alpha * 0.18).toFixed(3) + ')'
          : 'rgba(120,120,120,' + (alpha * 0.2).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(puff.x + (isDark ? 0 : 0.5), puff.y + (isDark ? 0 : 0.7), puff.r * (0.75 + alpha * 0.35), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + (alpha * 0.92).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, puff.r * (0.65 + alpha * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* ---------- Snowballs and snowmen ---------- */

    function resetEntities() {
      balls = [];
      snowmen = [];
      puffs = [];
      collapses = [];
      held = null;
      hoverBall = null;
      hoverTargetX = 0;
      hoverTravel = 0;
      hoverTravelLastX = null;
      hoverTravelLastT = 0;
    }

    function hitBall(x, y) {
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        const dx = x - b.x;
        const dy = y - b.y;
        const r = b.r + 4;
        if (dx * dx + dy * dy <= r * r) return b;
      }
      return null;
    }

    function snowmanParts(snowman) {
      const parts = [];
      let y = snowman.baseY;
      for (let i = 0; i < snowman.balls.length; i++) {
        const ball = snowman.balls[i];
        const r = ball.r;
        if (i === 0) {
          y -= r;
        } else {
          const prev = parts[i - 1];
          const overlap = Math.min(prev.r, r) * 0.28;
          y = prev.y - prev.r - r + overlap;
        }
        parts.push({ x: snowman.x, y, r, seed: ball.seed || i * 2.7 });
      }
      return parts;
    }

    function snowmanDrawParts(snowman) {
      const parts = snowmanParts(snowman);
      if (snowman.placed) {
        const top = parts[parts.length - 1];
        const tt = snowman.placed.t;
        const k = clamp(1 - Math.exp(-9 * tt) * Math.cos(13 * tt), 0, 1.06);
        top.x = snowman.placed.x + (top.x - snowman.placed.x) * k;
        top.y = snowman.placed.y + (top.y - snowman.placed.y) * k;
      }
      if (snowman.wobbleAge !== undefined && snowman.wobbleAge < 1.6) {
        const wobble = Math.sin(snowman.wobbleAge * 22) * Math.exp(-snowman.wobbleAge * 6) * 0.03;
        for (let i = 1; i < parts.length; i++) {
          const part = parts[i];
          part.x += (snowman.baseY - part.y) * wobble;
        }
      }
      return parts;
    }

    function snowmanTopBall(snowman) {
      const parts = snowmanParts(snowman);
      return parts[parts.length - 1];
    }

    function collapseSnowman(snowman, ball) {
      const parts = snowmanParts(snowman);
      snowmen = snowmen.filter((item) => item !== snowman);
      if (ball) {
        balls = balls.filter((item) => item !== ball);
        if (hoverBall === ball) hoverBall = null;
        if (held && held.ball === ball) {
          held = null;
          root.classList.remove('szkpp-snow-dragging');
        }
      }
      const rect = ledgePrev || getLedgeRect();
      const baseR = parts[0].r;
      let area = 0;
      for (const part of parts) area += Math.PI * part.r * part.r * 0.82;
      if (ball) area += Math.PI * ball.r * ball.r * 0.82;
      const collapseParts = parts.map((part, index) => ({
        x: part.x,
        y: part.y,
        r: part.r,
        seed: part.seed,
        vx: (index % 2 === 0 ? -1 : 1) * (10 + Math.min(index * 4, 16)),
      }));
      if (ball) {
        collapseParts.push({
          x: ball.x,
          y: ball.y,
          r: ball.r,
          seed: ball.seed || 0,
          vx: ball.vx * 0.04,
        });
      }
      if (rect) {
        const deltas = moundDeltas(snowman.x, rect, Math.max(baseR * 2.2, 48), area);
        collapses.push({
          x: snowman.x,
          parts: collapseParts,
          deltas,
          elapsed: 0,
          duration: 0.95,
          lastEase: 0,
        });
      }
      const top = parts[parts.length - 1];
      const midY = (top.y + parts[0].y) / 2;
      spawnPuffs(snowman.x, midY, 20, 150, baseR * 1.5);
      if (ball) spawnPuffs(ball.x, ball.y, 10, 120, ball.r);
    }

    function tryStack(ball, rect) {
      if (!rect) return false;
      const nearTop = (target, targetR, dx, dy) => {
        const sumR = targetR + ball.r;
        return Math.abs(dx) < targetR * 0.95 && dy < targetR * 0.4 && dy > -sumR * 1.5;
      };

      for (const target of balls) {
        if (target === ball || (held && held.ball === target) || target === hoverBall) continue;
        if (Math.abs(target.vx) > 45 || target.vy !== 0) continue;
        const dy = ball.y - target.y;
        if (!nearTop(target.x, target.r, ball.x - target.x, dy)) continue;
        const groundY = target.y + target.r;
        const targetSeed = target.seed;
        const ballSeed = ball.seed;
        balls = balls.filter((b) => b !== target && b !== ball);
        snowmen.push({
          x: target.x,
          baseY: groundY,
          balls: [
            { r: target.r, seed: targetSeed },
            { r: ball.r, seed: ballSeed },
          ],
          placed: { x: ball.x, y: ball.y, t: 0 },
          headAge: 0,
          wobbleAge: 0,
        });
        return true;
      }

      for (const snowman of snowmen) {
        const top = snowmanTopBall(snowman);
        const dy = ball.y - top.y;
        if (!nearTop(top.x, top.r, ball.x - top.x, dy)) continue;
        if (ball.r > top.r * 1.2) {
          collapseSnowman(snowman, ball);
          return true;
        }
        snowman.balls.push({ r: ball.r, seed: ball.seed });
        snowman.placed = { x: ball.x, y: ball.y, t: 0 };
        snowman.headAge = 0;
        snowman.wobbleAge = 0;
        balls = balls.filter((b) => b !== ball);
        return true;
      }
      return false;
    }

    function drawSnowBall(x, y, r, rot, seed, squash, alpha) {
      ctx.save();
      if (alpha !== undefined) ctx.globalAlpha = alpha;
      const sy = squash === undefined ? 1 : squash;
      const phase = seed || 0;
      const angleOffset = rot || 0;
      const steps = 36;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const aa = a + angleOffset;
        const wob = 1 + 0.022 * Math.sin(aa * 3 + phase) + 0.016 * Math.sin(aa * 5 + phase * 1.6);
        const px = x + Math.cos(a) * r * wob;
        const py = y + Math.sin(a) * r * wob * sy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const grad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.36, r * 0.1, x, y, r * 1.04);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.62, '#ffffff');
      grad.addColorStop(1, isDark ? '#e5e5e5' : '#ededed');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = isDark ? 'rgba(0,0,0,0.34)' : 'rgba(120,120,120,0.34)';
      ctx.stroke();
      if (r >= 6) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = isDark ? 'rgba(120,120,120,0.22)' : 'rgba(120,120,120,0.14)';
        const count = clamp(Math.round(r * 0.5), 4, 12);
        for (let k = 0; k < count; k++) {
          const ang = phase * 1.7 + k * 2.399 + angleOffset;
          const rad = r * (0.25 + 0.65 * ((k * 0.618 + phase * 0.13) % 1));
          ctx.beginPath();
          ctx.arc(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad * sy, Math.max(0.5, r * 0.04), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    function drawTwig(x, y, dir, r) {
      ctx.save();
      ctx.strokeStyle = COLORS.coal;
      ctx.lineWidth = Math.max(1.4, r * 0.085);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + dir * r * 0.6, y - r * 0.12, x + dir * r * 1.15, y - r * 0.52);
      ctx.moveTo(x + dir * r * 0.52, y - r * 0.14);
      ctx.lineTo(x + dir * r * 0.7, y - r * 0.58);
      ctx.moveTo(x + dir * r * 0.78, y - r * 0.28);
      ctx.lineTo(x + dir * r * 1.08, y - r * 0.2);
      ctx.stroke();
      ctx.restore();
    }

    function drawScarf(part, alpha) {
      const { x, y, r } = part;
      ctx.save();
      ctx.globalAlpha = alpha;
      const swing = (1 - alpha) * -r * 0.15;
      ctx.fillStyle = COLORS.scarfTail;
      ctx.beginPath();
      ctx.moveTo(x + r * 0.18, y + r * 0.35);
      ctx.quadraticCurveTo(x + r * 0.55, y + r * 0.55 + swing, x + r * 0.62, y + r * 1.32 + swing);
      ctx.lineTo(x + r * 0.28, y + r * 1.34 + swing);
      ctx.quadraticCurveTo(x + r * 0.3, y + r * 0.82, x + r * 0.02, y + r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COLORS.scarf;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.92, y + r * 0.16);
      ctx.quadraticCurveTo(x - r * 0.45, y + r * 0.58, x - r * 0.02, y + r * 0.54);
      ctx.quadraticCurveTo(x + r * 0.48, y + r * 0.52, x + r * 0.94, y + r * 0.12);
      ctx.quadraticCurveTo(x + r * 0.9, y + r * 0.58, x + r * 0.36, y + r * 0.8);
      ctx.quadraticCurveTo(x - r * 0.06, y + r * 0.94, x - r * 0.5, y + r * 0.78);
      ctx.quadraticCurveTo(x - r * 0.9, y + r * 0.62, x - r * 0.92, y + r * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawSnowmanFace(part, age) {
      const scale = clamp(1 - Math.exp(-7 * age) * Math.cos(14 * age), 0, 1.12);
      if (scale <= 0.02) return;
      const { x, y, r } = part;
      const gx = pointer ? clamp((pointer.x - x) / (r * 5), -1, 1) : 0;
      const gy = pointer ? clamp((pointer.y - y) / (r * 5), -1, 1) : 0;
      const fx = x + gx * r * 0.1;
      const fy = y + gy * r * 0.08;

      ctx.fillStyle = COLORS.coal;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(fx + side * r * 0.27, fy - r * 0.13);
        ctx.scale(scale * r * 0.105, scale * r * 0.105);
        ctx.beginPath();
        ctx.moveTo(-1, 0.2);
        ctx.quadraticCurveTo(-0.9, -1, 0.2, -1);
        ctx.quadraticCurveTo(1.1, -0.8, 1, -0.1);
        ctx.quadraticCurveTo(0.8, 0.9, -0.2, 0.9);
        ctx.quadraticCurveTo(-1, 0.8, -1, 0.2);
        ctx.fill();
        ctx.restore();
      }

      const dir = gx < -0.05 ? -1 : 1;
      ctx.save();
      ctx.translate(fx, fy + r * 0.08);
      ctx.scale(scale * dir, scale);
      ctx.fillStyle = COLORS.carrot;
      ctx.beginPath();
      ctx.moveTo(-r * 0.06, -r * 0.13);
      ctx.quadraticCurveTo(r * 0.28, -r * 0.14, r * 0.72, r * 0.04);
      ctx.quadraticCurveTo(r * 0.32, r * 0.17, -r * 0.05, r * 0.16);
      ctx.quadraticCurveTo(-r * 0.14, r * 0.02, -r * 0.06, -r * 0.13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120,55,25,0.2)';
      ctx.beginPath();
      ctx.moveTo(r * 0.08, r * 0.07);
      ctx.quadraticCurveTo(r * 0.4, r * 0.07, r * 0.72, r * 0.04);
      ctx.quadraticCurveTo(r * 0.32, r * 0.17, r * 0.02, r * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawSnowman(snowman) {
      const parts = snowmanDrawParts(snowman);
      for (const part of parts) drawSnowBall(part.x, part.y, part.r, 0, part.seed);
      if (parts.length < 2) return;
      const top = parts[parts.length - 1];
      const below = parts[parts.length - 2];
      const age = snowman.headAge || 0;
      const armScale = clamp(1 - Math.exp(-6 * age) * Math.cos(11 * age), 0, 1.08);
      if (armScale > 0.04) {
        drawTwig(below.x - below.r * 0.82, below.y - below.r * 0.08, -1, below.r * armScale);
        drawTwig(below.x + below.r * 0.82, below.y - below.r * 0.08, 1, below.r * armScale);
      }
      if (snowman.balls.length >= SCARF_BALLS) {
        const scarfAlpha = clamp((age - 0.15) / 0.35, 0, 1);
        if (scarfAlpha > 0) drawScarf(top, scarfAlpha);
      }
      drawSnowmanFace(top, age);
    }

    function findSnowmanHitAt(x, y, r) {
      for (const snowman of snowmen) {
        const parts = snowmanParts(snowman);
        for (const part of parts) {
          const dx = x - part.x;
          const dy = y - part.y;
          const min = r + part.r;
          if (dx * dx + dy * dy < min * min) return snowman;
        }
      }
      return null;
    }

    function updateSnowmenCollision(ball) {
      for (const snowman of snowmen) {
        const parts = snowmanParts(snowman);
        for (const part of parts) {
          const dx = ball.x - part.x;
          const dy = ball.y - part.y;
          const min = ball.r + part.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const dist = Math.sqrt(d2) || 0.01;
          const nx = dx / dist;
          const ny = dy / dist;
          ball.x = part.x + nx * min;
          ball.y = part.y + ny * min;
          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            ball.vx -= 1.25 * vn * nx;
            ball.vy -= 1.25 * vn * ny;
          }
        }
      }
    }

    function updateSnowmen(dt) {
      for (const snowman of snowmen) {
        snowman.headAge = (snowman.headAge || 0) + dt;
        snowman.wobbleAge = (snowman.wobbleAge === undefined ? 10 : snowman.wobbleAge) + dt;
        if (snowman.placed) {
          snowman.placed.t += dt;
          if (snowman.placed.t > 0.65) snowman.placed = null;
        }
      }
    }

    function updateBalls(dt, rect) {
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        if ((held && held.ball === ball) || hoverBall === ball) continue;
        const prevX = ball.x;
        const prevY = ball.y;
        ball.vy += GRAVITY * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.rot = (ball.rot || 0) + (ball.vx * dt) / Math.max(4, ball.r);

        if (rect) {
          const minX = rect.left + ball.r;
          const maxX = rect.right - ball.r;
          if (ball.x < minX) {
            ball.x = minX;
            if (ball.vx < 0) ball.vx = -ball.vx * 0.35;
          } else if (ball.x > maxX) {
            ball.x = maxX;
            if (ball.vx > 0) ball.vx = -ball.vx * 0.35;
          }
        }

        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > THROW_SPEED) {
          const hit = findSnowmanHitAt(ball.x, ball.y, ball.r);
          const midHit = findSnowmanHitAt((prevX + ball.x) / 2, (prevY + ball.y) / 2, ball.r);
          if (hit || midHit) {
            collapseSnowman(hit || midHit, ball);
            continue;
          }
        }
        updateSnowmenCollision(ball);

        if (rect) {
          const surface = rect.top - snowHeightAt(ball.x, rect);
          const contactY = surface - ball.r;
          if (ball.vy >= 0 && ball.y >= contactY) {
            const moved = Math.abs(ball.x - prevX);
            if (moved > 0.04 && snowHeightAt(ball.x, rect) > 0.15) {
              consumeSnow(ball, rect, Math.min(2, 0.15 + moved * 0.28));
              ball.y = Math.min(ball.y, rect.top - snowHeightAt(ball.x, rect) - ball.r);
            }
            const ground = rect.top - snowHeightAt(ball.x, rect) - ball.r;
            if (ball.y > ground) ball.y = ground;
            ball.rest = true;
            if (ball.vy > 120) {
              if (ball.vy > 260) {
                spawnPuffs(ball.x, ground + ball.r, 3, 70 + ball.vy * 0.1, ball.r * 0.4);
              }
              ball.vy = -ball.vy * 0.22;
              ball.rest = false;
            } else {
              ball.vy = 0;
            }
            ball.vx *= Math.pow(0.32, dt);
            if (Math.abs(ball.vx) < 2.5) ball.vx = 0;
          } else {
            ball.rest = false;
          }
        }
      }
    }

    function drawCollapses(rect) {
      if (!rect) return;
      for (const collapse of collapses) {
        const p = Math.min(1, collapse.elapsed / collapse.duration);
        const fall = 1 - Math.pow(1 - p, 3);
        const alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
        for (const part of collapse.parts) {
          const x = clamp(part.x + part.vx * p, rect.left + part.r * 0.5, rect.right - part.r * 0.5);
          const ground = rect.top - snowHeightAt(x, rect) - part.r * 0.18;
          const y = part.y + (ground - part.y) * fall;
          const squash = 1 - 0.68 * p;
          drawSnowBall(x, y, part.r, 0, part.seed, squash, alpha);
        }
      }
    }

    function drawEntities(rect) {
      if (!rect) return;
      for (const snowman of snowmen) drawSnowman(snowman);
      for (const ball of balls) drawSnowBall(ball.x, ball.y, ball.r, ball.rot || 0, ball.seed);
      drawCollapses(rect);
    }

    /* ---------- Geometry and pointer interaction ---------- */

    function getLedgeRect() {
      const el = document.getElementById('szkpp-search-input');
      if (!el || el.getClientRects().length === 0) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 10) return null;
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    }

    function updateLedge() {
      const rect = getLedgeRect();
      if (rect && ledgePrev) {
        const dx = rect.left - ledgePrev.left;
        const dy = rect.top - ledgePrev.top;
        if (dx || dy) {
          for (const ball of balls) {
            ball.x += dx;
            ball.y += dy;
          }
          for (const snowman of snowmen) {
            snowman.x += dx;
            snowman.baseY += dy;
            if (snowman.placed) {
              snowman.placed.x += dx;
              snowman.placed.y += dy;
            }
          }
        }
      }
      if (!rect && (balls.length || snowmen.length)) {
        resetEntities();
      }
      ledgePrev = rect;
      return rect;
    }

    function inSnowZone(x, y, rect) {
      if (!rect) return false;
      return x >= rect.left && x <= rect.right && y >= rect.top - MAX_DRIFT - 12 && y <= rect.top - 0.5;
    }

    function isInteractiveTarget(target) {
      return !!(target && typeof target.closest === 'function' && target.closest('a, button, input, textarea, select, label, [contenteditable="true"]'));
    }

    function updateHoverCursor(value) {
      if (hoverCursor === value) return;
      hoverCursor = value;
      root.classList.toggle('szkpp-snow-hover', value);
    }

    function resetHoverTravel() {
      hoverTravel = 0;
      hoverTravelLastX = null;
      hoverTravelLastT = 0;
    }

    function releaseHover() {
      if (!hoverBall) return;
      const ball = hoverBall;
      hoverBall = null;
      ball.vx = clamp(ball.vx * 0.55, -900, 900);
      ball.vy = 0;
    }

    function startHoverBall(x, rect) {
      const r = HOVER_RADIUS;
      const bx = clamp(x, rect.left + r, rect.right - r);
      const by = rect.top - snowHeightAt(bx, rect) - r;
      const ball = { x: bx, y: by, r, vx: 0, vy: 0, rot: 0, seed: Math.random() * 10 };
      balls.push(ball);
      hoverBall = ball;
      hoverTargetX = x;
      consumeSnow(ball, rect, 0.35);
      ball.y = rect.top - snowHeightAt(ball.x, rect) - ball.r;
    }

    function clampHeldBall(ball, rect) {
      if (!rect) return;
      const minX = rect.left + ball.r;
      const maxX = rect.right - ball.r;
      ball.x = clamp(ball.x, minX, maxX);
      const ground = rect.top - snowHeightAt(ball.x, rect) - ball.r;
      if (ball.y > ground) ball.y = ground;
    }

    function updateHoverBall(dt, rect) {
      const ball = hoverBall;
      if (!ball || !rect) return;
      const targetX = clamp(hoverTargetX, rect.left + ball.r, rect.right - ball.r);
      const dx = targetX - ball.x;
      if (Math.abs(dx) > 0.03) {
        const move = dx * (1 - Math.exp(-18 * dt));
        ball.x += move;
        ball.rot = (ball.rot || 0) + move / Math.max(4, ball.r);
        ball.vx = clamp(move / Math.max(dt, 0.001), -1400, 1400);
        if (Math.abs(move) > 0.02) {
          consumeSnow(ball, rect, Math.min(2.2, 0.2 + Math.abs(move) * 0.42));
        }
      } else {
        ball.vx *= Math.exp(-14 * dt);
      }
      const targetY = rect.top - snowHeightAt(ball.x, rect) - ball.r;
      ball.y += (targetY - ball.y) * (1 - Math.exp(-20 * dt));
      if (Math.abs(targetY - ball.y) < 0.05) ball.y = targetY;
    }

    function consumeWhileNearPile(ball, rect) {
      if (!rect || ball.x < rect.left || ball.x > rect.right) return;
      const surface = rect.top - snowHeightAt(ball.x, rect);
      if (ball.y + ball.r > surface - 4 && ball.y + ball.r < rect.top + 18) {
        consumeSnow(ball, rect, 0.45);
      }
    }

    function onPointerMove(e) {
      if (!active) return;
      const x = e.clientX;
      const y = e.clientY;
      pointer = { x, y };
      const rect = ledgePrev || getLedgeRect();

      if (held) {
        if (e.cancelable) e.preventDefault();
        const ball = held.ball;
        ball.x = x - held.offsetX;
        ball.y = y - held.offsetY;
        clampHeldBall(ball, rect);
        consumeWhileNearPile(ball, rect);
        clampHeldBall(ball, rect);
        held.samples.push({ x: ball.x, y: ball.y, t: performance.now() });
        if (held.samples.length > 12) held.samples.shift();
        return;
      }

      if (e.pointerType === 'touch' || e.buttons !== 0) {
        releaseHover();
        resetHoverTravel();
        updateHoverCursor(!!hitBall(x, y));
        return;
      }

      const zoneOk = inSnowZone(x, y, rect) && !isInteractiveTarget(e.target);
      if (!zoneOk) {
        if (hoverBall) releaseHover();
        resetHoverTravel();
        updateHoverCursor(!!hitBall(x, y));
        return;
      }

      if (hoverBall && !balls.includes(hoverBall)) hoverBall = null;
      if (hoverBall) {
        hoverTargetX = x;
        updateHoverCursor(true);
        return;
      }

      if (hitBall(x, y)) {
        resetHoverTravel();
        updateHoverCursor(true);
        return;
      }

      if (snowHeightAt(x, rect) < 0.8) {
        resetHoverTravel();
        updateHoverCursor(false);
        return;
      }

      const now = performance.now();
      if (hoverTravelLastX === null || now - hoverTravelLastT > 450) hoverTravel = 0;
      else hoverTravel += Math.abs(x - hoverTravelLastX);
      hoverTravelLastX = x;
      hoverTravelLastT = now;

      if (hoverTravel >= HOVER_START_TRAVEL) {
        startHoverBall(x, rect);
        resetHoverTravel();
      }
      updateHoverCursor(!!hoverBall || snowHeightAt(x, rect) >= 0.8);
    }

    function grabBall(ball, x, y) {
      if (hoverBall === ball) hoverBall = null;
      resetHoverTravel();
      held = {
        ball,
        offsetX: x - ball.x,
        offsetY: y - ball.y,
        samples: [{ x: ball.x, y: ball.y, t: performance.now() }],
      };
      ball.vx = 0;
      ball.vy = 0;
      ball.rest = false;
      suppressClickUntil = performance.now() + 350;
      root.classList.add('szkpp-snow-dragging');
    }

    function onPointerDown(e) {
      if (!active || (e.button !== undefined && e.button !== 0)) return;
      const x = e.clientX;
      const y = e.clientY;
      pointer = { x, y };
      const rect = ledgePrev || getLedgeRect();
      const hit = hitBall(x, y);
      if (hit) {
        grabBall(hit, x, y);
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        try {
          root.setPointerCapture(e.pointerId);
        } catch (err) {
          /* ignore */
        }
        return;
      }
      if (!rect || !inSnowZone(x, y, rect) || isInteractiveTarget(e.target)) return;
      if (snowHeightAt(x, rect) < 1.2) return;
      const r = HOVER_RADIUS;
      const bx = clamp(x, rect.left + r, rect.right - r);
      const ball = {
        x: bx,
        y: rect.top - snowHeightAt(bx, rect) - r,
        r,
        vx: 0,
        vy: 0,
        rot: 0,
        seed: Math.random() * 10,
      };
      balls.push(ball);
      consumeSnow(ball, rect, 0.5);
      ball.y = rect.top - snowHeightAt(ball.x, rect) - ball.r;
      spawnPuffs(ball.x, rect.top - snowHeightAt(ball.x, rect), 4, 70, r);
      grabBall(ball, x, y);
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      try {
        root.setPointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
    }

    function finishPointer(e, cancelled) {
      if (!held) return;
      const ball = held.ball;
      const samples = held.samples;
      held = null;
      root.classList.remove('szkpp-snow-dragging');
      try {
        root.releasePointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
      suppressClickUntil = performance.now() + 350;

      let vx = 0;
      let vy = 0;
      const now = performance.now();
      const recent = samples.filter((sample) => now - sample.t < 120);
      if (!cancelled && recent.length >= 2) {
        const first = recent[0];
        const last = recent[recent.length - 1];
        const dt = Math.max(1, last.t - first.t) / 1000;
        vx = clamp((last.x - first.x) / dt, -1800, 1800);
        vy = clamp((last.y - first.y) / dt, -1800, 1200);
      }

      const rect = ledgePrev || getLedgeRect();
      if (!cancelled && tryStack(ball, rect)) return;
      ball.vx = cancelled ? 0 : vx * 0.9;
      ball.vy = cancelled ? 0 : vy * 0.9;
    }

    function onPointerUp(e) {
      if (!active) return;
      if (held && typeof e.clientX === 'number') {
        const rect = ledgePrev || getLedgeRect();
        held.ball.x = e.clientX - held.offsetX;
        held.ball.y = e.clientY - held.offsetY;
        clampHeldBall(held.ball, rect);
        held.samples.push({ x: held.ball.x, y: held.ball.y, t: performance.now() });
        if (held.samples.length > 12) held.samples.shift();
      }
      finishPointer(e, false);
    }

    function onPointerCancel(e) {
      if (!active) return;
      finishPointer(e, true);
    }

    function onClickCapture(e) {
      if (!active || performance.now() >= suppressClickUntil) return;
      suppressClickUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    }

    function onPointerLeave() {
      if (!active) return;
      releaseHover();
      resetHoverTravel();
      updateHoverCursor(false);
    }

    function onBlur() {
      if (!active) return;
      releaseHover();
      resetHoverTravel();
      updateHoverCursor(false);
      if (held) {
        finishPointer({ pointerId: -1 }, true);
      }
    }

    /* ---------- Frame loop ---------- */

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function frame(now) {
      if (!active) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      isDark = detectDark();

      const rect = updateLedge();
      if (rect) refillSnow(dt);
      updateFlakes(dt, now);
      updateHoverBall(dt, rect);
      updateBalls(dt, rect);
      updateSnowmen(dt);
      updateCollapses(dt);
      updatePuffs(dt);

      ctx.clearRect(0, 0, width, height);
      if (rect) drawSnowPile(rect);
      drawEntities(rect);
      drawPuffs();
      drawFlakes(now);

      rafId = requestAnimationFrame(frame);
    }

    function onResize() {
      if (!active) return;
      resize();
      seedFlakes();
    }

    function onVisibilityChange() {
      if (!document.hidden) lastTime = performance.now();
    }

    function addListeners() {
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('pointerup', onPointerUp, true);
      window.addEventListener('pointercancel', onPointerCancel, true);
      window.addEventListener('click', onClickCapture, true);
      window.addEventListener('resize', onResize);
      window.addEventListener('blur', onBlur);
      document.addEventListener('pointerleave', onPointerLeave);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function removeListeners() {
      window.removeEventListener('pointermove', onPointerMove, { passive: false });
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function start() {
      active = true;
      canvas.hidden = false;
      resize();
      seedSnow();
      seedFlakes();
      resetEntities();
      ledgePrev = getLedgeRect();
      addListeners();
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      removeListeners();
      root.classList.remove('szkpp-snow-hover', 'szkpp-snow-dragging');
      hoverCursor = false;
      resetEntities();
      ctx.clearRect(0, 0, width, height);
      canvas.hidden = true;
    }

    function setEnabled(value) {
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

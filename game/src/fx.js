// Particles and juice: goal confetti, sprint dust, golden-shot flames,
// tackle rings and save sparks. Particles live in state.fx and are
// spawned by the match engine; this file updates and draws them.

import { worldToScreen, SX } from './config.js';

const CONFETTI = ['#ffd60a', '#ef476f', '#06d6a0', '#4cc9f0', '#ffffff', '#f77f00'];

export function spawnConfetti(state, wx, wy, n = 90) {
  for (let i = 0; i < n; i += 1) {
    state.fx.push({
      kind: 'confetti', x: wx, y: wy,
      vx: (state.rng() - 0.5) * 420, vy: -state.rng() * 380 - 60,
      life: 0, maxLife: 1.6 + state.rng() * 1.4,
      color: CONFETTI[Math.floor(state.rng() * CONFETTI.length)],
      size: 4 + state.rng() * 5, rot: state.rng() * 6.28, vr: (state.rng() - 0.5) * 12,
    });
  }
}

export function spawnDust(state, wx, wy, n = 3) {
  for (let i = 0; i < n; i += 1) {
    state.fx.push({
      kind: 'dust', x: wx + (state.rng() - 0.5) * 14, y: wy + (state.rng() - 0.5) * 8,
      vx: (state.rng() - 0.5) * 60, vy: -10 - state.rng() * 30,
      life: 0, maxLife: 0.4 + state.rng() * 0.3, color: '#e8f5d8', size: 3 + state.rng() * 4, rot: 0, vr: 0,
    });
  }
}

export function spawnFlame(state, wx, wy, vx, vy) {
  state.fx.push({
    kind: 'flame', x: wx, y: wy,
    vx: -vx * 0.12 + (state.rng() - 0.5) * 40, vy: -vy * 0.12 + (state.rng() - 0.5) * 40,
    life: 0, maxLife: 0.3 + state.rng() * 0.2,
    color: state.rng() < 0.5 ? '#ffd60a' : '#ff8500', size: 5 + state.rng() * 6, rot: 0, vr: 0,
  });
}

export function spawnRing(state, wx, wy, color = '#ffffff') {
  state.fx.push({ kind: 'ring', x: wx, y: wy, vx: 0, vy: 0, life: 0, maxLife: 0.45, color, size: 6, rot: 0, vr: 0 });
}

export function spawnSparks(state, wx, wy, n = 10, color = '#ffffff') {
  for (let i = 0; i < n; i += 1) {
    const a = state.rng() * Math.PI * 2;
    const sp = 80 + state.rng() * 220;
    state.fx.push({
      kind: 'spark', x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0, maxLife: 0.3 + state.rng() * 0.25, color, size: 2 + state.rng() * 2, rot: 0, vr: 0,
    });
  }
}

export function updateFx(state, dt) {
  for (const p of state.fx) {
    p.life += dt;
    if (p.kind === 'confetti') { p.vy += 300 * dt; p.vx *= 0.99; p.rot += p.vr * dt; }
    if (p.kind === 'dust') { p.vy -= 14 * dt; }
    if (p.kind === 'spark') { p.vx *= 0.9; p.vy *= 0.9; }
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  state.fx = state.fx.filter((p) => p.life < p.maxLife);
  if (state.netRipple > 0) state.netRipple = Math.max(0, state.netRipple - dt * 1.6);
}

export function drawFx(ctx, state) {
  for (const p of state.fx) {
    const s = worldToScreen(p.x, p.y);
    const t = 1 - p.life / p.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.6);
    if (p.kind === 'confetti') {
      ctx.translate(s.x, s.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.globalAlpha *= 0.75;
      ctx.beginPath(); ctx.arc(s.x, s.y, (p.size + p.life * 62) * SX, 0, Math.PI * 2); ctx.stroke();
    } else if (p.kind === 'flame') {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, p.size * t * SX + 1, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = p.color; ctx.globalAlpha *= 0.32;
      ctx.beginPath(); ctx.arc(s.x, s.y, p.size * (1.3 - t * 0.5) * SX + 1, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

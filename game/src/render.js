// Broadcast rendering: a televised 7v7 match. The pitch is a
// perspective trapezoid under tiered stands, ad boards and
// floodlights; players are chunky runners with directional strides,
// the ball rises on shots with its shadow grounded, pass chains draw
// dashed move lines, and the crowd reacts when the ball crosses the
// line. All canvas shapes — bright and readable at thumbnail size.

import {
  VIEW_WIDTH, VIEW_HEIGHT, PITCH_W, PITCH_H, GOAL_HALF,
  worldToScreen, perspScale, clamp,
} from './config.js';
import { drawFx } from './fx.js';
import { playerRating, passChainBonus, passChainCount } from './match.js';

const CROWD_COLORS = ['#e8dcc8', '#c96f4a', '#7fb3d5', '#f2f2f2', '#82c99b', '#d9a441', '#8e7cc3', '#e58e8e', '#5d8aa8', '#b5651d'];
const FONT = '"Arial Black", Arial, sans-serif';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Crowd energy 0..1: a living baseline plus goal/save excitement. */
export function crowdReaction(state) {
  return clamp(0.18 + (state.crowdExcite || 0), 0, 1);
}

function crowdTexture(ctx, x0, y0, w, h, time, seedOff, excite) {
  const cols = Math.floor(w / 7); const rows = Math.floor(h / 6);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i = r * cols + c + seedOff;
      const jump = Math.abs(Math.sin(time * (2.6 + excite * 5) + i * 1.7)) * (0.7 + excite * 3.2);
      const cx = x0 + c * 7 + 3.5; const cy = y0 + r * 6 + 3 - jump;
      ctx.fillStyle = CROWD_COLORS[Math.floor(hash(i) * CROWD_COLORS.length)];
      ctx.globalAlpha = 0.55 + hash(i + 999) * 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Arms up when the crowd erupts.
      if (hash(i + 55) < excite * 0.55) {
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - 2.4, cy - 1); ctx.lineTo(cx - 3.4, cy - 4.4);
        ctx.moveTo(cx + 2.4, cy - 1); ctx.lineTo(cx + 3.4, cy - 4.4);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawStadium(ctx, state) {
  const sunset = state.weather === 'sunset';
  const rain = state.weather === 'rain';
  const excite = crowdReaction(state);
  // Night sky surround with floodlight glow (or a sunset wash).
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  if (sunset) {
    sky.addColorStop(0, '#2d1b4e'); sky.addColorStop(0.4, '#7a3b5e'); sky.addColorStop(0.72, '#c65d3b'); sky.addColorStop(1, '#241238');
  } else if (rain) {
    sky.addColorStop(0, '#0a1a30'); sky.addColorStop(0.5, '#10263f'); sky.addColorStop(1, '#0a1a30');
  } else {
    sky.addColorStop(0, '#0b2545'); sky.addColorStop(0.5, '#13315c'); sky.addColorStop(1, '#0b2545');
  }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // Floodlight towers at the top corners.
  for (const fx of [46, 1234]) {
    const glow = ctx.createRadialGradient(fx, 30, 4, fx, 30, 230);
    glow.addColorStop(0, sunset ? 'rgba(255,170,90,0.5)' : 'rgba(255,244,190,0.45)');
    glow.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = glow; ctx.fillRect(fx - 230, 0, 460, 260);
    ctx.fillStyle = '#1c2f4d'; ctx.fillRect(fx - 4, 26, 8, 34);
    ctx.fillStyle = '#fff8d6';
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath(); ctx.arc(fx + i * 11, 22, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Far stand: two tiers of crowd over the whole top of the frame.
  const tier = sunset ? '#3a2440' : '#16283f';
  ctx.fillStyle = tier;
  ctx.fillRect(0, 56, VIEW_WIDTH, 96);
  crowdTexture(ctx, 4, 58, VIEW_WIDTH - 8, 42, state.time, 0, excite);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(0, 102, VIEW_WIDTH, 3);
  crowdTexture(ctx, 4, 106, VIEW_WIDTH - 8, 42, state.time, 5000, excite);
  // Flags along the far stand.
  const flagCols = ['#ffd60a', '#ef476f', '#4cc9f0', '#06d6a0'];
  for (let i = 0; i < 12; i += 1) {
    const fx = 60 + i * 102;
    ctx.fillStyle = flagCols[i % flagCols.length];
    const wave = Math.sin(state.time * 4 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(fx, 58); ctx.lineTo(fx + 17, 62 + wave); ctx.lineTo(fx, 68); ctx.closePath(); ctx.fill();
  }
  // Side stand wedges hugging the trapezoid edges.
  for (const side of [0, 1]) {
    const topX = side === 0 ? 215 : 1065;
    const botX = side === 0 ? 45 : 1235;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(side === 0 ? 0 : VIEW_WIDTH, 152);
    ctx.lineTo(topX, 166); ctx.lineTo(botX, 636); ctx.lineTo(side === 0 ? 0 : VIEW_WIDTH, 636);
    ctx.closePath(); ctx.clip();
    ctx.fillStyle = tier; ctx.fillRect(side === 0 ? 0 : 1020, 152, 260, 484);
    crowdTexture(ctx, side === 0 ? 2 : 1030, 156, 248, 476, state.time, side === 0 ? 10000 : 20000, excite);
    ctx.restore();
  }
  // Ad boards between stand and pitch.
  const ads = [
    ['AURORA FC', '#ffb703', '#14213d'], [state.opponent.name, state.opponent.kit, '#ffffff'],
    ['GOLDEN SHOT!', '#ffd60a', '#7f1d1d'], ['7v7 FLOODLIT CUP', '#4cc9f0', '#073b4c'],
    ['LIVE xG', '#06d6a0', '#073b2c'],
  ];
  ctx.font = `900 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ads.forEach(([text, bg, fg], i) => {
    const w = 850 / ads.length;
    const x = 215 + i * w;
    ctx.fillStyle = bg; ctx.fillRect(x + 2, 152, w - 4, 16);
    ctx.fillStyle = fg; ctx.fillText(text, x + w / 2, 161);
  });
  // Near stand strip below the pitch (behind the HUD chip bar).
  ctx.fillStyle = tier; ctx.fillRect(0, 636, VIEW_WIDTH, 84);
  crowdTexture(ctx, 4, 640, VIEW_WIDTH - 8, 76, state.time, 30000, excite);
}

// Projected-polyline helpers: every marking is drawn in world space
// and projected, so lines bend with the broadcast trapezoid.
function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.closePath();
  if (fill) ctx.fill(); else ctx.stroke();
}
function wpoly(ctx, wpts, fill) { poly(ctx, wpts.map(([x, y]) => worldToScreen(x, y)), fill); }
function wline(ctx, x0, y0, x1, y1) {
  const a = worldToScreen(x0, y0); const b = worldToScreen(x1, y1);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function wcircle(ctx, cx, cy, r, a0 = 0, a1 = Math.PI * 2) {
  ctx.beginPath();
  const steps = 44;
  for (let i = 0; i <= steps; i += 1) {
    const a = a0 + (a1 - a0) * (i / steps);
    const p = worldToScreen(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawPitch(ctx, state) {
  // Apron: a darker surround so the trapezoid reads as a stadium bowl.
  ctx.fillStyle = '#2c7a38';
  wpoly(ctx, [[-46, -26], [PITCH_W + 46, -26], [PITCH_W + 46, PITCH_H + 26], [-46, PITCH_H + 26]], true);
  // Mowing stripes: vertical bands projected with the trapezoid.
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    const x0 = (PITCH_W / stripes) * i; const x1 = (PITCH_W / stripes) * (i + 1);
    ctx.fillStyle = i % 2 ? '#3aa845' : '#47b853';
    wpoly(ctx, [[x0, 0], [x1, 0], [x1, PITCH_H], [x0, PITCH_H]], true);
  }
  // Floodlight pools + weather tint.
  for (const [lx, ly] of [[140, 90], [PITCH_W - 140, 90], [140, PITCH_H - 90], [PITCH_W - 140, PITCH_H - 90], [PITCH_W / 2, PITCH_H / 2]]) {
    const s = worldToScreen(lx, ly);
    const light = ctx.createRadialGradient(s.x, s.y, 20, s.x, s.y, 330);
    light.addColorStop(0, state.weather === 'sunset' ? 'rgba(255,190,110,0.15)' : 'rgba(255,255,220,0.12)');
    light.addColorStop(1, 'rgba(0,40,0,0)');
    ctx.fillStyle = light;
    wpoly(ctx, [[0, 0], [PITCH_W, 0], [PITCH_W, PITCH_H], [0, PITCH_H]], true);
  }
  if (state.weather === 'sunset') { ctx.fillStyle = 'rgba(255,140,60,0.07)'; wpoly(ctx, [[0, 0], [PITCH_W, 0], [PITCH_W, PITCH_H], [0, PITCH_H]], true); }
  if (state.weather === 'rain') { ctx.fillStyle = 'rgba(20,40,80,0.10)'; wpoly(ctx, [[0, 0], [PITCH_W, 0], [PITCH_W, PITCH_H], [0, PITCH_H]], true); }

  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3;
  wpoly(ctx, [[0, 0], [PITCH_W, 0], [PITCH_W, PITCH_H], [0, PITCH_H]], false);
  wline(ctx, PITCH_W / 2, 0, PITCH_W / 2, PITCH_H);
  wcircle(ctx, PITCH_W / 2, PITCH_H / 2, 92);
  const c = worldToScreen(PITCH_W / 2, PITCH_H / 2);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2); ctx.fill();
  // Boxes (world-sized, so they project with the pitch).
  const boxW = 150; const boxH = 340; const smallW = 62; const smallH = 190;
  for (const side of [0, 1]) {
    const bx = side === 0 ? 0 : PITCH_W - boxW;
    const sx = side === 0 ? 0 : PITCH_W - smallW;
    wpoly(ctx, [[bx, PITCH_H / 2 - boxH / 2], [bx + boxW, PITCH_H / 2 - boxH / 2], [bx + boxW, PITCH_H / 2 + boxH / 2], [bx, PITCH_H / 2 + boxH / 2]], false);
    wpoly(ctx, [[sx, PITCH_H / 2 - smallH / 2], [sx + smallW, PITCH_H / 2 - smallH / 2], [sx + smallW, PITCH_H / 2 + smallH / 2], [sx, PITCH_H / 2 + smallH / 2]], false);
    const px = side === 0 ? 105 : PITCH_W - 105;
    wcircle(ctx, px, PITCH_H / 2, 58, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95);
    const pp = worldToScreen(px, PITCH_H / 2);
    ctx.beginPath(); ctx.arc(pp.x, pp.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  // Corner arcs + flags.
  for (const [cx, cy, a0] of [[0, 0, 0], [PITCH_W, 0, Math.PI / 2], [PITCH_W, PITCH_H, Math.PI], [0, PITCH_H, -Math.PI / 2]]) {
    wcircle(ctx, cx, cy, 16, a0, a0 + Math.PI / 2);
    const s = worldToScreen(cx, cy);
    ctx.fillStyle = '#ffd60a';
    ctx.beginPath(); ctx.moveTo(s.x, s.y - 12); ctx.lineTo(s.x + (cx === 0 ? 11 : -11), s.y - 8); ctx.lineTo(s.x, s.y - 3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
  }
  drawGoal(ctx, state, 0);
  drawGoal(ctx, state, 1);
  if (state.weather === 'rain') drawRain(ctx, state);
}

function drawRain(ctx, state) {
  ctx.save();
  ctx.strokeStyle = 'rgba(190,220,255,0.5)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  const fall = Math.floor(state.time * 9);
  for (let i = 0; i < 110; i += 1) {
    const s = worldToScreen(hash(i * 3 + fall) * PITCH_W, hash(i * 7 + fall * 2) * PITCH_H);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - 4, s.y + 13); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(200,230,255,0.35)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i += 1) {
    const s = worldToScreen(hash(i * 11 + fall) * PITCH_W, hash(i * 13 + fall) * PITCH_H);
    ctx.beginPath(); ctx.ellipse(s.x, s.y, 5, 2, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawGoal(ctx, state, side) {
  // A goal with depth: posts on the goal line, a slanted back frame
  // and netting that ripples when the ball hits it.
  const gx = side === 0 ? 0 : PITCH_W;
  const dir = side === 0 ? -1 : 1;
  const top = worldToScreen(gx, PITCH_H / 2 - GOAL_HALF);
  const bot = worldToScreen(gx, PITCH_H / 2 + GOAL_HALF);
  const sc = perspScale(PITCH_H / 2);
  const depth = 34 * sc; const lift = 15 * sc;
  const backTop = { x: top.x + dir * depth, y: top.y - lift };
  const backBot = { x: bot.x + dir * depth, y: bot.y - lift };
  const ripple = state.netSide === side ? state.netRipple : 0;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  poly(ctx, [top, backTop, backBot, bot], true);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 5; i += 1) {
    const t = i / 5;
    const fx = top.x + (bot.x - top.x) * t; const fy = top.y + (bot.y - top.y) * t;
    const bx = backTop.x + (backBot.x - backTop.x) * t; const by = backTop.y + (backBot.y - backTop.y) * t;
    const wob = Math.sin(i * 2 + state.time * 18) * ripple * 4;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(bx + dir * wob, by); ctx.stroke();
  }
  for (let i = 1; i < 5; i += 1) {
    const t = i / 5;
    const ax = top.x + (backTop.x - top.x) * t; const ay = top.y + (backTop.y - top.y) * t;
    const bx = bot.x + (backBot.x - bot.x) * t; const by = bot.y + (backBot.y - bot.y) * t;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(backTop.x, backTop.y); ctx.lineTo(backBot.x, backBot.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(backTop.x, backTop.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(backBot.x, backBot.y); ctx.stroke();
  ctx.restore();
  // Posts.
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5 * sc; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(top.x, top.y, 4.5 * sc, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(bot.x, bot.y, 4.5 * sc, 0, Math.PI * 2); ctx.fill();
}

// ---- Move lines: pass chains, travelling passes, rising shots ------

function dashedLine(ctx, pts, color, width, dashOff) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.setLineDash([9, 7]); ctx.lineDashOffset = dashOff;
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.stroke();
  ctx.restore();
}

function arrowHead(ctx, from, to, color, size = 11) {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - Math.cos(a - 0.42) * size, to.y - Math.sin(a - 0.42) * size);
  ctx.lineTo(to.x - Math.cos(a + 0.42) * size, to.y - Math.sin(a + 0.42) * size);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawMoveLines(ctx, state) {
  const b = state.ball;
  // Pass chain: the shaped move, drawn through every passer.
  if (state.passChain.length >= 2 && b.owner && b.owner.team === state.chainTeam) {
    const pts = state.passChain.map((c) => worldToScreen(c.x, c.y));
    const carrier = worldToScreen(b.owner.x, b.owner.y);
    pts[pts.length - 1] = carrier;
    dashedLine(ctx, pts, 'rgba(255,255,255,0.75)', 3, -state.time * 46);
    for (const p of pts) {
      ctx.fillStyle = '#ffd60a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2); ctx.fill();
    }
    const bonus = passChainBonus(state, state.chainTeam);
    const label = `PASS CHAIN ×${passChainCount(state, state.chainTeam)} · SHOT +${bonus}%`;
    ctx.font = `900 12px ${FONT}`;
    const w = ctx.measureText(label).width + 18;
    const cx = clamp(carrier.x, w / 2 + 8, VIEW_WIDTH - w / 2 - 8);
    const cy = carrier.y - 86 * perspScale(b.owner.y);
    ctx.fillStyle = 'rgba(10,20,40,0.9)';
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - 11, w, 22, 11); ctx.fill();
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffd60a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 1);
  }
  // A pass travelling: lane line to the receiver plus his run arrow.
  if (!b.owner && b.passTarget && b.lastTouch) {
    const from = worldToScreen(b.lastTouch.x, b.lastTouch.y);
    const to = worldToScreen(b.passTarget.x, b.passTarget.y);
    dashedLine(ctx, [from, to], 'rgba(255,255,255,0.65)', 3, -state.time * 60);
    arrowHead(ctx, from, to, 'rgba(255,255,255,0.85)', 12);
    const tv = Math.hypot(b.passTarget.vx, b.passTarget.vy);
    if (tv > 60) {
      const runTo = worldToScreen(b.passTarget.x + b.passTarget.vx * 0.55, b.passTarget.y + b.passTarget.vy * 0.55);
      ctx.strokeStyle = 'rgba(255,214,10,0.9)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(to.x, to.y); ctx.lineTo(runTo.x, runTo.y); ctx.stroke();
      arrowHead(ctx, to, runTo, '#ffd60a', 12);
    }
  }
  // Charge preview: the rising arc the shot will take.
  if (state.charge.active && b.owner) {
    const o = b.owner;
    const from = worldToScreen(o.x, o.y);
    const gk = state.teams[1 - o.team].players[0];
    const aimY = PITCH_H / 2 + (gk.y <= PITCH_H / 2 ? GOAL_HALF * 0.66 : -GOAL_HALF * 0.66);
    const target = worldToScreen(o.team === 0 ? PITCH_W : 0, aimY);
    const lift = (26 + state.charge.power * 70) * perspScale(o.y);
    ctx.save();
    ctx.strokeStyle = state.golden[o.team] >= 100 ? 'rgba(255,214,10,0.9)' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3.5; ctx.setLineDash([7, 6]); ctx.lineDashOffset = -state.time * 50;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y - 8);
    ctx.quadraticCurveTo((from.x + target.x) / 2, Math.min(from.y, target.y) - lift, target.x, target.y - 6);
    ctx.stroke();
    ctx.restore();
  }
  // A shot in flight (or replayed): full trajectory + broadcast label.
  const shot = state.phase === 'replay' ? state.replayShot : (b.shotBy ? {
    x: b.shotFrom?.x ?? b.x, y: b.shotFrom?.y ?? b.y, targetY: b.shotTargetY,
    speedKmh: b.shotSpeedKmh, riseM: b.shotRiseM, xg: b.shotXg, team: b.shotBy.team, golden: b.golden,
    chainBonus: b.shotChainBonus,
  } : null);
  if (shot) {
    const from = worldToScreen(shot.x, shot.y);
    const gx = shot.team === 0 ? PITCH_W : 0;
    const target = worldToScreen(gx, shot.targetY ?? PITCH_H / 2);
    const ground = worldToScreen(b.x, b.y);
    const lift = (b.z || 0) * 0.55;
    const ballPos = { x: ground.x, y: ground.y - lift };
    ctx.save();
    ctx.strokeStyle = shot.golden ? 'rgba(255,214,10,0.95)' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.shadowColor = shot.golden ? 'rgba(255,170,0,0.8)' : 'rgba(255,255,255,0.5)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y - 6);
    ctx.quadraticCurveTo(ballPos.x, ballPos.y, target.x, target.y - 6);
    ctx.stroke();
    ctx.restore();
  }
}

/** Broadcast labels drawn last so players never cover them. */
function drawShotLabel(ctx, state) {
  const b = state.ball;
  const shot = state.phase === 'replay' ? state.replayShot : (b.shotBy ? {
    speedKmh: b.shotSpeedKmh, riseM: b.shotRiseM, xg: b.shotXg, golden: b.golden, chainBonus: b.shotChainBonus,
  } : null);
  if (!shot) return;
  const ground = worldToScreen(b.x, b.y);
  const ballPos = { x: ground.x, y: ground.y - (b.z || 0) * 0.55 };
  const chainNote = shot.chainBonus > 0 ? ` · CHAIN +${shot.chainBonus}%` : '';
  const label = `RISES ${shot.riseM ?? 1.8}m · ${shot.speedKmh} KM/H · xG ${(shot.xg ?? 0).toFixed(2)}${chainNote}`;
  ctx.font = `900 13px ${FONT}`;
  const w = ctx.measureText(label).width + 20;
  const cx = clamp(ballPos.x, w / 2 + 8, VIEW_WIDTH - w / 2 - 8);
  const cy = clamp(ballPos.y - 56, 190, VIEW_HEIGHT - 120);
  ctx.fillStyle = 'rgba(10,20,40,0.94)';
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - 12, w, 24, 12); ctx.fill();
  ctx.strokeStyle = shot.golden ? '#ffd60a' : '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 1);
}

function drawBall(ctx, state) {
  const b = state.ball;
  const ground = worldToScreen(b.x, b.y);
  const sc = perspScale(b.y);
  const lift = (b.z || 0) * 0.55;
  const s = { x: ground.x, y: ground.y - lift };
  const speed = Math.hypot(b.vx, b.vy);
  // Speed trail from the recorded run-up (deterministic in stills).
  if (!b.owner && speed > 280 && state.replayBuffer?.length > 4) {
    const buf = state.replayBuffer;
    ctx.save();
    for (let i = Math.max(0, buf.length - 12); i < buf.length; i += 2) {
      const f = buf[i];
      const fs = worldToScreen(f.bx, f.by);
      const t = (i - (buf.length - 12)) / 12;
      ctx.globalAlpha = 0.12 + t * 0.3;
      ctx.fillStyle = b.golden ? '#ffd60a' : '#ffffff';
      ctx.beginPath(); ctx.arc(fs.x, fs.y - (f.bz || 0) * 0.55, (3 + t * 6) * sc, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Grounded shadow: shrinks and fades as the shot rises.
  const shScale = clamp(1 - (b.z || 0) / 260, 0.45, 1);
  ctx.fillStyle = `rgba(0,0,0,${0.32 * shScale})`;
  ctx.beginPath(); ctx.ellipse(ground.x + 3, ground.y + 7 * sc, 11 * sc * shScale, 4.6 * sc * shScale, 0, 0, Math.PI * 2); ctx.fill();
  if (speed > 360 && !b.owner) {
    ctx.strokeStyle = b.golden ? 'rgba(255,214,10,0.85)' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = (b.golden ? 7 : 4) * sc; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x - b.vx * 0.085 * sc, s.y - b.vy * 0.085 * sc);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(b.spin);
  const r = (12.5 + (b.z || 0) * 0.012) * sc;
  ctx.fillStyle = b.golden ? '#ffe45e' : '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#223'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#1b1b2e';
  ctx.beginPath();
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * r * 0.29, Math.sin(a) * r * 0.29);
    ctx.lineTo(Math.cos(a + 0.5) * r * 0.38, Math.sin(a + 0.5) * r * 0.38);
    ctx.lineTo(Math.cos(a + 1.0) * r * 0.29, Math.sin(a + 1.0) * r * 0.29);
  }
  ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.27, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, state, p) {
  const def = state.teams[p.team].def;
  const s = worldToScreen(p.x, p.y);
  const sc = perspScale(p.y) * 1.85;
  const speed = Math.hypot(p.vx, p.vy);
  const moving = speed > 25;
  const legSwing = moving ? Math.sin(p.runPhase) * 7 : 0;
  const bob = moving ? Math.abs(Math.sin(p.runPhase)) * 2.2 : Math.sin(state.time * 2 + p.idx) * 0.8;
  const isGK = p.role === 'GK';
  const kit = isGK ? def.gkKit : def.kit;
  const trim = isGK ? '#14213d' : def.trim;
  const selected = p.team === 0 && p.idx === state.controlled && state.phase !== 'penalty';
  const goldenCarrier = state.ball.owner === p && state.golden[p.team] >= 100;
  const carrier = state.ball.owner === p;

  // Elliptical shadow (longer at sunset).
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  const shX = state.weather === 'sunset' ? 12 * sc : 2 * sc;
  ctx.beginPath(); ctx.ellipse(s.x + shX, s.y + 19 * sc, 15 * sc, 5.5 * sc, 0, 0, Math.PI * 2); ctx.fill();

  if (goldenCarrier) {
    const pulse = 1 + Math.sin(state.time * 8) * 0.12;
    const glow = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 46 * sc * pulse);
    glow.addColorStop(0, 'rgba(255,214,10,0.55)'); glow.addColorStop(1, 'rgba(255,214,10,0)');
    ctx.fillStyle = glow; ctx.fillRect(s.x - 48 * sc, s.y - 48 * sc, 96 * sc, 96 * sc);
  }
  if (selected) {
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 18 * sc, 19 * sc + Math.sin(state.time * 6) * 1.5, 8 * sc, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd60a';
    const ty = s.y - 54 * sc + Math.sin(state.time * 6) * 2;
    ctx.beginPath(); ctx.moveTo(s.x - 7, ty); ctx.lineTo(s.x + 7, ty); ctx.lineTo(s.x, ty + 9); ctx.closePath(); ctx.fill();
  }
  if (p.hasBallFlash > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 18 * sc, 17 * sc, 7 * sc, 0, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.save();
  ctx.translate(s.x, s.y - bob * sc);
  ctx.scale(sc, sc);
  // Lean into the run; slide and keeper-dive poses override.
  if (moving && p.slideT <= 0 && p.diveT <= 0) ctx.rotate(clamp(p.vx * 0.00045, -0.14, 0.14));
  if (p.slideT > 0) ctx.rotate(p.fx >= 0 ? 0.5 : -0.5);
  if (p.diveT > 0) { ctx.rotate(p.diveDir * 1.15); ctx.translate(p.diveDir * 11, -2); }
  // Legs + boots: stride follows run phase and speed.
  ctx.fillStyle = def.shorts;
  ctx.fillRect(-8 + legSwing * 0.5, 6, 6, 9);
  ctx.fillRect(2 - legSwing * 0.5, 6, 6, 9);
  ctx.fillStyle = p.skin;
  ctx.fillRect(-8 + legSwing * 0.5, 13, 6, 5);
  ctx.fillRect(2 - legSwing * 0.5, 13, 6, 5);
  ctx.fillStyle = '#141414';
  ctx.fillRect(-9 + legSwing * 0.75, 17, 8, 3.5);
  ctx.fillRect(1 - legSwing * 0.75, 17, 8, 3.5);
  // Arms swing against the legs; divers stretch both gloves out.
  ctx.strokeStyle = p.skin; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  const armSwing = moving ? Math.sin(p.runPhase) * 5.5 : 0;
  ctx.beginPath();
  if (p.diveT > 0) {
    ctx.moveTo(-9, -6); ctx.lineTo(-19, -14);
    ctx.moveTo(9, -6); ctx.lineTo(19, -14);
  } else if (p.celebrate > 0) {
    ctx.moveTo(-9, -6); ctx.lineTo(-16, -18);
    ctx.moveTo(9, -6); ctx.lineTo(16, -18);
  } else {
    ctx.moveTo(-9, -6); ctx.lineTo(-13, 3 + armSwing * 0.4);
    ctx.moveTo(9, -6); ctx.lineTo(13, 3 - armSwing * 0.4);
  }
  ctx.stroke();
  if (isGK) { // gloves
    ctx.fillStyle = '#ffffff';
    const gy = p.diveT > 0 ? -15 : p.celebrate > 0 ? -18 : 4;
    const gx2 = p.diveT > 0 ? 20 : 13;
    ctx.beginPath(); ctx.arc(-gx2, gy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(gx2, gy, 4, 0, Math.PI * 2); ctx.fill();
  }
  // Torso: chunky kit with trim stripe and number.
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.roundRect(-11, -11, 22, 19, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = trim;
  ctx.fillRect(-11, -3, 22, 4);
  ctx.fillStyle = isGK ? '#14213d' : def.shorts;
  ctx.font = `900 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, 4);
  // Head with hair and eyes looking toward facing.
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(0, -17, 8.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = p.hair;
  if (p.hairStyle === 0) { ctx.beginPath(); ctx.arc(0, -19.5, 8.4, Math.PI, Math.PI * 2); ctx.fill(); }
  else if (p.hairStyle === 1) { ctx.fillRect(-8.4, -25.5, 16.8, 5); ctx.beginPath(); ctx.arc(0, -21, 8.4, Math.PI, Math.PI * 2); ctx.fill(); }
  else { ctx.beginPath(); ctx.arc(0, -20.5, 5.5, Math.PI, Math.PI * 2); ctx.fill(); }
  const ex = clamp(p.fx, -1, 1) * 2.6; const ey = clamp(p.fy, -1, 1) * 1.6;
  ctx.fillStyle = '#141414';
  ctx.beginPath(); ctx.arc(-3 + ex, -16.5 + ey, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3 + ex, -16.5 + ey, 1.5, 0, Math.PI * 2); ctx.fill();
  if (p.celebrate > 0) {
    ctx.strokeStyle = '#141414'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(ex, -13.5 + ey, 3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  ctx.restore();

  // Name labels: carrier gets number + live rating, others stay small.
  if (carrier || selected) {
    const label = `${p.num} ${p.name} · ${playerRating(state, p).toFixed(1)}`;
    ctx.font = `900 12px ${FONT}`;
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(10,20,40,0.88)';
    ctx.beginPath(); ctx.roundRect(s.x - w / 2, s.y + 24 * sc, w, 18, 9); ctx.fill();
    ctx.strokeStyle = p.team === 0 ? '#ffd60a' : '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, s.x, s.y + 24 * sc + 10);
    if (selected) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(s.x - 16, s.y + 24 * sc + 22, 32, 4);
      ctx.fillStyle = p.stamina > 0.3 ? '#06d6a0' : '#ef476f';
      ctx.fillRect(s.x - 16, s.y + 24 * sc + 22, 32 * p.stamina, 4);
    }
  } else {
    ctx.font = `800 9px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = `${p.num} ${p.name}`;
    const w = ctx.measureText(label).width + 8;
    ctx.fillStyle = 'rgba(8,20,12,0.5)';
    ctx.beginPath(); ctx.roundRect(s.x - w / 2, s.y + 21 * sc, w, 12, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(label, s.x, s.y + 21 * sc + 6.5);
  }
  // Shot charge bar.
  if (state.charge.active && state.ball.owner === p) {
    const w = 62; const bx = s.x - w / 2; const by = s.y - 62 * sc;
    ctx.fillStyle = 'rgba(10,20,40,0.85)';
    ctx.beginPath(); ctx.roundRect(bx - 3, by - 3, w + 6, 14, 6); ctx.fill();
    const grad = ctx.createLinearGradient(bx, 0, bx + w, 0);
    grad.addColorStop(0, '#06d6a0'); grad.addColorStop(0.7, '#ffd60a'); grad.addColorStop(1, '#ef476f');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, w * state.charge.power, 8);
    ctx.fillStyle = '#ffffff'; ctx.font = `900 9px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('POWER', s.x, by - 9);
  }
  // Pass-target marker.
  if (state.ball.passTarget === p) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 18 * sc, 17 * sc, 7 * sc, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

export function drawMatch(ctx, state) {
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((state.rng() - 0.5) * state.shake, (state.rng() - 0.5) * state.shake);
  }
  drawStadium(ctx, state);
  drawPitch(ctx, state);
  drawMoveLines(ctx, state);
  const players = [...state.teams[0].players, ...state.teams[1].players].sort((a, b) => a.y - b.y);
  for (const p of players) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  drawShotLabel(ctx, state);
  drawFx(ctx, state);
  ctx.restore();
}

// ---- Penalty close-up -------------------------------------------------

export function drawPenaltyScene(ctx, state) {
  const pen = state.penalties;
  drawStadium(ctx, state);
  // Pitch foreground.
  ctx.fillStyle = '#3aa845'; ctx.fillRect(0, 470, VIEW_WIDTH, 250);
  ctx.fillStyle = '#47b853'; ctx.fillRect(0, 470, VIEW_WIDTH, 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(190, 470); ctx.lineTo(1090, 470); ctx.stroke();
  ctx.beginPath(); ctx.arc(640, 640, 120, Math.PI, Math.PI * 2); ctx.stroke();
  // The big goal.
  const gx = 320; const gy = 176; const gw = 640; const gh = 294;
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5;
  for (let i = 0; i <= 16; i += 1) { ctx.beginPath(); ctx.moveTo(gx + (gw / 16) * i, gy); ctx.lineTo(gx + (gw / 16) * i, gy + gh); ctx.stroke(); }
  for (let i = 0; i <= 8; i += 1) { ctx.beginPath(); ctx.moveTo(gx, gy + (gh / 8) * i); ctx.lineTo(gx + gw, gy + (gh / 8) * i); ctx.stroke(); }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10;
  ctx.strokeRect(gx, gy, gw, gh);
  // Keeper (big, centre; dives during flight).
  const gkTeam = 1 - pen.turn;
  const gk = state.teams[gkTeam].players[0];
  const dive = pen.stage === 'flight' || pen.stage === 'result' ? pen.keeperDive : 0;
  const kx = 640 + dive * Math.min(1, pen.ballX * 1.4) * 190;
  const ky = 400 - Math.min(1, pen.ballX * 1.4) * 40;
  drawBigKeeper(ctx, state, gk, kx, ky, dive);
  // Aim marker.
  if (pen.stage === 'aim') {
    const ax = 640 + pen.aimY * 260; const ay = 300 - Math.abs(pen.aimY) * 40;
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(ax, ay, 26 + Math.sin(state.time * 8) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 36, ay); ctx.lineTo(ax - 12, ay); ctx.moveTo(ax + 12, ay); ctx.lineTo(ax + 36, ay);
    ctx.moveTo(ax, ay - 36); ctx.lineTo(ax, ay - 12); ctx.moveTo(ax, ay + 12); ctx.lineTo(ax, ay + 36);
    ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = `900 20px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(pen.turn === 0 ? 'PRESS SHOOT TO STRIKE!' : 'WATCH THE STRIKER…', 640, 540);
  }
  // Ball: spot -> target.
  const spotX = 640; const spotY = 640;
  let bx = spotX; let by = spotY; let br = 17;
  if (pen.stage === 'flight' || pen.stage === 'result') {
    const t = Math.min(1, pen.ballX);
    const tx = pen.result === 'miss' ? 640 + Math.sign(pen.aimY || 1) * 360 : 640 + pen.aimY * 260;
    const ty = pen.result === 'miss' ? 250 : 300 - Math.abs(pen.aimY) * 40;
    bx = spotX + (tx - spotX) * t; by = spotY + (ty - spotY) * t; br = 17 - t * 7;
    if (pen.result === 'save' && t > 0.85) { bx += dive * -60 * (t - 0.85) * 6; by += 30 * (t - 0.85) * 6; }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(bx + 4, by + br * 0.8, br, br * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#223'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#1b1b2e';
  ctx.beginPath(); ctx.arc(bx, by, br * 0.34, 0, Math.PI * 2); ctx.fill();
  // Shooter name plate.
  if (pen.shooter) {
    ctx.fillStyle = 'rgba(10,20,40,0.88)';
    ctx.beginPath(); ctx.roundRect(440, 660, 400, 34, 10); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = `900 19px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`${pen.shooter.num} ${pen.shooter.name} — ${state.teams[pen.turn].def.name}`, 640, 678);
  }
  drawFx(ctx, state);
}

function drawBigKeeper(ctx, state, gk, x, y, dive) {
  const def = state.teams[gk.team].def;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dive * 0.7);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(4, 74, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.shorts;
  ctx.fillRect(-24, 26, 17, 34); ctx.fillRect(7, 26, 17, 34);
  ctx.fillStyle = '#141414';
  ctx.fillRect(-27, 58, 22, 9); ctx.fillRect(5, 58, 22, 9);
  ctx.strokeStyle = gk.skin; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-28, -18); ctx.lineTo(-58, dive ? -34 : 8);
  ctx.moveTo(28, -18); ctx.lineTo(58, dive ? -34 : 8);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-58, dive ? -34 : 8, 11, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(58, dive ? -34 : 8, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.gkKit;
  ctx.beginPath(); ctx.roundRect(-34, -34, 68, 64, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#14213d'; ctx.font = `900 30px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('1', 0, 2);
  ctx.fillStyle = gk.skin;
  ctx.beginPath(); ctx.arc(0, -52, 25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = gk.hair;
  ctx.beginPath(); ctx.arc(0, -59, 24, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#141414';
  ctx.beginPath(); ctx.arc(-8, -50, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -50, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#141414'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-13, -58); ctx.lineTo(-4, -56); ctx.moveTo(13, -58); ctx.lineTo(4, -56); ctx.stroke();
  ctx.restore();
}

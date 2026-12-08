// HUD, banners, commentary bar, menus, the tactics board and the
// results ceremony. Big editorial typography throughout: the score
// bug, the GOAL banner and the title must read at thumbnail size.
// The broadcast layer carries the systems the sim earns: live xG,
// tactics labels, momentum, a radar, ratings and a shot map.

import {
  VIEW_WIDTH, VIEW_HEIGHT, MODES, OPPONENTS, GOLDEN_MAX, PITCH_W, PITCH_H,
  FORMATIONS, FORMATION_NAMES, MENTALITIES, PRESSINGS, WEATHERS, clamp,
} from './config.js';
import { clockText, computeRank, manOfMatch, topRatings, playerRating, passChainBonus, passChainCount } from './match.js';

const FONT = '"Arial Black", Arial, sans-serif';

function text(ctx, str, x, y, size, color, align = 'center', weight = 900) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function badge(ctx, x, y, r, def) {
  ctx.fillStyle = def.kit;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = def.trim; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, def.code, x, y + 1, r * 0.62, def.id === 'golden' ? '#ffd60a' : '#ffffff');
}

function tacticLabel(t) {
  return `${t.formation} · ${t.mentality.toUpperCase()}`;
}

/** The broadcast scorebug: crests, score, gold clock box, half + xG. */
export function drawScorebug(ctx, state, y = 8) {
  const a = state.teams[0].def; const b = state.teams[1].def;
  const x = 352; const w = 576; const h = 48;
  ctx.fillStyle = 'rgba(8,18,38,0.95)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  badge(ctx, x + 30, y + h / 2, 19, a);
  text(ctx, a.code, x + 58, y + h / 2 + 1, 19, '#ffffff', 'left');
  const score = state.phase === 'penalty' && state.penalties
    ? `${state.penalties.score[0]} – ${state.penalties.score[1]}`
    : `${state.score[0]} – ${state.score[1]}`;
  text(ctx, score, x + 178, y + h / 2 + 1, 27, '#ffffff');
  text(ctx, b.code, x + 298, y + h / 2 + 1, 19, '#ffffff', 'right');
  badge(ctx, x + 326, y + h / 2, 19, b);
  // Gold clock box.
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.roundRect(x + 354, y + 6, 92, h - 12, 7); ctx.fill();
  text(ctx, state.phase === 'penalty' ? 'PENS' : clockText(state), x + 400, y + h / 2 + 1, 22, '#14213d');
  const halfLabel = state.phase === 'penalty' ? 'SHOOTOUT' : state.half === 1 ? '1ST HALF' : '2ND HALF';
  text(ctx, halfLabel, x + 458, y + 15, 11.5, '#8ecae6', 'left');
  text(ctx, `xG ${state.stats[0].xg.toFixed(2)}–${state.stats[1].xg.toFixed(2)}`, x + 458, y + 34, 13, '#ffd60a', 'left');
  // Momentum hairline under the bug: gold pushes right, blue left.
  const mx = x + 120; const mw = w - 240;
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(mx, y + h + 4, mw, 4);
  const m = clamp(state.momentum, -1, 1);
  ctx.fillStyle = m >= 0 ? '#ffd60a' : '#4cc9f0';
  if (m >= 0) ctx.fillRect(mx + mw / 2, y + h + 4, (mw / 2) * m, 4); else ctx.fillRect(mx + mw / 2 + (mw / 2) * m, y + h + 4, -(mw / 2) * m, 4);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(mx + mw / 2 - 1, y + h + 2, 2, 8);
}

export function drawHud(ctx, state, ui) {
  drawScorebug(ctx, state, 8);
  // Round + weather pill (top-left), tactics pill under it.
  const roundLabel = state.phase === 'penalty' ? 'PENALTIES'
    : state.mode === 'tournament' ? state.opponent.round
      : state.mode === 'penalties' ? 'SHOOTOUT' : 'QUICK MATCH';
  const weatherLabel = state.weather === 'rain' ? 'RAIN' : state.weather === 'sunset' ? 'SUNSET' : 'CLEAR NIGHT';
  ctx.fillStyle = 'rgba(8,18,38,0.92)';
  ctx.beginPath(); ctx.roundRect(14, 8, 252, 30, 8); ctx.fill();
  text(ctx, `${roundLabel} · ${weatherLabel}`, 140, 24, 13.5, '#ffffff');
  ctx.fillStyle = 'rgba(8,18,38,0.92)';
  ctx.beginPath(); ctx.roundRect(14, 44, 252, 26, 8); ctx.fill();
  text(ctx, `${tacticLabel(state.tactics[0])} · ${state.tactics[0].pressing.toUpperCase()}`, 140, 58, 11.5, '#8ecae6');
  // One Golden Boot meter (top-right) + the opponent's mini bar.
  drawGoldenMeter(ctx, 1014, 8, state.golden[0], state.time);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(1014, 44, 252, 7, 3); ctx.fill();
  ctx.fillStyle = '#4cc9f0';
  ctx.beginPath(); ctx.roundRect(1014, 44, 252 * (state.golden[1] / GOLDEN_MAX), 7, 3); ctx.fill();
  text(ctx, `${state.teams[1].def.code} GOLDEN`, 1014, 58, 9.5, '#8ecae6', 'left');
  drawStatChips(ctx, state);
  drawBanner(ctx, state);
  if (state.phase === 'replay' && state.replayShot) drawReplayPill(ctx, state);
  if (!ui.touchActive && state.phase !== 'penalty') drawRadar(ctx, state);
  if (ui.touchActive) drawTouchControls(ctx, ui);
}

function drawReplayPill(ctx, state) {
  const shot = state.replayShot;
  const label = `▶ REPLAY · ${shot.speedKmh} KM/H · RISES ${shot.riseM ?? 1.8}m · xG ${shot.xg.toFixed(2)}`;
  ctx.font = `900 15px ${FONT}`;
  const w = ctx.measureText(label).width + 28;
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.roundRect(14, 78, w, 30, 8); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, label, 14 + w / 2, 94, 15, '#ffffff');
}

function drawRadar(ctx, state) {
  // Parked over the far stand's right corner — never over the action.
  const x = 1102; const y = 66; const w = 164; const h = 96;
  ctx.fillStyle = 'rgba(8,18,38,0.88)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'LIVE RADAR', x + w / 2, y + 12, 10, '#ffd60a');
  const px = x + 10; const py = y + 22; const pw = w - 20; const ph = h - 32;
  ctx.fillStyle = 'rgba(46,160,70,0.5)'; ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1;
  ctx.strokeRect(px, py, pw, ph);
  ctx.beginPath(); ctx.moveTo(px + pw / 2, py); ctx.lineTo(px + pw / 2, py + ph); ctx.stroke();
  ctx.beginPath(); ctx.arc(px + pw / 2, py + ph / 2, 12, 0, Math.PI * 2); ctx.stroke();
  for (const t of state.teams) {
    for (const p of t.players) {
      const dx = px + (p.x / PITCH_W) * pw;
      const dy = py + (p.y / PITCH_H) * ph;
      ctx.fillStyle = p.team === 0 ? '#ffd60a' : '#4cc9f0';
      ctx.beginPath(); ctx.arc(dx, dy, p.role === 'GK' ? 2.4 : 3, 0, Math.PI * 2); ctx.fill();
      if (p.team === 0 && p.idx === state.controlled) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(dx, dy, 5.4, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  const bx = px + (state.ball.x / PITCH_W) * pw;
  const by = py + (state.ball.y / PITCH_H) * ph;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#14213d'; ctx.lineWidth = 1; ctx.stroke();
}

function drawGoldenMeter(ctx, x, y, value, time) {
  const w = 252;
  const ready = value >= GOLDEN_MAX;
  ctx.fillStyle = 'rgba(8,18,38,0.92)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 30, 8); ctx.fill();
  text(ctx, ready ? '★ GOLDEN SHOT READY ★' : 'GOLDEN BOOT', x + 10, y + 10, 10.5, ready ? '#ffd60a' : '#cdb4db', 'left');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 18, w - 20, 7, 3); ctx.fill();
  ctx.fillStyle = ready ? (Math.sin(time * 10) > 0 ? '#ffd60a' : '#ffea8a') : '#f4a261';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 18, (w - 20) * (value / GOLDEN_MAX), 7, 3); ctx.fill();
}

/** Bottom broadcast strip: live commentary over five stat chips that
 * track the move being shaped (passes, shots, chain, stamina). */
function drawStatChips(ctx, state) {
  ctx.fillStyle = 'rgba(8,18,38,0.95)';
  ctx.fillRect(0, 636, VIEW_WIDTH, 84);
  ctx.fillStyle = '#ffd60a'; ctx.fillRect(0, 636, VIEW_WIDTH, 3);
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.roundRect(16, 644, 56, 20, 10); ctx.fill();
  text(ctx, '● LIVE', 44, 655, 12, '#ffffff');
  const line = state.commentary.text || 'Welcome to Golden Boot Clash!';
  ctx.font = `700 16px Arial, sans-serif`;
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(line, 84, 655, 1050);
  const s = state.stats;
  const poss = s[0].possession + s[1].possession;
  const possPct = poss > 1 ? Math.round((s[0].possession / poss) * 100) : 50;
  const carrier = state.ball.owner;
  const chainTeam = state.chainTeam ?? 0;
  const chips = [
    ['PASS', `${s[0].passDone}/${s[0].passes} found`, '#ffd60a'],
    ['SHOOT', `${s[0].onTarget} of ${s[0].shots} on target`, '#f4a261'],
    ['CHAIN', `×${passChainCount(state, chainTeam)} · shot +${passChainBonus(state, chainTeam)}%`, '#06d6a0'],
    ['STAMINA', carrier ? `${Math.round(carrier.stamina * 100)}% · ${carrier.name}` : '—', '#4cc9f0'],
    ['POSSESSION', `${possPct}% AUR`, '#ffffff'],
  ];
  chips.forEach(([label, value, accent], i) => {
    const x = 16 + i * 250; const y = 670; const w = 238; const h = 42;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.font = `900 11.5px ${FONT}`;
    const lw = ctx.measureText(label).width + 16;
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.roundRect(x + 8, y + 8, lw, 26, 6); ctx.fill();
    text(ctx, label, x + 8 + lw / 2, y + 22, 11.5, '#14213d');
    text(ctx, value, x + 16 + lw, y + 22, 15, '#ffffff', 'left');
  });
  // Penalty dots replace the commentary's right end during shootouts.
  if (state.phase === 'penalty' && state.penalties) {
    const p = state.penalties;
    for (let team = 0; team < 2; team += 1) {
      const y = team === 0 ? 647 : 661;
      text(ctx, state.teams[team].def.code, 1010, y, 10.5, '#ffffff', 'left');
      for (let i = 0; i < 5; i += 1) {
        const x = 1050 + i * 22;
        const r = p.results[team][i];
        ctx.fillStyle = r === undefined ? 'rgba(255,255,255,0.25)' : r ? '#06d6a0' : '#ef476f';
        ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
        if (r !== undefined) text(ctx, r ? '✓' : '✗', x, y + 1, 8.5, '#ffffff');
      }
    }
  }
}

function drawBanner(ctx, state) {
  if (!state.banner) return;
  const b = state.banner;
  const age = b.dur - b.t;
  const pop = age < 0.18 ? 0.6 + (age / 0.18) * 0.5 : 1.1 - Math.min(0.1, (age - 0.18) * 0.2);
  const alpha = b.t < 0.35 ? b.t / 0.35 : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(640, 336); ctx.scale(pop, pop);
  ctx.font = `900 92px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 14; ctx.strokeStyle = '#14213d';
  ctx.strokeText(b.text, 0, 0);
  const grad = ctx.createLinearGradient(0, -50, 0, 50);
  grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.5, '#ffd60a'); grad.addColorStop(1, '#f77f00');
  ctx.fillStyle = grad;
  ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = `900 25px ${FONT}`;
    ctx.lineWidth = 7; ctx.strokeStyle = '#14213d';
    ctx.strokeText(b.sub, 0, 66, 920);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, 0, 66, 920);
  }
  ctx.restore();
}

// ---- Touch controls ---------------------------------------------------

export const TOUCH_BUTTONS = [
  { id: 'pass', label: 'PASS', x: 1148, y: 520, r: 44 },
  { id: 'shoot', label: 'SHOOT', x: 1232, y: 452, r: 50 },
  { id: 'sprint', label: 'SPRINT', x: 1064, y: 452, r: 40 },
  { id: 'switch', label: 'SWITCH', x: 1148, y: 386, r: 36 },
];

function drawTouchControls(ctx, ui) {
  const t = ui.input.touch;
  if (t.joyId !== null) {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(t.joyBaseX, t.joyBaseY, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,214,10,0.85)';
    ctx.beginPath(); ctx.arc(t.joyBaseX + t.joyX * 42, t.joyBaseY + t.joyY * 42, 24, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(120, 520, 58, 0, Math.PI * 2); ctx.stroke();
    text(ctx, 'MOVE', 120, 520, 14, 'rgba(255,255,255,0.7)');
  }
  for (const b of TOUCH_BUTTONS) {
    const active = ui.input.touch.buttons[b.id];
    ctx.fillStyle = active ? 'rgba(255,214,10,0.9)' : 'rgba(10,25,50,0.72)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, b.label, b.x, b.y, 15, active ? '#14213d' : '#ffffff');
  }
}

// ---- Menu / cover ------------------------------------------------------

export function menuButtons(ui) {
  // Cover layout: title + scorebug + bracket live over the far stand,
  // mode cards sit in the bottom strip — the match action stays clear.
  const btns = MODES.map((m, i) => ({
    id: `mode:${m.id}`, x: 24 + i * 416, y: 652, w: 400, h: 60, label: m.name, blurb: m.blurb,
  }));
  btns.push({ id: 'tactics', x: 360, y: 144, w: 560, h: 26, label: 'TACTICS' });
  btns.push({ id: 'help', x: 1146, y: 8, w: 120, h: 30, label: 'HOW TO PLAY' });
  if (ui.menuMode === 'quick') {
    btns.push({ id: 'oppPrev', x: 378, y: 574, w: 48, h: 48, label: '◀' });
    btns.push({ id: 'oppNext', x: 854, y: 574, w: 48, h: 48, label: '▶' });
    btns.push({ id: 'startQuick', x: 500, y: 574, w: 280, h: 48, label: 'KICK OFF' });
  }
  return btns;
}

const ROUND_SHORT = ['R16', 'QF', 'SF', 'FINAL'];

function drawBracket(ctx, save) {
  const w = 190; const gap = 10; const total = w * 4 + gap * 3;
  const x0 = 640 - total / 2; const y = 112;
  OPPONENTS.forEach((opp, i) => {
    const x = x0 + i * (w + gap);
    const done = save.champion || i < save.tournamentRound;
    const current = !save.champion && i === Math.min(save.tournamentRound, 3);
    ctx.fillStyle = done ? 'rgba(255,214,10,0.95)' : current ? 'rgba(8,18,38,0.92)' : 'rgba(8,18,38,0.55)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 26, 8); ctx.fill();
    ctx.strokeStyle = current ? '#ffd60a' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = current ? 3 : 1.5; ctx.stroke();
    const ink = done ? '#14213d' : current ? '#ffffff' : 'rgba(255,255,255,0.55)';
    text(ctx, `${ROUND_SHORT[i]} · ${opp.name}${done ? ' ✓' : ''}`, x + w / 2, y + 14, 12, ink);
  });
}

export function drawMenu(ctx, state, ui) {
  // The cover is a live broadcast frame: title, scorebug, bracket and
  // tactics ride over the far stand; the match action below is never
  // covered by a card or a line of text.
  const grad = ctx.createLinearGradient(0, 0, 0, 60);
  grad.addColorStop(0, 'rgba(6,16,36,0.88)'); grad.addColorStop(1, 'rgba(6,16,36,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW_WIDTH, 60);
  ctx.save();
  ctx.font = `900 38px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 8; ctx.strokeStyle = '#14213d';
  ctx.strokeText('GOLDEN BOOT CLASH', 640, 24);
  const tg = ctx.createLinearGradient(0, 6, 0, 44);
  tg.addColorStop(0, '#fff3b0'); tg.addColorStop(0.55, '#ffd60a'); tg.addColorStop(1, '#f77f00');
  ctx.fillStyle = tg; ctx.fillText('GOLDEN BOOT CLASH', 640, 24);
  ctx.restore();
  const save = ui.save;
  const scout = save.champion
    ? '★ GOLDEN BOOT CHAMPIONS — DEFEND YOUR CROWN ★'
    : `7v7 FLOODLIT CUP · NEXT: ${OPPONENTS[Math.min(save.tournamentRound, 3)].round} vs ${OPPONENTS[Math.min(save.tournamentRound, 3)].name}`;
  text(ctx, scout, 640, 50, 13, '#ffffff');
  // Live scorebug (score + clock + xG) over the stand.
  drawScorebug(ctx, state, 60);
  drawBracket(ctx, ui.save);
  // Tactics summary bar (a button into the tactics board).
  const t = ui.tactics;
  const weatherName = (WEATHERS.find((w) => w.id === t.weather) || WEATHERS[0]).name;
  const hoverTactics = ui.hoverId === 'tactics';
  ctx.fillStyle = hoverTactics ? 'rgba(255,214,10,0.95)' : 'rgba(8,18,38,0.92)';
  ctx.beginPath(); ctx.roundRect(360, 144, 560, 26, 9); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, `TACTICS  ${t.formation} · ${t.mentality.toUpperCase()} · ${t.pressing.toUpperCase()} · ${weatherName}  ▸`,
    640, 158, 13.5, hoverTactics ? '#14213d' : '#ffffff');

  // Quick-match opponent chooser (bottom-centre panel, off the action).
  if (ui.menuMode === 'quick') {
    const opp = OPPONENTS[ui.quickOpp];
    ctx.fillStyle = 'rgba(8,18,38,0.94)';
    ctx.beginPath(); ctx.roundRect(360, 562, 560, 72, 14); ctx.fill();
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3; ctx.stroke();
    badge(ctx, 462, 598, 22, opp);
    text(ctx, opp.name, 492, 586, 19, '#ffffff', 'left');
    text(ctx, opp.blurb, 492, 610, 12, '#cdb4db', 'left', 700);
  }

  // Bottom strip: controls line, then the three mode cards.
  ctx.fillStyle = 'rgba(8,18,38,0.95)';
  ctx.fillRect(0, 636, VIEW_WIDTH, 84);
  ctx.fillStyle = '#ffd60a'; ctx.fillRect(0, 636, VIEW_WIDTH, 3);
  text(ctx, 'WASD move · J pass & tackle · HOLD K shoot · SHIFT sprint · SPACE switch · T tactics · Touch supported — chain passes to boost your shot!',
    640, 644, 12.5, '#ffffff', 'center', 700);
  const btns = menuButtons(ui);
  for (const b of btns) {
    if (b.id === 'tactics') continue;
    if (b.id === 'help') {
      ctx.fillStyle = 'rgba(8,18,38,0.9)';
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 12, '#ffffff');
      continue;
    }
    if (b.id.startsWith('opp') || b.id === 'startQuick') {
      ctx.fillStyle = b.id === 'startQuick' ? '#ffd60a' : 'rgba(8,18,38,0.92)';
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.id === 'startQuick' ? 20 : 22, b.id === 'startQuick' ? '#14213d' : '#ffffff');
      continue;
    }
    const modeId = b.id.slice(5);
    const selected = ui.menuMode === modeId;
    const hover = ui.hoverId === b.id;
    ctx.fillStyle = selected ? 'rgba(255,214,10,0.96)' : hover ? 'rgba(20,45,90,0.96)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = selected ? '#ffffff' : '#ffd60a'; ctx.lineWidth = selected ? 3.5 : 2; ctx.stroke();
    const ink = selected ? '#14213d' : '#ffffff';
    text(ctx, b.label, b.x + 18, b.y + 22, 19, ink, 'left');
    if (modeId === 'tournament') {
      text(ctx, ui.save.champion ? 'CHAMPIONS ★' : `ROUND ${Math.min(ui.save.tournamentRound + 1, 4)} OF 4`, b.x + b.w - 18, b.y + 22, 12, selected ? '#7f1d1d' : '#ffd60a', 'right');
    }
    ctx.font = `700 12.5px Arial, sans-serif`; ctx.fillStyle = selected ? '#3a2f04' : '#cdb4db';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(b.blurb, b.x + 18, b.y + 44, b.w - 36);
  }
  if (ui.save.bestRank) text(ctx, `BEST RANK: ${ui.save.bestRank}`, 16, 24, 12, '#8ecae6', 'left');
}

function wrapText(ctx, str, x, y, maxW, lh) {
  const words = str.split(' ');
  let line = ''; let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, yy); line = w; yy += lh; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawTrophy(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  const grad = ctx.createLinearGradient(0, -60, 0, 60);
  grad.addColorStop(0, '#ffe45e'); grad.addColorStop(0.5, '#ffd60a'); grad.addColorStop(1, '#e09f00');
  ctx.fillStyle = grad; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-34, -52); ctx.lineTo(34, -52); ctx.lineTo(28, -6);
  ctx.quadraticCurveTo(24, 18, 8, 24); ctx.lineTo(8, 36); ctx.lineTo(-8, 36); ctx.lineTo(-8, 24);
  ctx.quadraticCurveTo(-24, 18, -28, -6); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(-40, -36, 13, Math.PI * 0.5, Math.PI * 1.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(40, -36, 13, Math.PI * 1.4, Math.PI * 0.5); ctx.stroke();
  ctx.fillRect(-20, 36, 40, 8); ctx.strokeRect(-20, 36, 40, 8);
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(-12, -34, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7f1d1d';
  ctx.font = `900 22px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('★', 0, -22);
  ctx.restore();
}

// ---- Tactics board ------------------------------------------------------

export function tacticsButtons(ui) {
  const btns = [];
  const groups = [
    ['formation', FORMATION_NAMES], ['mentality', MENTALITIES],
    ['pressing', PRESSINGS], ['weather', WEATHERS.map((w) => w.id)],
  ];
  groups.forEach(([group, values], gi) => {
    values.forEach((v, vi) => {
      btns.push({
        id: `tac:${group}:${v}`, group, value: v,
        x: 656 + vi * 118, y: 214 + gi * 76, w: 110, h: 38,
        label: group === 'weather' ? (WEATHERS.find((w) => w.id === v)?.name || v) : v,
      });
    });
  });
  btns.push({ id: 'tacBack', x: 286, y: 556, w: 180, h: 46, label: 'BACK' });
  btns.push({ id: 'tacKickoff', x: 486, y: 556, w: 300, h: 46, label: 'KICK OFF ▶' });
  return btns;
}

export function drawTactics(ctx, state, ui) {
  ctx.fillStyle = 'rgba(6,16,36,0.62)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = 'rgba(8,18,38,0.97)';
  ctx.beginPath(); ctx.roundRect(240, 78, 800, 548, 20); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3.5; ctx.stroke();
  text(ctx, 'TACTICS BOARD', 640, 116, 36, '#ffd60a');
  const opp = ui.menuMode === 'quick' ? OPPONENTS[ui.quickOpp] : OPPONENTS[Math.min(ui.save.tournamentRound, 3)];
  text(ctx, `AURORA FC v ${opp.name} — shape the move before you chase it`, 640, 148, 16, '#ffffff', 'center', 700);
  // Formation diagram (attacking right).
  const dx = 286; const dy = 196; const dw = 330; const dh = 230;
  ctx.fillStyle = '#2f9e44';
  ctx.beginPath(); ctx.roundRect(dx, dy, dw, dh, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  ctx.strokeRect(dx + 8, dy + 8, dw - 16, dh - 16);
  ctx.beginPath(); ctx.moveTo(dx + dw / 2, dy + 8); ctx.lineTo(dx + dw / 2, dy + dh - 8); ctx.stroke();
  ctx.beginPath(); ctx.arc(dx + dw / 2, dy + dh / 2, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(dx + 8, dy + dh / 2 - 52, 42, 104);
  ctx.strokeRect(dx + dw - 50, dy + dh / 2 - 52, 42, 104);
  const form = FORMATIONS[ui.tactics.formation];
  const squad = state.teams[0].players;
  form.forEach((f, i) => {
    const px = dx + 14 + f.x * (dw - 28);
    const py = dy + 14 + f.y * (dh - 28);
    ctx.fillStyle = f.role === 'GK' ? '#06d6a0' : '#ffb703';
    ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#14213d'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, String(squad[i]?.num ?? ''), px, py + 1, 11, '#14213d');
    text(ctx, squad[i]?.name ?? f.role, px, py + 22, 8.5, '#ffffff', 'center', 700);
  });
  text(ctx, `${ui.tactics.formation} · ${ui.tactics.mentality.toUpperCase()} · ${ui.tactics.pressing.toUpperCase()}`, dx + dw / 2, dy + dh + 24, 14, '#ffd60a');
  // Opponent scout card under the diagram.
  const stars = '★'.repeat(Math.round((opp.skill - 0.7) * 10)) + '☆'.repeat(Math.max(0, 5 - Math.round((opp.skill - 0.7) * 10)));
  text(ctx, `SCOUT: ${opp.code} ${opp.formation} · ${opp.mentality.toUpperCase()} · ${opp.pressing.toUpperCase()} · ${stars}`, dx + dw / 2, dy + dh + 50, 12.5, '#8ecae6');
  ctx.font = `700 12px Arial, sans-serif`; ctx.fillStyle = '#cdb4db'; ctx.textAlign = 'center';
  wrapText(ctx, opp.blurb, dx + dw / 2, dy + dh + 72, dw - 10, 15);
  // Chip groups.
  const groupLabels = { formation: 'FORMATION', mentality: 'MENTALITY', pressing: 'PRESSING', weather: 'WEATHER' };
  const btns = tacticsButtons(ui);
  ['formation', 'mentality', 'pressing', 'weather'].forEach((g, gi) => {
    text(ctx, groupLabels[g], 656, 196 + gi * 76, 13, '#8ecae6', 'left');
  });
  for (const b of btns) {
    if (b.id === 'tacBack' || b.id === 'tacKickoff') {
      const gold = b.id === 'tacKickoff';
      ctx.fillStyle = gold ? '#ffd60a' : 'rgba(20,45,90,0.95)';
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 19, gold ? '#14213d' : '#ffffff');
      continue;
    }
    const selected = ui.tactics[b.group] === b.value;
    const hover = ui.hoverId === b.id;
    ctx.fillStyle = selected ? '#ffd60a' : hover ? 'rgba(40,80,140,0.95)' : 'rgba(20,45,90,0.9)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = selected ? 3 : 1.5; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 12.5, selected ? '#14213d' : '#ffffff');
  }
  text(ctx, 'Keys: F formation · G mentality · H pressing · V weather · ENTER kick off', 640, 622, 13, '#8ecae6', 'center', 700);
}

// ---- Results ------------------------------------------------------------

export function resultsButtons(state, ui) {
  const btns = [];
  const won = state.winner === 0;
  if (state.mode === 'tournament' && won && ui.save.tournamentRound < 4 && !ui.tournamentDone) {
    btns.push({ id: 'nextRound', x: 330, y: 600, w: 290, h: 56, label: 'NEXT ROUND ▶' });
  } else {
    btns.push({ id: 'again', x: 330, y: 600, w: 290, h: 56, label: 'PLAY AGAIN' });
  }
  btns.push({ id: 'menu', x: 660, y: 600, w: 290, h: 56, label: 'MAIN MENU' });
  return btns;
}

function scorersLine(state, team) {
  const events = state.goalEvents.filter((e) => e.team === team && e.scorerName);
  const byName = new Map();
  for (const e of events) {
    if (!byName.has(e.scorerName)) byName.set(e.scorerName, []);
    byName.get(e.scorerName).push(e.minute);
  }
  const own = state.goalEvents.filter((e) => e.team === team && !e.scorerName).length;
  const parts = [...byName.entries()].map(([n, mins]) => `${n} ${mins.map((m) => `${m}'`).join(', ')}`);
  if (own > 0) parts.push(`OWN GOAL ×${own}`);
  return parts.join('  ·  ');
}

function drawShotMap(ctx, state, x, y, w, h) {
  ctx.fillStyle = 'rgba(46,160,70,0.35)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  ctx.beginPath(); ctx.moveTo(x + w / 2, y + 6); ctx.lineTo(x + w / 2, y + h - 6); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 22, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(x + 6, y + h / 2 - 34, 34, 68);
  ctx.strokeRect(x + w - 40, y + h / 2 - 34, 34, 68);
  for (const shot of state.shotLog) {
    // Team 1 shots mirror onto the right half so both attacks read.
    const sx = shot.team === 0 ? x + 8 + (shot.x / PITCH_W) * (w - 16) : x + 8 + ((PITCH_W - shot.x) / PITCH_W) * (w - 16);
    const sy = y + 8 + (shot.y / PITCH_H) * (h - 16);
    const r = 3 + shot.xg * 5;
    if (shot.outcome === 'goal') {
      ctx.fillStyle = shot.team === 0 ? '#ffd60a' : '#4cc9f0';
      ctx.beginPath(); ctx.arc(sx, sy, r + 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
    } else if (shot.outcome === 'saved') {
      ctx.fillStyle = shot.team === 0 ? 'rgba(255,214,10,0.75)' : 'rgba(76,201,240,0.75)';
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = shot.team === 0 ? 'rgba(255,214,10,0.8)' : 'rgba(76,201,240,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

function drawMomentumGraph(ctx, state, x, y, w, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 4, y + h / 2); ctx.lineTo(x + w - 4, y + h / 2); ctx.stroke();
  const log = state.momentumLog;
  if (log.length < 2) return;
  ctx.beginPath();
  log.forEach((m, i) => {
    const px = x + 6 + (i / (log.length - 1)) * (w - 12);
    const py = y + h / 2 - m * (h / 2 - 5);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.lineTo(x + w - 6, y + h / 2); ctx.lineTo(x + 6, y + h / 2); ctx.closePath();
  ctx.fillStyle = 'rgba(255,214,10,0.18)'; ctx.fill();
}

export function drawResults(ctx, state, ui) {
  ctx.fillStyle = 'rgba(6,16,36,0.55)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = 'rgba(8,18,38,0.97)';
  ctx.beginPath(); ctx.roundRect(190, 44, 900, 580, 22); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 4; ctx.stroke();
  const won = state.winner === 0;
  const drew = state.winner === -1;
  const champion = state.mode === 'tournament' && won && ui.tournamentDone;
  const shootout = state.penalties?.done;
  drawTrophy(ctx, 640, 116, champion ? 1.05 : 0.8);
  text(ctx, champion ? 'GOLDEN BOOT CHAMPIONS!' : shootout ? (won ? 'SHOOTOUT WON!' : 'SHOOTOUT LOST') : won ? 'VICTORY!' : drew ? 'DRAW' : 'DEFEAT',
    640, 192, 42, won ? '#ffd60a' : '#ffffff');
  text(ctx, `${state.teams[0].def.name}  ${state.score[0]} – ${state.score[1]}  ${state.teams[1].def.name}`, 640, 228, 28, '#ffffff');
  if (shootout) text(ctx, `Penalties ${state.penalties.score[0]}–${state.penalties.score[1]}`, 640, 252, 16, '#8ecae6');
  const s0 = scorersLine(state, 0); const s1 = scorersLine(state, 1);
  if (s0) text(ctx, s0, 640, shootout ? 272 : 256, 14.5, '#ffd60a');
  if (s1) text(ctx, s1, 640, shootout ? 290 : 274, 13, '#cdb4db');

  // Left column: rank medallion, man of the match, top ratings.
  const rank = computeRank(state);
  const colors = { S: '#ffd60a', A: '#4cc9f0', B: '#06d6a0', C: '#adb5bd' };
  ctx.fillStyle = colors[rank.grade];
  ctx.beginPath(); ctx.arc(335, 348, 40, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
  text(ctx, rank.grade, 335, 350, 44, '#14213d');
  text(ctx, 'RANK', 335, 402, 13, '#8ecae6');
  const motm = manOfMatch(state);
  if (motm) {
    ctx.fillStyle = 'rgba(255,214,10,0.12)';
    ctx.beginPath(); ctx.roundRect(228, 420, 214, 88, 12); ctx.fill();
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '★ MAN OF THE MATCH', 335, 438, 12, '#ffd60a');
    text(ctx, `${motm.num} ${motm.name}`, 335, 462, 20, '#ffffff');
    const bits = [];
    if (motm.r.goals) bits.push(`${motm.r.goals} goal${motm.r.goals > 1 ? 's' : ''}`);
    if (motm.r.assists) bits.push(`${motm.r.assists} assist${motm.r.assists > 1 ? 's' : ''}`);
    if (motm.r.saves) bits.push(`${motm.r.saves} saves`);
    if (motm.r.tackles) bits.push(`${motm.r.tackles} tackles`);
    text(ctx, bits.join(' · ') || 'all-action display', 335, 484, 12, '#cdb4db', 'center', 700);
    text(ctx, playerRating(state, motm).toFixed(1), 335, 502, 15, '#ffd60a');
  }
  text(ctx, 'TOP RATINGS', 335, 524, 11, '#8ecae6');
  topRatings(state, 5).forEach(({ p, rating }, i) => {
    const y = 542 + i * 17;
    text(ctx, `${p.num} ${p.name}`, 246, y, 12.5, p.team === 0 ? '#ffffff' : '#cdb4db', 'left', 700);
    text(ctx, rating.toFixed(1), 424, y, 12.5, '#ffd60a', 'right');
  });

  // Centre column: stat bars.
  const s = state.stats;
  const poss = s[0].possession + s[1].possession;
  const possPct = poss > 1 ? Math.round((s[0].possession / poss) * 100) : 50;
  const rows = [
    ['Possession', `${possPct}%`, `${100 - possPct}%`, possPct / 100],
    ['Expected goals (xG)', s[0].xg.toFixed(2), s[1].xg.toFixed(2), s[0].xg / Math.max(0.01, s[0].xg + s[1].xg)],
    ['Shots', `${s[0].shots}`, `${s[1].shots}`, s[0].shots / Math.max(1, s[0].shots + s[1].shots)],
    ['On target', `${s[0].onTarget}`, `${s[1].onTarget}`, s[0].onTarget / Math.max(1, s[0].onTarget + s[1].onTarget)],
    ['Passes completed', `${s[0].passDone}`, `${s[1].passDone}`, s[0].passDone / Math.max(1, s[0].passDone + s[1].passDone)],
    ['Tackles won', `${s[0].tackles}`, `${s[1].tackles}`, s[0].tackles / Math.max(1, s[0].tackles + s[1].tackles)],
    ['Saves', `${s[0].saves}`, `${s[1].saves}`, s[0].saves / Math.max(1, s[0].saves + s[1].saves)],
    ['Corners', `${s[0].corners}`, `${s[1].corners}`, s[0].corners / Math.max(1, s[0].corners + s[1].corners)],
    ['Best pass chain', `×${s[0].bestChain}`, `×${s[1].bestChain}`, s[0].bestChain / Math.max(1, s[0].bestChain + s[1].bestChain)],
  ];
  text(ctx, state.teams[0].def.code, 492, 306, 15, '#ffd60a', 'left');
  text(ctx, state.teams[1].def.code, 708, 306, 15, '#ffffff', 'right');
  rows.forEach(([label, va, vb, frac], i) => {
    const y = 330 + i * 24;
    text(ctx, va, 492, y, 15, '#ffd60a', 'left');
    text(ctx, label, 600, y, 13, '#cdb4db');
    text(ctx, vb, 708, y, 15, '#ffffff', 'right');
    // Share bar under the row.
    const bx = 492; const bw = 216;
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(bx, y + 9, bw, 3);
    ctx.fillStyle = '#ffd60a'; ctx.fillRect(bx, y + 9, bw * clamp(frac, 0, 1), 3);
  });
  text(ctx, 'MATCH MOMENTUM', 600, 552, 11, '#8ecae6');
  drawMomentumGraph(ctx, state, 492, 560, 216, 44);

  // Right column: shot map + cup progression.
  text(ctx, 'SHOT MAP · dot size = xG', 910, 306, 12, '#8ecae6');
  drawShotMap(ctx, state, 760, 320, 300, 190);
  text(ctx, '● goal   ● saved   ○ off target / blocked', 910, 524, 11, '#cdb4db', 'center', 700);
  if (state.mode === 'tournament') {
    const done = ui.tournamentDone ? 4 : ui.save.tournamentRound;
    OPPONENTS.forEach((opp, i) => {
      const x = 760 + i * 76;
      const isDone = i < done;
      const isCurrent = !ui.tournamentDone && i === done && won;
      ctx.fillStyle = isDone ? '#ffd60a' : isCurrent ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.roundRect(x, 542, 68, 30, 8); ctx.fill();
      text(ctx, `${ROUND_SHORT[i]}${isDone ? ' ✓' : ''}`, x + 34, 558, 12, isDone || isCurrent ? '#14213d' : '#cdb4db');
    });
    text(ctx, champion ? 'You beat the Golden XI — the boot is yours!'
      : won ? `Through! Next: ${OPPONENTS[Math.min(done, 3)].round} v ${OPPONENTS[Math.min(done, 3)].name}`
        : 'The tournament run ends here. Run it back!', 910, 592, 13, '#8ecae6', 'center', 700);
  }

  for (const b of resultsButtons(state, ui)) {
    const hover = ui.hoverId === b.id;
    ctx.fillStyle = hover ? '#ffe45e' : '#ffd60a';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 21, '#14213d');
  }
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(6,16,36,0.78)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = 'rgba(8,18,38,0.97)';
  ctx.beginPath(); ctx.roundRect(290, 48, 700, 624, 20); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, 'HOW TO PLAY', 640, 88, 34, '#ffd60a');
  const lines = [
    ['MOVE', 'WASD / Arrow keys / touch joystick'],
    ['PASS', 'J or Z — smart pass to the best teammate'],
    ['TACKLE', 'J or Z while defending — lunge in to steal'],
    ['SHOOT', 'Hold K or X to charge, release to fire'],
    ['SPRINT', 'SHIFT or L — watch your stamina'],
    ['SWITCH', 'SPACE or U — control the nearest defender'],
    ['TACTICS', 'T on the menu — formation, mentality, pressing, weather'],
    ['PAUSE', 'P or ESC  •  MUTE: M'],
    ['', ''],
    ['GOLDEN SHOT', 'Passes, tackles and saves fill the meter.'],
    ['', 'At full, your next shot is a flaming Golden'],
    ['', 'Shot — faster, and far harder to save!'],
    ['', ''],
    ['xG + RATINGS', 'Every shot carries an xG value; goals, assists,'],
    ['', 'saves and tackles build live player ratings.'],
    ['MATCH', 'Two halves, a half-time breather, goal replays.'],
    ['TOURNAMENT', 'Beat 4 rivals in a row to lift the boot.'],
    ['DRAWN GAME', 'Tournament draws go to penalties.'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 128 + i * 27;
    if (k) text(ctx, k, 470, y, 15, '#ffd60a', 'right');
    text(ctx, v, 486, y, 15, '#ffffff', 'left', 700);
  });
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.roundRect(540, 616, 200, 40, 12); ctx.fill();
  text(ctx, 'BACK', 640, 637, 19, '#14213d');
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6,16,36,0.7)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  text(ctx, 'PAUSED', 640, 320, 56, '#ffffff');
  text(ctx, 'Press P to resume  •  ESC for menu', 640, 372, 19, '#cdb4db');
}

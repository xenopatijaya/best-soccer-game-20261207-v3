// Team AI: 7v7 formation anchors that breathe with the ball, carrier
// decisions (dribble / pass / shoot), pressing styles, marking and
// goalkeeping. skill (0.8–1.09) scales speed, reaction and shot
// quality so the four tournament opponents feel genuinely different.
// Tactics (formation, mentality, pressing) shift the anchors and the
// press for real — the tactics board is not decoration.

import { PITCH_W, PITCH_H, GOAL_HALF, FORMATIONS, clamp, dist } from './config.js';

export function attackDir(team) { return team === 0 ? 1 : -1; }
export function goalX(team) { return team === 0 ? PITCH_W : 0; } // goal team attacks
export function ownGoalX(team) { return team === 0 ? 0 : PITCH_W; }

export function formationOf(state, team) {
  return FORMATIONS[state.tactics[team].formation] || FORMATIONS['2-2-2'];
}

function mentalityShift(state, team) {
  const m = state.tactics[team].mentality;
  return m === 'Attack' ? 0.055 : m === 'Defend' ? -0.045 : 0;
}

export function anchorFor(state, p) {
  const dir = attackDir(p.team);
  const base = formationOf(state, p.team)[p.idx];
  const ballShift = (state.ball.x / PITCH_W - 0.5) * 0.34 * dir;
  const hasBall = state.ball.owner && state.ball.owner.team === p.team;
  let fx = base.x + ballShift + mentalityShift(state, p.team) + (hasBall && p.role !== 'GK' ? 0.07 : -0.02);
  if (p.role === 'FWD' && hasBall) fx += 0.06;
  if (p.role === 'DEF' && state.tactics[p.team].mentality === 'Defend') fx -= 0.03;
  const x = p.team === 0 ? fx * PITCH_W : PITCH_W - fx * PITCH_W;
  // Width: the team in possession stretches the pitch, the defending
  // team stays compact — the shape reads in every frame.
  const stretch = hasBall ? 1.14 : 0.96;
  const y = clamp(PITCH_H / 2 + (base.y - 0.5) * PITCH_H * stretch + (state.ball.y - PITCH_H / 2) * 0.18, 42, PITCH_H - 42);
  return { x, y };
}

/** Push a movement target away from the nearest teammate so support
 * runs and anchors never collapse two players onto one spot. */
function spreadFromMates(state, p, target) {
  let nearest = null; let nd = Infinity;
  for (const mate of state.teams[p.team].players) {
    if (mate === p || mate.role === 'GK') continue;
    const d = dist(mate.x, mate.y, target.x, target.y);
    if (d < nd) { nd = d; nearest = mate; }
  }
  if (!nearest || nd >= 105) return target;
  const dx = target.x - nearest.x; const dy = target.y - nearest.y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    ...target,
    x: clamp(nearest.x + (dx / d) * 105, 24, PITCH_W - 24),
    y: clamp(nearest.y + (dy / d) * 105, 24, PITCH_H - 24),
  };
}

function nearestOpponent(state, p) {
  let best = null; let bd = Infinity;
  for (const q of state.teams[1 - p.team].players) {
    const d = dist(p.x, p.y, q.x, q.y);
    if (d < bd) { bd = d; best = q; }
  }
  return { player: best, d: bd };
}

export function choosePassTarget(state, p) {
  const dir = attackDir(p.team);
  let best = null; let bestScore = -Infinity;
  for (const mate of state.teams[p.team].players) {
    if (mate === p || mate.role === 'GK') continue;
    const forward = (mate.x - p.x) * dir;
    const d = dist(p.x, p.y, mate.x, mate.y);
    const openness = nearestOpponent(state, mate).d;
    const inCone = (mate.x - p.x) * p.fx + (mate.y - p.y) * p.fy > 0 ? 40 : -30;
    const score = forward * 0.9 + Math.min(openness, 160) * 0.8 - d * 0.25 + inCone + state.rng() * 25;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

/** Is the shooting lane to goal reasonably clear of defenders? */
function laneClear(state, p) {
  const gx = goalX(p.team);
  for (const q of state.teams[1 - p.team].players) {
    if (q.role === 'GK') continue;
    // Distance from defender to the carrier->goal segment.
    const vx = gx - p.x; const vy = PITCH_H / 2 - p.y;
    const len2 = vx * vx + vy * vy || 1;
    const t = clamp(((q.x - p.x) * vx + (q.y - p.y) * vy) / len2, 0, 1);
    const px = p.x + vx * t; const py = p.y + vy * t;
    if (dist(q.x, q.y, px, py) < 34 && t > 0.08 && t < 0.92) return false;
  }
  return true;
}

/** Decide what an AI carrier does this tick. Returns an action or null. */
export function carrierDecision(state, p, skill) {
  const gx = goalX(p.team);
  const dGoal = dist(p.x, p.y, gx, PITCH_H / 2);
  const pressure = nearestOpponent(state, p).d;
  const goldenReady = state.golden[p.team] >= 100;
  const chainN = state.chainTeam === p.team ? Math.max(0, state.passChain.length - 1) : 0;
  const mentalityBonus = state.tactics[p.team].mentality === 'Attack' ? 28 : state.tactics[p.team].mentality === 'Defend' ? -18 : 0;
  const shootRange = (goldenReady ? 350 : 262) + mentalityBonus;
  const angleOk = Math.abs(p.y - PITCH_H / 2) < 240;
  // Shape the move first: with the Golden Shot loaded but no chain
  // built, work one more pass instead of firing from distance.
  if (goldenReady && chainN < 2 && dGoal > 195 && state.rng() < 0.75) {
    const target = choosePassTarget(state, p);
    if (target) return { type: 'pass', target };
  }
  if (p.shootCd <= 0 && state.teamShootCd[p.team] <= 0 && dGoal < shootRange && angleOk && laneClear(state, p)
    && state.rng() < 0.18 + skill * 0.2) {
    return { type: 'shoot', power: clamp(0.45 + (shootRange - dGoal) / 500 + state.rng() * 0.25, 0.4, 0.95) };
  }
  if (pressure < 120 && state.rng() < 0.5 + skill * 0.25) {
    const target = choosePassTarget(state, p);
    if (target) return { type: 'pass', target };
  }
  if (state.rng() < 0.07 * skill) {
    const target = choosePassTarget(state, p);
    if (target && (target.x - p.x) * attackDir(p.team) > 60) return { type: 'pass', target };
  }
  return null;
}

/** Movement target for an AI carrier: drive at goal, veer from pressure. */
export function carrierMoveTarget(state, p) {
  const gx = goalX(p.team);
  const gy = PITCH_H / 2 + clamp((p.y - PITCH_H / 2) * 0.4, -90, 90);
  const near = nearestOpponent(state, p);
  let tx = gx; let ty = gy;
  if (near.player && near.d < 130) {
    // Cut away from the presser, toward the open lane.
    const side = p.y < near.player.y ? -1 : 1;
    ty = clamp(p.y + side * 130, 45, PITCH_H - 45);
    tx = p.x + attackDir(p.team) * 190;
  }
  return { x: tx, y: ty };
}

/** Off-ball AI movement: anchors, pressing, marking and support runs. */
export function offBallTarget(state, p, skill) {
  const ball = state.ball;
  const owner = ball.owner;
  const anchor = anchorFor(state, p);
  if (!owner) {
    // Loose ball: the closest outfielder from each team chases it.
    const mates = state.teams[p.team].players.filter((q) => q.role !== 'GK');
    const closest = mates.reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
    if (p === closest) return { x: ball.x + ball.vx * 0.18, y: ball.y + ball.vy * 0.18, sprint: true };
    return anchor;
  }
  if (owner.team === p.team) {
    // Support: forwards run beyond the ball, mids offer width and depth.
    if (p.role === 'FWD') return spreadFromMates(state, p, { x: anchor.x + attackDir(p.team) * 70, y: anchor.y });
    if (p.role === 'MID') return spreadFromMates(state, p, { x: anchor.x + attackDir(p.team) * 25, y: anchor.y + (p.y < PITCH_H / 2 ? -40 : 40) });
    return spreadFromMates(state, p, anchor);
  }
  // Defending: pressing style decides how many hunt the carrier.
  // Sit off: nobody presses beyond the halfway line. Selective: the
  // nearest presses. Relentless: the nearest two press (a press trap),
  // the third marks the most dangerous free attacker goal-side.
  const pressing = state.tactics[p.team].pressing;
  const mates = state.teams[p.team].players.filter((q) => q.role !== 'GK');
  const sorted = [...mates].sort((a, b) => dist(a.x, a.y, owner.x, owner.y) - dist(b.x, b.y, owner.x, owner.y));
  const inOwnHalf = p.team === 0 ? owner.x < PITCH_W / 2 : owner.x > PITCH_W / 2;
  const pressCount = pressing === 'Relentless' ? 2 : pressing === 'Selective' ? 1 : (inOwnHalf ? 1 : 0);
  const rank = sorted.indexOf(p);
  if (rank < pressCount) {
    const lead = 0.12 * skill;
    return { x: owner.x + owner.vx * lead, y: owner.y + owner.vy * lead, sprint: true, press: true };
  }
  if (rank === pressCount) {
    const gx = ownGoalX(p.team);
    return spreadFromMates(state, p, { x: (owner.x + gx) / 2, y: (owner.y + PITCH_H / 2) / 2 });
  }
  if (rank === pressCount + 1) {
    // Mark the free attacker nearest our goal, staying goal-side.
    const threats = state.teams[owner.team].players.filter((q) => q.role !== 'GK' && q !== owner);
    const gx = ownGoalX(p.team);
    const threat = threats.reduce((a, b) => (dist(a.x, a.y, gx, PITCH_H / 2) < dist(b.x, b.y, gx, PITCH_H / 2) ? a : b), threats[0]);
    if (threat) {
      return spreadFromMates(state, p, {
        x: threat.x + (gx - threat.x) * 0.22,
        y: threat.y + (PITCH_H / 2 - threat.y) * 0.18,
      });
    }
  }
  return spreadFromMates(state, p, anchor);
}

/** Goalkeeper: track the ball across the mouth, rush loose balls, dive. */
export function keeperTarget(state, p, skill) {
  const gx = ownGoalX(p.team);
  const lineX = gx === 0 ? 30 : PITCH_W - 30;
  const ball = state.ball;
  const ballThreat = gx === 0 ? ball.x < 300 : ball.x > PITCH_W - 300;
  const loose = !ball.owner;
  if (loose && ballThreat && Math.abs(ball.y - PITCH_H / 2) < GOAL_HALF + 70 && dist(p.x, p.y, ball.x, ball.y) < 190) {
    return { x: ball.x, y: ball.y, sprint: true, rush: true };
  }
  // Smother: an opposing carrier inside the box gets rushed, not watched.
  if (ball.owner && ball.owner.team !== p.team && ballThreat && dist(ball.owner.x, ball.owner.y, gx, PITCH_H / 2) < 165) {
    return { x: ball.owner.x, y: ball.owner.y, sprint: true, rush: true };
  }
  const spread = GOAL_HALF + 26;
  const ty = clamp(PITCH_H / 2 + (ball.y - PITCH_H / 2) * 0.72, PITCH_H / 2 - spread, PITCH_H / 2 + spread);
  const advance = ballThreat ? 26 : 8;
  return { x: gx === 0 ? lineX + advance : lineX - advance, y: ty };
}

export function keeperDiveReach(skill) { return 30 + skill * 20; }

/**
 * Autopilot input for the human team — used by screenshot staging and
 * automated playtests. Plays the same decisions a good player would:
 * drive, pass under pressure, shoot in range, press and tackle.
 */
export function autopilotInput(state) {
  const input = { mx: 0, my: 0, pass: false, shoot: false, shootPressed: false, sprint: false, switchPlayer: false };
  const p = state.teams[0].players[state.controlled];
  const ball = state.ball;
  if (!p) return input;
  if (ball.owner === p) {
    const t = carrierMoveTarget(state, p);
    const dx = t.x - p.x; const dy = t.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    input.mx = dx / d; input.my = dy / d;
    const dGoal = dist(p.x, p.y, PITCH_W, PITCH_H / 2);
    const pressure = nearestOpponent(state, p).d;
    const goldenReady = state.golden[0] >= 100;
    const chainN = state.chainTeam === 0 ? Math.max(0, state.passChain.length - 1) : 0;
    if (goldenReady && chainN < 2 && dGoal > 205 && p.aiT <= 0 && pressure < 170) {
      // Golden Shot loaded: build the chain bonus before firing.
      input.pass = true;
      p.aiT = 0.45;
    } else if (dGoal < (goldenReady ? 320 : 238) && Math.abs(p.y - PITCH_H / 2) < 230 && p.shootCd <= 0 && state.teamShootCd[0] <= 0 && p.aiT <= 0
      && (pressure > 62 || dGoal < 150)) {
      input.shoot = true; input.shootPressed = true;
      p.aiT = 1.25; // charge briefly, release handled by engine timing below
      state.autoCharge = 0.55 + state.rng() * 0.3;
    } else if (pressure < 135 && p.aiT <= 0 && state.rng() < 0.45) {
      // Shape the move: pass before the press arrives and let the
      // chain build its shot bonus instead of chasing into traffic.
      input.pass = true;
      p.aiT = 0.45; // no ping-pong: commit to the dribble between passes
    }
    input.sprint = dGoal > 260 && pressure > 110;
    if (state.charge.active) {
      // Aim at the corner away from the keeper, like a striker would.
      const gk = state.teams[1].players[0];
      input.my = gk.y <= PITCH_H / 2 ? 0.82 : -0.82;
      input.mx = 0.6;
    }
  } else if (ball.owner && ball.owner.team === 1) {
    const dx = ball.owner.x - p.x; const dy = ball.owner.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    input.mx = dx / d; input.my = dy / d; input.sprint = d > 90;
    if (d < 44 && p.tackleCd <= 0) input.pass = true; // tackle
    if (d > 200) input.switchPlayer = true;
  } else if (!ball.owner) {
    const dx = ball.x - p.x; const dy = ball.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    input.mx = dx / d; input.my = dy / d; input.sprint = true;
  } else {
    const a = anchorFor(state, p);
    const dx = a.x - p.x; const dy = a.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > 24) { input.mx = dx / d; input.my = dy / d; }
  }
  // Release the shot once the staged charge is reached.
  if (state.charge.active && state.charge.power >= (state.autoCharge ?? 0.7)) {
    input.shoot = false;
  }
  return input;
}

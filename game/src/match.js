// The match engine: 7v7 kickoffs, dribbling, passing, charged shots,
// the Golden Shot, tackles, goalkeepers, set pieces, two halves,
// slow-motion goals with a recorded replay, xG, player ratings,
// momentum, weather and penalty shootouts. Pure simulation —
// rendering and sound subscribe through state.events.

import {
  PITCH_W, PITCH_H, GOAL_HALF, GOAL_DEPTH, PLAYER_R, BALL_R,
  MATCH_SECONDS, GOLDEN_MAX, PLAYER_TEAM, FORMATIONS, DEFAULT_TACTICS,
  createRng, clamp, dist,
} from './config.js';
import {
  attackDir, goalX, ownGoalX, anchorFor, carrierDecision, carrierMoveTarget,
  offBallTarget, keeperTarget, keeperDiveReach, choosePassTarget, formationOf,
} from './ai.js';
import { spawnConfetti, spawnDust, spawnFlame, spawnRing, spawnSparks, updateFx } from './fx.js';
import { commentaryLine } from './commentary.js';

const BASE_SPEED = 215;
const SPRINT_SPEED = 305;

function makePlayer(def, team, idx, rng) {
  const skins = ['#f1c27d', '#e0ac69', '#8d5524', '#ffdbac', '#c68642'];
  const hairs = ['#2b2118', '#5b3a1e', '#111111', '#8a5a2b', '#d9d9d9'];
  return {
    team, idx, name: def.name, num: def.num, role: def.role,
    x: 0, y: 0, vx: 0, vy: 0, fx: team === 0 ? 1 : -1, fy: 0,
    stamina: 1, tackleCd: 0, shootCd: 0, slideT: 0, diveT: 0, diveDir: 0,
    kickT: 0, celebrate: 0, aiT: rng() * 0.2, runPhase: rng() * 6.28,
    skin: skins[(idx + team * 2) % skins.length],
    hair: hairs[(idx * 2 + team) % hairs.length],
    hairStyle: (idx + team) % 3,
    hasBallFlash: 0,
    // Rating counters: every rating on screen is earned here.
    r: { goals: 0, assists: 0, shots: 0, onTarget: 0, tackles: 0, passes: 0, saves: 0, blocks: 0 },
  };
}

function formationPos(state, team, idx) {
  const f = formationOf(state, team)[idx];
  return {
    x: team === 0 ? f.x * PITCH_W : PITCH_W - f.x * PITCH_W,
    y: f.y * PITCH_H,
  };
}

function firstOfRole(state, team, role) {
  return state.teams[team].players.find((p) => p.role === role) || state.teams[team].players[0];
}

export function createMatch({ opponent, mode = 'quick', oppIndex = 0, seed = 7, matchSeconds = MATCH_SECONDS, tactics = null, weather = null }) {
  const rng = createRng(seed);
  const playerTactics = { ...DEFAULT_TACTICS, ...(tactics || {}) };
  const teams = [PLAYER_TEAM, opponent].map((def, team) => ({
    def, team,
    players: def.players.map((pd, idx) => makePlayer(pd, team, idx, rng)),
  }));
  const state = {
    rng, mode, oppIndex, opponent, matchSeconds,
    teams,
    tactics: [
      { formation: playerTactics.formation, mentality: playerTactics.mentality, pressing: playerTactics.pressing },
      { formation: opponent.formation || '2-2-2', mentality: opponent.mentality || 'Balanced', pressing: opponent.pressing || 'Selective' },
    ],
    weather: weather || opponent.weather || 'clear',
    phase: 'kickoff', phaseT: 0, time: 0, clock: 0, half: 1, firstKickoffTeam: 0,
    score: [0, 0], controlled: 5, kickoffTeam: 0,
    ball: { x: PITCH_W / 2, y: PITCH_H / 2, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: null, golden: false, shotBy: null, passTarget: null, spin: 0, shotXg: 0, shotSpeedKmh: 0, shotRiseM: 0, shotFrom: null, shotTargetY: PITCH_H / 2, shotChainBonus: 0 },
    charge: { active: false, power: 0 }, teamShootCd: [0, 0],
    golden: [0, 0],
    // Pass chain: the current move's completed passes. Shaping a move
    // with passes earns a real shot bonus (see passChainBonus).
    passChain: [], chainTeam: null, crowdExcite: 0,
    stats: [
      { shots: 0, onTarget: 0, passes: 0, passDone: 0, bestChain: 0, tackles: 0, possession: 0, scorers: {}, xg: 0, saves: 0, corners: 0 },
      { shots: 0, onTarget: 0, passes: 0, passDone: 0, bestChain: 0, tackles: 0, possession: 0, scorers: {}, xg: 0, saves: 0, corners: 0 },
    ],
    shotLog: [], goalEvents: [], lastShot: null, lastReceive: null, lastCompletedPass: null,
    momentum: 0, momentumLog: [], momentumT: 0,
    replayBuffer: [], replayFrames: null, replayShot: null,
    passStreak: 0, lastPassTeam: null,
    banner: null, commentary: { text: '', t: 0 },
    events: [], fx: [], netRipple: 0, netSide: 0,
    slowmo: 1, scorer: null, lastGoalGolden: false, lastScoringTeam: null,
    penalties: null, finished: false, winner: null,
    autoCharge: 0.7, setpiece: null, shake: 0,
    shotInfo: null, htStats: null,
  };
  state.controlled = firstOfRole(state, 0, 'FWD').idx;
  resetKickoff(state, 0, true);
  say(state, 'kickoff', { team: PLAYER_TEAM.name });
  return state;
}

function emit(state, type, data = {}) { state.events.push({ type, ...data }); }

function say(state, event, ctx = {}) {
  state.commentary = { text: commentaryLine(event, ctx, state.rng), t: 4.2 };
  state.commentaryEvent = event;
}

function showBanner(state, text, sub = '', dur = 1.6) {
  state.banner = { text, sub, t: dur, dur };
}

function resetKickoff(state, team, first = false) {
  state.phase = 'kickoff'; state.phaseT = 0;
  state.kickoffTeam = team;
  for (const t of state.teams) {
    for (const p of t.players) {
      const pos = formationPos(state, p.team, p.idx);
      p.x = pos.x; p.y = pos.y; p.vx = 0; p.vy = 0;
      // Defending team waits outside the centre circle at kickoff.
      if (p.team !== team && p.role !== 'GK') {
        p.x = p.team === 1 ? Math.max(p.x, PITCH_W / 2 + 105) : Math.min(p.x, PITCH_W / 2 - 105);
      }
      p.fx = p.team === 0 ? 1 : -1; p.fy = 0; p.celebrate = 0; p.slideT = 0; p.diveT = 0;
    }
  }
  const taker = firstOfRole(state, team, 'FWD');
  taker.x = PITCH_W / 2 - attackDir(team) * 20; taker.y = PITCH_H / 2;
  state.ball.x = PITCH_W / 2; state.ball.y = PITCH_H / 2;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0; state.ball.owner = taker;
  state.ball.golden = false; state.ball.shotBy = null; state.ball.passTarget = null;
  resetPassChain(state);
  state.charge.active = false; state.charge.power = 0;
  state.lastCompletedPass = null;
  state.replayBuffer = [];
  if (team === 0) state.controlled = taker.idx;
  if (!first) showBanner(state, 'KICK OFF', `${state.teams[team].def.name} to restart`, 1.1);
  emit(state, 'whistle');
}

function movePlayer(state, p, tx, ty, dt, sprint, skill) {
  const dx = tx - p.x; const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  let speed = BASE_SPEED * skill;
  if (sprint && p.stamina > 0.05) speed = SPRINT_SPEED * skill;
  if (p.slideT > 0) speed *= 1.5;
  if (d > 4) {
    const s = Math.min(speed, (d / dt) * 0.9);
    p.vx = (dx / d) * s; p.vy = (dy / d) * s;
    p.fx = dx / d; p.fy = dy / d;
    p.runPhase += dt * (sprint ? 13 : 9);
    if (sprint && state.rng() < 0.3) spawnDust(state, p.x, p.y + 8, 1);
  } else { p.vx = 0; p.vy = 0; }
  p.x = clamp(p.x + p.vx * dt, 8, PITCH_W - 8);
  p.y = clamp(p.y + p.vy * dt, 8, PITCH_H - 8);
  const drain = state.weather === 'rain' ? 0.25 : 0.22;
  if (sprint && d > 4) p.stamina = clamp(p.stamina - dt * drain, 0, 1);
  else p.stamina = clamp(p.stamina + dt * 0.14, 0, 1);
}

/** Completed passes in the team's current move (0 when the move is new). */
export function passChainCount(state, team) {
  return state.chainTeam === team ? Math.max(0, state.passChain.length - 1) : 0;
}

/** Shot bonus earned by shaping the move: +6% per completed pass in
 * the chain, capped at +36%. Applied to shot speed, accuracy and xG. */
export function passChainBonus(state, team) {
  return Math.min(passChainCount(state, team), 6) * 6;
}

function resetPassChain(state) {
  state.passChain = [];
  state.chainTeam = null;
}

function giveBall(state, p) {
  // A completed pass arms the assist for the receiver until possession turns over.
  const completedPass = state.ball.passTarget === p && state.ball.lastTouch && state.ball.lastTouch.team === p.team && state.ball.lastTouch !== p;
  if (completedPass) {
    state.lastReceive = { by: state.ball.lastTouch, receiver: p, clock: state.clock };
    state.lastCompletedPass = { by: state.ball.lastTouch, receiver: p, team: p.team };
    // Grow the move: chain points trace passer -> receiver on screen.
    if (state.chainTeam !== p.team || state.passChain.length === 0) {
      state.passChain = [{ team: p.team, idx: state.ball.lastTouch.idx, x: state.ball.lastTouch.x, y: state.ball.lastTouch.y }];
      state.chainTeam = p.team;
    }
    state.passChain.push({ team: p.team, idx: p.idx, x: p.x, y: p.y });
    if (state.passChain.length > 8) state.passChain.shift();
    state.stats[p.team].passDone += 1;
    state.stats[p.team].bestChain = Math.max(state.stats[p.team].bestChain, passChainCount(state, p.team));
  } else if (state.lastCompletedPass && p.team !== state.lastCompletedPass.team) {
    state.lastCompletedPass = null;
  }
  if (!completedPass && state.chainTeam !== null && p.team !== state.chainTeam) resetPassChain(state);
  state.ball.owner = p;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0; state.ball.shotBy = null; state.ball.golden = false;
  state.ball.passTarget = null;
  state.ball.lastTouch = p;
  p.hasBallFlash = 0.25;
  if (p.team === 0 && p.role !== 'GK') state.controlled = p.idx;
}

function doPass(state, p, target) {
  if (!target) return;
  const lead = 0.32;
  const tx = target.x + target.vx * lead; const ty = target.y + target.vy * lead;
  const dx = tx - state.ball.x; const dy = ty - state.ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = clamp(430 + d * 1.0, 500, 790);
  state.ball.vx = (dx / d) * speed; state.ball.vy = (dy / d) * speed;
  state.ball.owner = null; state.ball.passTarget = target; state.ball.lastTouch = p;
  state.ball.shotBy = null; state.ball.golden = false;
  p.kickT = 0.22; p.fx = dx / d; p.fy = dy / d;
  state.stats[p.team].passes += 1;
  p.r.passes += 1;
  if (state.lastPassTeam === p.team) state.passStreak += 1; else { state.passStreak = 1; state.lastPassTeam = p.team; }
  if (state.passStreak === 4) say(state, 'passStreak', { team: state.teams[p.team].def.name });
  addGolden(state, p.team, 5);
  emit(state, 'pass');
}

function addGolden(state, team, amount) {
  const before = state.golden[team];
  state.golden[team] = clamp(before + amount, 0, GOLDEN_MAX);
  if (before < GOLDEN_MAX && state.golden[team] >= GOLDEN_MAX) {
    say(state, 'goldenReady', { team: state.teams[team].def.name });
    emit(state, 'goldenReady');
    const owner = state.ball.owner;
    if (owner && owner.team === team) spawnRing(state, owner.x, owner.y, '#ffd60a');
  }
}

/** Expected-goals value of a shot from the ball's current spot:
 * distance to goal and the angle the goal mouth subtends. */
export function shotXg(state, p, golden = false) {
  const gx = goalX(p.team);
  const d = dist(state.ball.x, state.ball.y, gx, PITCH_H / 2);
  const a1 = Math.atan2(PITCH_H / 2 - GOAL_HALF - state.ball.y, gx - state.ball.x);
  const a2 = Math.atan2(PITCH_H / 2 + GOAL_HALF - state.ball.y, gx - state.ball.x);
  const angle = Math.abs(a2 - a1);
  const angleFactor = clamp(angle / 0.85, 0.2, 1);
  return clamp(0.42 * Math.exp(-d / 140) * angleFactor + (golden ? 0.15 : 0), 0.01, 0.75);
}

function bumpMomentum(state, team, amount) {
  state.momentum = clamp(state.momentum + (team === 0 ? amount : -amount), -1, 1);
}

/** How high a shot climbs, in metres: charged strikes rise, tap-ins
 * stay low. The ball's z-physics and the broadcast label share this. */
export function shotRiseM(power, golden = false) {
  return golden ? 3.4 : Math.round((0.7 + power * 2.5) * 10) / 10;
}

function doShoot(state, p, power, aimY, skill) {
  const gx = goalX(p.team);
  const golden = state.golden[p.team] >= GOLDEN_MAX;
  if (golden) state.golden[p.team] = 0;
  // The pass chain pays out here: a shaped move shoots harder and truer.
  const chainBonus = passChainBonus(state, p.team);
  const nearestOpp = Math.min(...state.teams[1 - p.team].players.map((q) => dist(p.x, p.y, q.x, q.y)));
  const err = (Math.max(5, (1.06 - skill) * 52) + (power > 0.88 ? (power - 0.88) * 260 : 0) + (nearestOpp < 70 ? 13 : 0)) * (1 - chainBonus / 250);
  const targetY = PITCH_H / 2 + aimY * GOAL_HALF * 0.82 + (state.rng() - 0.5) * 2 * err;
  const dx = gx - state.ball.x; const dy = targetY - state.ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = (golden ? 1080 : 520 + power * 520) * (1 + chainBonus / 400);
  const xg = clamp(shotXg(state, p, golden) + chainBonus * 0.0012, 0.01, 0.85);
  state.ball.vx = (dx / d) * speed; state.ball.vy = (dy / d) * speed;
  state.ball.owner = null; state.ball.shotBy = p; state.ball.golden = golden;
  state.ball.passTarget = null; state.ball.lastTouch = p;
  state.ball.shotXg = xg;
  state.ball.shotSpeedKmh = Math.round(speed * 0.104);
  // Rising strike: z-physics lifts the ball, its shadow stays grounded.
  state.ball.shotRiseM = shotRiseM(power, golden);
  state.ball.shotFrom = { x: state.ball.x, y: state.ball.y };
  state.ball.shotTargetY = targetY;
  state.ball.shotChainBonus = chainBonus;
  state.ball.z = 0;
  state.ball.vz = Math.sqrt(2 * 620 * state.ball.shotRiseM * 46);
  resetPassChain(state);
  p.kickT = 0.3; p.fx = dx / d; p.fy = dy / d; p.shootCd = 2.4; state.teamShootCd[p.team] = 1.15;
  state.stats[p.team].shots += 1;
  state.stats[p.team].xg += xg;
  p.r.shots += 1;
  const entry = {
    team: p.team, x: state.ball.x, y: state.ball.y, xg,
    minute: clockMinute(state), by: p, byName: p.name,
    outcome: 'pending', speedKmh: state.ball.shotSpeedKmh, golden,
    riseM: state.ball.shotRiseM, chainBonus, targetY,
  };
  state.shotLog.push(entry);
  state.lastShot = entry;
  bumpMomentum(state, p.team, 0.1 + xg * 0.22);
  state.shake = golden ? 7 : 3;
  spawnRing(state, state.ball.x, state.ball.y, golden ? '#ffd60a' : '#ffffff');
  emit(state, golden ? 'goldenShot' : 'kick', { power });
  if (p.team === 0 && dist(p.x, p.y, 0, PITCH_H / 2) > PITCH_W * 0.6) say(state, 'counter', { team: state.teams[p.team].def.name });
}

function doTackle(state, p, skill) {
  if (p.tackleCd > 0 || p.slideT > 0) return;
  p.tackleCd = 1.15; p.slideT = 0.32;
  const owner = state.ball.owner;
  spawnDust(state, p.x, p.y + 8, 5);
  emit(state, 'tackle');
  if (!owner || owner.team === p.team) return;
  const d = dist(p.x, p.y, owner.x, owner.y);
  const reach = 30 + skill * 9;
  // A carrier shielding the ball while charging a shot is harder to rob.
  const shielding = state.charge.active && owner.team === 0 ? 0.7 : 1;
  if (d < reach && state.rng() < (0.5 * skill + 0.12) * shielding) {
    state.stats[p.team].tackles += 1;
    p.r.tackles += 1;
    giveBall(state, p);
    spawnRing(state, p.x, p.y, '#4cc9f0');
    say(state, 'tackle', { name: p.name });
    addGolden(state, p.team, 8);
  }
}

function awardSetpiece(state, kind, team, bx, by) {
  state.phase = 'setpiece'; state.phaseT = 0;
  state.setpiece = { kind, team };
  state.ball.x = clamp(bx, 12, PITCH_W - 12); state.ball.y = clamp(by, 12, PITCH_H - 12);
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0; state.ball.golden = false; state.ball.shotBy = null;
  resetPassChain(state);
  const mates = state.teams[team].players.filter((q) => q.role !== 'GK');
  const taker = kind === 'goalkick'
    ? state.teams[team].players[0]
    : mates.reduce((a, b) => (dist(a.x, a.y, bx, by) < dist(b.x, b.y, bx, by) ? a : b));
  taker.x = state.ball.x - attackDir(team) * 16; taker.y = state.ball.y;
  state.ball.owner = taker; state.ball.lastTouch = taker;
  if (team === 0 && taker.role !== 'GK') state.controlled = taker.idx;
  const def = state.teams[team].def;
  if (kind === 'throw') { showBanner(state, 'THROW-IN', def.name, 0.9); say(state, 'throwIn', { team: def.name }); }
  if (kind === 'corner') {
    state.stats[team].corners += 1;
    showBanner(state, 'CORNER', `${def.name} load the box`, 0.9); say(state, 'corner', { team: def.name });
  }
  if (kind === 'goalkick') { showBanner(state, 'GOAL KICK', def.name, 0.9); say(state, 'goalKick', { name: taker.name, team: def.name }); }
  emit(state, 'whistle');
}

function onGoal(state, scoringTeam) {
  const shotBy = state.ball.shotBy;
  const lastTouch = state.ball.lastTouch;
  const scorer = (shotBy && shotBy.team === scoringTeam) ? shotBy
    : (lastTouch && lastTouch.team === scoringTeam ? lastTouch : null);
  state.lastScoringTeam = scoringTeam;
  const golden = state.ball.golden;
  const minute = Math.max(1, clockMinute(state));
  state.score[scoringTeam] += 1;
  let xg = state.ball.shotXg || 0;
  if (scorer) {
    // A dribble-in or deflection finish counts as the shot it was.
    if (!shotBy) {
      state.stats[scoringTeam].shots += 1;
      scorer.r.shots += 1;
      xg = shotXg(state, scorer, golden);
      state.stats[scoringTeam].xg += xg;
      const entry = {
        team: scoringTeam, x: state.ball.x, y: state.ball.y, xg, minute,
        by: scorer, byName: scorer.name, outcome: 'goal', speedKmh: 42, golden,
      };
      state.shotLog.push(entry);
      state.lastShot = entry;
    }
    state.stats[scoringTeam].onTarget += 1;
    scorer.r.onTarget += 1;
    scorer.r.goals += 1;
    if (state.lastShot && state.lastShot.team === scoringTeam) state.lastShot.outcome = 'goal';
  }
  // Assist: the teammate whose completed pass set the scorer up.
  let assist = null;
  if (scorer && state.lastCompletedPass && state.lastCompletedPass.receiver === scorer
    && state.lastCompletedPass.team === scoringTeam && state.lastCompletedPass.by !== scorer) {
    assist = state.lastCompletedPass.by;
    assist.r.assists += 1;
  }
  state.goalEvents.push({
    minute, team: scoringTeam, scorerName: scorer ? scorer.name : null,
    assistName: assist ? assist.name : null, xg, golden,
  });
  if (scorer) {
    state.stats[scoringTeam].scorers[scorer.name] = (state.stats[scoringTeam].scorers[scorer.name] || 0) + 1;
    scorer.celebrate = 2.6;
    for (const mate of state.teams[scoringTeam].players) {
      if (mate !== scorer && mate.role !== 'GK') mate.celebrate = Math.max(mate.celebrate, 1.4);
    }
  }
  state.scorer = scorer; state.lastGoalGolden = golden;
  state.phase = 'goal'; state.phaseT = 0; state.slowmo = 0.3;
  state.netRipple = 1; state.netSide = scoringTeam === 0 ? 1 : 0;
  state.shake = 9;
  // Freeze the recorded run-up for the replay (last ~2.3 seconds).
  state.replayFrames = state.replayBuffer.length > 30 ? state.replayBuffer.slice(-140) : null;
  state.replayShot = state.lastShot;
  const gx = scoringTeam === 0 ? PITCH_W : 0;
  spawnConfetti(state, gx, PITCH_H / 2, 110);
  spawnConfetti(state, PITCH_W / 2, PITCH_H / 2, 60);
  state.crowdExcite = 1; // the stands erupt as the ball crosses the line
  const chainNote = state.ball.shotChainBonus > 0 ? ` · CHAIN +${state.ball.shotChainBonus}%` : '';
  const sub = scorer
    ? `${scorer.name} ${minute}'${assist ? ` · ASSIST ${assist.name}` : ''} · xG ${xg.toFixed(2)}${chainNote}`
    : `Own goal — ${state.teams[scoringTeam].def.name} lead!`;
  showBanner(state, golden ? 'GOLDEN GOAL!' : 'GOAL!', sub, 5.2);
  say(state, golden ? 'goldenGoal' : 'goal', { name: scorer?.name || '', team: state.teams[scoringTeam].def.name });
  addGolden(state, scoringTeam, 16);
  bumpMomentum(state, scoringTeam, 0.45);
  emit(state, 'goal');
}

function ballOutChecks(state) {
  const b = state.ball;
  const inMouth = Math.abs(b.y - PITCH_H / 2) <= GOAL_HALF;
  // Goal lines.
  if (b.x <= 0 || b.x >= PITCH_W) {
    const scoringTeam = b.x >= PITCH_W ? 0 : 1;
    if (inMouth) {
      // Keeper save is resolved before this in stepBall; reaching here is a goal.
      onGoal(state, scoringTeam);
      return true;
    }
    const attackingTeam = scoringTeam;
    const lastTeam = b.lastTouch?.team ?? attackingTeam;
    if (lastTeam === attackingTeam) {
      if (b.shotBy && state.lastShot) state.lastShot.outcome = 'wide';
      awardSetpiece(state, 'goalkick', 1 - attackingTeam, ownGoalX(1 - attackingTeam) === 0 ? 46 : PITCH_W - 46, PITCH_H / 2);
      if (b.shotBy) say(state, 'shotWide', { name: b.shotBy.name });
    } else {
      awardSetpiece(state, 'corner', attackingTeam, b.x >= PITCH_W ? PITCH_W - 14 : 14, b.y < PITCH_H / 2 ? 14 : PITCH_H - 14);
    }
    return true;
  }
  if (b.y <= 0 || b.y >= PITCH_H) {
    const team = b.lastTouch ? 1 - b.lastTouch.team : 0;
    awardSetpiece(state, 'throw', team, b.x, b.y <= 0 ? 14 : PITCH_H - 14);
    return true;
  }
  return false;
}

function stepBall(state, dt) {
  const b = state.ball;
  if (b.owner) {
    const o = b.owner;
    const dribbleDist = 19;
    const tx = o.x + o.fx * dribbleDist; const ty = o.y + o.fy * dribbleDist;
    b.x += (tx - b.x) * Math.min(1, dt * 18);
    b.y += (ty - b.y) * Math.min(1, dt * 18);
    b.spin += dt * 6;
    // AI teammates of the owner and opponents contest via tackles in stepPlayers.
    return;
  }
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.spin += dt * (Math.hypot(b.vx, b.vy) / 40);
  // Shot height: the ball rises, peaks and drops; ground play is flat.
  if (b.shotBy) {
    b.vz -= 620 * dt;
    b.z = Math.max(0, b.z + b.vz * dt);
    if (b.z === 0) b.vz = 0;
  } else { b.z = 0; b.vz = 0; }
  // Rain makes the ball skid: less friction, keepers spill more.
  const rain = state.weather === 'rain';
  const friction = b.shotBy ? (rain ? 0.38 : 0.55) : (rain ? 0.65 : 0.9);
  const decay = Math.exp(-friction * dt);
  b.vx *= decay; b.vy *= decay;
  if (b.golden) spawnFlame(state, b.x, b.y, b.vx, b.vy);

  // Goalkeeper save / catch. A shot arrowing at the goal makes the
  // keeper commit to the dive early, so the frame shows the stretch.
  for (const t of state.teams) {
    const gk = t.players[0];
    const gx = ownGoalX(t.team);
    if (b.shotBy && b.shotBy.team !== t.team && gk.diveT <= 0) {
      const distToGoal = Math.abs(b.x - gx);
      const headingIn = gx === 0 ? b.vx < -120 : b.vx > 120;
      if (distToGoal < 320 && headingIn && Math.abs(b.y - PITCH_H / 2) < GOAL_HALF + 130) {
        gk.diveT = 0.55;
        gk.diveDir = b.y < gk.y ? -1 : 1;
      }
    }
    const nearLine = gx === 0 ? b.x < 90 : b.x > PITCH_W - 90;
    if (!nearLine) continue;
    const skill = t.team === 0 ? 1 : state.opponent.skill;
    const reach = keeperDiveReach(skill) + (b.golden ? -12 : 0);
    const d = dist(gk.x, gk.y, b.x, b.y);
    const speed = Math.hypot(b.vx, b.vy);
    if (d < reach + BALL_R) {
      if (b.shotBy && b.shotBy.team !== t.team) {
        state.stats[b.shotBy.team].onTarget += 1;
        b.shotBy.r.onTarget += 1;
        state.stats[t.team].saves += 1;
        gk.r.saves += 1;
        if (state.lastShot) state.lastShot.outcome = 'saved';
        bumpMomentum(state, t.team, 0.08);
        if (speed < 560 && state.rng() < 0.55 * skill * (rain ? 0.7 : 1)) {
          giveBall(state, gk);
          say(state, 'save', { name: gk.name });
        } else {
          // Parry: ball deflects wide and away from goal.
          const dir = gx === 0 ? 1 : -1;
          b.vx = dir * (330 + state.rng() * 230);
          b.vy = (b.y < PITCH_H / 2 ? -1 : 1) * (290 + state.rng() * 250);
          b.shotBy = null; b.golden = false;
          gk.diveT = 0.5; gk.diveDir = b.y < gk.y ? -1 : 1;
          say(state, 'save', { name: gk.name });
        }
        spawnSparks(state, b.x, b.y, 12, '#ffffff');
        state.crowdExcite = Math.max(state.crowdExcite, 0.6);
        emit(state, 'save');
        addGolden(state, t.team, 10);
        return;
      }
      if (speed < 300) { giveBall(state, gk); return; }
    }
  }

  // Posts.
  for (const gx of [0, PITCH_W]) {
    for (const py of [PITCH_H / 2 - GOAL_HALF, PITCH_H / 2 + GOAL_HALF]) {
      if (dist(b.x, b.y, gx, py) < BALL_R + 5) {
        b.vx = -b.vx * 0.62; b.vy += (b.y < py ? -1 : 1) * 120;
        b.x += b.vx * dt * 2;
        if (b.shotBy) { say(state, 'post', { team: state.teams[b.shotBy.team].def.name }); } // woodwork is off target
        if (b.shotBy && state.lastShot) state.lastShot.outcome = 'post';
        b.shotBy = null; b.golden = false;
        spawnSparks(state, b.x, b.y, 8, '#ffd60a');
        state.crowdExcite = Math.max(state.crowdExcite, 0.55);
        emit(state, 'post');
        return;
      }
    }
  }

  if (ballOutChecks(state)) return;

  // Pickup / interception.
  const speed = Math.hypot(b.vx, b.vy);
  for (const t of state.teams) {
    for (const p of t.players) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, b.x, b.y);
      const isTarget = b.passTarget === p;
      const pickupR = isTarget ? 44 : 20;
      if (d < pickupR + BALL_R) {
        const skill = t.team === 0 ? 1 : state.opponent.skill;
        if (b.shotBy && b.shotBy.team !== t.team && speed > 620) {
          // Blocked shot: deflect.
          b.vx = -b.vx * 0.35 + (state.rng() - 0.5) * 160;
          b.vy = -b.vy * 0.35 + (state.rng() - 0.5) * 160;
          b.shotBy = null; b.golden = false; b.lastTouch = p;
          p.r.blocks += 1;
          if (state.lastShot) state.lastShot.outcome = 'blocked';
          spawnSparks(state, b.x, b.y, 8, '#4cc9f0');
          emit(state, 'block');
          return;
        }
        // A pass travels: the receiver collects it, opponents must
        // genuinely step into the lane to intercept.
        if (isTarget || speed < 260 || state.rng() < 0.15 * skill) {
          if (b.shotBy && b.shotBy.team !== t.team && state.lastShot) state.lastShot.outcome = 'blocked';
          if (b.passTarget && b.passTarget.team === t.team && b.lastTouch?.team === t.team) addGolden(state, t.team, 2);
          giveBall(state, p);
          return;
        }
      }
    }
  }
  if (speed < 12) { b.vx = 0; b.vy = 0; }
}

function stepPlayers(state, dt, input, autopilot) {
  const ball = state.ball;
  const oppSkill = state.opponent.skill;
  let switchUsed = false; // one switch per step, even as control changes hands
  for (const t of state.teams) {
    const skill = t.team === 0 ? 1 : oppSkill;
    for (const p of t.players) {
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      p.shootCd = Math.max(0, p.shootCd - dt);
      p.slideT = Math.max(0, p.slideT - dt);
      p.diveT = Math.max(0, p.diveT - dt);
      p.kickT = Math.max(0, p.kickT - dt);
      p.celebrate = Math.max(0, p.celebrate - dt);
      p.hasBallFlash = Math.max(0, p.hasBallFlash - dt);
      p.aiT -= dt;

      const isControlled = t.team === 0 && p.idx === state.controlled && !autopilot;
      const isAutoControlled = t.team === 0 && p.idx === state.controlled && autopilot;

      if (p.role === 'GK') {
        if (ball.owner === p) {
          // Keeper distribution: punt to a midfielder after a beat.
          if (p.aiT <= 0) {
            const target = firstOfRole(state, t.team, 'MID');
            doPass(state, p, target);
            p.aiT = 0.4;
          }
          movePlayer(state, p, p.x, p.y, dt, false, skill);
        } else {
          const kt = keeperTarget(state, p, skill);
          movePlayer(state, p, kt.x, kt.y, dt, kt.sprint, skill * 1.02);
        }
        continue;
      }

      if (isControlled || isAutoControlled) {
        const inp = input;
        if (ball.owner === p) {
          // Charging slows the carrier.
          const slow = state.charge.active ? 0.55 : 1;
          const tx = p.x + inp.mx * 100; const ty = p.y + inp.my * 100;
          if (Math.hypot(inp.mx, inp.my) > 0.08) {
            movePlayer(state, p, tx, ty, dt * slow, inp.sprint && !state.charge.active, skill);
            p.fx = inp.mx; p.fy = inp.my;
            const d = Math.hypot(p.fx, p.fy) || 1; p.fx /= d; p.fy /= d;
          } else movePlayer(state, p, p.x, p.y, dt, false, skill);
          if (inp.pass) {
            const target = choosePassTarget(state, p);
            doPass(state, p, target);
          }
          if (inp.shootPressed && !state.charge.active) { state.charge.active = true; state.charge.power = 0; }
          if (state.charge.active) {
            state.charge.power = clamp(state.charge.power + dt / 0.65, 0, 1);
            emit(state, 'chargeTick', { power: state.charge.power });
            if (!inp.shoot) {
              doShoot(state, p, Math.max(0.25, state.charge.power), inp.my, skill);
              state.charge.active = false; state.charge.power = 0;
            }
          }
        } else {
          if (Math.hypot(inp.mx, inp.my) > 0.08) {
            movePlayer(state, p, p.x + inp.mx * 100, p.y + inp.my * 100, dt, inp.sprint, skill);
          } else movePlayer(state, p, p.x, p.y, dt, false, skill);
          if (inp.pass) doTackle(state, p, skill);
          if (inp.switchPlayer && !switchUsed) { switchUsed = true; switchControlled(state); }
        }
        continue;
      }

      // AI outfielders.
      if (ball.owner === p) {
        const move = carrierMoveTarget(state, p);
        movePlayer(state, p, move.x, move.y, dt, dist(p.x, p.y, goalX(p.team), PITCH_H / 2) > 300, skill);
        if (p.aiT <= 0) {
          p.aiT = Math.max(0.14, 0.36 - skill * 0.14) + state.rng() * 0.12;
          const decision = carrierDecision(state, p, skill);
          if (decision?.type === 'pass') doPass(state, p, decision.target);
          else if (decision?.type === 'shoot') {
            const aimY = (state.rng() < 0.5 ? -1 : 1) * (0.35 + state.rng() * 0.5);
            doShoot(state, p, decision.power, aimY, skill);
          }
        }
      } else {
        const target = offBallTarget(state, p, skill);
        const pace = target.press ? Math.min(skill, 1.02) * (0.96 + skill * 0.06) : skill;
        movePlayer(state, p, target.x, target.y, dt, target.sprint, pace);
        if (target.press && ball.owner && ball.owner.team !== p.team) {
          const d = dist(p.x, p.y, ball.owner.x, ball.owner.y);
          if (d < 38 && state.rng() < 0.14 * skill) doTackle(state, p, skill);
        }
        if (ball.passTarget === p) {
          movePlayer(state, p, ball.x + ball.vx * 0.15, ball.y + ball.vy * 0.15, dt, true, skill);
        }
      }
    }
  }
  // Firm separation: bodies keep a personal bubble so the frame shows
  // a spread formation, never a stacked blob around the ball.
  const all = [...state.teams[0].players, ...state.teams[1].players];
  const bubble = PLAYER_R * 3.6;
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i]; const b = all[j];
      const d = dist(a.x, a.y, b.x, b.y);
      if (d > 0 && d < bubble) {
        const push = (bubble - d) / 2;
        const ux = (b.x - a.x) / d; const uy = (b.y - a.y) / d;
        a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      }
    }
  }
}

function switchControlled(state) {
  const ball = state.ball;
  const mates = state.teams[0].players.filter((q) => q.role !== 'GK');
  const sorted = [...mates].sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const next = sorted.find((q) => q.idx !== state.controlled) || sorted[0];
  if (next) state.controlled = next.idx;
}

function autoSwitchOnTurnover(state, prevOwnerTeam) {
  const owner = state.ball.owner;
  if (!owner) return;
  if (owner.team === 0) { if (owner.role !== 'GK') state.controlled = owner.idx; return; }
  if (prevOwnerTeam === 0) {
    const mates = state.teams[0].players.filter((q) => q.role !== 'GK');
    const nearest = mates.reduce((a, b) => (dist(a.x, a.y, owner.x, owner.y) < dist(b.x, b.y, owner.x, owner.y) ? a : b));
    state.controlled = nearest.idx;
  }
}

function recordReplayFrame(state) {
  const b = state.ball;
  state.replayBuffer.push({
    bx: b.x, by: b.y, bz: b.z, golden: b.golden,
    owner: b.owner ? [b.owner.team, b.owner.idx] : null,
    pos: state.teams.flatMap((t) => t.players.map((p) => [p.x, p.y, p.fx, p.fy, p.celebrate > 0 ? 1 : 0, p.slideT > 0 ? 1 : 0, p.diveT > 0 ? p.diveDir : 0])),
  });
  if (state.replayBuffer.length > 280) state.replayBuffer.shift();
}

export function applyReplayFrame(state, frame) {
  state.ball.x = frame.bx; state.ball.y = frame.by; state.ball.z = frame.bz || 0; state.ball.golden = frame.golden;
  state.ball.owner = frame.owner ? state.teams[frame.owner[0]].players[frame.owner[1]] : null;
  let i = 0;
  for (const t of state.teams) {
    for (const p of t.players) {
      const [x, y, fx, fy, cel, slide, dive] = frame.pos[i]; i += 1;
      p.x = x; p.y = y; p.fx = fx; p.fy = fy;
      p.celebrate = cel ? 1 : 0; p.slideT = slide ? 0.2 : 0; p.diveT = dive ? 0.3 : 0; p.diveDir = dive;
      p.runPhase += 0.14;
    }
  }
  if (frame.golden) spawnFlame(state, frame.bx, frame.by, 0, 0);
}

function afterGoal(state) {
  state.slowmo = 1;
  if (state.clock >= state.matchSeconds) { finishMatch(state); return; }
  if (state.half === 1 && state.clock >= state.matchSeconds / 2) { startHalftime(state); return; }
  resetKickoff(state, state.scorer ? 1 - state.scorer.team : 0);
}

function startHalftime(state) {
  state.phase = 'halftime'; state.phaseT = 0;
  state.htStats = {
    score: [...state.score],
    xg: [state.stats[0].xg, state.stats[1].xg],
    shots: [state.stats[0].shots, state.stats[1].shots],
  };
  showBanner(state, 'HALF TIME', `${state.teams[0].def.code} ${state.score[0]}–${state.score[1]} ${state.teams[1].def.code} · xG ${state.stats[0].xg.toFixed(2)}–${state.stats[1].xg.toFixed(2)}`, 2.4);
  say(state, 'halftime', { team: state.score[0] >= state.score[1] ? state.teams[0].def.name : state.teams[1].def.name });
  emit(state, 'whistleLong');
}

function finishMatch(state) {
  state.phase = 'fulltime'; state.phaseT = 0; state.finished = true;
  emit(state, 'whistleLong');
  if (state.score[0] === state.score[1]) {
    if (state.mode === 'tournament') {
      say(state, 'draw');
      showBanner(state, 'FULL TIME — LEVEL', 'Penalties will decide it', 2.2);
      state.pendingPenalties = true;
    } else {
      state.winner = -1;
      showBanner(state, 'FULL TIME', 'Honours even', 2.2);
    }
  } else {
    state.winner = state.score[0] > state.score[1] ? 0 : 1;
    say(state, 'fulltime', { team: state.teams[state.winner].def.name });
    showBanner(state, 'FULL TIME', `${state.teams[state.winner].def.name} win ${state.score[0]}–${state.score[1]}`, 2.4);
  }
  spawnConfetti(state, PITCH_W / 2, PITCH_H / 2, 70);
}

/** Advance the simulation by one fixed step. */
export function stepMatch(state, input, dt, autopilot = false) {
  state.events = [];
  state.time += dt;
  if (state.banner) { state.banner.t -= dt; if (state.banner.t <= 0) state.banner = null; }
  if (state.commentary.t > 0) state.commentary.t -= dt;
  state.shake = Math.max(0, state.shake - dt * 22);
  state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.22);
  updateFx(state, dt);

  const sdt = dt * state.slowmo;
  if (state.phase === 'kickoff') {
    state.phaseT += dt;
    if (state.phaseT >= 1.0) { state.phase = 'play'; emit(state, 'whistle'); }
    return;
  }
  if (state.phase === 'setpiece') {
    state.phaseT += dt;
    if (state.phaseT >= 0.85) state.phase = 'play';
    return;
  }
  if (state.phase === 'halftime') {
    state.phaseT += dt;
    if (state.phaseT >= 2.4) {
      state.half = 2;
      resetKickoff(state, 1 - state.firstKickoffTeam);
      say(state, 'secondHalf', { team: state.teams[1 - state.firstKickoffTeam].def.name });
    }
    return;
  }
  if (state.phase === 'goal') {
    state.phaseT += dt;
    state.slowmo = state.phaseT < 0.9 ? 0.3 : 1;
    // Ball settles into the net; scorers celebrate, team-mates converge.
    const gx = state.netSide === 1 ? PITCH_W + GOAL_DEPTH * 0.6 : -GOAL_DEPTH * 0.6;
    state.ball.x += (gx - state.ball.x) * Math.min(1, dt * 6);
    state.ball.vx = 0; state.ball.vy = 0;
    for (const t of state.teams) {
      for (const p of t.players) {
        p.celebrate = Math.max(0, p.celebrate - dt); p.runPhase += dt * 4;
        if (state.scorer && p.team === state.scorer.team && p !== state.scorer && p.role !== 'GK') {
          movePlayer(state, p, state.scorer.x, state.scorer.y, dt, false, 1);
        }
      }
    }
    if (state.scorer) {
      // Scorer wheels toward the centre circle, arms up — the frame's hero.
      const tx = PITCH_W / 2 + (state.scorer.team === 0 ? 120 : -120);
      movePlayer(state, state.scorer, tx, PITCH_H / 2 - 90, dt, true, 1);
      state.scorer.celebrate = Math.max(state.scorer.celebrate, 0.4);
    }
    if (state.phaseT >= 1.9) {
      if (state.replayFrames && state.replayFrames.length > 30) {
        state.phase = 'replay'; state.phaseT = 0; state.slowmo = 1;
        state.crowdExcite = 1;
        spawnConfetti(state, state.netSide === 1 ? PITCH_W - 40 : 40, PITCH_H / 2, 70);
        say(state, 'replay', { name: state.scorer?.name || '' });
      } else afterGoal(state);
    }
    return;
  }
  if (state.phase === 'replay') {
    state.phaseT += dt;
    const frames = state.replayFrames;
    // Replay the recorded run-up so the goal frame lands at the end.
    const idx = Math.min(frames.length - 1, Math.floor((state.phaseT / 2.6) * (frames.length - 1)));
    applyReplayFrame(state, frames[idx]);
    if (state.phaseT >= 2.6) afterGoal(state);
    return;
  }
  if (state.phase === 'fulltime') {
    state.phaseT += dt;
    if (state.pendingPenalties && state.phaseT >= 2.4) {
      state.pendingPenalties = false;
      startPenalties(state);
    }
    return;
  }
  if (state.phase === 'penalty') { stepPenalties(state, input, dt, autopilot); return; }
  if (state.phase !== 'play') return;

  state.clock += dt;
  state.teamShootCd[0] = Math.max(0, state.teamShootCd[0] - dt);
  state.teamShootCd[1] = Math.max(0, state.teamShootCd[1] - dt);
  const prevOwnerTeam = state.ball.owner?.team ?? null;
  if (state.ball.owner) state.stats[state.ball.owner.team].possession += dt;
  stepPlayers(state, sdt, input, autopilot);
  stepBall(state, sdt);
  autoSwitchOnTurnover(state, prevOwnerTeam);
  recordReplayFrame(state);
  // Momentum: possession pulls it, shots and goals shove it.
  const possTotal = state.stats[0].possession + state.stats[1].possession;
  const possDiff = possTotal > 1 ? (state.stats[0].possession / possTotal) * 2 - 1 : 0;
  state.momentum += (possDiff * 0.55 - state.momentum) * dt * 0.22;
  state.momentumT += dt;
  if (state.momentumT >= 2.5) {
    state.momentumT = 0;
    state.momentumLog.push(clamp(state.momentum, -1, 1));
    if (state.momentumLog.length > 60) state.momentumLog.shift();
  }
  if (state.phase === 'play' && state.half === 1 && state.clock >= state.matchSeconds / 2) { startHalftime(state); return; }
  if (state.clock >= state.matchSeconds && state.phase === 'play') finishMatch(state);
}

// ---- Penalty shootout -------------------------------------------------

export function startPenalties(state) {
  state.phase = 'penalty'; state.phaseT = 0;
  state.penalties = {
    round: 0, turn: 0, // turn 0 = player team shoots first each round
    score: [0, 0], taken: [0, 0], results: [[], []],
    stage: 'aim', aimT: 0, aimY: 0, power: 0, dive: 0, result: null, done: false,
    ballX: 0, ballY: 0, shooter: null, keeperDive: 0,
  };
  showBanner(state, 'PENALTY SHOOTOUT', 'Best of five — winner takes all', 2);
  emit(state, 'whistle');
}

function penaltyWinner(state) {
  const p = state.penalties;
  const [a, b] = p.score;
  const leftA = 5 - p.taken[0]; const leftB = 5 - p.taken[1];
  if (p.taken[0] <= 5 && p.taken[1] <= 5) {
    if (a > b + leftB) return 0;
    if (b > a + leftA) return 1;
  }
  if (p.taken[0] >= 5 && p.taken[1] >= 5 && p.taken[0] === p.taken[1] && a !== b) return a > b ? 0 : 1;
  return null;
}

function stepPenalties(state, input, dt, autopilot) {
  const p = state.penalties;
  state.phaseT += dt;
  const shootingTeam = p.turn;
  const shooter = state.teams[shootingTeam].players[1 + (p.round % 6)];
  p.shooter = shooter;
  if (p.stage === 'aim') {
    p.aimT += dt;
    p.aimY = Math.sin(p.aimT * 2.6) * 0.92;
    p.power = 0.55 + Math.sin(p.aimT * 1.7) * 0.3;
    if (shootingTeam === 0) {
      if (autopilot) {
        if (p.aimT > 0.7 && Math.abs(p.aimY) > 0.45) takePenalty(state, p.aimY, p.power);
      } else if (input.shootPressed || input.pass) {
        takePenalty(state, p.aimY, p.power);
      }
    } else if (p.aimT > 1.1) {
      const skill = state.opponent.skill;
      takePenalty(state, (state.rng() < 0.5 ? -1 : 1) * (0.3 + state.rng() * 0.55 * skill), 0.5 + state.rng() * 0.4);
    }
    return;
  }
  if (p.stage === 'flight') {
    p.ballX += dt * 2.4;
    if (p.ballX >= 1) {
      p.stage = 'result'; p.phaseT = 0;
      p.taken[shootingTeam] += 1;
      if (p.result === 'goal') {
        p.score[shootingTeam] += 1;
        shooter.r.goals += 1;
        say(state, 'penaltyGoal', { name: shooter.name });
        emit(state, 'goal');
        spawnConfetti(state, PITCH_W - 60, PITCH_H / 2, 50);
      } else if (p.result === 'save') {
        state.teams[1 - shootingTeam].players[0].r.saves += 1;
        say(state, 'penaltySave', { name: state.teams[1 - shootingTeam].players[0].name });
        emit(state, 'save');
      } else {
        say(state, 'penaltyMiss', { name: shooter.name });
        emit(state, 'post');
      }
      p.results[shootingTeam].push(p.result === 'goal');
    }
    return;
  }
  if (p.stage === 'result') {
    p.phaseT = (p.phaseT || 0) + dt;
    if (p.phaseT < 1.3) return;
    const winner = penaltyWinner(state);
    if (winner !== null) {
      p.done = true;
      state.winner = winner;
      state.phase = 'fulltime'; state.phaseT = 0; state.finished = true;
      showBanner(state, winner === 0 ? 'SHOOTOUT WON!' : 'SHOOTOUT LOST', `${state.teams[winner].def.name} hold their nerve`, 2.4);
      emit(state, 'whistleLong');
      return;
    }
    if (p.turn === 0) p.turn = 1;
    else { p.turn = 0; p.round += 1; }
    p.stage = 'aim'; p.aimT = 0; p.ballX = 0; p.result = null; p.dive = 0;
  }
}

function takePenalty(state, aimY, power) {
  const p = state.penalties;
  const shootingTeam = p.turn;
  const gkTeam = 1 - shootingTeam;
  const gkSkill = gkTeam === 0 ? 1 : state.opponent.skill;
  // Keeper dive: reads the shot with skill-based probability.
  const reads = state.rng() < 0.32 + gkSkill * 0.22;
  p.keeperDive = reads ? Math.sign(aimY) || 1 : (state.rng() < 0.5 ? -1 : 1);
  p.aimY = aimY; p.power = power; p.ballX = 0;
  const missChance = Math.abs(aimY) > 0.86 ? 0.3 : 0.05;
  if (state.rng() < missChance) p.result = 'miss';
  else if (p.keeperDive === Math.sign(aimY) && Math.abs(aimY) < 0.78 && state.rng() < 0.62 * gkSkill) p.result = 'save';
  else p.result = 'goal';
  p.stage = 'flight';
  emit(state, 'kick', { power });
}

/** Match clock as a football minute (0–90+). */
export function clockMinute(state) {
  return Math.min(90, Math.floor((state.clock / state.matchSeconds) * 90));
}

/** Broadcast clock text MM:SS on the 90-minute scale. */
export function clockText(state) {
  const totalSec = Math.min(5400, (state.clock / state.matchSeconds) * 5400);
  const mm = Math.floor(totalSec / 60);
  const ss = Math.floor(totalSec % 60);
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

/** Live player rating (4.2–10.0) earned from match actions. */
export function playerRating(state, p) {
  const r = p.r;
  // Capped contributions keep the scale honest: a hat-trick hero can
  // still hit 10.0, but midfield volume alone cannot saturate it.
  let v = 6.0
    + r.goals * 1.5 + r.assists * 1.0
    + Math.min(1.5, r.onTarget * 0.25) + Math.min(0.5, r.shots * 0.06)
    + Math.min(1.1, r.tackles * 0.09) + Math.min(0.9, r.blocks * 0.2)
    + Math.min(2.0, r.saves * 0.45) + Math.min(1.1, r.passes * 0.02);
  if (p.role === 'GK' && state.score[1 - p.team] === 0) v += 0.5;
  return Math.round(clamp(v, 4.2, 10) * 10) / 10;
}

export function manOfMatch(state) {
  let best = null; let bestKey = null;
  for (const t of state.teams) {
    for (const p of t.players) {
      const key = [playerRating(state, p), p.r.goals, p.r.assists, p.r.saves];
      if (!bestKey || key[0] > bestKey[0] || (key[0] === bestKey[0] && (key[1] > bestKey[1] || (key[1] === bestKey[1] && key[2] > bestKey[2])))) {
        best = p; bestKey = key;
      }
    }
  }
  return best;
}

export function topRatings(state, n = 5) {
  const all = state.teams.flatMap((t) => t.players.map((p) => ({ p, rating: playerRating(state, p) })));
  all.sort((a, b) => b.rating - a.rating || b.p.r.goals - a.p.r.goals || b.p.r.assists - a.p.r.assists);
  return all.slice(0, n);
}

/** Rank the player's performance S/A/B/C for the results screen. */
export function computeRank(state) {
  const s = state.stats[0];
  const won = state.winner === 0;
  const drew = state.winner === -1;
  let score = 0;
  score += state.score[0] * 18 - state.score[1] * 10;
  score += s.onTarget * 4 + s.tackles * 2 + Math.min(s.passes, 30);
  score += Math.round(s.xg * 5);
  score += won ? 34 : drew ? 10 : 0;
  if (state.score[1] === 0) score += 12;
  const grade = score >= 95 ? 'S' : score >= 70 ? 'A' : score >= 45 ? 'B' : 'C';
  return { grade, score: Math.max(0, Math.round(score)) };
}

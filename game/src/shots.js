// Deterministic screenshot staging behind ?shot=cover|match|goal|results.
// Every frame is a moment the real simulation produced: the autopilot
// plays actual 7v7 matches and the search keeps the strongest frame —
// a Golden-Shot charge in the final, a rainy second-half semi-final
// attack with live xG and ratings on show, the replay second as the
// ball crosses the line at sunset, and a trophy results card (shot
// map, momentum, man of the match) from a match genuinely won.

import { STEP, OPPONENTS, PITCH_W, PITCH_H, DEFAULT_TACTICS } from './config.js';
import { createMatch, stepMatch, computeRank, playerRating, manOfMatch, clockMinute, passChainCount, applyReplayFrame } from './match.js';
import { autopilotInput } from './ai.js';

const TACTICS = { ...DEFAULT_TACTICS, formation: '2-2-2', mentality: 'Attack', pressing: 'Relentless' };

function run(state, steps, stopWhen = null) {
  for (let i = 0; i < steps; i += 1) {
    stepMatch(state, autopilotInput(state), STEP, true);
    if (stopWhen && stopWhen(state)) return true;
  }
  return false;
}

/** Closest pair of outfielders: high means a spread formation. */
function spreadScore(state) {
  const out = state.teams.flatMap((t) => t.players.filter((p) => p.role !== 'GK'));
  let min = Infinity;
  for (let i = 0; i < out.length; i += 1) {
    for (let j = i + 1; j < out.length; j += 1) {
      const d = Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y);
      if (d < min) min = d;
    }
  }
  return min;
}

/** Fewest bodies in any pitch third (14 players over 3 thirds). */
function thirdsMin(state) {
  const thirds = [0, 0, 0];
  for (const t of state.teams) for (const p of t.players) thirds[Math.min(2, Math.floor((p.x / PITCH_W) * 3))] += 1;
  return Math.min(...thirds);
}

function frameScore(state) {
  const b = state.ball;
  let score = 0;
  if (b.owner?.team === 0) score += 300;
  // Sweet spot: final third but not pinned to the goal line or a corner.
  const fx = b.x / PITCH_W;
  score += (fx > 0.55 && fx < 0.88 ? 260 : fx * 120);
  score -= Math.abs(b.y - PITCH_H / 2) * 0.55;
  score += state.golden[0] * 2.2;
  if (state.golden[0] >= 100) score += 160;
  if (state.charge.active) score += 340;
  // A contested but readable frame: pressure close, never stacked.
  if (b.owner) {
    const opps = state.teams[1].players.map((p) => Math.hypot(p.x - b.x, p.y - b.y)).sort((a, c) => a - c);
    const nearest = opps[0] ?? 999;
    if (nearest < 48) score -= 420;
    else if (nearest < 190) score += 190;
    score += opps.filter((d) => d < 260).length * 70;
    const matesNear = state.teams[0].players.filter((p) => p !== b.owner && Math.hypot(p.x - b.x, p.y - b.y) < 300).length;
    score += matesNear * 40;
    if (b.owner.team === 0) score += playerRating(state, b.owner) * 26;
  }
  // 7v7 fullness: bodies in every third, story in the numbers.
  const thirds = [0, 0, 0];
  for (const t of state.teams) for (const p of t.players) thirds[Math.min(2, Math.floor((p.x / PITCH_W) * 3))] += 1;
  score += Math.min(...thirds) * 46;
  // Spread: the formation must read, never a stacked blob.
  score += Math.min(spreadScore(state), 130) * 2.2;
  // A shaped move: the pass chain is on show with its shot bonus.
  score += passChainCount(state, 0) * 95;
  score += (state.stats[0].xg + state.stats[1].xg) * 55;
  score += state.shotLog.length * 9;
  score += state.momentumLog.length * 2;
  score += (state.score[0] + state.score[1]) * 60;
  if (b.owner?.role === 'FWD') score += 130;
  if (b.owner?.role === 'MID') score += 60;
  return score;
}

function stageAttack(seed, oppIndex, weather, wantGolden, wantCharge = false, matchFrame = false, depth = 0) {
  let best = null; let bestScore = -Infinity; let bestStep = 0; let bestSeed = seed;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const trySeed = seed + attempt * 977;
    const state = createMatch({ opponent: OPPONENTS[oppIndex], mode: 'tournament', oppIndex, seed: trySeed, tactics: TACTICS, weather });
    let aScore = -Infinity; let aStep = 0;
    for (let step = 1; step <= 60 * 165; step += 1) {
      stepMatch(state, autopilotInput(state), STEP, true);
      if (state.phase !== 'play') continue;
      const b = state.ball;
      if (!b.owner || b.owner.team !== 0) continue;
      if (b.x < PITCH_W * 0.52 || b.x > PITCH_W * 0.92) continue;
      if (Math.abs(b.y - PITCH_H / 2) > 215) continue;
      if (wantGolden && state.golden[0] < 100) continue;
      if (wantCharge && !state.charge.active) continue;
      if (wantGolden && (b.y > 430 || b.y < 170)) continue; // cover action: clear of the stand overlays and bottom cards
      if (wantGolden && b.x > PITCH_W * 0.8) continue; // cover action: keep the far goal in frame
      if (wantGolden && passChainCount(state, 0) < 2) continue; // cover shows the shaped move
      if (wantGolden && state.clock < 34) continue; // cover tells a match story, not minute 11
      if (wantGolden && thirdsMin(state) < 3) continue; // bodies in every third
      if (spreadScore(state) < (wantGolden ? 54 : 46)) continue; // never stage a stacked blob
      if (state.commentaryEvent === 'tackle' && state.commentary.t > 1.2) continue;
      if (matchFrame) {
        // A second-half story: goals on the board, xG built, meter hot.
        const minute = clockMinute(state);
        if (state.half !== 2 || minute < 60 || minute > 80) continue;
        if (state.score[0] + state.score[1] < 2) continue;
        if (state.stats[0].shots + state.stats[1].shots < 7) continue;
        if (state.stats[0].xg + state.stats[1].xg < 1.5) continue;
        if (state.golden[0] < 70) continue;
      } else if (!wantGolden && (state.clock < 22 || state.score[0] + state.score[1] < 1 || state.stats[0].onTarget < 1)) continue;
      const s = frameScore(state);
      if (s > aScore) { aScore = s; aStep = step; }
    }
    if (aScore > bestScore) { bestScore = aScore; bestStep = aStep; bestSeed = trySeed; best = state; }
    if (wantCharge && bestScore > 1950) break;
    if (wantGolden && !wantCharge && bestScore > 1700) break;
    if (matchFrame && bestScore > 1750) break;
  }
  if (bestScore === -Infinity && depth < 3) {
    if (wantCharge) return stageAttack(seed, oppIndex, weather, wantGolden, false, matchFrame, depth + 1);
    if (matchFrame) return stageAttack(seed, oppIndex, weather, wantGolden, wantCharge, false, depth + 1);
    if (wantGolden) return stageAttack(seed, oppIndex, weather, false, wantCharge, matchFrame, depth + 1);
  }
  const state = createMatch({ opponent: OPPONENTS[oppIndex], mode: 'tournament', oppIndex, seed: bestSeed, tactics: TACTICS, weather });
  run(state, Math.max(bestStep, 60 * 8));
  state.shotInfo = {
    score: Math.round(bestScore), golden: Math.round(state.golden[0]),
    chain: passChainCount(state, 0), spread: Math.round(spreadScore(state)),
    ballX: Math.round(state.ball.x), minute: clockMinute(state),
    xg: [Number(state.stats[0].xg.toFixed(2)), Number(state.stats[1].xg.toFixed(2))],
    carrier: state.ball.owner ? `${state.ball.owner.name} ${playerRating(state, state.ball.owner).toFixed(1)}` : null,
  };
  return state;
}

/** Match frame: a rising shot mid-flight — trajectory, diving keeper,
 * the pass chain that built it, and a second-half comeback story. */
function stageShotFrame(seed) {
  let bestSeed = null; let bestStep = 0; let bestScore = -Infinity;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const trySeed = seed + attempt * 811;
    const state = createMatch({ opponent: OPPONENTS[2], mode: 'tournament', oppIndex: 2, seed: trySeed, tactics: TACTICS, weather: 'rain' });
    for (let step = 1; step <= 60 * 170; step += 1) {
      stepMatch(state, autopilotInput(state), STEP, true);
      if (state.phase !== 'play') continue;
      const b = state.ball;
      if (!b.shotBy || b.shotBy.team !== 0) continue;
      if (b.z < 14) continue; // the strike must visibly rise
      if (b.x < PITCH_W * 0.52 || b.x > PITCH_W * 0.93) continue;
      if (b.shotChainBonus < 6) continue; // built by a shaped move
      const minute = clockMinute(state);
      if (state.half !== 2 || minute < 50 || minute > 88) continue;
      const goals = state.score[0] + state.score[1];
      const shots = state.stats[0].shots + state.stats[1].shots;
      if (goals < 2 && !(goals >= 1 && shots >= 8)) continue;
      if (shots < 6) continue;
      if (spreadScore(state) < 46) continue;
      const gk = state.teams[1].players[0];
      let s = b.z * 3 + b.shotChainBonus * 14 + spreadScore(state) * 2;
      if (gk.diveT > 0) s += 260; // keeper stretched in frame
      s += (state.stats[0].xg + state.stats[1].xg) * 40 + (state.score[0] + state.score[1]) * 50;
      if (b.golden) s += 160;
      if (s > bestScore) { bestScore = s; bestSeed = trySeed; bestStep = step; }
    }
    if (bestScore > 1350) break;
  }
  if (bestSeed === null) return null;
  const state = createMatch({ opponent: OPPONENTS[2], mode: 'tournament', oppIndex: 2, seed: bestSeed, tactics: TACTICS, weather: 'rain' });
  run(state, bestStep);
  state.shotInfo = {
    score: Math.round(bestScore), riseM: state.ball.shotRiseM, kmh: state.ball.shotSpeedKmh,
    chainBonus: state.ball.shotChainBonus, minute: clockMinute(state),
    keeperDiving: state.teams[1].players[0].diveT > 0, spread: Math.round(spreadScore(state)),
    xg: [Number(state.stats[0].xg.toFixed(2)), Number(state.stats[1].xg.toFixed(2))],
  };
  return state;
}

function goalCandidateScore(state) {
  const ev = state.goalEvents[state.goalEvents.length - 1];
  if (!ev || ev.team !== 0) return -Infinity;
  let s = ev.xg * 220;
  if (ev.assistName) s += 320;
  if (ev.golden) s += 140;
  if (state.replayShot?.chainBonus) s += state.replayShot.chainBonus * 8;
  // Keeper stretched in the replay's final frames.
  const frames = state.replayFrames || [];
  if (frames.length && frames[frames.length - 1].pos[7][6] !== 0) s += 200;
  const shot = state.replayShot;
  if (shot && shot.x > PITCH_W * 0.5 && shot.x < PITCH_W * 0.9) s += 200;
  if (shot && Math.abs(shot.y - PITCH_H / 2) < 170) s += 120;
  return s;
}

function stageGoal(seed) {
  let bestSeed = null; let bestScore = -Infinity;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const trySeed = seed + attempt * 613;
    const state = createMatch({ opponent: OPPONENTS[1], mode: 'tournament', oppIndex: 1, seed: trySeed, tactics: TACTICS, weather: 'sunset' });
    const reached = run(state, 60 * 170, (s) => s.phase === 'replay' && s.lastScoringTeam === 0);
    if (!reached) continue;
    const s = goalCandidateScore(state);
    if (s > bestScore) { bestScore = s; bestSeed = trySeed; }
    if (bestScore > 1020) break; // requires the diving-keeper bonus
  }
  const state = createMatch({ opponent: OPPONENTS[1], mode: 'tournament', oppIndex: 1, seed: bestSeed ?? seed, tactics: TACTICS, weather: 'sunset' });
  run(state, 60 * 170, (s) => s.phase === 'replay' && s.lastScoringTeam === 0);
  // Freeze on the deepest replay frame: the ball is in the net, the
  // keeper is stretched, the banner and crowd reaction are up.
  const frames = state.replayFrames || [];
  if (frames.length > 2) {
    applyReplayFrame(state, frames[frames.length - 1]);
    state.phaseT = 2.4;
    state.crowdExcite = 1;
  }
  const ev = state.goalEvents[state.goalEvents.length - 1];
  state.shotInfo = {
    scorer: ev?.scorerName, assist: ev?.assistName, xg: ev ? Number(ev.xg.toFixed(2)) : null,
    speedKmh: state.replayShot?.speedKmh, minute: ev?.minute, phase: state.phase,
    ballX: Math.round(state.ball.x), keeperDiving: state.teams[1].players[0].diveT > 0,
    chainBonus: state.replayShot?.chainBonus ?? 0,
  };
  return state;
}

function stageResults(seed) {
  // Prefer a genuine autopilot win over the Golden XI in the final,
  // rich enough to fill the shot map, momentum graph and ratings.
  let best = null; let bestKey = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const trySeed = seed + attempt * 389;
    const state = createMatch({ opponent: OPPONENTS[3], mode: 'tournament', oppIndex: 3, seed: trySeed, tactics: TACTICS, weather: 'clear' });
    run(state, 60 * 200, (s) => s.phase === 'fulltime' || s.phase === 'penalty');
    if (state.phase === 'penalty') run(state, 60 * 60, (s) => s.phase === 'fulltime');
    if (!state.finished) continue;
    const rank = computeRank(state);
    const motm = manOfMatch(state);
    const namedScorers = state.goalEvents.filter((e) => e.team === 0 && e.scorerName).length;
    const ownGoals = state.goalEvents.filter((e) => e.team === 0 && !e.scorerName).length;
    const richness = state.shotLog.length * 10 + (state.score[0] + state.score[1]) * 40 + playerRating(state, motm) * 12 + namedScorers * 60 - ownGoals * 120;
    const key = [state.winner === 0 ? 0 : 1, state.score[0] - state.score[1], rank.score, richness];
    if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] > bestKey[1] || (key[1] === bestKey[1] && (key[2] > bestKey[2] || (key[2] === bestKey[2] && key[3] > bestKey[3])))))) {
      best = state; bestKey = key;
    }
    if (state.winner === 0 && rank.grade === 'S' && state.score[0] + state.score[1] >= 3 && state.shotLog.length >= 10 && namedScorers >= 2 && ownGoals === 0) break;
  }
  if (best && best.winner === 0) {
    const motm = manOfMatch(best);
    best.shotInfo = {
      score: best.score, rank: computeRank(best).grade, shots: best.shotLog.length,
      motm: `${motm.name} ${playerRating(best, motm).toFixed(1)}`,
      xg: [Number(best.stats[0].xg.toFixed(2)), Number(best.stats[1].xg.toFixed(2))],
    };
    return { state: best, champion: true };
  }
  // Fallback: a semi-final win (honest progress frame, still a trophy card).
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const trySeed = seed + attempt * 271;
    const state = createMatch({ opponent: OPPONENTS[2], mode: 'tournament', oppIndex: 2, seed: trySeed, tactics: TACTICS, weather: 'rain' });
    run(state, 60 * 200, (s) => s.phase === 'fulltime' || s.phase === 'penalty');
    if (state.phase === 'penalty') run(state, 60 * 60, (s) => s.phase === 'fulltime');
    if (state.finished && state.winner === 0) return { state, champion: false };
  }
  return { state: best, champion: false };
}

/** Stage the named screenshot scene. Returns screen + state + ui patch. */
export function stageShot(name, seed) {
  if (name === 'cover') {
    const state = stageAttack(seed, 3, 'clear', true, true);
    return {
      screen: 'menu', state,
      ui: {
        menuMode: 'tournament', tactics: { ...TACTICS, weather: 'clear' },
        save: { tournamentRound: 3, champion: false, bestRank: 'A' },
      },
    };
  }
  if (name === 'match') {
    const state = stageShotFrame(seed) || stageAttack(seed, 2, 'rain', false, false, true);
    return { screen: 'match', state, ui: {} };
  }
  if (name === 'goal') {
    const state = stageGoal(seed);
    return { screen: 'match', state, ui: {} };
  }
  const { state, champion } = stageResults(seed);
  return {
    screen: 'results', state,
    ui: { tournamentDone: champion, save: { tournamentRound: champion ? 4 : 3, champion, bestRank: 'S' } },
  };
}

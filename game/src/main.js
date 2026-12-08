// GOLDEN BOOT CLASH — boot, screens and the main loop.
// Menu (with a live AI-vs-AI attract match behind it) → tactics board
// → match → results ceremony → next round. Sound subscribes to
// match events.

import {
  VIEW_WIDTH, VIEW_HEIGHT, STEP, OPPONENTS, SAVE_KEY, clamp,
  DEFAULT_TACTICS, FORMATION_NAMES, MENTALITIES, PRESSINGS, WEATHERS,
} from './config.js';
import { createMatch, stepMatch, startPenalties, computeRank } from './match.js';
import { autopilotInput } from './ai.js';
import { createInput } from './input.js';
import { drawMatch, drawPenaltyScene } from './render.js';
import {
  drawHud, drawMenu, drawResults, drawHelp, drawPause, drawTactics,
  menuButtons, resultsButtons, tacticsButtons, TOUCH_BUTTONS,
} from './hud.js';
import { stageShot } from './shots.js';
import {
  audioUnlock, audioSetMuted, audioMuted, sfxKick, sfxPass, sfxTackle, sfxPost,
  sfxSave, sfxWhistle, sfxGoal, sfxGolden, sfxClick, sfxCrowdOoh,
} from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shotName = params.get('shot');

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { tournamentRound: 0, champion: false, bestRank: null, ...JSON.parse(raw) };
  } catch { /* fresh save */ }
  return { tournamentRound: 0, champion: false, bestRank: null };
}
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(ui.save)); } catch { /* private mode */ }
}

const input = createInput(canvas);
const ui = {
  screen: 'menu', // menu | tactics | match | results | help
  menuMode: 'tournament', quickOpp: 1, hoverId: null,
  tactics: { ...DEFAULT_TACTICS },
  save: loadSave(), tournamentDone: false, paused: false,
  input, touchActive: false, resultsRecorded: false,
};

let state = null;
let attractSeed = seed;

function newAttract() {
  attractSeed += 101;
  const oppIndex = attractSeed % 4;
  state = createMatch({
    opponent: OPPONENTS[oppIndex], mode: 'quick', oppIndex, seed: attractSeed,
    tactics: ui.tactics, weather: OPPONENTS[oppIndex].weather,
  });
}

function startMatch(mode, oppIndex, seedOverride) {
  const opponent = OPPONENTS[oppIndex];
  // Tournament ties are played in the host's weather unless the player
  // picked weather on the tactics board for a quick match.
  const weather = mode === 'tournament' ? opponent.weather : ui.tactics.weather;
  state = createMatch({
    opponent, mode, oppIndex,
    seed: seedOverride ?? seed + Math.floor(Math.random() * 100000),
    tactics: ui.tactics, weather,
  });
  if (mode === 'penalties') startPenalties(state);
  ui.screen = 'match'; ui.paused = false; ui.resultsRecorded = false; ui.tournamentDone = false;
  statusEl.textContent = `Match started: Aurora FC versus ${opponent.name}`;
  sfxWhistle();
}

function recordResult() {
  if (ui.resultsRecorded || !state.finished) return;
  ui.resultsRecorded = true;
  const rank = computeRank(state);
  const order = { S: 4, A: 3, B: 2, C: 1 };
  if (!ui.save.bestRank || order[rank.grade] > order[ui.save.bestRank]) ui.save.bestRank = rank.grade;
  if (state.mode === 'tournament' && state.winner === 0) {
    ui.save.tournamentRound = Math.min(4, state.oppIndex + 1);
    if (state.oppIndex === 3) { ui.save.champion = true; ui.tournamentDone = true; }
  }
  persistSave();
}

function playEvents() {
  for (const e of state.events) {
    if (e.type === 'kick') sfxKick(e.power ?? 0.5);
    else if (e.type === 'goldenShot') { sfxKick(1); sfxGolden(); }
    else if (e.type === 'pass') sfxPass();
    else if (e.type === 'tackle') sfxTackle();
    else if (e.type === 'post') { sfxPost(); sfxCrowdOoh(); }
    else if (e.type === 'save' || e.type === 'block') { sfxSave(); sfxCrowdOoh(); }
    else if (e.type === 'goal') sfxGoal();
    else if (e.type === 'whistle') sfxWhistle();
    else if (e.type === 'whistleLong') sfxWhistle(true);
    else if (e.type === 'goldenReady') sfxGolden();
  }
}

function hitTest(btns, x, y) {
  return btns.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

function cycle(list, current) {
  return list[(list.indexOf(current) + 1) % list.length];
}

function handleMenuInput(inp, clicked) {
  const btns = menuButtons(ui);
  const hover = hitTest(btns, input.pointer.x, input.pointer.y);
  ui.hoverId = hover?.id ?? null;
  if (inp.tacticsKey) { ui.screen = 'tactics'; sfxClick(); return; }
  if (inp.left || inp.right) {
    const modes = ['tournament', 'quick', 'penalties'];
    let i = modes.indexOf(ui.menuMode);
    i = (i + (inp.right ? 1 : modes.length - 1)) % modes.length;
    ui.menuMode = modes[i]; sfxClick();
  }
  if (ui.menuMode === 'quick' && (inp.up || inp.down)) {
    ui.quickOpp = (ui.quickOpp + (inp.down ? 1 : OPPONENTS.length - 1)) % OPPONENTS.length;
    sfxClick();
  }
  const activate = (id) => {
    sfxClick(); audioUnlock();
    if (id === 'help') ui.screen = 'help';
    else if (id === 'tactics') ui.screen = 'tactics';
    else if (id === 'oppPrev') ui.quickOpp = (ui.quickOpp + OPPONENTS.length - 1) % OPPONENTS.length;
    else if (id === 'oppNext') ui.quickOpp = (ui.quickOpp + 1) % OPPONENTS.length;
    else if (id === 'startQuick') startMatch('quick', ui.quickOpp);
    else if (id === 'mode:tournament') {
      if (ui.menuMode === 'tournament') startMatch('tournament', Math.min(ui.save.tournamentRound, 3));
      else ui.menuMode = 'tournament';
    } else if (id === 'mode:quick') ui.menuMode = 'quick';
    else if (id === 'mode:penalties') startMatch('penalties', ui.quickOpp);
  };
  if (clicked && hover) activate(hover.id);
  else if (inp.confirm && !clicked) activate(`mode:${ui.menuMode}` === 'mode:quick' ? 'startQuick' : `mode:${ui.menuMode}`);
}

function handleTacticsInput(inp, clicked) {
  const btns = tacticsButtons(ui);
  const hover = hitTest(btns, input.pointer.x, input.pointer.y);
  ui.hoverId = hover?.id ?? null;
  if (inp.cycleFormation) { ui.tactics.formation = cycle(FORMATION_NAMES, ui.tactics.formation); sfxClick(); }
  if (inp.cycleMentality) { ui.tactics.mentality = cycle(MENTALITIES, ui.tactics.mentality); sfxClick(); }
  if (inp.cyclePressing) { ui.tactics.pressing = cycle(PRESSINGS, ui.tactics.pressing); sfxClick(); }
  if (inp.cycleWeather) { ui.tactics.weather = cycle(WEATHERS.map((w) => w.id), ui.tactics.weather); sfxClick(); }
  const activate = (id) => {
    sfxClick(); audioUnlock();
    if (id === 'tacBack') { ui.screen = 'menu'; return; }
    if (id === 'tacKickoff') {
      if (ui.menuMode === 'quick') startMatch('quick', ui.quickOpp);
      else if (ui.menuMode === 'penalties') startMatch('penalties', ui.quickOpp);
      else startMatch('tournament', Math.min(ui.save.tournamentRound, 3));
      return;
    }
    const btn = btns.find((b) => b.id === id);
    if (btn?.group) ui.tactics[btn.group] = btn.value;
  };
  if (clicked && hover) activate(hover.id);
  else if (inp.confirm && !clicked) activate('tacKickoff');
  else if (inp.back) { ui.screen = 'menu'; sfxClick(); }
}

function handleResultsInput(inp, clicked) {
  const btns = resultsButtons(state, ui);
  const hover = hitTest(btns, input.pointer.x, input.pointer.y);
  ui.hoverId = hover?.id ?? null;
  const activate = (id) => {
    sfxClick();
    if (id === 'nextRound') startMatch('tournament', Math.min(ui.save.tournamentRound, 3));
    else if (id === 'again') startMatch(state.mode, state.oppIndex);
    else if (id === 'menu') { ui.screen = 'menu'; newAttract(); }
  };
  if (clicked && hover) activate(hover.id);
  else if (inp.confirm && !clicked) activate(btns[0].id);
}

function handleTouchButtons() {
  if (!ui.touchActive) return;
  const t = input.touch;
  const prev = { ...t.buttons };
  for (const b of TOUCH_BUTTONS) t.buttons[b.id] = false;
  if (input.pointer.down) {
    for (const b of TOUCH_BUTTONS) {
      if (Math.hypot(input.pointer.x - b.x, input.pointer.y - b.y) <= b.r + 8) {
        t.buttons[b.id] = true;
        if (!prev[b.id]) {
          if (b.id === 'pass') t.buttons.passPressed = true;
          if (b.id === 'shoot') t.buttons.shootPressed = true;
          if (b.id === 'switch') t.buttons.switchPressed = true;
        }
      }
    }
  }
}

function update(dt) {
  if (input.touch.active) ui.touchActive = true;
  handleTouchButtons();
  const clicked = input.pointer.clicked;
  const inp = input.poll();
  if (inp.mute) { audioSetMuted(!audioMuted()); }
  if (ui.screen === 'help') {
    if (inp.back || inp.confirm) { ui.screen = 'menu'; sfxClick(); }
    return;
  }
  if (ui.screen === 'menu' || ui.screen === 'tactics') {
    // Attract match: both teams AI-driven behind the menu.
    stepMatch(state, autopilotInput(state), dt, true);
    if (state.finished || state.phase === 'fulltime') newAttract();
    if (ui.screen === 'menu') handleMenuInput(inp, clicked);
    else handleTacticsInput(inp, clicked);
    return;
  }
  if (ui.screen === 'results') { handleResultsInput(inp, clicked); return; }
  // Match screen.
  if (inp.pause && state.phase !== 'fulltime') ui.paused = !ui.paused;
  if (ui.paused) {
    if (inp.back) { ui.screen = 'menu'; ui.paused = false; newAttract(); }
    return;
  }
  stepMatch(state, inp, dt, false);
  playEvents();
  if (state.finished && state.phase === 'fulltime' && state.phaseT > 1.6) {
    recordResult();
    ui.screen = 'results';
    statusEl.textContent = `Full time: Aurora FC ${state.score[0]}, ${state.opponent.name} ${state.score[1]}`;
  }
}

function render() {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (state.phase === 'penalty') drawPenaltyScene(ctx, state);
  else drawMatch(ctx, state);
  if (ui.screen === 'menu') drawMenu(ctx, state, ui);
  else if (ui.screen === 'tactics') { drawMenu(ctx, state, ui); drawTactics(ctx, state, ui); }
  else if (ui.screen === 'help') { drawMenu(ctx, state, ui); drawHelp(ctx); }
  else if (ui.screen === 'results') { drawHud(ctx, state, ui); drawResults(ctx, state, ui); }
  else {
    drawHud(ctx, state, ui);
    if (ui.paused) drawPause(ctx);
  }
}

// Screenshot staging: freeze one deterministic frame.
if (shotName) {
  const staged = stageShot(shotName, seed);
  state = staged.state;
  ui.screen = staged.screen;
  if (staged.ui.save) ui.save = staged.ui.save;
  if (staged.ui.menuMode) ui.menuMode = staged.ui.menuMode;
  if (staged.ui.tactics) ui.tactics = { ...ui.tactics, ...staged.ui.tactics };
  ui.tournamentDone = !!staged.ui.tournamentDone;
  if (ui.screen === 'results') ui.resultsRecorded = true;
  render();
  window.__gbcShot = { name: shotName, info: state.shotInfo, phase: state.phase, score: state.score };
} else {
  newAttract();
  let last = performance.now();
  let acc = 0;
  const loop = (now) => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
    render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  canvas.addEventListener('pointerdown', () => audioUnlock(), { once: true });
}

// Test hooks: automated playtests drive the real game through these.
window.__gbc = {
  ui,
  get state() { return state; },
  startMatch,
  stepOnce(inp = {}) {
    const full = {
      mx: 0, my: 0, pass: false, shoot: false, shootPressed: false,
      sprint: false, switchPlayer: false, ...inp,
    };
    stepMatch(state, full, STEP, false);
    playEvents();
    render();
    return state;
  },
  autoStep() {
    stepMatch(state, autopilotInput(state), STEP, true);
    playEvents();
    render();
    return state;
  },
  // Headless fast-forward for playtests: many sim steps, one render.
  autoSim(steps = 600) {
    for (let i = 0; i < steps; i += 1) {
      stepMatch(state, autopilotInput(state), STEP, true);
    }
    playEvents();
    render();
    return state;
  },
  setClock(seconds) { state.clock = seconds; },
  setScore(a, b) { state.score = [a, b]; },
  setGolden(team, v) { state.golden[team] = clamp(v, 0, 100); },
  setTactics(patch) { ui.tactics = { ...ui.tactics, ...patch }; },
  toResults() { recordResult(); ui.screen = 'results'; render(); },
};

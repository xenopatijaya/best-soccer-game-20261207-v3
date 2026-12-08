// GOLDEN BOOT CLASH — tuning tables: pitch geometry, 7v7 teams, the
// four tournament opponents with their own tactics, formations,
// mentalities, pressing styles, weather and the Golden Shot economy.
// Everything the simulation and renderer need as numbers lives here.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const STEP = 1 / 60;

// Pitch in world units. Goals sit on x=0 (left) and x=PITCH_W (right).
export const PITCH_W = 940;
export const PITCH_H = 600;
export const GOAL_HALF = 78; // half the goal mouth, world units
export const GOAL_DEPTH = 34;
export const PLAYER_R = 13;
export const BALL_R = 8;

// Broadcast camera: the pitch is a trapezoid — the far touchline is
// narrower and higher, the near touchline wider and lower — so the
// frame reads like a televised match. Logic stays in world units;
// only the projection is perspective. Far-side players draw smaller.
export const PITCH_TOP_Y = 172; // screen y of the far touchline
export const PITCH_BOT_Y = 632; // screen y of the near touchline
export const PITCH_RECT = { x: 45, y: PITCH_TOP_Y, w: 1190, h: PITCH_BOT_Y - PITCH_TOP_Y };

export function perspScale(wy) {
  return 0.8 + 0.42 * clamp(wy / PITCH_H, 0, 1);
}

export function worldToScreen(wx, wy) {
  const t = clamp(wy / PITCH_H, 0, 1);
  const y = PITCH_TOP_Y + (PITCH_BOT_Y - PITCH_TOP_Y) * Math.pow(t, 0.94);
  const halfW = 425 + 170 * t;
  return { x: 640 + (wx / PITCH_W - 0.5) * 2 * halfW, y };
}
export const SX = PITCH_RECT.w / PITCH_W; // nominal world->screen x scale

// Match format: two halves, a 120-second arcade match read on a
// 90-minute broadcast clock (MM:SS).
export const MATCH_SECONDS = 120;
export const GOLDEN_MAX = 100; // Golden Boot meter capacity

export const PLAYER_TEAM = {
  id: 'aurora',
  name: 'AURORA FC',
  code: 'AUR',
  kit: '#ffb703',
  kitDark: '#c47f02',
  trim: '#ffffff',
  shorts: '#1d3557',
  gkKit: '#06d6a0',
  skinTones: ['#f1c27d', '#e0ac69', '#8d5524', '#ffdbac', '#c68642'],
  hair: ['#2b2118', '#5b3a1e', '#111111', '#8a5a2b', '#3a2a1a'],
  players: [
    { name: 'BRAM', num: 1, role: 'GK' },
    { name: 'KODA', num: 4, role: 'DEF' },
    { name: 'REZA', num: 5, role: 'DEF' },
    { name: 'LUKA', num: 8, role: 'MID' },
    { name: 'VEGA', num: 7, role: 'MID' },
    { name: 'SANTOS', num: 9, role: 'FWD' },
    { name: 'ROAN', num: 11, role: 'FWD' },
  ],
};

/** The four tournament opponents, weakest to strongest. skill scales AI
 * speed, reaction, shot accuracy and goalkeeper dives. Each brings its
 * own formation, mentality, pressing style and home weather. */
export const OPPONENTS = [
  {
    id: 'street', name: 'STREET KINGS', code: 'STR', round: 'ROUND OF 16',
    kit: '#ef476f', kitDark: '#b51f4c', trim: '#ffffff', shorts: '#22223b', gkKit: '#ffd166',
    skill: 0.8, aggression: 0.55, formation: '2-2-2', mentality: 'Attack', pressing: 'Selective', weather: 'clear',
    blurb: 'Fearless street ballers. All flair, loose marking.',
    players: [
      { name: 'DODI', num: 1, role: 'GK' }, { name: 'PINO', num: 3, role: 'DEF' },
      { name: 'GATO', num: 6, role: 'DEF' }, { name: 'REY', num: 10, role: 'MID' },
      { name: 'TANGO', num: 8, role: 'MID' }, { name: 'CHISPA', num: 11, role: 'FWD' },
      { name: 'BRISA', num: 7, role: 'FWD' },
    ],
  },
  {
    id: 'neon', name: 'NEON ROVERS', code: 'NEO', round: 'QUARTER-FINAL',
    kit: '#06d6a0', kitDark: '#048a66', trim: '#073b4c', shorts: '#073b4c', gkKit: '#ef476f',
    skill: 0.89, aggression: 0.7, formation: '2-3-1', mentality: 'Balanced', pressing: 'Relentless', weather: 'sunset',
    blurb: 'Lightning counters and a keeper who loves the big save.',
    players: [
      { name: 'VOLT', num: 1, role: 'GK' }, { name: 'ZED', num: 2, role: 'DEF' },
      { name: 'MIRA', num: 5, role: 'DEF' }, { name: 'ONYX', num: 8, role: 'MID' },
      { name: 'PULSE', num: 6, role: 'MID' }, { name: 'FLUX', num: 10, role: 'MID' },
      { name: 'LASER', num: 9, role: 'FWD' },
    ],
  },
  {
    id: 'iron', name: 'IRON WALL', code: 'IRN', round: 'SEMI-FINAL',
    kit: '#4361ee', kitDark: '#2b3fa8', trim: '#ffffff', shorts: '#14182e', gkKit: '#f4a261',
    skill: 0.97, aggression: 0.85, formation: '3-2-1', mentality: 'Defend', pressing: 'Relentless', weather: 'rain',
    blurb: 'A drilled back three and a press that never switches off.',
    players: [
      { name: 'BASTION', num: 1, role: 'GK' }, { name: 'ANVIL', num: 4, role: 'DEF' },
      { name: 'FORGE', num: 5, role: 'DEF' }, { name: 'RIVET', num: 3, role: 'DEF' },
      { name: 'PISTON', num: 6, role: 'MID' }, { name: 'GEAR', num: 8, role: 'MID' },
      { name: 'HAMMER', num: 9, role: 'FWD' },
    ],
  },
  {
    id: 'golden', name: 'GOLDEN XI', code: 'GLD', round: 'THE FINAL',
    kit: '#141414', kitDark: '#000000', trim: '#ffd60a', shorts: '#ffd60a', gkKit: '#ffffff',
    skill: 1.09, aggression: 0.95, formation: '2-2-2', mentality: 'Attack', pressing: 'Relentless', weather: 'clear',
    blurb: 'Champions in black and gold. Beat them and the boot is yours.',
    players: [
      { name: 'AURELIO', num: 1, role: 'GK' }, { name: 'KING', num: 4, role: 'DEF' },
      { name: 'CROWN', num: 5, role: 'DEF' }, { name: 'ORO', num: 10, role: 'MID' },
      { name: 'REX', num: 8, role: 'MID' }, { name: 'MIDAS', num: 9, role: 'FWD' },
      { name: 'SOL', num: 11, role: 'FWD' },
    ],
  },
];

export const MODES = [
  { id: 'tournament', name: 'TOURNAMENT', blurb: 'Four rounds to the Golden Boot. Win or go home.' },
  { id: 'quick', name: 'QUICK MATCH', blurb: 'One match against a rival of your choice.' },
  { id: 'penalties', name: 'PENALTY SHOOTOUT', blurb: 'Best of five from the spot. Nerves of steel.' },
];

/** Formation anchors (fractions of pitch, attacking right for team 0).
 * Player order in every squad matches the formation order. */
export const FORMATIONS = {
  '2-2-2': [
    { role: 'GK', x: 0.035, y: 0.5 },
    { role: 'DEF', x: 0.19, y: 0.28 },
    { role: 'DEF', x: 0.19, y: 0.72 },
    { role: 'MID', x: 0.36, y: 0.34 },
    { role: 'MID', x: 0.36, y: 0.66 },
    { role: 'FWD', x: 0.48, y: 0.38 },
    { role: 'FWD', x: 0.48, y: 0.62 },
  ],
  '2-3-1': [
    { role: 'GK', x: 0.035, y: 0.5 },
    { role: 'DEF', x: 0.19, y: 0.3 },
    { role: 'DEF', x: 0.19, y: 0.7 },
    { role: 'MID', x: 0.34, y: 0.22 },
    { role: 'MID', x: 0.38, y: 0.5 },
    { role: 'MID', x: 0.34, y: 0.78 },
    { role: 'FWD', x: 0.49, y: 0.5 },
  ],
  '3-2-1': [
    { role: 'GK', x: 0.035, y: 0.5 },
    { role: 'DEF', x: 0.18, y: 0.22 },
    { role: 'DEF', x: 0.16, y: 0.5 },
    { role: 'DEF', x: 0.18, y: 0.78 },
    { role: 'MID', x: 0.36, y: 0.36 },
    { role: 'MID', x: 0.36, y: 0.64 },
    { role: 'FWD', x: 0.48, y: 0.5 },
  ],
};
export const FORMATION_NAMES = Object.keys(FORMATIONS);
export const MENTALITIES = ['Defend', 'Balanced', 'Attack'];
export const PRESSINGS = ['Sit off', 'Selective', 'Relentless'];
export const WEATHERS = [
  { id: 'clear', name: 'CLEAR NIGHT' },
  { id: 'rain', name: 'RAIN' },
  { id: 'sunset', name: 'SUNSET' },
];

/** Tactics the player starts with; the tactics board changes them. */
export const DEFAULT_TACTICS = { formation: '2-2-2', mentality: 'Attack', pressing: 'Relentless', weather: 'clear' };

export const SAVE_KEY = 'golden-boot-clash-v3';

/** Seeded RNG (mulberry32) so staged screenshots are deterministic. */
export function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function lerp(a, b, t) { return a + (b - a) * t; }

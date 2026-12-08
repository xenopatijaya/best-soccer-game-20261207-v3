// Synthesised WebAudio: kicks, whistles, crowd and the goal horn.
// No audio files — every sound is built from oscillators and noise.

let ctx = null;
let master = null;
let crowdGain = null;
let muted = false;

function ensure() {
  if (ctx) return true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Looping crowd bed: filtered noise at low level.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.frequency.value = 900; filt.Q.value = 0.6;
    crowdGain = ctx.createGain(); crowdGain.gain.value = 0.015;
    src.connect(filt); filt.connect(crowdGain); crowdGain.connect(master);
    src.start();
    return true;
  } catch { return false; }
}

export function audioUnlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); }
export function audioSetMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export function audioMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, vol, freq, delay = 0) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(filt); filt.connect(g); g.connect(master);
  src.start(t);
}

export function sfxKick(power = 0.5) { tone(150 + power * 80, 0.12, 'sine', 0.5, 45); noiseBurst(0.05, 0.12, 1200); }
export function sfxPass() { tone(220, 0.07, 'sine', 0.25, 90); }
export function sfxTackle() { noiseBurst(0.14, 0.3, 700); tone(90, 0.12, 'triangle', 0.3, 50); }
export function sfxPost() { tone(1150, 0.35, 'triangle', 0.35); tone(1720, 0.25, 'sine', 0.2); }
export function sfxSave() { noiseBurst(0.12, 0.25, 900); tone(300, 0.15, 'triangle', 0.25, 140); }
export function sfxWhistle(long = false) {
  const n = long ? 3 : 1;
  for (let i = 0; i < n; i += 1) {
    tone(2350, long ? 0.28 : 0.16, 'square', 0.12, null, i * 0.3);
    tone(2480, long ? 0.28 : 0.16, 'square', 0.08, null, i * 0.3);
  }
}
export function sfxGoal() {
  // Horn chord + crowd swell.
  [392, 494, 587, 784].forEach((f, i) => tone(f, 0.9, 'sawtooth', 0.16, null, i * 0.03));
  noiseBurst(1.4, 0.35, 2400);
  if (crowdGain && !muted) {
    const t = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(0.16, t);
    crowdGain.gain.exponentialRampToValueAtTime(0.015, t + 2.2);
  }
}
export function sfxGolden() { [880, 1108, 1318, 1760].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, null, i * 0.06)); }
export function sfxClick() { tone(700, 0.05, 'square', 0.12, 500); }
export function sfxCharge(p) { tone(300 + p * 600, 0.06, 'sine', 0.08); }
export function sfxCrowdOoh() { noiseBurst(0.5, 0.18, 1600); }

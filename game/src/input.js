// Keyboard + touch input. Produces one input object per step:
// { mx, my, pass, shoot (held), shootPressed, sprint, switchPlayer,
//   confirm, back } — the match engine and menus both read it.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const touch = { active: false, joyId: null, joyX: 0, joyY: 0, joyBaseX: 0, joyBaseY: 0, buttons: {} };
  const pointer = { x: 0, y: 0, clicked: false, down: false };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  canvas.addEventListener('pointermove', (e) => {
    const p = toCanvas(e); pointer.x = p.x; pointer.y = p.y;
    if (touch.joyId === e.pointerId) {
      const dx = p.x - touch.joyBaseX; const dy = p.y - touch.joyBaseY;
      const d = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, d / 55);
      touch.joyX = (dx / d) * m; touch.joyY = (dy / d) * m;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    const p = toCanvas(e); pointer.x = p.x; pointer.y = p.y; pointer.clicked = true; pointer.down = true;
    if (e.pointerType === 'touch') {
      touch.active = true;
      if (p.x < 640 && touch.joyId === null) {
        touch.joyId = e.pointerId; touch.joyBaseX = p.x; touch.joyBaseY = p.y; touch.joyX = 0; touch.joyY = 0;
      }
    }
  });
  const release = (e) => {
    pointer.down = false;
    if (touch.joyId === e.pointerId) { touch.joyId = null; touch.joyX = 0; touch.joyY = 0; }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  const has = (...ks) => ks.some((k) => keys.has(k));
  const hit = (...ks) => ks.some((k) => pressed.has(k));

  return {
    touch,
    pointer,
    /** Touch buttons are hit-tested by the HUD; it writes touch.buttons. */
    poll() {
      let mx = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0);
      let my = (has('s', 'arrowdown') ? 1 : 0) - (has('w', 'arrowup') ? 1 : 0);
      if (touch.joyId !== null) { mx = touch.joyX; my = touch.joyY; }
      const d = Math.hypot(mx, my);
      if (d > 1) { mx /= d; my /= d; }
      const b = touch.buttons;
      const out = {
        mx, my,
        pass: hit('j', 'z') || !!b.passPressed,
        shoot: has('k', 'x') || !!b.shoot,
        shootPressed: hit('k', 'x') || !!b.shootPressed,
        sprint: has('shift', 'l', 'c') || !!b.sprint,
        switchPlayer: hit(' ', 'u') || !!b.switchPressed,
        confirm: hit('enter', 'j', 'k', ' ') || pointer.clicked,
        back: hit('escape', 'backspace'),
        mute: hit('m'),
        pause: hit('p', 'escape'),
        up: hit('w', 'arrowup'), down: hit('s', 'arrowdown'),
        left: hit('a', 'arrowleft'), right: hit('d', 'arrowright'),
        tacticsKey: hit('t'),
        cycleFormation: hit('f'), cycleMentality: hit('g'),
        cyclePressing: hit('h'), cycleWeather: hit('v'),
      };
      pressed.clear();
      pointer.clicked = false;
      b.passPressed = false; b.shootPressed = false; b.switchPressed = false;
      return out;
    },
  };
}

// Keyboard and pointer input for two players on one keyboard, plus mouse clicks.
// Held keys give movement/block; one-shot presses (jump, attacks, start, pause) are
// queued as edge flags and cleared once per fixed step, so a press between two
// frames is never lost and never counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

// P1: A/D move, W jump, S block, F light, G heavy, H special.
// P2: arrows move/jump/block, K light, L heavy, ; special.
const P1_KEYS = {
  KeyA: 'left', KeyD: 'right', KeyW: 'jump', KeyS: 'block',
  KeyF: 'light', KeyG: 'heavy', KeyH: 'special',
};
const P2_KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ArrowDown: 'block',
  KeyK: 'light', KeyL: 'heavy', Semicolon: 'special',
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);

function blankPlayer() {
  return { left: false, right: false, block: false, jump: false, light: false, heavy: false, special: false };
}

export function createInput(canvas) {
  const p1 = blankPlayer();
  const p2 = blankPlayer();
  let actions = 0;
  let click = null;
  let p2LastSeen = 0;

  function press(player, field) {
    player[field] = true;
  }

  window.addEventListener('keydown', (event) => {
    if (event.code in P1_KEYS) {
      const field = P1_KEYS[event.code];
      if (field === 'left' || field === 'right' || field === 'block') p1[field] = true;
      else if (!event.repeat) press(p1, field);
      event.preventDefault();
      return;
    }
    if (event.code in P2_KEYS) {
      const field = P2_KEYS[event.code];
      p2LastSeen = performance.now();
      if (field === 'left' || field === 'right' || field === 'block') p2[field] = true;
      else if (!event.repeat) press(p2, field);
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    }
  });
  window.addEventListener('keyup', (event) => {
    if (event.code in P1_KEYS) {
      const field = P1_KEYS[event.code];
      if (field === 'left' || field === 'right' || field === 'block') p1[field] = false;
    }
    if (event.code in P2_KEYS) {
      const field = P2_KEYS[event.code];
      if (field === 'left' || field === 'right' || field === 'block') p2[field] = false;
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything.
  window.addEventListener('blur', () => {
    for (const field of ['left', 'right', 'block']) { p1[field] = false; p2[field] = false; }
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    click = {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
    actions |= ACTION_CONFIRM;
  });

  return {
    p1,
    p2,
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click in canvas pixels, or null; consumed by the caller. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** ms since any P2 key was last pressed; the loop uses it for the AI fallback. */
    p2IdleMs() {
      return performance.now() - p2LastSeen;
    },
    /** Clear the one-shot edge flags after one fixed step has consumed them. */
    endStep() {
      for (const field of ['jump', 'light', 'heavy', 'special']) {
        p1[field] = false;
        p2[field] = false;
      }
    },
  };
}

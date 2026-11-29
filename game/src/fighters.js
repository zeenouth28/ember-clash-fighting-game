// The fighters: a small state machine per fighter (idle, walk, dash, jump, attack,
// block, hit, ko, win) plus the moves from config. No drawing and no browser in
// here — combat.js resolves the hits, render.js draws the poses.
import { GRAVITY, GROUND_Y, MOVES, VIEW_WIDTH } from './config.js';

const DASH_TAP_FRAMES = 14;
const DASH_FRAMES = 12;

/** A fresh fighter standing at `x`, facing `facing` (1 = right, -1 = left). */
export function createFighter(def, x, facing) {
  return {
    def,
    x,
    y: 0, // set by resetPositions: feet sit on the ground, y is the top of the body
    vx: 0,
    vy: 0,
    facing,
    onGround: true,
    hp: def.maxHp,
    meter: 0,
    roundsWon: 0,
    state: 'idle',
    stateT: 0,
    move: null,
    moveHitDone: false,
    blocking: false,
    hitstop: 0,
    // Double-tap dash bookkeeping: a tap counts only on the frame a direction key
    // goes down (prevDir tracks the held direction), never while it is held.
    lastTapDir: 0,
    lastTapFrame: -1000,
    prevDir: 0,
    dashDir: 0,
    // Simple AI plan (only used when this fighter is AI-driven).
    ai: { nextDecision: 0, plan: 'idle', planUntil: 0 },
  };
}

/** The fighter's body box, in playfield pixels. f.y is the height above the ground
 *  (0 standing, negative while airborne); the box top is GROUND_Y - height + y. */
export function bodyBox(f) {
  return { x: f.x, y: GROUND_Y - f.def.height + f.y, width: f.def.width, height: f.def.height };
}

export function resetFighter(f, x, facing) {
  f.x = x;
  f.y = 0;
  f.vx = 0;
  f.vy = 0;
  f.facing = facing;
  f.onGround = true;
  f.hp = f.def.maxHp;
  f.state = 'idle';
  f.stateT = 0;
  f.move = null;
  f.moveHitDone = false;
  f.blocking = false;
  f.hitstop = 0;
  f.dashDir = 0;
}

function startMove(f, moveName) {
  const move = MOVES[moveName];
  if (moveName === 'special' && f.meter < move.cost) return false;
  if (moveName === 'special') f.meter -= move.cost;
  f.move = move;
  f.moveHitDone = false;
  f.state = 'attack';
  f.stateT = 0;
  // A short forward lunge on the first frames of the swing.
  f.vx = f.facing * move.lunge;
  return true;
}

/** Begin a hit: `frames` of hitstun, unless the fighter is already down. */
export function applyHit(f, frames) {
  if (f.state === 'ko') return;
  f.state = 'hit';
  f.stateT = 0;
  f.move = null;
  f.vx = 0;
  f.hitstop = 0;
  f.hitstun = frames;
}

/** Begin a blocked hit: short blockstun, stays in the block pose. */
export function applyBlock(f, frames) {
  if (f.state === 'ko') return;
  f.state = 'block';
  f.stateT = 0;
  f.move = null;
  f.blockstun = frames;
}

function canAct(f) {
  return f.state === 'idle' || f.state === 'walk' || f.state === 'block';
}

/**
 * One fixed step of one fighter. `inp` is {left,right,block,jump,light,heavy,special}
 * with one-shot edges; `opp` is the other fighter; `frame` counts steps in the match.
 * Events the caller cares about (land, dash, jump) are pushed into `events`.
 */
export function updateFighter(f, inp, opp, frame, events) {
  if (f.state === 'ko' || f.state === 'win') return;
  if (f.hitstop > 0) {
    f.hitstop -= 1;
    return;
  }
  f.stateT += 1;

  // A fresh direction press is a tap; a held direction is not one.
  const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const freshTap = dir !== 0 && f.prevDir === 0;
  f.prevDir = dir;

  // Face the opponent whenever free to turn.
  if (canAct(f) || f.state === 'jump') {
    f.facing = opp.x + opp.def.width / 2 >= f.x + f.def.width / 2 ? 1 : -1;
  }

  switch (f.state) {
    case 'hit': {
      if (f.stateT >= (f.hitstun || 10)) {
        f.state = 'idle';
        f.stateT = 0;
      }
      break;
    }
    case 'attack': {
      const move = f.move;
      const total = move.startup + move.active + move.recover;
      // The lunge only carries the first few frames; afterwards friction stops it.
      if (f.stateT > 4) f.vx *= 0.7;
      if (f.stateT >= total) {
        f.state = 'idle';
        f.stateT = 0;
        f.move = null;
        f.vx = 0;
      }
      break;
    }
    case 'block': {
      if (f.blockstun > 0) {
        f.blockstun -= 1;
      } else if (!inp.block) {
        f.state = 'idle';
        f.stateT = 0;
      }
      break;
    }
    case 'dash': {
      if (f.stateT >= DASH_FRAMES) {
        f.state = 'idle';
        f.stateT = 0;
        f.vx = 0;
      }
      break;
    }
    default: {
      // idle / walk / jump: read the controls.
      if (inp.block && f.onGround) {
        f.state = 'block';
        f.stateT = 0;
        f.vx = 0;
        break;
      }
      if (inp.light) { startMove(f, 'light'); break; }
      if (inp.heavy) { startMove(f, 'heavy'); break; }
      if (inp.special) { startMove(f, 'special'); break; }
      if (inp.jump && f.onGround) {
        f.vy = -f.def.jumpSpeed;
        f.onGround = false;
        f.state = 'jump';
        f.stateT = 0;
        events.push({ type: 'jump' });
        break;
      }
      // Double-tap a direction to dash (only a fresh press counts as a tap).
      if (freshTap && f.onGround) {
        if (dir === f.lastTapDir && frame - f.lastTapFrame <= DASH_TAP_FRAMES) {
          f.state = 'dash';
          f.stateT = 0;
          f.dashDir = dir;
          f.vx = dir * f.def.dashSpeed;
          events.push({ type: 'dash', x: f.x + f.def.width / 2 });
          break;
        }
        f.lastTapDir = dir;
        f.lastTapFrame = frame;
      }
      f.vx = dir * f.def.walkSpeed;
      f.state = dir !== 0 ? 'walk' : 'idle';
    }
  }

  // Gravity and the ground.
  if (!f.onGround || f.vy !== 0) {
    f.vy += GRAVITY * (1 / 60);
    f.y += f.vy * (1 / 60);
    if (f.y >= 0) {
      f.y = 0;
      f.vy = 0;
      if (!f.onGround) {
        f.onGround = true;
        events.push({ type: 'land', x: f.x + f.def.width / 2 });
        if (f.state === 'jump') { f.state = 'idle'; f.stateT = 0; }
      }
    }
  }

  // Horizontal movement, clamped to the arena; fighters never pass through each other
  // (the push-apart happens in combat.js after both have moved).
  f.x += f.vx * (1 / 60);
  f.x = Math.max(24, Math.min(VIEW_WIDTH - 24 - f.def.width, f.x));
  f.blocking = f.state === 'block';
}

/**
 * A simple practice opponent: walks into range, attacks, sometimes blocks or jumps.
 * Decisions come from the seeded `random`, so a scripted match stays repeatable.
 * Returns an input-shaped object for this step.
 */
export function aiInput(f, opp, random, frame) {
  const out = { left: false, right: false, block: false, jump: false, light: false, heavy: false, special: false };
  const ai = f.ai;
  if (frame >= ai.nextDecision) {
    ai.nextDecision = frame + 16 + Math.floor(random() * 18);
    const gap = Math.abs((opp.x + opp.def.width / 2) - (f.x + f.def.width / 2));
    const roll = random();
    if (gap > 150) ai.plan = 'approach';
    else if (roll < 0.45) ai.plan = 'light';
    else if (roll < 0.65) ai.plan = 'heavy';
    else if (roll < 0.75 && f.meter >= 25) ai.plan = 'special';
    else if (roll < 0.88) ai.plan = 'block';
    else ai.plan = 'jump';
    ai.planUntil = frame + 10 + Math.floor(random() * 22);
  }
  const toward = opp.x > f.x ? 'right' : 'left';
  const away = toward === 'right' ? 'left' : 'right';
  switch (ai.plan) {
    case 'approach':
      out[toward] = true;
      if (frame < ai.planUntil - 6 && random() < 0.06) out.jump = true;
      break;
    case 'light': out.light = frame === ai.planUntil - 10; out[toward] = true; break;
    case 'heavy': out.heavy = frame === ai.planUntil - 10; break;
    case 'special': out.special = frame === ai.planUntil - 10; break;
    case 'block': out.block = true; out[away] = frame % 3 === 0; break;
    case 'jump': out.jump = frame === ai.planUntil - 10; out[toward] = true; break;
    default: break;
  }
  return out;
}

// The screenshot scenes behind ?shot=start|play|end|block. Each one plays the real
// rules forward from a fresh match for a fixed number of steps, steered by a small
// scripted input plan (walk in, attack, block), so the frame is what a short game
// really looks like and the same seed always gives the same frame. No Math.random()
// anywhere: decisions come from the match's seeded RNG and the frame counter.
import { STEP } from './config.js';
import { resetMatch, stepMatch } from './combat.js';
import { SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function blankInput() {
  return { left: false, right: false, block: false, jump: false, light: false, heavy: false, special: false };
}

/**
 * Turn a per-frame "held keys" plan into edge-triggered inputs: jump/light/heavy/
 * special fire only on the frame the key goes down, exactly like a real keyboard.
 * `plan(match)` returns { p1, p2 } held-key objects.
 */
function scriptedInputs(plan) {
  const prev = { p1: blankInput(), p2: blankInput() };
  return function next(match) {
    const held = plan(match);
    const out = {};
    for (const who of ['p1', 'p2']) {
      const h = held[who];
      const p = prev[who];
      out[who] = {
        left: h.left, right: h.right, block: h.block,
        jump: h.jump && !p.jump,
        light: h.light && !p.light,
        heavy: h.heavy && !p.heavy,
        special: h.special && !p.special,
      };
      prev[who] = { ...h };
    }
    return out;
  };
}

/** Step the match `n` times with the scripted plan, collecting events. */
function runSteps(match, n, plan, stopWhen) {
  const next = scriptedInputs(plan);
  const events = [];
  for (let i = 0; i < n; i += 1) {
    events.length = 0;
    const inp = next(match);
    stepMatch(match, inp.p1, inp.p2, events);
    if (stopWhen && stopWhen(match, events)) return true;
  }
  return false;
}

function gapBetween(match) {
  const [a, b] = match.fighters;
  return b.x - (a.x + a.def.width);
}

const BLANK_PLAN = () => ({ p1: blankInput(), p2: blankInput() });

/** Walk P1 into range and land one heavy attack; P2 drifts in then stands still.
 *  Attacks are pulsed (one frame in twenty) so a press consumed while the
 *  fighter is busy is simply tried again on the next pulse. */
function playPlan(match) {
  const p1 = blankInput();
  const p2 = blankInput();
  if (gapBetween(match) > 105) p1.right = true;
  else p1.heavy = match.frame % 20 === 0;
  if (match.frame < 95) p2.left = true;
  return { p1, p2 };
}

/** Walk P1 in and jab until Bram's health hits zero; P2 never fights back. */
function endPlan(match) {
  const p1 = blankInput();
  const p2 = blankInput();
  if (gapBetween(match) > 90) p1.right = true;
  else p1.light = match.frame % 18 === 0;
  return { p1, p2 };
}

/** P2 holds block from the first frame while P1 walks in and throws a heavy. */
function blockPlan(match) {
  const p1 = blankInput();
  const p2 = blankInput();
  p2.block = true;
  if (gapBetween(match) > 105) p1.right = true;
  else p1.heavy = match.frame % 20 === 0;
  return { p1, p2 };
}

/**
 * Stage `match` into the named scene and return the screen to draw over it.
 * start = title screen with both fighters posed; play = mid-fight with a hit
 * landing; end = the K.O. banner; block = a blocked heavy with a guard spark.
 */
export function stageShot(name, match) {
  resetMatch(match);
  if (name !== 'play' && name !== 'end' && name !== 'block') {
    runSteps(match, 40, BLANK_PLAN);
    return SCREEN_TITLE;
  }
  const plan = name === 'end' ? endPlan : name === 'block' ? blockPlan : playPlan;
  const wantHit = name === 'end' ? 'ko' : name === 'block' ? 'block' : 'hit';
  // Intro runs first (55 frames), then the scripted fight.
  runSteps(match, 60, BLANK_PLAN);
  const limit = name === 'end' ? 3000 : 600;
  const landed = runSteps(match, limit, plan, (m, events) => events.some((e) => e.type === wantHit));
  if (name === 'end') {
    // Hold the K.O. banner for a beat so the frame reads as a round end.
    if (landed) runSteps(match, 45, BLANK_PLAN);
  } else if (landed) {
    // Two frames into hitstop: the spark is still bright, the fighters frozen.
    runSteps(match, 2, BLANK_PLAN);
  }
  return SCREEN_PLAY;
}

export { SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, STEP };

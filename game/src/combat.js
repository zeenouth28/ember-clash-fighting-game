// The match: hitboxes, damage, blocking, meter, hitstop, screen shake, sparks, the
// round timer and the best-of-3 round flow. No drawing and no browser in here.
import {
  BLOCK_CHIP, GROUND_Y, INTRO_FRAMES, KO_FRAMES, METER_MAX, ROUND_END_FRAMES,
  ROUND_TIME, ROUNDS_TO_WIN, VIEW_WIDTH,
} from './config.js';
import { applyBlock, applyHit, bodyBox, createFighter, resetFighter, updateFighter } from './fighters.js';

export const EVENT_HIT = 1;
export const EVENT_BLOCKED = 2;
export const EVENT_KO = 4;
export const EVENT_ROUND = 8;
export const EVENT_MATCH = 16;

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function spark(list, x, y, kind) {
  if (list.length > 40) list.shift();
  list.push({ x, y, kind, life: kind === 'ko' ? 26 : 12, max: kind === 'ko' ? 26 : 12 });
}

function dust(list, x) {
  if (list.length > 40) list.shift();
  list.push({ x, y: GROUND_Y, kind: 'dust', life: 14, max: 14 });
}

/** A fresh match: round 1, intro countdown, both fighters at their marks. */
export function createMatch(random, defA, defB) {
  const match = {
    random,
    phase: 'intro', // intro | fight | ko | roundEnd | matchEnd
    phaseT: 0,
    round: 1,
    timer: ROUND_TIME,
    timerT: 0,
    frame: 0,
    hitstop: 0,
    shake: 0,
    winner: null,
    roundWinner: null,
    sparks: [],
    fighters: [createFighter(defA, 330, 1), createFighter(defB, 870, -1)],
    // Displayed health lags behind real health so the bar drains visibly.
    displayHp: [defA.maxHp, defB.maxHp],
    announce: 'ROUND 1',
  };
  return match;
}

function resetPositions(match) {
  const [a, b] = match.fighters;
  resetFighter(a, 330, 1);
  resetFighter(b, 870, -1);
  match.displayHp = [a.def.maxHp, b.def.maxHp];
}

function startRound(match) {
  resetPositions(match);
  match.phase = 'intro';
  match.phaseT = 0;
  match.timer = ROUND_TIME;
  match.timerT = 0;
  match.hitstop = 0;
  match.shake = 0;
  match.sparks = [];
  match.roundWinner = null;
  match.announce = `ROUND ${match.round}`;
}

function endRound(match, winnerIndex) {
  // winnerIndex: 0, 1, or -1 for a draw (no pip, replay the round).
  const [a, b] = match.fighters;
  if (winnerIndex >= 0) {
    match.fighters[winnerIndex].roundsWon += 1;
    match.roundWinner = match.fighters[winnerIndex];
  }
  match.phase = 'roundEnd';
  match.phaseT = 0;
  match.announce = winnerIndex >= 0 ? `${match.fighters[winnerIndex].def.name} TAKES ROUND ${match.round}` : 'DRAW — ROUND REPLAYED';
}

/** The attack hitbox of `f` while its move is in its active window, or null. */
function attackBox(f) {
  if (f.state !== 'attack' || !f.move || f.moveHitDone) return null;
  const move = f.move;
  const t = f.stateT;
  if (t < move.startup || t >= move.startup + move.active) return null;
  const front = f.facing > 0 ? f.x + f.def.width : f.x;
  return {
    x: f.facing > 0 ? front : front - move.range,
    y: GROUND_Y - f.def.height + f.y + 34,
    width: move.range,
    height: 92,
  };
}

function resolveAttack(match, attacker, defender, events) {
  const box = attackBox(attacker);
  if (!box) return;
  if (!overlaps(box, bodyBox(defender))) return;
  attacker.moveHitDone = true;
  const move = attacker.move;
  const blocked = defender.blocking && defender.facing === -attacker.facing && defender.onGround;
  const hx = defender.facing > 0 ? defender.x : defender.x + defender.def.width;
  const hy = GROUND_Y - defender.def.height + defender.y + 80;
  if (blocked) {
    defender.hp = Math.max(1, defender.hp - BLOCK_CHIP);
    defender.meter = Math.min(METER_MAX, defender.meter + 3);
    applyBlock(defender, move.blockstun);
    defender.x += attacker.facing * 14;
    spark(match.sparks, hx, hy, 'guard');
    match.hitstop = Math.max(match.hitstop, 2);
    events.push({ type: 'block', strength: move.name });
    return;
  }
  defender.hp = Math.max(0, defender.hp - move.damage);
  attacker.meter = Math.min(METER_MAX, attacker.meter + move.meter);
  defender.meter = Math.min(METER_MAX, defender.meter + 4);
  applyHit(defender, move.hitstun);
  defender.x += attacker.facing * (move.name === 'light' ? 10 : 22);
  defender.y = 0;
  defender.vy = 0;
  defender.onGround = true;
  spark(match.sparks, hx, hy, move.name === 'special' ? 'ko' : 'hit');
  match.hitstop = Math.max(match.hitstop, move.hitstop);
  if (move.shake) match.shake = Math.max(match.shake, move.shake);
  events.push({ type: 'hit', strength: move.name });
  if (defender.hp <= 0) {
    defender.state = 'ko';
    defender.stateT = 0;
    defender.y = 0;
    defender.vy = 0;
    defender.onGround = true;
    attacker.state = 'win';
    attacker.stateT = 0;
    attacker.move = null;
    attacker.vx = 0;
    match.phase = 'ko';
    match.phaseT = 0;
    match.winner = attacker;
    match.announce = 'K.O.';
    spark(match.sparks, hx, hy - 30, 'ko');
    match.shake = 12;
    events.push({ type: 'ko' });
  }
}

/** Keep the two bodies from passing through each other on the ground. */
function separate(match) {
  const [a, b] = match.fighters;
  if (!a.onGround || !b.onGround) return;
  const aBox = bodyBox(a);
  const bBox = bodyBox(b);
  if (aBox.x < bBox.x + bBox.width && aBox.x + aBox.width > bBox.x) {
    const overlap = Math.min(aBox.x + aBox.width, bBox.x + bBox.width) - Math.max(aBox.x, bBox.x);
    if (overlap <= 0) return;
    const push = overlap / 2 + 1;
    const left = a.x < b.x ? a : b;
    const right = a.x < b.x ? b : a;
    left.x = Math.max(24, left.x - push);
    right.x = Math.min(VIEW_WIDTH - 24 - right.def.width, right.x + push);
  }
}

/**
 * One fixed step of the match. `in1`/`in2` are input-shaped objects for the two
 * fighters. Returns events as bit flags; the full event list is in `eventsOut`.
 */
export function stepMatch(match, in1, in2, eventsOut) {
  let events = 0;
  match.frame += 1;

  // Hitstop freezes the fighters (and the timer) for a few frames on every hit;
  // bodies are still kept apart so the frozen frame never shows interpenetration.
  if (match.hitstop > 0) {
    match.hitstop -= 1;
    separate(match);
    return events;
  }
  if (match.shake > 0) match.shake = Math.max(0, match.shake - 1);
  for (let i = match.sparks.length - 1; i >= 0; i -= 1) {
    match.sparks[i].life -= 1;
    if (match.sparks[i].life <= 0) match.sparks.splice(i, 1);
  }
  // Displayed health chases real health.
  for (let i = 0; i < 2; i += 1) {
    const hp = match.fighters[i].hp;
    if (match.displayHp[i] > hp) match.displayHp[i] = Math.max(hp, match.displayHp[i] - 1.2);
    else match.displayHp[i] = hp;
  }

  match.phaseT += 1;
  switch (match.phase) {
    case 'intro': {
      if (match.phaseT >= INTRO_FRAMES) {
        match.phase = 'fight';
        match.phaseT = 0;
        match.announce = 'FIGHT!';
      }
      break;
    }
    case 'fight': {
      const [a, b] = match.fighters;
      updateFighter(a, in1, b, match.frame, eventsOut);
      updateFighter(b, in2, a, match.frame, eventsOut);
      separate(match);
      resolveAttack(match, a, b, eventsOut);
      resolveAttack(match, b, a, eventsOut);
      if (match.phase === 'fight') {
        match.timerT += 1 / 60;
        if (match.timerT >= 1) {
          match.timerT -= 1;
          match.timer -= 1;
          if (match.timer <= 0) {
            const winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
            if (winner >= 0) {
              match.fighters[winner].state = 'win';
              match.fighters[winner].stateT = 0;
              match.fighters[1 - winner].state = 'ko';
              match.fighters[1 - winner].stateT = 0;
              match.winner = match.fighters[winner];
              match.announce = 'TIME!';
            }
            endRound(match, winner);
            eventsOut.push({ type: 'round', winner });
            return events;
          }
        }
      }
      break;
    }
    case 'ko': {
      if (match.phaseT >= KO_FRAMES) {
        const winnerIndex = match.fighters.indexOf(match.winner);
        endRound(match, winnerIndex);
        eventsOut.push({ type: 'round', winner: winnerIndex });
      }
      break;
    }
    case 'roundEnd': {
      if (match.phaseT >= ROUND_END_FRAMES) {
        if (match.fighters[0].roundsWon >= ROUNDS_TO_WIN || match.fighters[1].roundsWon >= ROUNDS_TO_WIN) {
          match.phase = 'matchEnd';
          match.phaseT = 0;
          match.announce = `${match.winner.def.name} WINS!`;
          eventsOut.push({ type: 'match', winner: match.fighters.indexOf(match.winner) });
        } else {
          match.round += 1;
          startRound(match);
        }
      }
      break;
    }
    default:
      break;
  }
  // Drain the typed events into bit flags for callers that only want flags.
  for (const e of eventsOut) {
    if (e.type === 'hit') events |= EVENT_HIT;
    else if (e.type === 'block') events |= EVENT_BLOCKED;
    else if (e.type === 'ko') events |= EVENT_KO;
    else if (e.type === 'round') events |= EVENT_ROUND;
    else if (e.type === 'match') events |= EVENT_MATCH;
    else if (e.type === 'dash' || e.type === 'land') dust(match.sparks, e.x);
  }
  return events;
}

/** Start a fresh match over (same fighters, pips cleared). */
export function resetMatch(match) {
  match.fighters[0].roundsWon = 0;
  match.fighters[1].roundsWon = 0;
  match.round = 1;
  match.winner = null;
  startRound(match);
}

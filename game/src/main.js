// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps, and the renderer paints what is there. Screens: title, fight,
// paused, and the match-end panel inside the fight screen.
//
// ?seed=N fixes the random stream. ?shot=start|play|end|block (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?test=ko plays a scripted round in the
// live loop until a winner is decided and reports it in window.__testResult.
import { FIGHTER_DEFS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createMatch, resetMatch, stepMatch } from './combat.js';
import { aiInput } from './fighters.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { ensureAudio, sfx } from './audio.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;
/** P2 is AI-driven when nobody has touched the P2 keys for this long. */
const AI_IDLE_MS = 5000;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const test = params.get('test');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const rng = createRandom(seed);
const match = createMatch(rng, FIGHTER_DEFS.pyra, FIGHTER_DEFS.bram);
const renderer = createRenderer(canvas);

function runShot(name) {
  const screen = stageShot(name, match);
  let painted = 0;
  function paint() {
    renderer.draw(match, screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotInfo = {
        screen,
        phase: match.phase,
        round: match.round,
        p1hp: match.fighters[0].hp,
        p2hp: match.fighters[1].hp,
        winner: match.winner ? match.winner.def.name : null,
      };
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  const events = [];

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function playEventSounds() {
    for (const event of events) {
      if (event.type === 'hit') sfx.hit(event.strength);
      else if (event.type === 'block') sfx.block();
      else if (event.type === 'jump') sfx.jump();
      else if (event.type === 'dash') sfx.dash();
      else if (event.type === 'ko') sfx.ko();
      else if (event.type === 'round') sfx.round();
    }
  }

  function startMatch() {
    resetMatch(match);
    screen = SCREEN_PLAY;
    announce('ASHEN FISTS. Round 1. Fight!');
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM || click)) {
      ensureAudio();
      sfx.ui();
      startMatch();
    } else if (screen === SCREEN_PLAY && match.phase === 'matchEnd' && (actions & (ACTION_CONFIRM | ACTION_RESTART) || click)) {
      ensureAudio();
      sfx.ui();
      startMatch();
    }
  }

  function step() {
    // In the scripted play-test the interval ticker drives the match; the loop
    // only renders, so the two never step the same frame twice.
    if (test === 'ko') return;
    if (screen === SCREEN_TITLE) {
      // The title backdrop idles: fighters bob, torches flicker.
      match.frame += 1;
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const in1 = input.p1;
    const in2 = input.p2IdleMs() > AI_IDLE_MS
      ? aiInput(match.fighters[1], match.fighters[0], rng, match.frame)
      : input.p2;
    events.length = 0;
    stepMatch(match, in1, in2, events);
    playEventSounds();
    input.endStep();
    if (match.phase === 'matchEnd' && match.phaseT === 1) {
      announce(`${match.winner.def.name} wins the match. Press R or click for a rematch.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match, screen);
    window.__gameState = {
      screen,
      phase: match.phase,
      round: match.round,
      p1hp: match.fighters[0].hp,
      p2hp: match.fighters[1].hp,
      winner: match.winner ? match.winner.def.name : null,
      frame: match.frame,
    };
  }

  // Leaving the tab pauses a running game rather than letting the round run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Scripted play-test: P1 walks in and jabs while P2 stands still, until the
  // match is decided. Reports through window.__testResult for the test harness.
  if (test === 'ko') {
    const scripted = { left: false, right: false, block: false, jump: false, light: false, heavy: false, special: false };
    const blank = { left: false, right: false, block: false, jump: false, light: false, heavy: false, special: false };
    let prevLight = false;
    const ticker = setInterval(() => {
      if (match.phase === 'matchEnd') {
        window.__testResult = {
          done: true,
          winner: match.winner ? match.winner.def.name : null,
          rounds: [match.fighters[0].roundsWon, match.fighters[1].roundsWon],
          p1hp: match.fighters[0].hp,
          p2hp: match.fighters[1].hp,
          frames: match.frame,
        };
        clearInterval(ticker);
        return;
      }
      if (screen === SCREEN_TITLE) startMatch();
      const [a, b] = match.fighters;
      const gap = b.x - (a.x + a.def.width);
      const wantLight = match.phase === 'fight' && gap <= 90 && match.frame % 18 === 0;
      scripted.right = match.phase === 'fight' && gap > 90;
      scripted.light = wantLight && !prevLight;
      prevLight = wantLight;
      events.length = 0;
      stepMatch(match, scripted, blank, events);
    }, 16);
  }

  announce('ASHEN FISTS. Two-player fighting. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

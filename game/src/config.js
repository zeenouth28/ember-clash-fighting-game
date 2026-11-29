// ASHEN FISTS — tuning and definitions. One job: every number the fight runs on.
// Two original fighters: PYRA (fast ember duelist, low health) vs BRAM (slow stone
// guardian, high health). All art is drawn in code; no external assets, no network.
export const STEP = 1 / 60;
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 480;
export const GROUND_Y = 402;
export const ROUND_TIME = 60;
export const ROUNDS_TO_WIN = 2;
export const GRAVITY = 2300;
export const BLOCK_CHIP = 1;
export const METER_MAX = 100;
export const SPECIAL_COST = 25;
export const INTRO_FRAMES = 55;
export const KO_FRAMES = 75;
export const ROUND_END_FRAMES = 70;

export const FIGHTER_DEFS = {
  pyra: {
    id: 'pyra',
    name: 'PYRA',
    epithet: 'the Ember Duelist',
    maxHp: 100,
    walkSpeed: 265,
    dashSpeed: 620,
    jumpSpeed: 740,
    width: 56,
    height: 168,
    // Lean ember palette: orange body, red trim, yellow flame hair.
    skin: '#e8632c',
    skinDark: '#a83a12',
    trim: '#ffd23e',
    glow: '#ff9a3d',
    hair: '#ffcf3f',
  },
  bram: {
    id: 'bram',
    name: 'BRAM',
    epithet: 'the Stone Guardian',
    maxHp: 130,
    walkSpeed: 185,
    dashSpeed: 480,
    jumpSpeed: 660,
    width: 82,
    height: 192,
    // Broad slate palette: blue-grey stone, pale plates, moss trim.
    skin: '#5d7086',
    skinDark: '#33404f',
    trim: '#9fb4c8',
    glow: '#7fa8c9',
    hair: '#3a4a5c',
  },
};

// Moves: distinct reach, startup and recovery so each one reads differently.
// startup/active/recover are frames at 60fps; range is px from the fighter's front.
export const MOVES = {
  light: {
    name: 'light',
    startup: 4, active: 3, recover: 9,
    range: 82, damage: 6, hitstun: 11, blockstun: 7,
    meter: 9, hitstop: 4, lunge: 70, shake: 0,
  },
  heavy: {
    name: 'heavy',
    startup: 11, active: 4, recover: 17,
    range: 122, damage: 14, hitstun: 17, blockstun: 11,
    meter: 15, hitstop: 6, lunge: 95, shake: 6,
  },
  special: {
    name: 'special',
    startup: 13, active: 5, recover: 21,
    range: 165, damage: 22, hitstun: 22, blockstun: 14,
    meter: 0, hitstop: 8, lunge: 160, shake: 9, cost: SPECIAL_COST,
  },
};

// Drawing only: the match state and the current screen in, pixels out. The playfield
// is a fixed 1280x480 canvas; the page scales it to the window. Every fighter is
// drawn as animated vector shapes in code (no images, no network). Torch flicker,
// idle bob and shake all come from the frame counter, so a staged scene is the
// same pixels every time.
import { GROUND_Y, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
import { bodyBox } from './fighters.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smooth(t) { return t * t * (3 - 2 * t); }

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_WIDTH;
  canvas.height = VIEW_HEIGHT;
  const fonts = new Map();
  function font(size, weight) {
    const key = `${weight || 400}/${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }
  function text(value, x, y, size, color, align, weight) {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  // ---------- stage ----------
  function drawStage(frame) {
    // Dusk sky.
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#241a44');
    sky.addColorStop(0.55, '#6b3346');
    sky.addColorStop(1, '#c65a2e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_WIDTH, GROUND_Y);
    // Low sun.
    ctx.save();
    ctx.globalAlpha = 0.9;
    const glow = ctx.createRadialGradient(920, 168, 8, 920, 168, 130);
    glow.addColorStop(0, 'rgba(255, 210, 62, 0.55)');
    glow.addColorStop(1, 'rgba(255, 210, 62, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(760, 20, 320, 300);
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(920, 168, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Distant ruined skyline.
    ctx.fillStyle = '#3a2340';
    const ruins = [60, 150, 210, 300, 420, 560, 700, 830, 990, 1080, 1200];
    for (let i = 0; i < ruins.length; i += 1) {
      const x = ruins[i];
      const h = 60 + ((i * 37) % 70);
      const w = 34 + ((i * 53) % 40);
      ctx.fillRect(x, GROUND_Y - 120 - h, w, 120 + h);
      // Broken top.
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y - 120 - h);
      ctx.lineTo(x + w * 0.4, GROUND_Y - 132 - h);
      ctx.lineTo(x + w, GROUND_Y - 120 - h);
      ctx.closePath();
      ctx.fill();
    }
    // Broken pillars left and right.
    ctx.fillStyle = '#4a2f3a';
    ctx.fillRect(120, 210, 34, GROUND_Y - 210);
    ctx.fillRect(112, 198, 50, 16);
    ctx.fillRect(1126, 240, 34, GROUND_Y - 240);
    ctx.fillRect(1118, 228, 50, 16);
    // Arena floor.
    const floor = ctx.createLinearGradient(0, GROUND_Y, 0, VIEW_HEIGHT);
    floor.addColorStop(0, '#54402f');
    floor.addColorStop(1, '#2a1f18');
    ctx.fillStyle = floor;
    ctx.fillRect(0, GROUND_Y, VIEW_WIDTH, VIEW_HEIGHT - GROUND_Y);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= VIEW_WIDTH; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, GROUND_Y); ctx.lineTo(x - 24, VIEW_HEIGHT); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, GROUND_Y + 26); ctx.lineTo(VIEW_WIDTH, GROUND_Y + 26); ctx.stroke();
    // Centre emblem.
    ctx.strokeStyle = 'rgba(255, 210, 62, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(640, GROUND_Y + 44, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(640, GROUND_Y + 44, 22, 0, Math.PI * 2); ctx.stroke();
    // Torches on poles, flame flicker from the frame counter (deterministic).
    for (const [tx, phase] of [[64, 0], [1216, 2.1]]) {
      ctx.fillStyle = '#2a1f18';
      ctx.fillRect(tx - 4, GROUND_Y - 96, 8, 96);
      const fl = 1 + Math.sin(frame * 0.31 + phase) * 0.16 + Math.sin(frame * 0.53 + phase * 2) * 0.08;
      const tg = ctx.createRadialGradient(tx, GROUND_Y - 108, 2, tx, GROUND_Y - 108, 46);
      tg.addColorStop(0, 'rgba(255, 170, 60, 0.5)');
      tg.addColorStop(1, 'rgba(255, 170, 60, 0)');
      ctx.fillStyle = tg;
      ctx.fillRect(tx - 46, GROUND_Y - 154, 92, 92);
      ctx.fillStyle = '#ff9a3d';
      ctx.beginPath();
      ctx.moveTo(tx, GROUND_Y - 132 * fl);
      ctx.quadraticCurveTo(tx + 9 * fl, GROUND_Y - 112, tx, GROUND_Y - 100);
      ctx.quadraticCurveTo(tx - 9 * fl, GROUND_Y - 112, tx, GROUND_Y - 132 * fl);
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(tx, GROUND_Y - 108, 4.5 * fl, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------- fighters ----------
  function limb(x1, y1, x2, y2, w, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function drawHammer(hx, hy, angle, color) {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -44); ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(-16, -58, 32, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-16, -58, 32, 5);
    ctx.restore();
  }

  // Pose: where the hands and feet are, from the fighter's state. All coordinates
  // face right in local space (origin at the feet centre, y up negative); the
  // caller mirrors with scale(facing, 1).
  function poseFor(f, frame) {
    const h = f.def.height;
    const p = { hipY: -h * 0.52, shoulderY: -h * 0.84, lean: 0, crouch: 0, bob: 0 };
    p.frontFoot = { x: 12, y: 0 };
    p.backFoot = { x: -14, y: 0 };
    p.frontHand = { x: 20, y: -h * 0.58 };
    p.backHand = { x: -16, y: -h * 0.52 };
    p.headX = 8;
    const t = f.stateT;
    switch (f.state) {
      case 'idle': {
        p.bob = Math.sin(frame * 0.09 + (f.def.id === 'pyra' ? 0 : 1.6)) * 2;
        p.frontHand = { x: 20, y: -h * 0.58 + p.bob };
        p.backHand = { x: -16, y: -h * 0.52 + p.bob };
        break;
      }
      case 'walk': {
        const s = Math.sin(frame * 0.32);
        p.frontFoot = { x: 12 + s * 12, y: -Math.max(0, Math.cos(frame * 0.32)) * 6 };
        p.backFoot = { x: -14 - s * 12, y: -Math.max(0, -Math.cos(frame * 0.32)) * 6 };
        p.frontHand = { x: 20 - s * 8, y: -h * 0.58 };
        p.backHand = { x: -16 + s * 8, y: -h * 0.52 };
        p.lean = 0.07;
        break;
      }
      case 'jump': {
        p.frontFoot = { x: 16, y: -26 };
        p.backFoot = { x: -10, y: -14 };
        p.frontHand = { x: 26, y: -h * 0.9 };
        p.backHand = { x: -20, y: -h * 0.86 };
        break;
      }
      case 'dash': {
        p.lean = 0.22;
        p.frontFoot = { x: 22, y: -4 };
        p.backFoot = { x: -22, y: -2 };
        p.frontHand = { x: 8, y: -h * 0.6 };
        p.backHand = { x: -22, y: -h * 0.62 };
        break;
      }
      case 'block': {
        p.crouch = 0.1;
        p.frontFoot = { x: 22, y: 0 };
        p.backFoot = { x: -22, y: 0 };
        p.frontHand = { x: 24, y: -h * 0.72 };
        p.backHand = { x: 20, y: -h * 0.56 };
        break;
      }
      case 'hit': {
        p.lean = -0.2;
        p.frontHand = { x: 6, y: -h * 0.95 };
        p.backHand = { x: -24, y: -h * 0.9 };
        p.frontFoot = { x: 4, y: 0 };
        p.backFoot = { x: -24, y: 0 };
        break;
      }
      case 'attack': {
        const move = f.move;
        const total = move.startup + move.active + move.recover;
        const prog = clamp(t / total, 0, 1);
        if (move.name === 'light') {
          const ext = smooth(clamp((t - 1) / 5, 0, 1)) * (1 - smooth(clamp((t - 8) / 7, 0, 1)) * 0.8);
          p.frontHand = { x: 20 + 42 * ext, y: -h * 0.62 };
          p.lean = 0.1 * ext;
          p.frontFoot = { x: 12 + 14 * ext, y: 0 };
        } else if (move.name === 'heavy') {
          // Wind up high, then swing down and through.
          const wind = smooth(clamp(t / move.startup, 0, 1));
          const swing = smooth(clamp((t - move.startup) / 5, 0, 1));
          const rec = smooth(clamp((t - move.startup - move.active) / move.recover, 0, 1));
          p.frontHand = {
            x: -18 * wind * (1 - swing) + 48 * swing * (1 - rec * 0.6),
            y: -h * (1.02 * wind * (1 - swing) + 0.5 * swing),
          };
          p.backHand = { x: p.frontHand.x - 8, y: p.frontHand.y + 10 };
          p.lean = -0.08 * wind * (1 - swing) + 0.16 * swing;
          p.frontFoot = { x: 12 + 18 * swing, y: 0 };
          p.hammerAngle = -2.2 * wind * (1 - swing) + 0.9 * swing;
        } else {
          // Special: a lunging slash — hands drive forward low, then recover.
          const drive = smooth(clamp((t - 4) / 9, 0, 1));
          const rec = smooth(clamp((t - move.startup - move.active) / move.recover, 0, 1));
          p.frontHand = { x: 18 + 46 * drive * (1 - rec * 0.7), y: -h * (0.66 - 0.1 * drive) };
          p.backHand = { x: 6 + 30 * drive * (1 - rec * 0.7), y: -h * 0.5 };
          p.lean = 0.2 * drive;
          p.frontFoot = { x: 12 + 22 * drive, y: 0 };
          p.hammerAngle = -2.4 * (1 - drive) + 0.8 * drive;
        }
        p.moveProg = prog;
        break;
      }
      case 'win': {
        p.bob = Math.abs(Math.sin(frame * 0.12)) * -4;
        p.frontHand = { x: 22, y: -h * 1.12 };
        p.backHand = { x: -18, y: -h * 0.6 };
        break;
      }
      default:
        break;
    }
    return p;
  }

  function drawFighter(f, frame) {
    const def = f.def;
    const h = def.height;
    const w = def.width;
    const box = bodyBox(f);
    const cx = box.x + w / 2;
    const feetY = GROUND_Y + f.y;
    ctx.save();
    ctx.translate(cx, feetY);
    ctx.scale(f.facing, 1);

    if (f.state === 'ko') {
      // Down on the arena floor, flat on the back, head toward the winner.
      ctx.translate(0, -14);
      ctx.rotate(-0.06);
      ctx.fillStyle = def.skinDark;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.95, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = def.skin;
      ctx.beginPath();
      ctx.ellipse(-6, -6, w * 0.7, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      // Head, eyes shut (two short lines), limbs splayed.
      ctx.fillStyle = def.skinDark;
      ctx.beginPath(); ctx.arc(w * 0.95, -8, 15, 0, Math.PI * 2); ctx.fill();
      limb(-w * 0.6, 2, -w * 1.1, 16, 9, def.skinDark);
      limb(w * 0.4, 2, w * 0.9, 18, 9, def.skinDark);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(w * 0.95 - 6, -12); ctx.lineTo(w * 0.95 + 2, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.95 - 6, -6); ctx.lineTo(w * 0.95 + 2, -6); ctx.stroke();
      ctx.restore();
      return;
    }

    const p = poseFor(f, frame);
    const bob = p.bob || 0;
    const crouch = p.crouch || 0;
    const hipY = p.hipY * (1 - crouch) + bob;
    const shoulderY = p.shoulderY * (1 - crouch) + bob;
    const lean = p.lean || 0;
    const leanX = lean * 30;

    // Back leg, back arm first (behind the torso).
    limb(-4, hipY, p.backFoot.x, p.backFoot.y, 11, def.skinDark);
    limb(-2, shoulderY, p.backHand.x, p.backHand.y, 10, def.skinDark);
    // Torso: a tapered plate with trim.
    ctx.fillStyle = def.skin;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, hipY + 4);
    ctx.lineTo(-w * 0.34, shoulderY);
    ctx.lineTo(w * 0.34, shoulderY);
    ctx.lineTo(w * 0.42, hipY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.fillRect(-w * 0.36, shoulderY + 8, w * 0.72, 4);
    if (def.id === 'bram') {
      // Stone plates on the shoulders and chest.
      ctx.fillStyle = def.skinDark;
      ctx.fillRect(-w * 0.42, shoulderY - 2, 16, 12);
      ctx.fillRect(w * 0.42 - 16, shoulderY - 2, 16, 12);
      ctx.fillStyle = def.trim;
      ctx.fillRect(-8, shoulderY + 16, 16, 20);
    }
    // Belt / sash.
    ctx.fillStyle = def.id === 'pyra' ? '#7a1e08' : '#222c38';
    ctx.fillRect(-w * 0.42, hipY - 2, w * 0.84, 7);
    // Front leg.
    limb(4, hipY, p.frontFoot.x, p.frontFoot.y, 11, def.skin);
    // Head.
    const headY = shoulderY - h * 0.1;
    ctx.fillStyle = def.skin;
    ctx.beginPath(); ctx.arc(p.headX + leanX * 0.4, headY, h * 0.085, 0, Math.PI * 2); ctx.fill();
    if (def.id === 'pyra') {
      // Flame hair sweeping back, ember glow at the tips.
      ctx.fillStyle = def.hair;
      ctx.beginPath();
      ctx.moveTo(p.headX - h * 0.07, headY - h * 0.05);
      ctx.quadraticCurveTo(p.headX - h * 0.16, headY - h * 0.22, p.headX - h * 0.05, headY - h * 0.2);
      ctx.quadraticCurveTo(p.headX + h * 0.02, headY - h * 0.26, p.headX + h * 0.06, headY - h * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = def.glow;
      ctx.beginPath(); ctx.arc(p.headX - h * 0.02, headY - h * 0.2, 3.5, 0, Math.PI * 2); ctx.fill();
    } else {
      // Stone helm with a crest.
      ctx.fillStyle = def.hair;
      ctx.beginPath();
      ctx.moveTo(p.headX - h * 0.09, headY - h * 0.02);
      ctx.lineTo(p.headX + h * 0.09, headY - h * 0.02);
      ctx.lineTo(p.headX + h * 0.05, headY - h * 0.13);
      ctx.lineTo(p.headX - h * 0.05, headY - h * 0.13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = def.trim;
      ctx.fillRect(p.headX - 2, headY - h * 0.2, 4, h * 0.09);
    }
    // Eye (a single determined slit, facing forward).
    ctx.fillStyle = '#fff';
    ctx.fillRect(p.headX + h * 0.02, headY - 3, 7, 3);
    // Front arm.
    limb(2, shoulderY, p.frontHand.x, p.frontHand.y, 10, def.skin);
    // Weapon / special effect in the front hand.
    if (def.id === 'bram' && (f.state === 'attack' && f.move && f.move.name !== 'light')) {
      drawHammer(p.frontHand.x, p.frontHand.y, p.hammerAngle || 0, '#8b93a3');
    }
    if (f.state === 'attack' && f.move && f.move.name === 'special') {
      if (def.id === 'pyra') {
        // Ember slash arc sweeping forward from the hand.
        const t = clamp((f.stateT - 4) / 9, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.85 * (1 - t * 0.4);
        ctx.strokeStyle = '#ffcf3f';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(p.frontHand.x - 10, p.frontHand.y, 52, -1.1, 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#ff6a1f';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(p.frontHand.x - 10, p.frontHand.y, 40, -0.9, 0.9);
        ctx.stroke();
        ctx.restore();
      } else {
        // Quake shockwave ring on the floor ahead.
        const t = clamp((f.stateT - 13) / 8, 0, 1);
        if (t > 0) {
          ctx.save();
          ctx.globalAlpha = 0.8 * (1 - t);
          ctx.strokeStyle = '#9fb4c8';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(p.frontHand.x + 40 + t * 90, -6, 26 + t * 40, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    // Guard shimmer while blocking.
    if (f.state === 'block') {
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(frame * 0.2) * 0.12;
      ctx.strokeStyle = '#7fb8ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(30, -h * 0.55, 34, -1.2, 1.2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- effects ----------
  function drawEffects(match) {
    for (const s of match.sparks) {
      const age = 1 - s.life / s.max;
      if (s.kind === 'dust') {
        ctx.save();
        ctx.globalAlpha = 0.45 * (1 - age);
        ctx.fillStyle = '#c9b49a';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 4, 5 + age * 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }
      const cx = s.x;
      const cy = s.y;
      if (s.kind === 'guard') {
        ctx.save();
        ctx.globalAlpha = 1 - age;
        ctx.strokeStyle = '#7fb8ff';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(cx, cy, 18 + age * 42, -1.3, 1.3);
        ctx.stroke();
        ctx.strokeStyle = '#dbeaff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 12 + age * 30, -1.1, 1.1);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 9 * (1 - age * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }
      // Hit / KO burst: radiating spikes, yellow-white core.
      const rays = s.kind === 'ko' ? 10 : 7;
      const len = (s.kind === 'ko' ? 46 : 34) * (1 - age * 0.5);
      ctx.save();
      ctx.globalAlpha = 1 - age * 0.7;
      for (let i = 0; i < rays; i += 1) {
        const a = (i / rays) * Math.PI * 2 + age * 0.6;
        ctx.strokeStyle = i % 2 === 0 ? '#ffe066' : '#ff7a2f';
        ctx.lineWidth = i % 2 === 0 ? 4 : 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff6c9';
      ctx.beginPath();
      ctx.arc(cx, cy, 10 * (1 - age * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------- HUD ----------
  function drawHealthBar(x, y, w, hp, maxHp, displayHp, alignRight, color, name, epithet, pips, meter) {
    const frac = clamp(hp / maxHp, 0, 1);
    const disp = clamp(displayHp / maxHp, 0, 1);
    ctx.fillStyle = 'rgba(10, 8, 16, 0.72)';
    ctx.fillRect(x - 3, y - 3, w + 6, 28);
    ctx.fillStyle = '#3a0d0d';
    ctx.fillRect(x, y, w, 22);
    // Ghost bar (white, drains after the red) then the live bar.
    ctx.fillStyle = 'rgba(255, 240, 200, 0.85)';
    if (alignRight) ctx.fillRect(x + w * (1 - disp), y, w * disp, 22);
    else ctx.fillRect(x, y, w * disp, 22);
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, color);
    grad.addColorStop(1, '#ffcf3f');
    ctx.fillStyle = grad;
    if (alignRight) ctx.fillRect(x + w * (1 - frac), y, w * frac, 22);
    else ctx.fillRect(x, y, w * frac, 22);
    ctx.strokeStyle = '#0c0a12';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, 22);
    text(name, alignRight ? x + w : x, y - 8, 20, '#fff', alignRight ? 'right' : 'left', 800);
    text(epithet, alignRight ? x + w : x, y + 40, 13, 'rgba(255,255,255,0.65)', alignRight ? 'right' : 'left');
    // Round pips sit at the far end of the bar from the epithet, so they never
    // sit on top of the fighter's title.
    for (let i = 0; i < 2; i += 1) {
      const px = alignRight ? x + 10 + i * 22 : x + w - 10 - i * 22;
      ctx.fillStyle = i < pips ? '#ffd23e' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(px, y + 40, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Meter bar under the health bar.
    const my = y + 52;
    ctx.fillStyle = 'rgba(10, 8, 16, 0.72)';
    ctx.fillRect(x - 3, my - 3, w + 6, 12);
    ctx.fillStyle = '#1d2733';
    ctx.fillRect(x, my, w, 6);
    ctx.fillStyle = meter >= 25 ? '#7fd0ff' : '#4a6a86';
    ctx.fillRect(x, my, w * clamp(meter / 100, 0, 1), 6);
    if (meter >= 25) text('SPECIAL READY', alignRight ? x + w : x, my + 20, 11, '#7fd0ff', alignRight ? 'right' : 'left', 700);
  }

  function drawHud(match) {
    const [a, b] = match.fighters;
    drawHealthBar(36, 26, 470, a.hp, a.def.maxHp, match.displayHp[0], false, '#ff7a2f', a.def.name, a.def.epithet, a.roundsWon, a.meter);
    drawHealthBar(774, 26, 470, b.hp, b.def.maxHp, match.displayHp[1], true, '#7fa8c9', b.def.name, b.def.epithet, b.roundsWon, b.meter);
    // Timer in the middle.
    ctx.fillStyle = 'rgba(10, 8, 16, 0.8)';
    ctx.beginPath(); ctx.arc(640, 37, 27, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(640, 37, 27, 0, Math.PI * 2); ctx.stroke();
    text(String(Math.max(0, match.timer)), 640, 46, 26, '#fff', 'center', 800);
    text(`ROUND ${match.round}`, 640, 82, 14, 'rgba(255,255,255,0.75)', 'center', 700);
  }

  function drawAnnounce(match) {
    if (!match.announce) return;
    // "FIGHT!" flashes at the start of the round, then gets out of the way.
    if (match.phase === 'fight' && match.phaseT > 45) return;
    const big = match.phase === 'ko' || match.phase === 'matchEnd';
    const size = big ? 84 : 54;
    const pop = match.phaseT < 8 ? 0.7 + (match.phaseT / 8) * 0.3 : 1;
    const y = match.phase === 'ko' ? 200 : 170;
    ctx.save();
    ctx.translate(640, y);
    ctx.scale(pop, pop);
    ctx.font = font(size, 900);
    ctx.textAlign = 'center';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(10, 5, 10, 0.9)';
    ctx.strokeText(match.announce, 0, 0);
    ctx.fillStyle = match.phase === 'ko' ? '#ff3b2f' : '#ffd23e';
    ctx.fillText(match.announce, 0, 0);
    ctx.restore();
    if (match.phase === 'matchEnd' && match.winner) {
      text('Press R or click for a rematch', 640, 250, 22, '#fff', 'center', 600);
    } else if (match.phase === 'roundEnd' && match.roundWinner) {
      text(`${match.roundWinner.def.name} leads ${match.roundWinner.roundsWon} — ${match.fighters[1 - match.fighters.indexOf(match.roundWinner)].roundsWon}`, 640, 250, 20, '#fff', 'center', 600);
    }
  }

  // ---------- screens ----------
  function drawTitle(match) {
    ctx.fillStyle = 'rgba(12, 8, 18, 0.45)';
    ctx.fillRect(0, 0, VIEW_WIDTH, 150);
    text('ASHEN FISTS', 640, 92, 76, '#ffd23e', 'center', 900);
    text('A TWO-PLAYER FIGHTING GAME  •  BEST OF 3  •  60-SECOND ROUNDS', 640, 122, 17, '#fff', 'center', 600);
    // Controls, two columns.
    ctx.fillStyle = 'rgba(10, 8, 16, 0.66)';
    ctx.fillRect(180, 330, 420, 128);
    ctx.fillRect(680, 330, 420, 128);
    text('PLAYER 1 — PYRA', 200, 362, 18, '#ff9a3d', 'left', 800);
    text('Move  A / D      Jump  W      Block  S', 200, 392, 16, '#fff', 'left');
    text('Light  F      Heavy  G      Special  H', 200, 418, 16, '#fff', 'left');
    text('Dash: tap A or D twice', 200, 444, 14, 'rgba(255,255,255,0.6)', 'left');
    text('PLAYER 2 — BRAM', 700, 362, 18, '#7fa8c9', 'left', 800);
    text('Move  ← / →      Jump  ↑      Block  ↓', 700, 392, 16, '#fff', 'left');
    text('Light  K      Heavy  L      Special  ;', 700, 418, 16, '#fff', 'left');
    text('No second player? P2 fights back on its own.', 700, 444, 14, 'rgba(255,255,255,0.6)', 'left');
    const pulse = 0.65 + Math.sin(match.frame * 0.08) * 0.35;
    ctx.globalAlpha = pulse;
    text('CLICK OR PRESS SPACE TO START', 640, 300, 24, '#fff', 'center', 800);
    ctx.globalAlpha = 1;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8, 6, 14, 0.6)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    text('PAUSED', 640, 220, 56, '#fff', 'center', 900);
    text('Press P to resume', 640, 258, 20, 'rgba(255,255,255,0.75)', 'center');
  }

  /** Paint one frame of the match on `screen`. */
  function draw(match, screen) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14101c';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const shake = match.shake || 0;
    const sx = shake ? Math.sin(match.frame * 1.7) * shake : 0;
    const sy = shake ? Math.cos(match.frame * 1.3) * shake * 0.6 : 0;
    ctx.save();
    ctx.translate(sx, sy);
    drawStage(match.frame);
    for (const f of match.fighters) drawFighter(f, match.frame);
    drawEffects(match);
    ctx.restore();
    if (screen === SCREEN_TITLE) {
      drawTitle(match);
      return;
    }
    drawHud(match);
    drawAnnounce(match);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (match.phase === 'fight' || match.phase === 'intro') {
      text('P1: A/D move · W jump · S block · F/G/H attacks      P2: ←/→ · ↑ · ↓ · K/L/;', 640, 470, 13, 'rgba(255,255,255,0.5)', 'center');
    }
  }

  return { draw };
}

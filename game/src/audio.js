// Synthesised sound effects with WebAudio — no audio files, no network. The context
// is created lazily on the first user gesture; every call is a no-op until then, so
// screenshot scenes (which never gesture) stay silent and deterministic.
let ctx = null;
let master = null;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.25;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx || !master) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  } catch {
    // Sound is garnish: never let it break the game.
  }
}

function noise(dur, vol, lowpass) {
  if (!ctx || !master) return;
  try {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
  } catch {
    // Sound is garnish: never let it break the game.
  }
}

export const sfx = {
  hit(strength) {
    if (strength === 'special') { tone(180, 0.22, 'sawtooth', 0.5, 60); noise(0.18, 0.5, 1200); }
    else if (strength === 'heavy') { tone(140, 0.14, 'square', 0.45, 70); noise(0.1, 0.4, 900); }
    else { tone(220, 0.08, 'square', 0.35, 120); noise(0.06, 0.3, 1400); }
  },
  block() {
    tone(520, 0.09, 'triangle', 0.3, 340);
    noise(0.05, 0.2, 3200);
  },
  jump() { tone(300, 0.12, 'sine', 0.2, 560); },
  dash() { noise(0.09, 0.2, 1800); },
  ko() {
    tone(90, 0.5, 'sawtooth', 0.55, 40);
    noise(0.4, 0.5, 700);
    tone(55, 0.6, 'sine', 0.5, 30);
  },
  round() { tone(660, 0.1, 'triangle', 0.3, 660); tone(880, 0.16, 'triangle', 0.3, 880); },
  ui() { tone(740, 0.06, 'triangle', 0.25, 740); },
};

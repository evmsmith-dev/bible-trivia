// Short, soft sound effects, made with the Web Audio API: no sound files to download, and
// they work offline. Off with the Sound setting. On iPhone and iPad they follow the
// ring/silent switch where Safari supports it (navigator.audioSession, iOS 17 and later).
import { DEVICE_KEYS, readLocal, writeLocal } from "../storage/store.js";

export const isSoundOn = () => readLocal(DEVICE_KEYS.sound) !== "off";

export function setSoundOn(on) {
  writeLocal(DEVICE_KEYS.sound, on ? "on" : "off");
}

let context = null;

function audio() {
  if (context) return context;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  try {
    // "ambient": quiet when the phone is on silent, and mixes with music instead of stopping it.
    if (navigator.audioSession) navigator.audioSession.type = "ambient";
    context = new AudioContext();
  } catch {
    context = null;
  }
  return context;
}

/** Browsers only allow sound after a tap, so the audio is started on the first one. */
export function initSound() {
  const unlock = () => {
    const ctx = audio();
    if (ctx?.state === "suspended") ctx.resume().catch(() => {});
  };
  ["pointerdown", "keydown"].forEach((type) => document.addEventListener(type, unlock, { capture: true, passive: true }));
}

/** One note: a frequency (Hz, or [from, to] for a slide), when it starts and how long it lasts. */
function note(ctx, { freq, start = 0, length = 0.15, type = "sine", volume = 0.12 }) {
  const at = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const [from, to] = Array.isArray(freq) ? freq : [freq, freq];
  osc.frequency.setValueAtTime(from, at);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + length);
  // A quick rise and a gentle fall, so notes never click.
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

const SOUNDS = {
  // Two rising notes.
  correct: (ctx) => {
    note(ctx, { freq: E5, length: 0.12, volume: 0.11 });
    note(ctx, { freq: C6, start: 0.09, length: 0.22, volume: 0.11 });
  },
  // A soft, low slide down: clear, but not harsh.
  wrong: (ctx) => {
    note(ctx, { freq: [220, 150], length: 0.32, type: "triangle", volume: 0.14 });
  },
  // 3-2-1 ticks, and a brighter note when the round starts.
  tick: (ctx) => note(ctx, { freq: 880, length: 0.07, type: "triangle", volume: 0.07 }),
  go: (ctx) => note(ctx, { freq: 1320, length: 0.16, type: "triangle", volume: 0.08 }),
  // End of a round: a short rising chord.
  finish: (ctx) => {
    [C5, E5, G5, C6].forEach((freq, i) => note(ctx, { freq, start: i * 0.09, length: i === 3 ? 0.45 : 0.16, volume: 0.09 }));
  },
  // A new best, level or badge: a quick high sparkle.
  celebrate: (ctx) => {
    [C6, E6, G6, E6, G6].forEach((freq, i) => note(ctx, { freq, start: i * 0.07, length: 0.14, volume: 0.06 }));
  },
};

export function playSound(name) {
  if (!isSoundOn() || !SOUNDS[name]) return;
  const ctx = audio();
  if (!ctx || ctx.state === "closed") return;
  try {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    SOUNDS[name](ctx);
  } catch {
    // Sound is only a nicety.
  }
}

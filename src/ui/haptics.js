// Short vibrations on answers. Only devices with the Vibration API get them (Android
// browsers); iPhones and iPads don't support it, so the setting is hidden there.
import { DEVICE_KEYS, readLocal, writeLocal } from "../storage/store.js";

export const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

export const isVibrationOn = () => readLocal(DEVICE_KEYS.vibration) !== "off";

export function setVibrationOn(on) {
  writeLocal(DEVICE_KEYS.vibration, on ? "on" : "off");
}

export const VIBRATION = {
  correct: 30, // one crisp tap
  wrong: [70, 60, 70], // a double buzz
  timeout: 180, // one long buzz
  go: 15, // the countdown's "Go!"
  celebrate: [30, 60, 30, 60, 90], // level up, high score, daily complete
};

export function vibrate(pattern) {
  if (!canVibrate() || !isVibrationOn()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Some browsers throw when vibration is blocked; it's only a nicety.
  }
}

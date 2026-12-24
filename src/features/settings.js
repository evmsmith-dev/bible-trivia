// Settings overlay (appearance, sound, vibration, Practice, backup) and the How to Play overlay.
// Difficulty is chosen with the game and topic; see round-setup.js.
import { MODES, MODE_KEYS } from "../config.js";
import { byId, setVisible } from "../ui/dom.js";
import { canVibrate, isVibrationOn, setVibrationOn, vibrate, VIBRATION } from "../ui/haptics.js";
import { isSoundOn, playSound, setSoundOn } from "../ui/sound.js";
import { isPracticeOn, setPracticeOn } from "./practice.js";
import { lastBackupText, prepareBackup } from "./backup.js";
import { getThemePreference, setThemePreference } from "../ui/theme.js";
import { openOverlay } from "../ui/overlay.js";
import { modeDot } from "../ui/icons.js";

/** An on/off switch in Settings shows its state through aria-checked (the CSS reads it). */
function setSwitch(id, on) {
  byId(id).setAttribute("aria-checked", String(on));
}
const switchedOn = (id) => byId(id).getAttribute("aria-checked") !== "true"; // the new value after a tap

function renderSettings() {
  const theme = getThemePreference();
  document.querySelectorAll(".theme-btn").forEach((button) => {
    const active = button.dataset.value === theme;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  setSwitch("sound-switch", isSoundOn());
  setVisible(byId("vibration-setting"), canVibrate(), "grid");
  setSwitch("vibration-switch", isVibrationOn());
  setSwitch("practice-switch", isPracticeOn());
  byId("backup-last").textContent = lastBackupText();
}

export function openSettings() {
  renderSettings();
  prepareBackup(); // so Save backup can open the share sheet straight away
  openOverlay("settings-overlay", { initialFocus: ".theme-btn.active" });
}

/** How to Play. `firstSection` opens one section (used when it opens by itself for a new player). */
export function openHowToPlay({ firstSection = false } = {}) {
  document.querySelectorAll("#how-to-play-overlay .howto-section").forEach((section, index) => {
    section.toggleAttribute("open", firstSection && index === 0);
  });
  openOverlay("how-to-play-overlay");
}

function renderHowToPlay() {
  byId("howto-mode-list").innerHTML = MODE_KEYS.map((mode) => {
    const m = MODES[mode];
    return `<li>${modeDot(mode)} ${m.label}: ${m.basePoints} pts/question, ${m.seconds} seconds${m.tagline ? ` - ${m.tagline}` : "."}</li>`;
  }).join("");
}

export function initSettings() {
  document.querySelectorAll(".theme-btn").forEach((button) => {
    button.addEventListener("click", () => {
      setThemePreference(button.dataset.value);
      renderSettings();
    });
  });

  byId("practice-switch").addEventListener("click", () => {
    setPracticeOn(switchedOn("practice-switch"));
    renderSettings();
  });

  byId("sound-switch").addEventListener("click", () => {
    setSoundOn(switchedOn("sound-switch"));
    renderSettings();
    playSound("correct"); // a sample when turned on
  });

  byId("vibration-switch").addEventListener("click", () => {
    setVibrationOn(switchedOn("vibration-switch"));
    renderSettings();
    vibrate(VIBRATION.correct); // a sample buzz when turned on
  });

  byId("home-settings-btn").addEventListener("click", openSettings);

  renderHowToPlay();
  byId("how-to-play-link").addEventListener("click", () => openHowToPlay());
}

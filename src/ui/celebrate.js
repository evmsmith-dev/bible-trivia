// Full-screen celebration cards and confetti. Purely decorative: never throws.
import { state } from "../state.js";
import { playSound } from "./sound.js";
import { vibrate, VIBRATION } from "./haptics.js";

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

export function fireConfetti(options) {
  if (reducedMotion() || typeof window.confetti !== "function") return;
  try {
    window.confetti(options);
  } catch {
    // Decorative only.
  }
}

/**
 * Shows a celebration card for `durationMs`, then fades it out.
 * `blocking` cards stop the summary buttons from being used until they finish.
 */
export function showCelebration({ id, icon, title, subtitle, highlight, extra, durationMs = 3000, blocking = false }) {
  document.getElementById(id)?.remove();
  const overlay = document.createElement("div");
  overlay.id = id;
  overlay.className = `celebration${blocking ? "" : " is-passive"}`;
  overlay.setAttribute("role", "status");
  overlay.innerHTML = `
    <div class="celebration-card">
      ${icon ? `<div class="celebration-icon" aria-hidden="true">${icon}</div>` : ""}
      <h2 class="celebration-title"></h2>
      <p class="celebration-subtitle"></p>
      ${highlight ? '<p class="celebration-highlight"></p>' : ""}
      ${extra ? '<p class="celebration-extra"></p>' : ""}
    </div>`;
  overlay.querySelector(".celebration-title").textContent = title;
  overlay.querySelector(".celebration-subtitle").textContent = subtitle;
  if (highlight) overlay.querySelector(".celebration-highlight").textContent = highlight;
  if (extra) overlay.querySelector(".celebration-extra").textContent = extra;
  document.body.appendChild(overlay);
  playSound("celebrate");
  vibrate(VIBRATION.celebrate);

  if (blocking) state.celebrationActive = true;
  requestAnimationFrame(() => overlay.classList.add("is-visible"));
  setTimeout(() => {
    overlay.classList.remove("is-visible");
    setTimeout(() => {
      overlay.remove();
      if (blocking) state.celebrationActive = false;
    }, 800);
  }, durationMs);
}

/** A new high score; with `level`, the same card also announces the new level (one card, not two in a row). */
export function celebrateHighScore(score, level = null) {
  if (state.celebrationActive) return;
  showCelebration({
    id: "highscore-celebration",
    icon: level ? "🌟" : "",
    title: "New high score!",
    highlight: `${score.toLocaleString()} points`,
    subtitle: level ? "" : "Your best yet in this mode",
    extra: level ? `…and you reached Level ${level}` : "",
    durationMs: level ? 3600 : 3000,
    blocking: true,
  });
  const burst = { particleCount: 120, spread: 80, startVelocity: 45, origin: { y: 0.6 } };
  fireConfetti(burst);
  setTimeout(() => fireConfetti({ ...burst, particleCount: 100, colors: ["#4CAF50", "#FFCA28", "#2196F3", "#F44336", "#9C27B0"] }), 400);
  setTimeout(() => fireConfetti({ particleCount: 150, spread: 100, origin: { y: 0.4 } }), 900);
}

export function celebrateLevel(level) {
  showCelebration({ id: "level-celebration", icon: "🌟", title: "Level up!", subtitle: "You reached a new level", highlight: `Level ${level}` });
  // Gold and green bursts from both sides.
  const side = { particleCount: 70, spread: 60, startVelocity: 50, colors: ["#FFCA28", "#FFD54F", "#66BB6A", "#ffffff"] };
  fireConfetti({ ...side, angle: 60, origin: { x: 0, y: 0.7 } });
  fireConfetti({ ...side, angle: 120, origin: { x: 1, y: 0.7 } });
}

export function celebrateDailyCompletion(level = null) {
  showCelebration({
    id: "daily-completion-celebration",
    icon: "🏅",
    title: "Daily Challenge complete!",
    subtitle: "Great job. Your result is saved.",
    extra: level ? `…and you reached Level ${level}` : "",
    durationMs: level ? 3200 : 2200,
  });
}

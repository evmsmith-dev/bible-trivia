// Makes button presses visible on touch screens. A quick tap lasts well under a tenth of a
// second, and many buttons change the screen (or lock, like the answers) the moment the finger
// lifts, so a plain :active style never gets seen. Two fixes:
//  1. The pressed look ("is-pressed") stays on for at least PRESS_MS.
//  2. For buttons that change the screen, a touch tap's click waits until PRESS_MS has passed
//     since the finger went down, so the press is seen before the screen changes.
// Mouse and keyboard clicks are never delayed.

export const PRESS_MS = 150;

export const PRESSABLE = [
  ".option", "#start-btn", "#restart-same", "#share-daily-btn", "#daily-retry-btn", "#practice-again-btn",
  "#summary-review-btn", "#restart-change", "#practice-next-btn", "#home-links button", ".daily-card",
  ".practice-card", ".mode-chip", ".page-back", ".overlay-close-button", ".pref-selector button", "#quit-btn",
  ".switch", "#review-continue",
].join(", ");

// Buttons that open another screen or popup.
const CHANGES_SCREEN = [
  "#start-btn", "#restart-same", "#daily-retry-btn", "#practice-again-btn", "#summary-review-btn",
  "#restart-change", "#practice-next-btn", "#home-links button", ".daily-card", ".practice-card",
  ".page-back", "#quit-btn", "#review-continue",
].join(", ");

export function initPressFeedback(root = document) {
  let pressed = null;
  let downAt = 0;
  let byTouch = false;
  let replaying = false;

  root.addEventListener("pointerdown", (event) => {
    const button = event.target.closest?.(PRESSABLE);
    if (!button || button.disabled) return;
    pressed = button;
    downAt = performance.now();
    byTouch = event.pointerType === "touch" || event.pointerType === "pen";
    button.classList.add("is-pressed");
  }, { passive: true });

  const release = () => {
    const button = pressed;
    if (!button) return;
    pressed = null;
    const wait = Math.max(0, PRESS_MS - (performance.now() - downAt));
    setTimeout(() => button.classList.remove("is-pressed"), wait);
  };
  root.addEventListener("pointerup", release, { passive: true });
  root.addEventListener("pointercancel", release, { passive: true });

  root.addEventListener("click", (event) => {
    if (replaying || !byTouch) return;
    const button = event.target.closest?.(CHANGES_SCREEN);
    if (!button) return;
    const wait = PRESS_MS - (performance.now() - downAt);
    if (wait < 20 || wait > PRESS_MS) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    byTouch = false;
    setTimeout(() => {
      if (!button.isConnected || button.disabled) return;
      replaying = true;
      try {
        button.click();
      } finally {
        replaying = false;
      }
    }, wait);
  }, true);
}

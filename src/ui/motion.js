// Small bits of motion that make the game feel alive. All of it is skipped when the device
// asks for reduced motion.
export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Plays an element's CSS entrance animation again (for elements that stay on screen). */
export function replayEntrance(element, className = "is-entering") {
  if (!element || reducedMotion()) return;
  element.classList.remove(className);
  void element.offsetWidth; // restart the animation
  element.classList.add(className);
}

/** Counts a number up from 0 to its value, easing out at the end. */
export function countUp(element, target, { duration = 800, format = (n) => n.toLocaleString() } = {}) {
  if (!element || reducedMotion() || !(target > 0)) return;
  const start = performance.now();
  const step = (now) => {
    if (!element.isConnected) return;
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    element.textContent = format(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  element.textContent = format(0);
  requestAnimationFrame(step);
}

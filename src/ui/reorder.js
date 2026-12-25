// Drag to reorder the children of a grid or list. On a touch screen: hold, then drag, so a swipe
// still scrolls and a tap still taps. With a mouse: just drag. With a keyboard: the arrow keys.

const HOLD_MS = 300;
const TOUCH_SLOP = 10; // moving further than this before the hold is up is a scroll
const MOUSE_SLOP = 6;
const EDGE = 70; // this close to the top or bottom of the page, it scrolls
const SETTLE_MS = 180;

/**
 * `root`: an element that's never redrawn. `list`: selector for the element whose children move.
 * `scroller`: the element that scrolls. `ignore`: parts of an item that can't start a drag.
 * `onMove(item)`: after every change of place.
 */
export function initReorder({ root, list, scroller, ignore, onMove }) {
  let drag = null; // { item, box, id, touch, x, y, startX, startY, gripX, gripY, active, timer, frame }
  let swallowClick = false;

  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Moves `item` to `index`, sliding the others. They move around it: re-inserting the item being
   *  dragged would end the touch. */
  function place(item, index) {
    const box = item.parentElement;
    const items = [...box.children];
    const from = items.indexOf(item);
    if (index === from || index < 0 || index >= items.length) return false;
    const others = items.filter((one) => one !== item);
    const before = others.map((one) => one.getBoundingClientRect());
    if (index > from) items.slice(from + 1, index + 1).forEach((one) => box.insertBefore(one, item));
    else items.slice(index, from).reverse().forEach((one) => item.after(one));
    if (!calm()) {
      others.forEach((one, i) => {
        one.getAnimations().forEach((animation) => animation.cancel());
        const now = one.getBoundingClientRect();
        const dx = before[i].left - now.left;
        const dy = before[i].top - now.top;
        if (dx || dy) one.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: SETTLE_MS, easing: "ease-out" });
      });
    }
    onMove(item);
    return true;
  }

  /** Where the finger is, measured inside the list (so scrolling doesn't matter). */
  function pointInBox() {
    const rect = drag.box.getBoundingClientRect();
    return { x: drag.x - rect.left, y: drag.y - rect.top };
  }

  function follow() {
    const { item } = drag;
    const { x, y } = pointInBox();
    const distance = (one) => Math.hypot(x - (one.offsetLeft + one.offsetWidth / 2), y - (one.offsetTop + one.offsetHeight / 2));
    const items = [...drag.box.children];
    const nearest = items.reduce((best, one) => (distance(one) < distance(best) ? one : best), item);
    if (nearest !== item) place(item, items.indexOf(nearest));
    item.style.transform = `translate(${x - drag.gripX - item.offsetLeft}px, ${y - drag.gripY - item.offsetTop}px) scale(1.06)`;
  }

  /** Every frame while dragging: scroll near the edges and keep the item under the finger. */
  function tick() {
    if (!drag?.active) return;
    const page = root.querySelector(scroller).getBoundingClientRect();
    if (drag.y < page.top + EDGE) root.querySelector(scroller).scrollTop -= 6;
    else if (drag.y > page.bottom - EDGE) root.querySelector(scroller).scrollTop += 6;
    follow();
    drag.frame = requestAnimationFrame(tick);
  }

  function lift() {
    const { x, y } = pointInBox();
    drag.gripX = x - drag.item.offsetLeft;
    drag.gripY = y - drag.item.offsetTop;
    drag.active = true;
    drag.item.classList.add("is-dragging");
    tick();
  }

  function end() {
    if (!drag) return;
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.frame);
    const { item, active } = drag;
    drag = null;
    if (!active) return;
    swallowClick = true; // letting go isn't a tap
    const from = item.style.transform;
    item.style.transform = "";
    item.classList.remove("is-dragging");
    if (!calm()) item.animate([{ transform: from }, { transform: "none" }], { duration: SETTLE_MS, easing: "ease-out" });
  }

  root.addEventListener("pointerdown", (event) => {
    swallowClick = false;
    if (drag) { end(); return; } // a second finger
    const box = event.target.closest(list);
    if (!box || event.button !== 0 || event.target.closest(ignore)) return;
    const item = [...box.children].find((one) => one.contains(event.target));
    if (!item) return;
    const touch = event.pointerType !== "mouse";
    drag = { item, box, id: event.pointerId, touch, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, active: false };
    if (touch) drag.timer = setTimeout(() => { if (drag) lift(); }, HOLD_MS);
  });
  document.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.active) return;
    const moved = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
    if (drag.touch && moved > TOUCH_SLOP) end();
    else if (!drag.touch && moved > MOUSE_SLOP) lift();
  });
  document.addEventListener("pointerup", (event) => { if (event.pointerId === drag?.id) end(); });
  document.addEventListener("pointercancel", (event) => { if (event.pointerId === drag?.id) end(); });
  // Once an item is lifted, the finger moves it instead of scrolling the page.
  root.addEventListener("touchmove", (event) => { if (drag?.active && event.cancelable) event.preventDefault(); }, { passive: false });
  // Holding a picture would otherwise open the browser's own menu, or drag the picture.
  root.addEventListener("contextmenu", (event) => { if (event.target.closest(list)) event.preventDefault(); });
  root.addEventListener("dragstart", (event) => { if (event.target.closest(list)) event.preventDefault(); });
  root.addEventListener("click", (event) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  root.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const box = event.target.closest(list);
    if (!step || !box || event.target.closest(ignore)) return;
    event.preventDefault();
    const item = [...box.children].find((one) => one.contains(event.target));
    place(item, [...box.children].indexOf(item) + step);
  });
}

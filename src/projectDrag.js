const HOLD_MS = 420;
const SCROLL_THRESHOLD = 9;
const DRAG_THRESHOLD = 36;

// Test the whole movement segment, including fast moves that skip over the menu.
function crossesMenu(fromX, fromY, toX, toY, menu) {
  let start = 0;
  let end = 1;
  for (const [from, to, min, max] of [
    [fromX, toX, menu.left, menu.right],
    [fromY, toY, menu.top, menu.bottom],
  ]) {
    const delta = to - from;
    if (!delta) {
      if (from < min || from > max) return false;
      continue;
    }
    const a = (min - from) / delta;
    const b = (max - from) / delta;
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
    if (start > end) return false;
  }
  return true;
}

export function installProjectDrag(scroller, { openMenu, closeMenu, canMove, move, announce }) {
  let gesture;
  let suppressClickUntil = 0;

  function begin(target, x, y, input) {
    if (gesture) return;
    suppressClickUntil = 0;
    const source = target.closest("[data-entry]");
    if (!source || !scroller.contains(source)) return;
    gesture = { source, x, y, input, target: null };
    gesture.timer = window.setTimeout(() => {
      gesture.menu = openMenu(source, y);
      gesture.lastX = x;
      gesture.lastY = y;
    }, HOLD_MS);
  }

  function activate() {
    closeMenu();
    gesture.active = true;
    gesture.source.classList.add("drag-source");
    const chip = document.createElement("div");
    chip.className = "drag-chip";
    chip.textContent = gesture.source.title;
    chip.setAttribute("aria-hidden", "true");
    document.body.append(chip);
    gesture.chip = chip;
    announce("Drop onto a folder or Project root.");
    updateTarget(gesture.x, gesture.y);
    gesture.frame = requestAnimationFrame(autoScroll);
  }

  function updateTarget(x, y) {
    gesture.x = x;
    gesture.y = y;
    gesture.chip.style.left = `${Math.min(x + 12, Math.max(0, innerWidth - gesture.chip.offsetWidth - 4))}px`;
    gesture.chip.style.top = `${Math.max(0, y - 40)}px`;
    const row = document.elementFromPoint(x, y)?.closest("[data-folder]");
    const valid = row && scroller.contains(row) &&
      canMove(gesture.source.dataset.entry, row.dataset.folder || null);
    gesture.target?.classList.remove("drop-target");
    gesture.target = valid ? row : null;
    gesture.target?.classList.add("drop-target");
  }

  function autoScroll() {
    const { top, bottom, left, right } = scroller.getBoundingClientRect();
    const { x, y } = gesture;
    if (x >= left && x <= right && y >= top && y <= bottom) {
      const delta = y < top + 32 ? -5 : y > bottom - 32 ? 5 : 0;
      if (delta) {
        scroller.scrollTop += delta;
        updateTarget(x, y);
      }
    }
    gesture.frame = requestAnimationFrame(autoScroll);
  }

  function track(x, y) {
    if (gesture.active) {
      updateTarget(x, y);
      return;
    }
    const distance = Math.hypot(x - gesture.x, y - gesture.y);
    if (!gesture.menu) {
      if (distance > SCROLL_THRESHOLD) finish();
      return;
    }
    if (crossesMenu(gesture.lastX, gesture.lastY, x, y, gesture.menu)) {
      gesture.overMenu = true;
    }
    gesture.lastX = x;
    gesture.lastY = y;
    if (!gesture.overMenu && distance >= DRAG_THRESHOLD) {
      activate();
      updateTarget(x, y);
    }
  }

  function finish(point) {
    if (!gesture) return;
    if (gesture.active && point) updateTarget(point.clientX, point.clientY);
    const { source, target, timer, chip, frame, active, menu } = gesture;
    gesture = undefined;
    clearTimeout(timer);
    if (!menu) return;
    suppressClickUntil = performance.now() + 450;
    if (!active) {
      if (!point) closeMenu();
      return;
    }
    cancelAnimationFrame(frame);
    source.classList.remove("drag-source");
    target?.classList.remove("drop-target");
    chip.remove();
    announce("");
    if (point && target) move(source.dataset.entry, target.dataset.folder || null);
  }

  scroller.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" && event.button === 0) {
      begin(event.target, event.clientX, event.clientY, event.pointerId);
    }
  });
  document.addEventListener("pointermove", event => {
    if (gesture?.input === event.pointerId) track(event.clientX, event.clientY);
  });
  document.addEventListener("pointerup", event => {
    if (gesture?.input === event.pointerId) finish(event);
  });
  document.addEventListener("pointercancel", event => {
    if (gesture?.input === event.pointerId) finish();
  });

  // Let a normal swipe scroll until the long press opens the menu.
  scroller.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) {
      finish();
      return;
    }
    const touch = event.changedTouches[0];
    begin(event.target, touch.clientX, touch.clientY, "touch");
  }, { passive: true });
  scroller.addEventListener("touchmove", event => {
    if (gesture?.input !== "touch") return;
    if (gesture.menu && event.cancelable) event.preventDefault();
    const touch = event.touches[0];
    track(touch.clientX, touch.clientY);
  }, { passive: false });
  scroller.addEventListener("touchend", event => {
    if (gesture?.input !== "touch") return;
    if (gesture.menu && event.cancelable) event.preventDefault();
    finish(event.changedTouches[0]);
  }, { passive: false });
  scroller.addEventListener("touchcancel", () => finish());

  scroller.addEventListener("click", event => {
    if (event.detail === 0 || performance.now() > suppressClickUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  scroller.addEventListener("contextmenu", event => {
    if (event.target.closest("[data-entry]")) event.preventDefault();
  });
  window.addEventListener("blur", () => finish());
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") finish();
  });
}

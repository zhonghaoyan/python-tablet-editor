import { EditorSelection, EditorState, Prec, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, keymap } from "@codemirror/view";
import { SelectionFeedback } from "./selectionFeedback.js";
import { pythonStatementRange, pythonStatementSpan } from "./pythonSyntax.js";

const highlight = Decoration.mark({ class: "cm-code-selection" });
const prediction = Decoration.mark({ class: "cm-selection-prediction" });
const changeTouchSelection = StateEffect.define();
const touchSelection = StateField.define({
  create: () => null,
  update(range, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(changeTouchSelection)) return effect.value;
    }
    if (!range || (transaction.selection && (transaction.docChanged ||
        !transaction.newSelection.eq(transaction.startState.selection)))) return null;
    const mapped = range.map(transaction.changes);
    return mapped.empty ? null : mapped;
  },
});

export function activeSelection(state) {
  return state.field(touchSelection, false) ?? state.selection.main;
}

export function touchSelectionSpec(anchor, head = anchor) {
  return {
    selection: { anchor: head },
    effects: changeTouchSelection.of(anchor === head ? null : EditorSelection.range(anchor, head)),
  };
}

function replaceTouchSelection(view, text) {
  const range = view.state.field(touchSelection);
  if (!range || view.state.field(menuLocked)) return false;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: text },
    ...touchSelectionSpec(range.from + text.length),
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

const changeMenuLock = StateEffect.define();
const menuLocked = StateField.define({
  create: () => false,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(changeMenuLock)) return effect.value;
    }
    return value;
  },
});

export function isMenuInputLocked(view) {
  return view.state.field(menuLocked, false) ?? false;
}

function keyboardField(view) {
  return view.dom.querySelector(".cm-keyboard-input");
}

export function focusEditor(view) {
  const input = keyboardField(view);
  if (input) input.focus({ preventScroll: true });
  else view.focus();
}

export function editorHasFocus(view) {
  return view.hasFocus || view.dom.classList.contains("cm-keyboard-focused");
}

export function lockMenuInput(view, locked) {
  if (view.state.field(menuLocked) === locked) return;
  // An explicit selection on unlock also syncs the native DOM selection.
  view.dispatch({
    effects: changeMenuLock.of(locked),
    ...(locked ? {} : { selection: view.state.selection, filter: false }),
  });
}

const DOUBLE_TAP_MS = 350;
const HOLD_FEEDBACK_DELAY_MS = 200;
const HOLD_PROGRESS_MS = 350;
const CARET_TOUCH_SLOP = 12;
const CARET_DRAG_THRESHOLD = 4;
const EDITOR_POINTER_EVENTS = ["pointerdown", "pointermove", "lostpointercapture", "pointerleave"];
const DOCUMENT_POINTER_EVENTS = ["pointerup", "pointercancel"];
const TOUCH_FINISH_EVENTS = ["touchend", "touchcancel"];

const gestures = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.feedback = new SelectionFeedback(view, activeSelection);
    this.lastGutterTap = null;
    this.onClick = this.onClick.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    view.dom.addEventListener("click", this.onClick, true);
    view.dom.addEventListener("mousedown", this.onMouseDown, true);
    for (const type of EDITOR_POINTER_EVENTS) {
      this[type] = this[type].bind(this);
      view.dom.addEventListener(type, this[type]);
    }
    // A caret interaction can release on a target outside the editor.
    for (const type of DOCUMENT_POINTER_EVENTS) {
      this[type] = this[type].bind(this);
      view.dom.ownerDocument.addEventListener(type, this[type], true);
    }
    this.onCompletedClick = event => {
      if (event.detail <= 0) return;
      const gesture = this.gesture;
      this.ownedTouchId = null;
      if (gesture?.pointerType === "touch") {
        this.pointercancel({ pointerId: gesture.id });
      }
    };
    view.dom.ownerDocument.addEventListener("click", this.onCompletedClick, true);
    this.onMenuMove = ({ detail }) => {
      if (this.gesture?.action !== "menu") return;
      this.gesture.action = "move";
      this.gesture.moveOrigin = detail;
    };
    view.dom.addEventListener("structure-menu-move", this.onMenuMove);
    this.onTouchStart = event => {
      if (event.touches.length > 1) {
        if (this.gesture?.action === "menu") {
          if (event.cancelable) event.preventDefault();
          return;
        }
        if (this.gesture) this.pointercancel({ pointerId: this.gesture.id });
        return;
      }
      if (this.gesture?.pointerType !== "touch") return;
      this.gesture.touchId = event.changedTouches?.[0]?.identifier ?? event.touches[0]?.identifier;
      if (view.dom.contains(event.target)) {
        this.ownedTouchId = this.gesture.touchId;
        if (event.cancelable) event.preventDefault();
      }
    };
    view.dom.ownerDocument.addEventListener("touchstart", this.onTouchStart, { capture: true, passive: false });
    this.onTouchMove = event => {
      const gesture = this.gesture;
      if (gesture?.touchId == null) return;
      const touch = Array.from(event.changedTouches).find(item => item.identifier === gesture.touchId);
      if (!touch) return;
      if (this.ownedTouchId === touch.identifier && event.cancelable) event.preventDefault();
      if (touch.clientX === gesture.lastPointerX && touch.clientY === gesture.lastPointerY) return;
      this.pointermove({ pointerId: gesture.id, clientX: touch.clientX, clientY: touch.clientY });
    };
    view.dom.ownerDocument.addEventListener("touchmove", this.onTouchMove, { capture: true, passive: false });
    this.onTouchFinish = event => {
      const changed = Array.from(event.changedTouches);
      if (this.ownedTouchId != null && (event.touches.length === 0 ||
          changed.some(touch => touch.identifier === this.ownedTouchId))) {
        // pointerup may already have finished the app gesture. Still cancel
        // the browser's default action for the matching touchend.
        this.ownedTouchId = null;
        if (event.cancelable) event.preventDefault();
      }
      const gesture = this.gesture;
      if (gesture?.pointerType !== "touch") return;
      const touch = changed.find(item => item.identifier === gesture.touchId);
      if (!touch && event.touches.length !== 0) return;
      // The native caret may retarget the release away from the editor.
      // The pointer handlers clear the gesture, so either event can finish it once.
      const released = touch ?? event.changedTouches[0];
      const end = { pointerId: gesture.id, clientX: released?.clientX, clientY: released?.clientY };
      if (!released || event.type === "touchcancel") this.pointercancel(end);
      else this.pointerup(end);
    };
    for (const type of TOUCH_FINISH_EVENTS) {
      view.dom.ownerDocument.addEventListener(type, this.onTouchFinish, { capture: true, passive: false });
    }
    this.onNativeSelectionStart = event => {
      if (this.ownedTouchId != null && event.cancelable) event.preventDefault();
    };
    view.contentDOM.addEventListener("selectstart", this.onNativeSelectionStart, true);
    this.onWindowBlur = () => {
      this.ownedTouchId = null;
      if (this.gesture) this.pointercancel({ pointerId: this.gesture.id });
    };
    view.dom.ownerDocument.defaultView?.addEventListener("blur", this.onWindowBlur);
    this.onContextMenu = event => {
      if (this.gesture || this.suppressClick || this.surface(event) === "gutter") event.preventDefault();
    };
    view.dom.addEventListener("contextmenu", this.onContextMenu);
  }

  hitTarget(event) {
    return event.target === this.view.dom
      ? document.elementFromPoint(event.clientX, event.clientY)
      : event.target;
  }

  surface(event) {
    if (this.isGutterPoint(event)) return "gutter";
    const target = this.hitTarget(event);
    if (target?.closest(".cm-gutters")) return "gutter";
    if (target?.closest(".cm-content")) return "code";
    return null;
  }

  isGutterPoint({ clientX, clientY }) {
    const gutters = this.view.scrollDOM.querySelector(".cm-gutters");
    if (!gutters) return false;
    const { left, right, top, bottom } = gutters.getBoundingClientRect();
    return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
  }

  onMouseDown(event) {
    if (this.gesture?.intercept || this.surface(event) === "gutter") event.preventDefault();
  }

  position(event, surface, preferHitLine = false) {
    const { view } = this;
    if (surface === "gutter") {
      const block = view.lineBlockAtHeight(event.clientY - view.documentTop);
      return view.state.doc.lineAt(block.from).from;
    }
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    if (!preferHitLine) return position;
    const target = this.hitTarget(event)?.closest(".cm-line");
    if (!target || !view.contentDOM.contains(target)) return position;
    const hit = view.state.doc.lineAt(view.posAtDOM(target, 0));
    // Keep in-line character precision, but never let a coordinate near the
    // edge of a rendered line silently resolve to a different line.
    return position != null && position >= hit.from && position <= hit.to ? position : hit.from;
  }

  emit(type, detail) {
    this.view.dom.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
  }

  showHold(x, y) {
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ring.setAttribute("class", "code-hold-indicator");
    ring.setAttribute("viewBox", "0 0 48 48");
    ring.setAttribute("aria-hidden", "true");
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.style.setProperty("--hold-duration", `${HOLD_PROGRESS_MS}ms`);
    for (const layer of ["track", "progress"]) {
      const arc = document.createElementNS(ring.namespaceURI, "circle");
      arc.setAttribute("class", layer);
      arc.setAttribute("cx", "24");
      arc.setAttribute("cy", "24");
      arc.setAttribute("r", "20");
      arc.setAttribute("pathLength", "100");
      ring.append(arc);
    }
    this.holdIndicator = ring;
    document.body.append(ring);
  }

  stopHold() {
    clearTimeout(this.gesture?.timer);
    clearTimeout(this.gesture?.feedbackTimer);
    this.holdIndicator?.remove();
    this.holdIndicator = null;
  }

  lostpointercapture(event) {
    this.pointercancel(event);
  }

  pointerleave(event) {
    if (this.gesture && !this.gesture.intercept && !this.gesture.action) this.pointercancel(event);
  }

  pointerdown(event) {
    if (!event.isPrimary) return;
    this.ownedTouchId = null;
    this.suppressClick = false;
    if (event.button !== 0) return;
    const handle = event.target.closest(".code-selection-handle");
    if (handle) {
      const range = activeSelection(this.view.state);
      if (range.empty || isMenuInputLocked(this.view)) return;
      const start = handle.dataset.selectionEndpoint === "start";
      const rect = this.view.coordsAtPos(start ? range.from : range.to, start ? 1 : -1);
      if (!rect) return;
      event.preventDefault();
      this.lastTextTap = null;
      this.gesture = {
        id: event.pointerId, pointerType: event.pointerType, action: "handle",
        fixed: start ? range.to : range.from, intercept: true, surface: "code",
        x: event.clientX, y: event.clientY,
        caretOffset: {
          x: (rect.left + rect.right) / 2 - event.clientX,
          y: (rect.top + rect.bottom) / 2 - event.clientY,
        },
      };
      this.view.dom.setPointerCapture?.(event.pointerId);
      return;
    }
    const surface = this.surface(event);
    if (!surface) return;
    if (surface === "code" && (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey)) return;
    if (this.hitTarget(event)?.closest(".cm-selectionHandle")) return;
    const from = this.position(event, surface, true);
    if (from == null) return;
    const state = this.view.state;
    const range = activeSelection(state);
    let hitSelection = range.from < range.to && from >= range.from && from <= range.to;
    if (hitSelection && (from === range.from || from === range.to)) {
      const start = from === range.from;
      const edge = this.view.coordsAtPos(from, start ? 1 : -1);
      if (edge) hitSelection = start ? event.clientX >= edge.left - 4 : event.clientX <= edge.right + 4;
    }
    const isTouch = event.pointerType === "touch";
    const caret = surface === "code" && isTouch && editorHasFocus(this.view) &&
      range.empty && state.selection.ranges.length === 1
      ? this.view.coordsAtPos(range.head) : null;
    const dragCaret = Boolean(caret &&
      event.clientX >= caret.left - CARET_TOUCH_SLOP &&
      event.clientX <= caret.right + CARET_TOUCH_SLOP &&
      event.clientY >= caret.top && event.clientY <= caret.bottom);
    const intercept = surface === "gutter" || isTouch || hitSelection;
    const previousTap = this.lastTextTap;
    this.lastTextTap = null;
    const word = surface === "code" && isTouch && range.empty && previousTap &&
      performance.now() - previousTap.time <= DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - previousTap.x, event.clientY - previousTap.y) <= 24
      ? state.wordAt(from) : null;

    const previousGutterTap = this.lastGutterTap;
    const gutterDouble = surface === "gutter" && previousGutterTap?.position === from &&
      performance.now() - previousGutterTap.time <= DOUBLE_TAP_MS;
    const pending = this.gesture = {
      id: event.pointerId, surface, from, x: event.clientX, y: event.clientY,
      pointerType: event.pointerType, lastY: event.clientY, hitSelection, intercept, word, gutterDouble,
      caretOffset: dragCaret && !word ? {
        x: (caret.left + caret.right) / 2 - event.clientX,
        y: (caret.top + caret.bottom) / 2 - event.clientY,
      } : null,
    };
    if (intercept) this.view.dom.setPointerCapture?.(event.pointerId);
    if (surface === "gutter") return;
    this.lastGutterTap = null;
    if (word) return;

    // On touch devices, an isolated caret PointerEvent must not start a hold.
    // Require the corresponding contact before showing feedback or opening.
    const needsTouchContact = dragCaret &&
      this.view.dom.ownerDocument.defaultView?.navigator.maxTouchPoints > 0;
    const canOpenMenu = () => this.gesture === pending &&
      (!needsTouchContact || pending.touchId != null);
    pending.feedbackTimer = setTimeout(() => {
      if (canOpenMenu()) this.showHold(pending.x, pending.y);
    }, HOLD_FEEDBACK_DELAY_MS);
    pending.timer = setTimeout(() => {
      if (this.gesture !== pending) return;
      if (!canOpenMenu()) {
        this.pointercancel({ pointerId: pending.id });
        return;
      }
      this.stopHold();
      pending.action = "menu";
      if (!pending.intercept) this.view.dom.setPointerCapture?.(pending.id);
      this.emit("structure-menu", {
        x: pending.x, y: pending.y,
        target: pending.hitSelection || pending.caretOffset ? null : pending.from,
      });
    }, HOLD_FEEDBACK_DELAY_MS + HOLD_PROGRESS_MS);
  }

  pointermove(event) {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    gesture.lastPointerX = event.clientX;
    gesture.lastPointerY = event.clientY;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.action && gesture.caretOffset && Math.hypot(dx, dy) >= CARET_DRAG_THRESHOLD) {
      this.stopHold();
      gesture.action = "caret";
    }
    if (!gesture.action && (Math.hypot(dx, dy) >= 10 ||
        (gesture.surface === "code" && this.isGutterPoint(event)))) {
      this.stopHold();
      if (gesture.surface === "gutter") {
        gesture.action = Math.abs(dx) > Math.abs(dy) ? "indent" : "range";
      } else if (!gesture.intercept) {
        this.gesture = null;
        return;
      } else {
        gesture.action = gesture.pointerType === "touch" && !gesture.word ? "scroll" : "text";
      }
    }
    if (gesture.action === "scroll") {
      this.view.scrollDOM.scrollTop += gesture.lastY - event.clientY;
      gesture.lastY = event.clientY;
    }
    if (gesture.action === "caret" || gesture.action === "handle") {
      const handle = gesture.action === "handle";
      const position = this.view.posAtCoords({
        x: event.clientX + gesture.caretOffset.x,
        y: event.clientY + gesture.caretOffset.y,
      }, false);
      if (position == null) return;
      const range = activeSelection(this.view.state);
      if (handle && position !== gesture.fixed &&
          (range.anchor !== gesture.fixed || range.head !== position)) {
        this.view.dispatch({ ...touchSelectionSpec(gesture.fixed, position), scrollIntoView: true, userEvent: "select.pointer" });
      } else if (!handle && position !== range.head) {
        this.view.dispatch({ ...touchSelectionSpec(position), scrollIntoView: true, userEvent: "select.pointer" });
      }
      const endpoint = handle ? activeSelection(this.view.state).head : position;
      this.feedback.showMagnifier(endpoint, event.clientX, event.clientY, handle && endpoint > gesture.fixed ? -1 : 1, handle);
    }
    if (gesture.action === "text") {
      const head = this.position(event, "code");
      if (head != null) {
        focusEditor(this.view);
        const word = gesture.word;
        const anchor = word ? (head < word.from ? word.to : word.from) : gesture.from;
        const end = word && head >= word.from ? Math.max(head, word.to) : head;
        this.view.dispatch({ ...touchSelectionSpec(anchor, end), userEvent: "select.pointer" });
      }
    }
    if (gesture.action === "menu") {
      this.emit("structure-menu-track", { x: event.clientX, y: event.clientY });
    }
    if (gesture.action === "move") {
      if (Math.hypot(event.clientX - gesture.moveOrigin.x, event.clientY - gesture.moveOrigin.y) < 8) {
        this.emit("structure-move-preview", { position: null });
        return;
      }
      const target = this.view.scrollDOM.getBoundingClientRect();
      if (event.clientY < target.top || event.clientY > target.bottom ||
          event.clientX < target.left || event.clientX > target.right) {
        this.emit("structure-move-preview", { position: null });
      } else {
        this.emit("structure-move-preview", { position: this.position(event, "code") });
      }
    }
    if (gesture.action === "range") {
      const to = this.position(event, gesture.surface);
      if (to == null) return;
      this.selectLines(gesture.gutterDouble ? gesture.from : to, to);
    }
  }

  pointerup(event) {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    this.stopHold();
    if (["move", "caret", "handle", "range"].includes(gesture.action)) this.pointermove(event);
    this.feedback.hideMagnifier();
    this.gesture = null;
    this.suppressClick = gesture.intercept || Boolean(gesture.action);
    if (!this.suppressClick) return;
    if (!gesture.action && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 10) {
      if (gesture.surface === "gutter") {
        this.selectGutter(gesture.from, gesture.gutterDouble);
        if (gesture.pointerType === "mouse") focusEditor(this.view);
      } else {
        if (gesture.pointerType === "touch" && !gesture.word) {
          this.lastTextTap = { x: gesture.x, y: gesture.y, time: performance.now() };
        }
        const spec = gesture.word
          ? touchSelectionSpec(gesture.word.from, gesture.word.to)
          : touchSelectionSpec(gesture.from);
        this.view.dispatch({ ...spec, userEvent: "select.pointer" });
        focusEditor(this.view);
      }
    }
    if (gesture.action) this.lastGutterTap = null;
    if (gesture.action === "menu") {
      this.emit("structure-menu-release", { x: event.clientX, y: event.clientY });
    }
    if (gesture.action === "move") this.emit("structure-move-end");
    if (gesture.action === "indent") {
      const distance = event.clientX - gesture.x;
      if (Math.abs(distance) >= 24) {
        if (activeSelection(this.view.state).empty) this.selectGutter(gesture.from);
        this.emit("structure-indent", { direction: Math.sign(distance) });
      }
    }
  }

  pointercancel(event) {
    if (event.pointerId !== this.gesture?.id) return;
    this.feedback.hideMagnifier();
    this.stopHold();
    this.gesture = null;
    this.emit("structure-cancel");
  }

  onClick(event) {
    const surface = this.surface(event);
    if (!this.suppressClick && surface !== "gutter") return;
    event.preventDefault();
    event.stopPropagation();
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.selectGutter(this.position(event, "gutter"));
  }

  selectLines(start, end) {
    const { doc } = this.view.state;
    const first = doc.lineAt(Math.min(start, end));
    const last = doc.lineAt(Math.max(start, end));
    const anchor = start <= end ? first.from : last.to;
    const head = start <= end ? last.to : first.from;
    this.view.dispatch({ ...touchSelectionSpec(anchor, head), userEvent: "select.pointer" });
  }

  selectGutter(position, double = false) {
    if (double) {
      this.lastGutterTap = null;
      const range = pythonStatementRange(this.view.state, position, "nearest");
      if (range) {
        setStatementRange(this.view, range);
        return;
      }
    } else {
      this.lastGutterTap = { position, time: performance.now() };
    }
    this.selectLines(position, position);
  }

  update(update) {
    if (update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged) this.feedback.refresh();
    if (!update.docChanged && activeSelection(update.startState).eq(activeSelection(update.state))) return;
    if (update.docChanged) this.lastGutterTap = null;
    if (this.gesture && !this.gesture.action) {
      const current = update.state.selection.main;
      if (!update.docChanged && !this.gesture.intercept && current.empty &&
          current.head === this.gesture.from) return;
      this.stopHold();
      this.gesture = null;
    }
  }

  destroy() {
    this.feedback.destroy();
    this.view.dom.removeEventListener("click", this.onClick, true);
    this.view.dom.removeEventListener("mousedown", this.onMouseDown, true);
    this.stopHold();
    for (const type of EDITOR_POINTER_EVENTS) {
      this.view.dom.removeEventListener(type, this[type]);
    }
    for (const type of DOCUMENT_POINTER_EVENTS) {
      this.view.dom.ownerDocument.removeEventListener(type, this[type], true);
    }
    this.view.dom.ownerDocument.removeEventListener("click", this.onCompletedClick, true);
    this.view.dom.removeEventListener("contextmenu", this.onContextMenu);
    this.view.contentDOM.removeEventListener("selectstart", this.onNativeSelectionStart, true);
    this.view.dom.removeEventListener("structure-menu-move", this.onMenuMove);
    this.view.dom.ownerDocument.removeEventListener("touchstart", this.onTouchStart, true);
    this.view.dom.ownerDocument.removeEventListener("touchmove", this.onTouchMove, true);
    this.view.dom.ownerDocument.defaultView?.removeEventListener("blur", this.onWindowBlur);
    for (const type of TOUCH_FINISH_EVENTS) {
      this.view.dom.ownerDocument.removeEventListener(type, this.onTouchFinish, true);
    }
  }
});

export const structureSelection = [
  gestures,
  menuLocked,
  touchSelection,
  Prec.high(EditorView.inputHandler.of((view, from, to, text) => replaceTouchSelection(view, text))),
  Prec.high(keymap.of([
    { key: "Backspace", run: view => replaceTouchSelection(view, "") },
    { key: "Delete", run: view => replaceTouchSelection(view, "") },
  ])),
  Prec.high(EditorView.domEventHandlers({
    copy(event, view) {
      const range = view.state.field(touchSelection);
      if (!range || !event.clipboardData) return false;
      event.clipboardData.setData("text/plain", view.state.sliceDoc(range.from, range.to));
      return true;
    },
    cut(event, view) {
      const range = view.state.field(touchSelection);
      if (!range || !event.clipboardData) return false;
      event.clipboardData.setData("text/plain", view.state.sliceDoc(range.from, range.to));
      return replaceTouchSelection(view, "");
    },
    paste(event, view) {
      const text = event.clipboardData?.getData("text/plain");
      return text ? replaceTouchSelection(view, text.replace(/\r\n?/g, "\n")) : false;
    },
  })),
  EditorState.transactionFilter.of(transaction =>
    transaction.startState.field(menuLocked) && (transaction.selection || transaction.docChanged)
      ? [] : transaction),
  EditorView.editorAttributes.compute(["selection", touchSelection], state =>
    activeSelection(state).empty ? {} : { class: "cm-has-code-selection" }),
  EditorView.decorations.compute(["selection", touchSelection], state => {
    if (activeSelection(state).empty) {
      const word = state.wordAt(state.selection.main.head);
      return word && !word.empty ? Decoration.set([prediction.range(word.from, word.to)]) : Decoration.none;
    }
    const owned = state.field(touchSelection);
    const ranges = owned ? [owned] : state.selection.ranges;
    return Decoration.set(ranges.filter(range => !range.empty)
      .map(range => highlight.range(range.from, range.to)));
  }),
];

const statementSelections = new WeakMap();

export function selectedStatement(state) {
  const range = activeSelection(state);
  if (range.empty) return null;
  if (statementSelections.has(state)) return statementSelections.get(state);
  const text = state.sliceDoc(range.from, range.to);
  const from = range.from + text.length - text.trimStart().length;
  const to = range.from + text.trimEnd().length;
  const span = from < to ? pythonStatementSpan(state, from, to - 1) : null;
  const result = span?.from === from && span.to === to ? range : null;
  statementSelections.set(state, result);
  return result;
}

export function setStatementRange(view, range, caret = view.state.selection.main.head) {
  view.dispatch(range ? touchSelectionSpec(range.from, range.to) : touchSelectionSpec(caret));
}

import { activeSelection, focusEditor } from "./structureSelection.js";
import { selectedFunctionInfo } from "./functionInfo.js";

export function createReferencePanel({ view, button, panel, close, summary, signature }) {
  let previousState;
  let info = null;

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (!open) return;
    signature.textContent = info[0];
    summary.textContent = info[1];
  }

  function refresh(state, enabled) {
    if (!enabled) {
      previousState = null;
      info = null;
    } else if (!previousState || previousState.doc !== state.doc ||
        !activeSelection(previousState).eq(activeSelection(state))) {
      previousState = state;
      info = selectedFunctionInfo(state, activeSelection(state));
    }
    button.hidden = !info;
    setOpen(Boolean(info) && !panel.hidden);
  }

  function open() {
    refresh(view.state, true);
    if (info) setOpen(true);
  }

  button.addEventListener("click", () => {
    if (panel.hidden) open();
    else setOpen(false);
  });
  close.addEventListener("click", () => {
    setOpen(false);
    if (button.hidden) focusEditor(view);
    else button.focus();
  });
  return { refresh, open };
}

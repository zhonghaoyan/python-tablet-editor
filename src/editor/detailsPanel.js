import { activeSelection } from "./structureSelection.js";
import { Transaction } from "@codemirror/state";
import { detailTokens, validIdentifier, parameterSwap } from "./detailTokens.js";

export function createDetailsPanel({ view, button, panel, close, summary, list, form, label, name, operator, error, up, down }) {
  let token = null;
  let previousState;
  let revealLine = null;

  function pick(item, control) {
    token = item;
    for (const candidate of list.querySelectorAll("button")) {
      candidate.setAttribute("aria-pressed", String(control === candidate));
    }
    form.hidden = false;
    label.textContent = item.operators ? "Operator" : item.label;
    name.hidden = Boolean(item.operators);
    operator.hidden = !item.operators;
    if (item.operators) {
      operator.replaceChildren(...item.operators.map(value => new Option(value, value)));
      operator.value = item.text;
    } else {
      name.value = item.text;
    }
    error.textContent = "";
    for (const [button, direction] of [[up, -1], [down, 1]]) {
      button.hidden = item.label !== "Parameter name";
      button.disabled = !parameterSwap(view.state, item, direction);
    }
  }

  function render(state) {
    previousState = state;
    token = null;
    form.hidden = true;
    list.replaceChildren();
    const range = activeSelection(state);
    if (range.empty) {
      summary.textContent = "Select code to inspect.";
      return;
    }
    const items = detailTokens(state, range);
    if (!items.length) {
      summary.textContent = "No editable names or operators in this selection.";
      return;
    }
    const rows = new Map();
    for (const item of items) {
      const line = state.doc.lineAt(item.from);
      if (!rows.has(line.number)) rows.set(line.number, { line, items: [] });
      rows.get(line.number).items.push(item);
    }
    summary.textContent = "Choose a name or operator.";
    for (const { line, items } of rows.values()) {
      const row = document.createElement(rows.size > 1 ? "details" : "div");
      if (rows.size > 1) {
        const heading = document.createElement("summary");
        heading.textContent = `${line.number} · ${line.text.trim()}`;
        row.open = line.number === (revealLine ?? rows.keys().next().value);
        row.append(heading);
      }
      const controls = document.createElement("div");
      controls.className = "detail-tokens";
      for (const item of items) {
        const control = document.createElement("button");
        control.type = "button";
        control.textContent = item.text;
        control.setAttribute("aria-pressed", "false");
        control.addEventListener("click", () => pick(item, control));
        controls.append(control);
      }
      row.append(controls);
      list.append(row);
    }
  }

  function refresh(state, enabled) {
    if (!enabled) panel.hidden = true;
    button.disabled = !enabled || (activeSelection(state).empty && panel.hidden);
    button.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden && (!previousState ||
        previousState.doc !== state.doc || !activeSelection(previousState).eq(activeSelection(state)))) {
      render(state);
    }
  }

  function hide() {
    panel.hidden = true;
    refresh(view.state, true);
  }

  button.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    revealLine = null;
    previousState = null;
    refresh(view.state, true);
  });
  close.addEventListener("click", () => {
    hide();
    if (!button.disabled) button.focus();
  });
  for (const [button, direction] of [[up, -1], [down, 1]]) {
    button.addEventListener("click", () => {
      if (!token || previousState.doc !== view.state.doc) return;
      const changes = parameterSwap(view.state, token, direction);
      if (!changes) return;
      revealLine = view.state.doc.lineAt(token.from).number;
      view.dispatch({ changes, annotations: Transaction.userEvent.of("input.details") });
    });
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!token || previousState.doc !== view.state.doc) return;
    const value = token.operators ? operator.value : name.value.trim();
    if (token.operators ? !token.operators.includes(value) : !validIdentifier(value)) {
      error.textContent = "Enter a valid Python identifier.";
      return;
    }
    if (value === token.text) return;
    revealLine = view.state.doc.lineAt(token.from).number;
    view.dispatch({
      changes: { from: token.from, to: token.to, insert: value },
      annotations: Transaction.userEvent.of("input.details"),
    });
  });
  return { refresh };
}

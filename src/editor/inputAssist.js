import { activeSelection, focusEditor } from "./structureSelection.js";
import { acceptCompletion, setSelectedCompletion } from "@codemirror/autocomplete";
import { Transaction } from "@codemirror/state";
import { readPythonSyntax, pythonStatementRange } from "./pythonSyntax.js";
import { detailTokens } from "./detailTokens.js";

const builtins = {
  print: ["print(*objects, sep=' ', end='\\n')", "Writes objects to the output."],
  range: ["range(start, stop, step=1)", "Creates an integer sequence. One argument is the stop value."],
  len: ["len(obj)", "Returns the number of items in an object."],
  sum: ["sum(iterable, start=0)", "Adds the items in an iterable."],
  sorted: ["sorted(iterable, *, key=None, reverse=False)", "Returns a sorted list."],
  enumerate: ["enumerate(iterable, start=0)", "Yields index and value pairs."],
  list: ["list(iterable=())", "Builds a list from an iterable."],
  int: ["int(x=0, base=10)", "Converts a number or string to an integer."],
};

function describe(state, name) {
  if (Object.hasOwn(builtins, name)) return builtins[name];
  let signature;
  readPythonSyntax(state)?.iterate({ enter(node) {
    if (signature || node.name !== "FunctionDefinition") return;
    const id = node.node.getChild("VariableName");
    const params = node.node.getChild("ParamList");
    if (id && params && state.sliceDoc(id.from, id.to) === name) {
      signature = name + state.sliceDoc(params.from, params.to);
    }
  } });
  if (signature) return [signature, "Function defined in this file."];
  return null;
}

function argumentHint(state) {
  const pos = state.selection.main.head;
  const tree = readPythonSyntax(state, pos);
  for (let node = tree?.resolveInner(pos, -1); node; node = node.parent) {
    if (node.name !== "ArgList" || node.parent?.name !== "CallExpression") continue;
    const target = node.prevSibling;
    if (target?.name !== "VariableName") continue;
    const name = state.sliceDoc(target.from, target.to);
    return describe(state, name)?.[0] ?? "";
  }
  return "";
}

export function installInputAssist({ view, symbols, context, hint }) {
  let hold = null;
  let suppressUntil = 0;
  let lastState;
  let lastEnabled;

  function apply(from, to, insert) {
    focusEditor(view);
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      annotations: Transaction.userEvent.of("input.touch"),
      scrollIntoView: true,
    });
  }

  const keys = [":", "(", ")", "[", "]", "{", "}", "=", "_", ",", ".", "'", '"', "#"];
  for (const key of keys) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = key;
    button.addEventListener("pointerdown", event => event.preventDefault());
    button.addEventListener("click", () => {
      const { from, to } = activeSelection(view.state);
      apply(from, to, key);
    });
    symbols.append(button);
  }

  function refresh(state, enabled) {
    if (state === lastState && enabled === lastEnabled) return;
    lastState = state;
    lastEnabled = enabled;
    symbols.hidden = !enabled;
    context.replaceChildren();
    context.hidden = true;
    const signature = enabled ? argumentHint(state) : "";
    hint.textContent = signature;
    hint.hidden = !signature;
    if (!enabled) return;
    const { from, to, head } = activeSelection(state);
    const statement = pythonStatementRange(state, head);
    const item = statement && detailTokens(state, statement).find(candidate =>
      candidate.operators && (from === to
        ? candidate.from <= head && head <= candidate.to
        : candidate.from === from && candidate.to === to));
    if (!item) return;
    context.hidden = false;
    context.setAttribute("aria-label", `Replace ${item.text}`);
    for (const replacement of item.operators.filter(value => value !== item.text)) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = replacement;
      button.addEventListener("pointerdown", event => event.preventDefault());
      button.addEventListener("click", () => apply(item.from, item.to, replacement));
      context.append(button);
    }
  }

  function cancelHold() {
    clearTimeout(hold?.timer);
    hold = null;
  }

  view.dom.addEventListener("pointerdown", event => {
    suppressUntil = 0;
    const option = event.target.closest(".cm-tooltip-autocomplete li");
    const name = option?.querySelector(".cm-completionLabel")?.textContent;
    if (!name) return;
    hold = { x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      const entry = describe(view.state, name);
      hint.textContent = entry ? entry.join(" · ") : `${name} · Python completion`;
      hint.hidden = false;
      suppressUntil = performance.now() + 700;
    }, 420) };
  }, true);
  view.dom.addEventListener("pointermove", event => {
    if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10) cancelHold();
  }, true);
  for (const type of ["pointerup", "pointercancel"]) view.dom.addEventListener(type, cancelHold, true);
  // Defer CodeMirror's mouse-down activation until the tap/hold has been resolved.
  view.dom.addEventListener("mousedown", event => {
    if (!event.target.closest(".cm-tooltip-autocomplete li")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  view.dom.addEventListener("click", event => {
    const option = event.target.closest(".cm-tooltip-autocomplete li");
    const index = option?.id.match(/-(\d+)$/);
    if (!index) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (performance.now() < suppressUntil) return;
    view.dispatch({ effects: setSelectedCompletion(Number(index[1])) });
    acceptCompletion(view);
  }, true);
  view.dom.addEventListener("contextmenu", event => {
    if (event.target.closest(".cm-tooltip-autocomplete")) event.preventDefault();
  });
  return { refresh };
}

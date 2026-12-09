import { Transaction } from "@codemirror/state";
import { toggleLineComment } from "@codemirror/commands";
import { activeSelection, selectedStatement, setStatementRange, touchSelectionSpec } from "./structureSelection.js";

export const templates = {
  if: "if True:",
  "if/else": "if True:",
  for: "for item in items:",
  while: "while condition:",
  def: "def new_function():",
  match: "match value:",
  try: "try:",
};

function blockBody(kind, body, indent) {
  if (kind === "match") return [indent + "    case _:", ...body.map(line => "    " + line)];
  if (kind === "if/else") return [...body, indent + "else:", indent + "    pass"];
  if (kind === "try") return [...body, indent + "except Exception:", indent + "    raise"];
  return body;
}

export function lineRange(state, range) {
  return {
    from: state.doc.lineAt(range.from).from,
    to: state.doc.lineAt(Math.max(range.from, range.to - 1)).to,
  };
}

function selectionText(view) {
  const range = activeSelection(view.state);
  return { range, text: view.state.sliceDoc(range.from, range.to) };
}

function edit(view, changes, cursor) {
  view.dispatch({
    changes,
    ...(cursor === undefined ? {} : { selection: { anchor: cursor }, scrollIntoView: true }),
    annotations: Transaction.userEvent.of("input.structure"),
  });
}

export function indentStatements(view, direction, range = selectedStatement(view.state)) {
  if (!range) return false;
  const { from, to } = lineRange(view.state, range);
  const changes = [];
  for (let n = view.state.doc.lineAt(from).number; n <= view.state.doc.lineAt(to).number; n++) {
    const line = view.state.doc.line(n);
    if (!line.text.trim()) continue;
    const remove = line.text.match(/^ {1,4}|^\t/)?.[0].length ?? 0;
    if (direction > 0) changes.push({ from: line.from, insert: "    " });
    else if (remove) changes.push({ from: line.from, to: line.from + remove });
  }
  if (changes.length) edit(view, changes);
  return changes.length > 0;
}

export function commentSelection(view) {
  const range = activeSelection(view.state);
  if (range.empty) return toggleLineComment(view);
  const bounds = lineRange(view.state, range);
  const lines = [];
  for (let n = view.state.doc.lineAt(bounds.from).number; n <= view.state.doc.lineAt(bounds.to).number; n++) {
    const line = view.state.doc.line(n);
    const text = line.text.trimStart();
    if (text) lines.push({ from: line.to - text.length, text });
  }
  if (!lines.length) return false;
  const removing = lines.every(line => line.text.startsWith("#"));
  edit(view, lines.map(({ from, text }) => removing
    ? { from, to: from + (text.startsWith("# ") ? 2 : 1) }
    : { from, insert: "# " }));
  return true;
}

export function templateEdit(view, kind, wrap = false, position = null) {
  if (!Object.hasOwn(templates, kind)) return false;
  const state = view.state;
  const selected = selectedStatement(state);
  const target = position == null ? selected ?? activeSelection(state) : { from: position, to: position };
  if (wrap && target.empty) return false;
  const bounds = lineRange(state, target);
  const first = state.doc.lineAt(bounds.from);
  const last = state.doc.lineAt(bounds.to);
  const indent = first.text.match(/^\s*/)[0];
  const prefix = state.sliceDoc(bounds.from, target.from);
  const suffix = state.sliceDoc(target.to, Math.max(target.to, bounds.to));
  if (wrap && (prefix.trim() || suffix.replace(/^\s*#.*$/, "").trim() || target.to > bounds.to)) {
    const before = target.from > first.from ? "\n" : "";
    const after = target.to < last.to || target.to > bounds.to ? "\n" : "";
    const body = state.sliceDoc(target.from, target.to).split("\n")
      .map(line => indent + "    " + line);
    const scaffold = [indent + templates[kind], ...blockBody(kind, body, indent)].join("\n");
    const start = target.from + before.length;
    edit(view, { from: target.from, to: target.to, insert: before + scaffold + after });
    setStatementRange(view, { from: start + indent.length, to: start + scaffold.length });
    return true;
  }
  const body = wrap
    ? state.sliceDoc(bounds.from, bounds.to).split("\n").map(line => line.trim() ? "    " + line : "")
    : [indent + "    pass"];
  const scaffold = [indent + templates[kind], ...blockBody(kind, body, indent)].join("\n");
  if (wrap) {
    edit(view, { ...bounds, insert: scaffold });
    setStatementRange(view, { from: bounds.from + indent.length, to: bounds.from + scaffold.length });
  } else {
    const blank = !last.text.trim();
    const from = blank ? last.from : last.to;
    const insert = (blank ? "" : "\n") + scaffold;
    edit(view, { from, to: last.to, insert }, from + (blank ? 0 : 1) + indent.length);
  }
  return true;
}

export function moveStatement(view, position) {
  const { state } = view;
  const { from, to } = activeSelection(state);
  if (from === to || position === from || position === to) return false;
  const length = to - from;
  const inside = position > from && position < to;
  // A point inside the removed text has no surviving anchor. Use its offset
  // in the resulting document, up to the end of the remaining text.
  const start = inside ? Math.min(position, state.doc.length - length)
    : position > to ? position - length : position;
  if (start === from) return false;
  const insertion = inside ? start + length : position;
  const text = state.sliceDoc(from, to);
  view.dispatch({
    changes: [{ from, to, insert: "" }, { from: insertion, insert: text }].sort((a, b) => a.from - b.from),
    ...touchSelectionSpec(start, start + length),
    annotations: Transaction.userEvent.of("input.structure"),
  });
  return true;
}

export function createCodeActions(view, notify) {
  let clipboard = null;
  return async (action, position = null) => {
    const state = view.state;
    const { range, text } = selectionText(view);
    if (action === "paste") {
      let value = clipboard;
      if (value === null) {
        try { value = await navigator.clipboard?.readText(); }
        catch { /* The browser may deny clipboard access. */ }
      }
      if (!value) return notify("Clipboard is empty or unavailable.");
      if (view.state !== state) return notify("Selection changed before paste.");
      if (position == null) edit(view, { from: range.from, to: range.to, insert: value }, range.from + value.length);
      else edit(view, { from: position, to: position, insert: value }, position + value.length);
      return;
    }
    if (!text) return notify("Select code first.");
    if (action === "copy" || action === "cut") {
      clipboard = text;
      navigator.clipboard?.writeText(text).catch(() => {});
      notify(action === "copy" ? "Copied" : "Cut");
    }
    if (action === "cut" || action === "delete") edit(view, { from: range.from, to: range.to, insert: "" });
    if (action === "duplicate") {
      if (!selectedStatement(state)) {
        edit(view, { from: range.to, insert: text });
        return;
      }
      const line = view.state.doc.lineAt(range.from);
      const prefix = view.state.sliceDoc(line.from, range.from);
      const insert = prefix.trim() ? "; " + text : "\n" + prefix + text;
      edit(view, { from: range.to, insert });
      if (selectedStatement(state)) setStatementRange(view, range);
    }
  };
}

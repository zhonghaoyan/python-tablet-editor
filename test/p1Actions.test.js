import assert from "node:assert/strict";
import test from "node:test";
import { python } from "@codemirror/lang-python";
import { EditorState } from "@codemirror/state";
import { activeSelection, structureSelection, selectedStatement, setStatementRange } from "../src/editor/structureSelection.js";
import { pythonStatementRange, pythonStatementSpan } from "../src/editor/pythonSyntax.js";
import { commentSelection, indentStatements, moveStatement, templateEdit } from "../src/editor/codeActions.js";
import { detailTokens, parameterSwap } from "../src/editor/detailTokens.js";

function viewFor(doc) {
  return {
    state: EditorState.create({ doc, extensions: [python(), structureSelection] }),
    dispatch(spec) { this.state = this.state.update(spec).state; },
  };
}

test("range selection expands a nested endpoint to its containing statement", () => {
  const view = viewFor("if True:\n    x = 1\ny = 2\n");
  const range = pythonStatementSpan(view.state, 14, 20);
  assert.equal(view.state.sliceDoc(range.from, range.to), "if True:\n    x = 1\ny = 2");
});

test("indent, outdent and comment round trip on a structural selection", () => {
  const view = viewFor("x = 1\ny = 2\n");
  setStatementRange(view, pythonStatementSpan(view.state, 0, 7));
  assert.ok(indentStatements(view, 1));
  assert.equal(view.state.doc.toString(), "    x = 1\n    y = 2\n");
  assert.ok(indentStatements(view, -1));
  assert.ok(commentSelection(view));
  assert.equal(view.state.doc.toString(), "# x = 1\n# y = 2\n");
  assert.ok(commentSelection(view));
  assert.equal(view.state.doc.toString(), "x = 1\ny = 2\n");
});

test("wrap keeps original indentation and selects the wrapped code", () => {
  const view = viewFor("def f():\n    x = 1\n    y = 2\n");
  setStatementRange(view, pythonStatementSpan(view.state, 14, 25));
  assert.ok(templateEdit(view, "if", true));
  assert.equal(view.state.doc.toString(), "def f():\n    if True:\n        x = 1\n        y = 2\n");
  const range = selectedStatement(view.state);
  assert.equal(view.state.sliceDoc(range.from, range.to), "if True:\n        x = 1\n        y = 2");
});

test("move accepts a character-level destination outside the selection", () => {
  const view = viewFor("x = 1\ny = 2\n");
  setStatementRange(view, pythonStatementRange(view.state, 0));
  assert.ok(moveStatement(view, 7));
  assert.equal(view.state.doc.toString(), "\nyx = 1 = 2\n");
});

test("move inside a partial selection uses the drop offset in the resulting text", () => {
  const view = viewFor("abcDEFghi");
  view.dispatch({ selection: { anchor: 6, head: 3 } });
  assert.equal(moveStatement(view, 5), true);
  assert.equal(view.state.doc.toString(), "abcghDEFi");
  assert.equal(view.state.selection.main.empty, true);
  assert.equal(view.state.selection.main.head, 8);
  assert.equal(activeSelection(view.state).from, 5);
  assert.equal(activeSelection(view.state).to, 8);
});

test("wrap a partial selection preserves the surrounding text", () => {
  const view = viewFor("total = price * quantity");
  view.dispatch({ selection: { anchor: 8, head: 13 } });
  assert.ok(templateEdit(view, "if", true));
  assert.equal(view.state.doc.toString(), "total = \nif True:\n    price\n * quantity");
});

test("parameter swap preserves annotations and refuses crossing a default boundary", () => {
  const doc = "def f(first: int, second: str, third=3):\n    pass\n";
  const view = viewFor(doc);
  const items = detailTokens(view.state, { from: 0, to: doc.length });
  const second = items.find(item => item.text === "second");
  assert.equal(parameterSwap(view.state, second, 1), null);
  view.dispatch({ changes: parameterSwap(view.state, second, -1) });
  assert.equal(view.state.doc.toString(), "def f(second: str, first: int, third=3):\n    pass\n");
});

test("Add inserts at the exact caret offset without replacing existing code", () => {
  const view = viewFor("    total = sum(group)\n");
  const source = view.state.doc.toString();
  const from = source.indexOf("sum");
  assert.ok(templateEdit(view, "if", false, from));
  assert.equal(view.state.doc.toString(),
    "    total = \n    if True:\n        pass\n    sum(group)\n");
  assert.equal(view.state.selection.main.head, from + 5);
});

import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { python } from "@codemirror/lang-python";
import { contextualEdit, selectElementAt, selectParentOf } from "../src/editor/contextSelection.js";
import { pythonStatementRange } from "../src/editor/pythonSyntax.js";

const stateFor = doc => EditorState.create({ doc, extensions: [python()] });
const text = (state, range) => range && state.sliceDoc(range.from, range.to);

test("a caret just after a comparison selects the operator, then expands one level at a time", () => {
  const state = stateFor("if a > b:\n    pass\n");
  const operator = selectElementAt(state, 6);
  assert.equal(text(state, operator), ">");
  assert.deepEqual(contextualEdit(state, operator).comparisons, ["<", "<=", ">=", "==", "!="]);
  const expression = selectParentOf(state, operator);
  assert.equal(text(state, expression), "a > b");
  const statement = selectParentOf(state, expression);
  assert.equal(text(state, statement), "if a > b:\n    pass");
  assert.equal(selectParentOf(state, statement), null);
});

test("negation is offered for a full condition and preserves its grouping", () => {
  const state = stateFor("if a > b and ready:\n    pass\nelif not ready:\n    pass\n");
  assert.equal(contextualEdit(state, { from: 3, to: 18 }).replacement, "not (a > b and ready)");
  const second = state.doc.line(3).from;
  assert.equal(contextualEdit(state, { from: second + 5, to: second + 14 }).replacement, "ready");
  assert.equal(contextualEdit(state, { from: 3, to: 4 }), null);
  const simple = stateFor("if abc: pass");
  assert.equal(contextualEdit(simple, selectElementAt(simple, 4)).replacement, "not abc");
});

test("a line's nearest structure uses a compound header's own block", () => {
  const state = stateFor("for x in data:\n    if ready:\n        work(x)\n");
  const header = pythonStatementRange(state, state.doc.line(2).from, "nearest");
  const body = pythonStatementRange(state, state.doc.line(3).from, "nearest");
  assert.equal(text(state, header), "if ready:\n        work(x)");
  assert.deepEqual(body, header);
});

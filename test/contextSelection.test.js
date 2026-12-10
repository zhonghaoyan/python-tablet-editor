import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { python } from "@codemirror/lang-python";
import { contextualEdit, ifBlockActions, selectElementAt, selectParentOf } from "../src/editor/contextSelection.js";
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
  assert.equal(selectParentOf(state, expression), null);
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

test("gutter selection stays within the tapped statement or clause", () => {
  const state = stateFor("for x in data:\n    if ready:\n        work(x)\n    else:\n        recover(x)\n");
  const header = pythonStatementRange(state, state.doc.line(2).from, "own");
  const body = pythonStatementRange(state, state.doc.line(3).from, "own");
  assert.equal(text(state, header), "if ready:\n        work(x)\n    else:\n        recover(x)");
  assert.equal(text(state, body), "work(x)");
  const clause = pythonStatementRange(state, state.doc.line(4).from, "own");
  assert.equal(text(state, clause), "else:\n        recover(x)");
});

test("expression expansion crosses line breaks and stops at the condition", () => {
  const state = stateFor("if (a > b\n    and ready):\n    pass");
  const comparison = selectParentOf(state, selectElementAt(state, 7));
  assert.equal(text(state, comparison), "a > b");
  const boolean = selectParentOf(state, comparison);
  assert.equal(text(state, boolean), "a > b\n    and ready");
  const condition = selectParentOf(state, boolean);
  assert.equal(text(state, condition), "(a > b\n    and ready)");
  assert.equal(selectParentOf(state, condition), null);
  assert.equal(ifBlockActions(state, condition), null);
});

test("if actions select the condition and insert a missing branch with matching indentation", () => {
  const source = "for n in nums:\n    if n > 0:\n      work(n) # keep\n    finish()";
  const state = stateFor(source);
  const selection = pythonStatementRange(state, state.doc.line(2).from);
  const actions = ifBlockActions(state, selection);
  assert.equal(text(state, actions.condition), "n > 0");
  assert.deepEqual(actions.branches.map(branch => branch.label), ["elif", "else"]);
  const branch = actions.branches[1];
  const result = state.update({changes: { from: branch.position, insert: branch.insert }}).state;
  assert.equal(result.doc.toString(), source.replace("    finish()", "    else:\n      pass\n    finish()"));
  assert.equal(result.sliceDoc(branch.from, branch.from + 4), "pass");
});

test("elif goes before the existing else and its placeholder is selected", () => {
  const source = "if ready: work()\nelse: stop()";
  const state = stateFor(source);
  const actions = ifBlockActions(state, { from: 0, to: state.doc.length });
  assert.deepEqual(actions.branches.map(branch => branch.label), ["elif"]);
  const [branch] = actions.branches;
  const result = state.update({changes: { from: branch.position, insert: branch.insert }}).state;
  assert.equal(result.doc.toString(), "if ready: work()\nelif True:\n  pass\nelse: stop()");
  assert.equal(text(result, branch), "True");
});

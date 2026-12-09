import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { python } from "@codemirror/lang-python";
import { pythonStatementRange } from "../src/editor/pythonSyntax.js";

const fixture = readFileSync(new URL("../examples/structure_selection_test.py", import.meta.url), "utf8");
const stateFor = doc => EditorState.create({ doc, extensions: [python()] });
const state = stateFor(fixture);

const cases = [
  ["simple statement", 4, false, 4, 4],
  ["loop header", 5, false, 5, 10],
  ["conditional header", 6, false, 6, 9],
  ["nested assignment", 7, false, 7, 7],
  ["enclosing conditional", 7, true, 6, 9],
  ["enclosing loop", 6, true, 5, 10],
  ["enclosing function", 5, true, 3, 11],
  ["top-level function stays selected", 3, true, 3, 11],
];

for (const [label, tapped, enclosing, start, end] of cases) {
  test(label, () => {
    const range = pythonStatementRange(state, state.doc.line(tapped).from, enclosing);
    assert.ok(range);
    assert.equal(state.doc.lineAt(range.from).number, start);
    assert.equal(state.doc.lineAt(range.to).number, end);
  });
}

test("single tap distinguishes statements separated by a semicolon", () => {
  const marker = fixture.indexOf("adjustment");
  const { from, to } = pythonStatementRange(state, marker);
  assert.equal(state.sliceDoc(from, to), "adjustment = 2");
});

test("blank and comment-only lines have no selection", () => {
  for (const line of [1, 12]) {
    assert.equal(pythonStatementRange(state, state.doc.line(line).from), null);
  }
});

test("an incomplete statement can be skipped while valid neighbors remain selectable", () => {
  const draft = stateFor("x =\ny = 3\n");
  assert.equal(pythonStatementRange(draft, 0), null);
  assert.deepEqual(pythonStatementRange(draft, draft.doc.line(2).from), { from: 4, to: 9 });
});

test("taps on a semicolon and trailing inline comment resolve to nearby code", () => {
  const draft = stateFor("x = 1; y = 2  # result\n");
  const selected = offset => {
    const range = pythonStatementRange(draft, offset);
    return draft.sliceDoc(range.from, range.to);
  };
  assert.equal(selected(5), "x = 1");
  assert.equal(selected(15), "y = 2");
});

test("every tap offset on a for header selects the full loop", () => {
  const draft = stateFor("totals = []\nfor group in groups:\n    totals.append(group)\nprint(totals)\n");
  const header = draft.doc.line(2);
  for (let offset = header.from; offset <= header.to; offset++) {
    assert.deepEqual(pythonStatementRange(draft, offset), { from: header.from, to: draft.doc.line(3).to });
  }
});

test("a complete for header remains selectable while editing its body", () => {
  const draft = stateFor("totals = []\nfor group in groups:\n    total =\n    totals.append(group)\nprint(totals)\n");
  const header = draft.doc.line(2);
  assert.deepEqual(pythonStatementRange(draft, header.from), { from: header.from, to: draft.doc.line(4).to });
  assert.equal(pythonStatementRange(draft, draft.doc.line(3).from), null);
});

test("a for header with missing syntax is not offered as a complete block", () => {
  for (const doc of ["for group in:\n    x = 1\n", "for group in groups\n    x = 1\n", "for group in groups:\nx = 1\n"]) {
    assert.equal(pythonStatementRange(stateFor(doc), 0), null);
  }
});

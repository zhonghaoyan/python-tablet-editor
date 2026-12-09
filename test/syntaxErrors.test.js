import assert from "node:assert/strict";
import test from "node:test";
import { createEditorState } from "../src/editor/createEditor.js";
import { syntaxErrorLineStarts } from "../src/editor/syntaxErrors.js";

function errorLines(state) {
  return syntaxErrorLineStarts(state).map(start => state.doc.lineAt(start).number);
}

test("missing assignment expression is reported on the assignment", () => {
  const state = createEditorState("x =\nprint(1)\n");
  assert.deepEqual(errorLines(state), [1]);
  const fixed = state.update({ changes: { from: 3, insert: " 0" } }).state;
  assert.deepEqual(errorLines(fixed), []);
});

test("incomplete block headers and missing indentation identify the header", () => {
  assert.deepEqual(errorLines(createEditorState("x = 0\nif True\n    print(x)\n")), [2]);
  assert.deepEqual(errorLines(createEditorState("x = 0\nfor i in items:\nprint(i)\n")), [2]);
});

test("separate syntax errors mark separate lines", () => {
  assert.deepEqual(errorLines(createEditorState("x =\nprint(1)\ny =\n")), [1, 3]);
});

test("valid nested Python is not marked", () => {
  assert.deepEqual(errorLines(createEditorState("for i in range(3):\n    if i:\n        print(i)\n")), []);
});

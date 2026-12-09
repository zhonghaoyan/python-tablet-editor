import { syntaxTree } from "@codemirror/language";
import { RangeSet, StateField } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, lineNumberMarkers } from "@codemirror/view";

const errorLine = Decoration.line({
  class: "cm-python-error-line",
  attributes: { title: "Python syntax error" },
});
const errorNumber = new class extends GutterMarker {
  elementClass = "cm-python-error-number";
}();

export function syntaxErrorLineStarts(state, tree = syntaxTree(state)) {
  const starts = new Set();
  tree.iterate({
    enter(node) {
      if (!node.type.isError) return;
      if (node.from === tree.length && tree.length < state.doc.length) return;
      let line = state.doc.lineAt(node.from);
      if (node.from === node.to && node.from === line.from && line.number > 1) {
        do {
          line = state.doc.line(line.number - 1);
        } while (line.number > 1 && !line.text.trim());
      }
      starts.add(line.from);
      return false;
    },
  });
  return [...starts].sort((a, b) => a - b);
}

function collect(state, tree) {
  const positions = syntaxErrorLineStarts(state, tree);
  return {
    tree,
    lines: Decoration.set(positions.map(from => errorLine.range(from))),
    numbers: RangeSet.of(positions.map(from => errorNumber.range(from))),
  };
}

export const syntaxErrors = StateField.define({
  create: state => collect(state, syntaxTree(state)),
  update(value, transaction) {
    const tree = syntaxTree(transaction.state);
    return transaction.docChanged || tree !== value.tree
      ? collect(transaction.state, tree)
      : value;
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.lines),
    lineNumberMarkers.from(field, value => value.numbers),
  ],
});

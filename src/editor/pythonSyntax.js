import { ensureSyntaxTree } from "@codemirror/language";

// Offsets refer to this EditorState snapshot. A null result means parsing
// did not reach the requested offset within the time budget.
export function readPythonSyntax(state, through = state.doc.length) {
  return ensureSyntaxTree(state, through);
}

const statementContainers = new Set(["Script", "Body", "MatchBody", "StatementGroup"]);
const clauseKeywords = new Set(["elif", "else", "except", "finally"]);
const nonStatements = new Set(["Comment", "StatementGroup", ":", ";"]);

function statementAncestors(node) {
  const statements = [];
  for (let current = node; current?.parent; current = current.parent) {
    if (statementContainers.has(current.parent.name) &&
        !nonStatements.has(current.name) && !current.type.isError) {
      statements.push(current);
    }
  }
  return statements;
}

function isCompound(node) {
  return node.name === "DecoratedStatement" ||
    node.getChild("Body") !== null || node.getChild("MatchBody") !== null;
}

function hasReliableBoundaries(target) {
  let broken = false;
  target.cursor().iterate(child => {
    if (child.type.isError) broken = true;
    if (broken) return false;
    if (child.name !== "Body" && child.name !== "MatchBody") return;
    // A valid colon and an identifiable suite give us a block range even while
    // someone is editing a temporarily incomplete statement inside that suite.
    const colon = child.node.firstChild;
    const firstItem = colon?.nextSibling;
    if (colon?.name !== ":" || !firstItem || firstItem.type.isError) broken = true;
    return false;
  });
  return !broken;
}

export function pythonStatementRange(state, position, enclosing = false) {
  const line = state.doc.lineAt(position);
  const first = line.from + line.text.length - line.text.trimStart().length;
  const last = line.from + line.text.trimEnd().length;
  if (first >= last || state.sliceDoc(first, first + 1) === "#") return null;

  const offset = Math.min(Math.max(position, first), last);
  const tree = readPythonSyntax(state);
  if (!tree) return null;
  const node = tree.resolveInner(offset, offset === last ? -1 : 1);
  let statements = node.name === "Comment" ? [] : statementAncestors(node);
  if (!statements.length || node.name === "Comment") {
    // Whitespace, a semicolon, or an inline comment can resolve outside the statement.
    const before = node.name === "Comment" ? node.from : offset;
    const prefix = state.sliceDoc(first, before).trimEnd().replace(/;\s*$/, "").trimEnd();
    if (prefix) statements = statementAncestors(tree.resolveInner(first + prefix.length, -1));
  }
  const target = enclosing === true
    ? statements.slice(1).find(isCompound) ?? statements[0]
    : statements[0];
  if (!target || target.from === target.to) return null;

  // Lezer represents these clause headers and suites as siblings on the
  // compound statement. Select only the clause that begins on this line.
  const keyword = enclosing === "own" && tree.resolveInner(first, 1);
  if (keyword && clauseKeywords.has(keyword.name) && keyword.from === first &&
      keyword.parent?.from === target.from && keyword.parent?.to === target.to) {
    for (let sibling = keyword.nextSibling; sibling; sibling = sibling.nextSibling) {
      if (sibling.type.isError || clauseKeywords.has(sibling.name)) return null;
      if (sibling.name !== "Body") continue;
      if (!hasReliableBoundaries(sibling)) return null;
      return { from: first, to: first + state.sliceDoc(first, sibling.to).trimEnd().length };
    }
    return null;
  }

  if (!hasReliableBoundaries(target)) return null;
  const text = state.sliceDoc(target.from, target.to).trimEnd();
  return { from: target.from, to: target.from + text.length };
}

export function pythonStatementSpan(state, start, end) {
  const first = pythonStatementRange(state, start);
  const last = pythonStatementRange(state, end);
  if (!first || !last) return null;
  const left = first.from <= last.from ? first : last;
  const right = left === first ? last : first;
  // Expand endpoints until they share a statement container.
  const tree = readPythonSyntax(state);
  const chain = range => statementAncestors(tree.resolveInner(range.from, 1));
  const tail = chain(right);
  for (const head of chain(left)) {
    const sibling = tail.find(node =>
      node.parent.from === head.parent.from && node.parent.to === head.parent.to &&
      node.parent.name === head.parent.name);
    if (!sibling) continue;
    const from = Math.min(head.from, sibling.from);
    const to = Math.max(head.to, sibling.to);
    return { from, to: from + state.sliceDoc(from, to).trimEnd().length };
  }
  return { from: Math.min(left.from, right.from), to: Math.max(left.to, right.to) };
}

export function canWrapStatements(state, selection) {
  const selected = state.sliceDoc(selection.from, selection.to);
  const from = selection.from + selected.length - selected.trimStart().length;
  const to = selection.from + selected.trimEnd().length;
  if (from >= to) return false;
  const firstLine = state.doc.lineAt(from);
  if (state.sliceDoc(firstLine.from, from).trim()) return false;
  // A line selection may include an inline comment after the final statement.
  const statements = pythonStatementSpan(state, from, to - 1);
  if (!statements || statements.from !== from || statements.to > to) return false;
  const remaining = state.sliceDoc(statements.to, state.doc.lineAt(to).to);
  return /^[ \t]*(?:#.*)?$/.test(remaining);
}

import { indentUnit } from "@codemirror/language";
import { readPythonSyntax } from "./pythonSyntax.js";

const comparisonOperators = ["<", "<=", ">", ">=", "==", "!="];
const conditionKeywords = new Set(["if", "elif", "while"]);
const tokenNames = new Set([
  "VariableName", "PropertyName", "Number", "String", "FormatString",
  "Boolean", "None", "CompareOp", "ArithOp", "BitOp", "UpdateOp",
  "and", "or", "not", "is", "in",
]);

function isElement(node) {
  return !node.type.isError && (tokenNames.has(node.name) ||
    /(?:Expression|Statement|Definition)$/.test(node.name) ||
    node.name === "ArgList" || node.name === "ParamList");
}

function rangeOf(state, node) {
  return { from: node.from, to: node.from + state.sliceDoc(node.from, node.to).trimEnd().length };
}

export function selectElementAt(state, position) {
  if (!state.doc.lineAt(position).text.trim()) return null;
  const tree = readPythonSyntax(state, position);
  if (!tree) return null;
  const left = tree.resolveInner(position, -1);
  const right = tree.resolveInner(position, 1);
  // A caret immediately after an operator belongs to that operator.
  for (const node of [left, right]) {
    if (node.name === "CompareOp" || node.name === "ArithOp" ||
        node.name === "BitOp" || node.name === "UpdateOp") return rangeOf(state, node);
  }
  for (let node = right, other = left; node || other; node = node?.parent, other = other?.parent) {
    for (const candidate of [node, other]) {
      if (candidate && candidate.to > candidate.from && isElement(candidate)) return rangeOf(state, candidate);
    }
  }
  return null;
}

function trimmedRange(state, range) {
  const text = state.sliceDoc(range.from, range.to);
  return { from: range.from + text.length - text.trimStart().length, to: range.from + text.trimEnd().length };
}

export function selectParentOf(state, selection) {
  const { from, to } = trimmedRange(state, selection);
  if (from >= to) return null;
  const tree = readPythonSyntax(state, to);
  for (let node = tree?.resolveInner(from, 1); node; node = node.parent) {
    if (node.type.isError || !node.name.endsWith("Expression")) continue;
    const range = rangeOf(state, node);
    if (range.from <= from && range.to >= to && (range.from < from || range.to > to)) return range;
  }
  return null;
}

export function contextualEdit(state, selection) {
  const { from, to } = trimmedRange(state, selection);
  if (from >= to) return null;
  const tree = readPythonSyntax(state, to);
  const text = state.sliceDoc(from, to);
  for (let node = tree?.resolveInner(from, 1); node && node.from <= from && node.to <= to; node = node.parent) {
    if (node.from !== from || node.to !== to || node.type.isError) continue;
    if (node.name === "CompareOp" && comparisonOperators.includes(text)) {
      return { from, to, comparisons: comparisonOperators.filter(operator => operator !== text) };
    }
    const keyword = node.prevSibling?.name;
    if (!conditionKeywords.has(keyword) ||
        !["IfStatement", "WhileStatement"].includes(node.parent?.name) ||
        node.nextSibling?.name !== "Body") continue;
    const first = node.firstChild;
    const argument = first?.name === "not" ? first.nextSibling : null;
    const simple = tokenNames.has(node.name) ||
      ["CallExpression", "MemberExpression", "ParenthesizedExpression"].includes(node.name);
    const replacement = argument
      ? state.sliceDoc(argument.from, argument.to)
      : simple ? `not ${text}` : `not (${text})`;
    return { from, to, replacement };
  }
  return null;
}

export function ifBlockActions(state, selection) {
  const { from, to } = trimmedRange(state, selection);
  if (from >= to) return null;
  let block = readPythonSyntax(state, to)?.resolveInner(from, 1);
  while (block && block.name !== "IfStatement") block = block.parent;
  if (!block || block.from !== from || rangeOf(state, block).to !== to) return null;

  const condition = block.firstChild?.nextSibling;
  if (!condition || condition.type.isError || condition.nextSibling?.name !== "Body") return null;
  return {
    condition: rangeOf(state, condition),
    branches: (block.getChild("else") ? ["elif"] : ["elif", "else"])
      .map(label => ({ label, ...ifBranchEdit(state, block, to, label) })),
  };
}

function ifBranchEdit(state, statement, to, branch) {
  const header = state.doc.lineAt(statement.from);
  const indentation = header.text.match(/^[ 	]*/)[0];
  const elseKeyword = statement.getChild("else");
  const suite = statement.getChild("Body");
  let firstItem = suite.firstChild?.nextSibling;
  while (firstItem?.name === "Comment") firstItem = firstItem.nextSibling;
  const bodyLine = firstItem && state.doc.lineAt(firstItem.from);
  const bodyIndentation = bodyLine && bodyLine.number > header.number
    ? bodyLine.text.match(/^[ 	]*/)[0]
    : indentation + state.facet(indentUnit);

  const beforeElse = branch === "elif" && elseKeyword;
  const position = beforeElse ? state.doc.lineAt(elseKeyword.from).from : state.doc.lineAt(to).to;
  const start = (beforeElse ? "" : "\n") + indentation;
  const template = branch === "elif" ? "elif True:" : "else:";
  const insert = start + template + "\n" + bodyIndentation + "pass" + (beforeElse ? "\n" : "");
  const placeholder = position + (branch === "elif" ? start.length + "elif ".length : insert.length - "pass".length);
  return { position, insert, from: placeholder, to: placeholder + (branch === "elif" ? "True".length : 0) };
}

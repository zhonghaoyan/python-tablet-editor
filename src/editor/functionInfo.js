import { readPythonSyntax } from "./pythonSyntax.js";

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

function definitionInfo(state, node) {
  const name = node.getChild("VariableName");
  const body = node.getChild("Body");
  if (!name || !body) return null;
  let first = body.firstChild?.nextSibling;
  while (first?.name === "Comment") first = first.nextSibling;
  const statement = first?.name === "StatementGroup" ? first.firstChild : first;
  const literal = statement?.name === "ExpressionStatement" ? statement.firstChild : null;
  const doc = literal?.name === "String" && literal.from === statement.from && literal.to === statement.to
    ? state.sliceDoc(literal.from, literal.to).replace(/^[ru]?("""|'''|"|')([\s\S]*)\1$/i, "$2").trim()
    : "";
  return [state.sliceDoc(node.from, body.from).trim(), doc || "Function defined in this file."];
}

export function describeFunction(state, name) {
  const root = readPythonSyntax(state)?.topNode;
  let definition;
  for (let node = root?.firstChild; node; node = node.nextSibling) {
    const candidate = node.name === "DecoratedStatement" ? node.getChild("FunctionDefinition") : node;
    if (candidate?.name !== "FunctionDefinition") continue;
    const id = candidate.getChild("VariableName");
    if (id && state.sliceDoc(id.from, id.to) === name) definition = candidate;
  }
  return (definition && definitionInfo(state, definition)) ??
    (Object.hasOwn(builtins, name) ? builtins[name] : null);
}

export function selectedFunctionInfo(state, selection) {
  const selected = state.sliceDoc(selection.from, selection.to);
  const from = selection.from + selected.length - selected.trimStart().length;
  const to = selection.from + selected.trimEnd().length;
  if (from >= to) return null;
  const matches = node => node && node.from === from &&
    node.from + state.sliceDoc(node.from, node.to).trimEnd().length === to;
  for (let node = readPythonSyntax(state, to)?.resolveInner(from, 1); node; node = node.parent) {
    const definition = node.name === "DecoratedStatement" ? node.getChild("FunctionDefinition") : node;
    if (definition?.name === "FunctionDefinition" &&
        (matches(node) || matches(definition.getChild("VariableName")))) {
      return definitionInfo(state, definition);
    }
    if (node.name !== "CallExpression") continue;
    const callee = node.firstChild;
    const member = callee?.name === "MemberExpression" && callee.lastChild?.name === "PropertyName"
      ? callee.lastChild : null;
    if (!matches(node) && !matches(callee) && !matches(member)) continue;
    const name = state.sliceDoc(callee.from, callee.to);
    return (callee.name === "VariableName" ? describeFunction(state, name) : null) ??
      [state.sliceDoc(node.from, node.to), "Function signature and documentation are unavailable in this file."];
  }
  return null;
}

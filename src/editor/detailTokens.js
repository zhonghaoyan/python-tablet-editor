import { readPythonSyntax } from "./pythonSyntax.js";

const operatorGroups = {
  ArithOp: ["+", "-", "*", "/", "//", "%", "**", "@"],
  CompareOp: ["<", "<=", ">", ">=", "==", "!="],
  UpdateOp: ["+=", "-=", "*=", "/=", "//=", "%=", "**=", "@=", "&=", "|=", "^=", "<<=", ">>="],
  BitOp: ["&", "|", "^", "<<", ">>"],
  and: ["and", "or"],
  or: ["and", "or"],
};

const keywords = new Set(
  "False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" ")
);

export function validIdentifier(text) {
  return /^[_\p{XID_Start}][_\p{XID_Continue}]*$/u.test(text) &&
    !keywords.has(text.normalize("NFKC"));
}

export function detailTokens(state, range) {
  const tree = readPythonSyntax(state, range.to);
  const items = [];
  tree?.iterate({
    from: range.from,
    to: range.to,
    enter(node) {
      if (node.from < range.from || node.to > range.to) return;
      const text = state.sliceDoc(node.from, node.to);
      let operators = Object.hasOwn(operatorGroups, node.name) ? operatorGroups[node.name] : null;
      if (node.name === "ArithOp" && node.node.parent?.name === "UnaryExpression") {
        operators = ["+", "-"];
      }
      if (operators?.includes(text)) {
        items.push({ from: node.from, to: node.to, text, operators });
        return false;
      }
      if (node.name !== "VariableName" && node.name !== "PropertyName") return;
      const parameter = node.node.parent?.name === "ParamList" &&
        ["(", ",", "*", "**"].includes(node.node.prevSibling?.name);
      items.push({
        from: node.from, to: node.to, text,
        label: parameter ? "Parameter name" : node.name === "PropertyName" ? "Attribute name" : "Name",
      });
      return false;
    },
  });
  return items;
}

export function parameterSwap(state, item, direction) {
  const tree = readPythonSyntax(state, item.to);
  const name = tree?.resolveInner(item.from, 1);
  const list = name?.parent;
  if (list?.name !== "ParamList") return null;
  const groups = [];
  let nodes = [];
  for (let child = list.firstChild; child; child = child.nextSibling) {
    if (child.name === "(") continue;
    if (child.name === "," || child.name === ")") {
      if (nodes.length) groups.push(nodes);
      nodes = [];
    } else {
      nodes.push(child);
    }
  }
  const index = groups.findIndex(group => group[0].from === item.from);
  const current = groups[index];
  const neighbor = groups[index + direction];
  const allowed = group => group?.[0].name === "VariableName" &&
    !group.some(node => node.name === "Comment" || node.type.isError);
  const hasDefault = group => group.some(node => node.name === "AssignOp");
  if (index < 0 || !allowed(current) || !allowed(neighbor) ||
      hasDefault(current) !== hasDefault(neighbor)) return null;
  const ordered = direction < 0 ? [neighbor, current] : [current, neighbor];
  const [a, b] = ordered.map(group => ({ from: group[0].from, to: group.at(-1).to }));
  const gap = state.sliceDoc(a.to, b.from);
  if (!/^\s*,\s*$/.test(gap)) return null;
  return { from: a.from, to: b.to, insert: state.sliceDoc(b.from, b.to) + gap + state.sliceDoc(a.from, a.to) };
}

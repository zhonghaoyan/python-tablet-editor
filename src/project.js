const STORAGE_KEY = "python-tablet-editor.project.v1";

export function loadProject(sample, reportError, structureTest) {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    reportError("Saved files could not be loaded.");
  }
  const entries = [{ id: "main", parent: null, type: "file", name: "main.py", content: sample }];
  if (structureTest) {
    entries.push({
      id: "structure-test", parent: null, type: "file",
      name: "structure_selection_test.py", content: structureTest,
    });
  }
  return { entries, active: "main" };
}

export function saveProject(project, reportError) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    reportError("");
  } catch {
    reportError("Changes could not be saved in this browser.");
  }
}

export function childrenOf(entries, parent) {
  return entries.filter(entry => entry.parent === parent).sort((a, b) =>
    Number(b.type === "folder") - Number(a.type === "folder") || a.name.localeCompare(b.name)
  );
}

export function contains(entries, ancestor, id) {
  while (id !== null) {
    if (id === ancestor) return true;
    id = entries.find(entry => entry.id === id)?.parent ?? null;
  }
  return false;
}

export function entryPath(entries, entry) {
  const parent = entries.find(candidate => candidate.id === entry.parent);
  return parent ? `${entryPath(entries, parent)}/${entry.name}` : entry.name;
}

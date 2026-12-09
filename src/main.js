import { editorIcon, mountEditorIcons } from "./icons.js";
import { installCommandMenu } from "./editor/commandMenu.js";
import { commentSelection, createCodeActions } from "./editor/codeActions.js";
import { keyboardProxy } from "./editor/keyboardInput.js";
import { installInputAssist } from "./editor/inputAssist.js";
import { undo, redo, undoDepth, redoDepth } from "@codemirror/commands";
import { createPythonRunner } from "./editor/pythonRunner.js";
import { EditorView } from "@codemirror/view";
import { createEditor, createEditorState } from "./editor/createEditor.js";
import { loadProject, saveProject, childrenOf, contains, entryPath } from "./project.js";
import { installProjectDrag } from "./projectDrag.js";
import { createDetailsPanel } from "./editor/detailsPanel.js";
import { activeSelection, isMenuInputLocked, structureSelection } from "./editor/structureSelection.js";
import structureTest from "../examples/structure_selection_test.py?raw";
import sample from "./sample.py?raw";
import "./style.css";

const element = id => document.getElementById(id);
mountEditorIcons(document);
const reportError = message => { element("storage-status").textContent = message; };
const project = loadProject(sample, reportError, structureTest);
const states = new Map();
const expanded = new Set();
let selected = null;
let rootExpanded = true;
let pendingAction;
let menuEntry = null;

const useKeyboardProxy = new URLSearchParams(window.location.search).get("input") === "proxy";
const editorExtensions = [structureSelection, useKeyboardProxy ? keyboardProxy : [], EditorView.updateListener.of(update => {
  refreshEditorButtons(update.state);
  inputAssist.refresh(update.state, Boolean(project.active));
  details.refresh(update.state, Boolean(project.active));
  if (!update.docChanged) return;
  const entry = findEntry(project.active);
  if (!entry) return;
  entry.content = update.state.doc.toString();
  persist();
})];
const editor = createEditor({ parent: element("editor"), doc: "", extensions: editorExtensions });

const findEntry = id => project.entries.find(entry => entry.id === id);
const persist = () => saveProject(project, reportError);
project.openTabs = [...new Set(project.openTabs ?? [project.active])]
  .filter(id => findEntry(id)?.type === "file");

const runner = createPythonRunner({
  button: element("run-file"),
  panel: element("run-panel"),
  output: element("run-output"),
  status: element("run-status"),
  close: element("close-output"),
  getFile() {
    const entry = findEntry(project.active);
    return entry && { name: entry.name, code: editor.state.doc.toString() };
  },
});

const details = createDetailsPanel({
  view: editor,
  button: element("toggle-details"),
  panel: element("details-panel"),
  close: element("close-details"),
  summary: element("details-summary"),
  list: element("detail-items"),
  form: element("detail-form"),
  label: element("detail-label"),
  name: element("detail-name"),
  operator: element("detail-operator"),
  error: element("detail-error"),
  up: element("parameter-up"),
  down: element("parameter-down"),
});

const inputAssist = installInputAssist({
  view: editor,
  symbols: element("symbol-keys"),
  context: element("input-context"),
  hint: element("input-hint"),
});
const codeStatus = element("code-status");
const codeAction = createCodeActions(editor, message => { codeStatus.textContent = message; });
const commands = installCommandMenu({
  view: editor,
  action: codeAction,
  menu: element("code-menu"),
  caret: element("insertion-caret"),
  status: codeStatus,
  details: element("toggle-details"),
});
for (const action of ["copy", "cut", "paste"]) {
  const button = element(`${action}-code`);
  button.addEventListener("pointerdown", event => event.preventDefault());
  button.addEventListener("click", () => {
    if (!button.disabled && !isMenuInputLocked(editor)) void codeAction(action);
  });
}
element("comment-code").addEventListener("click", () => commentSelection(editor));
if (window.visualViewport) {
  const sizeWorkspace = () => {
    document.documentElement.style.setProperty("--workspace-height", `${window.visualViewport.height}px`);
  };
  window.visualViewport.addEventListener("resize", sizeWorkspace);
  sizeWorkspace();
}

function refreshEditorButtons(state) {
  element("undo-edit").disabled = !project.active || undoDepth(state) === 0;
  element("redo-edit").disabled = !project.active || redoDepth(state) === 0;
  const hasSelection = Boolean(project.active) && !activeSelection(state).empty;
  element("copy-code").disabled = !hasSelection;
  element("cut-code").disabled = !hasSelection;
  element("paste-code").disabled = !project.active;
}

element("undo-edit").addEventListener("click", () => undo(editor));
element("redo-edit").addEventListener("click", () => redo(editor));
function showFile(id) {
  commands.cancel();
  const previous = project.active;
  if (findEntry(previous) && !element("editor").hidden && editor.state !== initialState) {
    states.set(previous, editor.state);
  }
  const entry = findEntry(id);
  project.active = entry?.id ?? null;
  if (entry) {
    editor.setState(states.get(id) ?? createEditorState(entry.content, editorExtensions));
    for (let folder = findEntry(entry.parent); folder; folder = findEntry(folder.parent)) {
      expanded.add(folder.id);
    }
  }
  element("editor").hidden = !entry;
  element("empty-editor").hidden = Boolean(entry);
  refreshEditorButtons(editor.state);
  inputAssist.refresh(editor.state, Boolean(entry));
  element("comment-code").disabled = !entry;
  details.refresh(editor.state, Boolean(entry));
  runner.refresh();
}

const initialState = editor.state;

function openFile(id) {
  if (!findEntry(id)) return;
  if (!project.openTabs.includes(id)) project.openTabs.push(id);
  if (project.active !== id || editor.state === initialState) showFile(id);
}

function closeTab(id) {
  const index = project.openTabs.indexOf(id);
  project.openTabs.splice(index, 1);
  if (project.active === id) {
    showFile(project.openTabs[index] ?? project.openTabs[index - 1]);
  }
  persist();
  renderTabs();
  renderTree();
  (element(`tab-${project.active}`) ?? element("toggle-project")).focus();
}

function renderTabs() {
  const tabs = element("file-tabs");
  tabs.hidden = project.openTabs.length === 0;
  tabs.replaceChildren();
  for (const id of project.openTabs) {
    const entry = findEntry(id);
    const tab = document.createElement("div");
    tab.className = "file-tab";
    const active = id === project.active;
    tab.classList.toggle("current-tab", active);
    const activate = button(entry.name, () => {
      openFile(id);
      selected = id;
      persist();
      renderTabs();
      renderTree();
      element(`tab-${id}`).focus();
    }, "tab-label");
    activate.id = `tab-${id}`;
    activate.title = entryPath(project.entries, entry);
    if (active) activate.setAttribute("aria-current", "true");
    const close = button("", () => closeTab(id), "tab-close");
    close.append(editorIcon("X", 15));
    close.title = "Close file";
    close.setAttribute("aria-label", `Close ${entry.name}`);
    tab.append(activate, close);
    tabs.append(tab);
  }
  element(`tab-${project.active}`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function setSidebar(open) {
  element("toggle-project").setAttribute("aria-expanded", String(open));
  element("project").inert = !open;
  element("project-scrim").hidden = !open;
  document.querySelector(".workspace").classList.toggle("project-open", open);
  if (!open) {
    closeEntryMenu();
    element("toggle-project").focus();
  }
}

function button(label, action, className) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = label;
  control.className = className;
  control.addEventListener("click", action);
  return control;
}

function creationFolder() {
  const entry = findEntry(selected);
  return entry?.type === "folder" ? entry.id : entry?.parent ?? null;
}

function renderTree() {
  const tree = element("file-tree");
  tree.replaceChildren();
  tree.hidden = !rootExpanded;
  const root = element("project-root");
  root.setAttribute("aria-expanded", String(rootExpanded));
  root.setAttribute("aria-pressed", String(selected === null));
  root.querySelector(".entry-chevron").replaceChildren(editorIcon(rootExpanded ? "ChevronDown" : "ChevronRight", 15));
  if (rootExpanded) appendEntries(tree, null);
}

function appendEntries(list, parent) {
  for (const entry of childrenOf(project.entries, parent)) {
    const item = document.createElement("li");
    const row = document.createElement("div");
    row.className = "entry-row";
    const folder = entry.type === "folder";
    const isOpen = expanded.has(entry.id);
    if (folder) row.dataset.folder = entry.id;

    const select = button(entry.name, () => {
      selected = entry.id;
      if (folder) {
        if (isOpen) expanded.delete(entry.id);
        else expanded.add(entry.id);
      }
      if (!folder) {
        openFile(entry.id);
        persist();
        renderTabs();
        if (window.matchMedia("(max-width: 47.99rem)").matches) setSidebar(false);
      }
      renderTree();
      if (!element("project").inert) element(select.id)?.focus();
    }, "entry-select");
    select.id = `entry-${entry.id}`;
    select.dataset.entry = entry.id;
    select.title = entry.name;
    select.setAttribute("aria-pressed", String(selected === entry.id));
    if (!folder && project.active === entry.id) select.setAttribute("aria-current", "true");
    const icon = editorIcon(folder ? (isOpen ? "FolderOpen" : "FolderClosed") : "FileCode", 17);
    icon.classList.add(folder ? "folder-icon" : "file-icon");
    const name = document.createElement("span");
    name.className = "entry-name";
    name.textContent = entry.name;
    select.replaceChildren(icon, name);
    if (folder) {
      select.setAttribute("aria-expanded", String(isOpen));
      const chevron = document.createElement("span");
      chevron.className = "entry-chevron";
      chevron.setAttribute("aria-hidden", "true");
      chevron.append(editorIcon(isOpen ? "ChevronDown" : "ChevronRight", 15));
      select.append(chevron);
    }
    select.addEventListener("keydown", event => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      const bounds = select.getBoundingClientRect();
      openEntryMenu(select, bounds.bottom - 1);
      element("rename-entry").focus();
    });
    row.append(select);
    item.append(row);

    if (folder && isOpen) {
      const nested = document.createElement("ul");
      appendEntries(nested, entry.id);
      item.append(nested);
    }
    list.append(item);
  }
}

function moveError(entry, parent) {
  if (parent !== null && (findEntry(parent)?.type !== "folder" ||
      contains(project.entries, entry.id, parent))) {
    return "A folder cannot be moved into itself or one of its subfolders.";
  }
  if (project.entries.some(item =>
    item.id !== entry.id && item.parent === parent && item.name === entry.name)) {
    return "This folder already contains that name.";
  }
  return "";
}

function revealFolder(id) {
  rootExpanded = true;
  for (let folder = findEntry(id); folder; folder = findEntry(folder.parent)) {
    expanded.add(folder.id);
  }
}

function dropEntry(id, parent) {
  const entry = findEntry(id);
  if (!entry || entry.parent === parent || moveError(entry, parent)) return;
  entry.parent = parent;
  selected = id;
  revealFolder(parent);
  persist();
  renderTabs();
  renderTree();
  showProjectStatus(`Moved ${entry.name} to ${parent === null ? "Project root" : entryPath(project.entries, findEntry(parent))}.`);
}

function showProjectStatus(message) {
  const status = element("project-status");
  status.hidden = !message;
  status.textContent = message;
}

function showDialog(action, entry) {
  pendingAction = { action, entry };
  const namesEntry = action === "New file" || action === "New folder" || action === "Rename";
  const movesEntry = action === "Move";
  element("dialog-title").textContent = action;
  element("confirm-action").textContent = namesEntry && !entry ? "Create" : action;
  element("dialog-error").textContent = "";
  element("name-field").hidden = !namesEntry;
  element("destination-field").hidden = !movesEntry;
  element("entry-name").value = entry?.name ?? "";
  const destination = creationFolder();
  const message = element("dialog-message");
  message.textContent = entry ? entryPath(project.entries, entry) : "In " +
    (destination === null ? "Project root" : entryPath(project.entries, findEntry(destination)));
  if (action === "Delete") {
    message.textContent = entry.type === "folder"
      ? `Delete “${entry.name}” and all its contents?`
      : `Delete “${entry.name}”?`;
  }
  if (movesEntry) {
    const select = element("entry-destination");
    select.replaceChildren(new Option("Project root", ""));
    for (const folder of project.entries.filter(item => item.type === "folder")) {
      if (!contains(project.entries, entry.id, folder.id)) {
        select.add(new Option(entryPath(project.entries, folder), folder.id));
      }
    }
    select.value = entry.parent ?? "";
  }
  element("file-dialog").showModal();
  if (namesEntry) element("entry-name").select();
  if (action === "Delete") element("cancel-action").focus();
}

element("file-form").addEventListener("submit", event => {
  event.preventDefault();
  const { action, entry } = pendingAction;
  if (action === "Delete") {
    const removed = new Set(project.entries.filter(item =>
      contains(project.entries, entry.id, item.id)).map(item => item.id));
    project.entries = project.entries.filter(item => !removed.has(item.id));
    for (const id of removed) {
      states.delete(id);
      expanded.delete(id);
    }
    if (removed.has(selected)) selected = entry.parent;
    const activeIndex = project.openTabs.indexOf(project.active);
    const next = project.openTabs.slice(activeIndex + 1).find(id => !removed.has(id))
      ?? project.openTabs.slice(0, Math.max(0, activeIndex)).reverse().find(id => !removed.has(id));
    project.openTabs = project.openTabs.filter(id => !removed.has(id));
    if (removed.has(project.active)) showFile(next);
  } else {
    const parent = action === "Move" ? element("entry-destination").value || null :
      entry ? entry.parent : creationFolder();
    let name = action === "Move" ? entry.name : element("entry-name").value.trim();
    if (action === "New file" && name && !name.includes(".")) name += ".py";
    if (!name || name === "." || name === ".." || /[/\\]/.test(name)) {
      element("dialog-error").textContent = "Enter a valid name without slashes.";
      return;
    }
    if (project.entries.some(item =>
      item.id !== entry?.id && item.parent === parent && item.name === name)) {
      element("dialog-error").textContent = "This folder already contains that name.";
      return;
    }
    if (action === "Move") {
      const error = moveError(entry, parent);
      if (error) {
        element("dialog-error").textContent = error;
        return;
      }
    }
    if (entry) {
      entry.name = name;
      entry.parent = parent;
    } else {
      const type = action === "New file" ? "file" : "folder";
      const item = { id: crypto.randomUUID?.() ?? String(crypto.getRandomValues(new Uint32Array(4))), parent, name, type };
      project.entries.push(item);
      selected = item.id;
      if (type === "file") {
        item.content = "";
        openFile(item.id);
      }
    }
    revealFolder(parent);
  }
  persist();
  renderTabs();
  renderTree();
  element("file-dialog").close();
  (element(`entry-${selected}`) ?? element("project-root")).focus();
});

element("toggle-project").addEventListener("click", () => {
  setSidebar(element("project").inert);
});
for (const id of ["close-project", "project-scrim"]) {
  element(id).addEventListener("click", () => setSidebar(false));
}
element("cancel-action").addEventListener("click", () => element("file-dialog").close());
element("new-file").addEventListener("click", () => showDialog("New file"));
element("new-folder").addEventListener("click", () => showDialog("New folder"));
element("project-root").addEventListener("click", () => {
  selected = null;
  rootExpanded = !rootExpanded;
  renderTree();
});

function openEntryMenu(source, y) {
  const menu = element("entry-menu");
  const bounds = source.getBoundingClientRect();
  const panel = element("project").getBoundingClientRect();
  menuEntry = source.dataset.entry;
  selected = menuEntry;
  for (const button of element("project-scroll").querySelectorAll(".entry-select")) {
    button.setAttribute("aria-pressed", String(button === source));
  }
  menu.hidden = false;
  const left = Math.max(4, Math.min(panel.right - menu.offsetWidth - 8, innerWidth - menu.offsetWidth - 4));
  const below = Math.max(bounds.bottom + 5, y + 8);
  const above = Math.min(bounds.top - 5, y - 8) - menu.offsetHeight;
  const top = below + menu.offsetHeight <= innerHeight - 4 ? below : Math.max(4, above);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  return menu.getBoundingClientRect();
}

function closeEntryMenu() {
  element("entry-menu").hidden = true;
  menuEntry = null;
}

for (const [id, action] of [
  ["rename-entry", "Rename"], ["delete-entry", "Delete"], ["move-entry", "Move"],
]) {
  element(id).addEventListener("click", () => {
    const entry = findEntry(menuEntry);
    closeEntryMenu();
    if (entry) {
      element(`entry-${entry.id}`)?.focus();
      showDialog(action, entry);
    }
  });
}
function dismissOutsideMenu(event) {
  if (!element("entry-menu").contains(event.target)) closeEntryMenu();
}
document.addEventListener("pointerdown", dismissOutsideMenu, true);
document.addEventListener("touchstart", dismissOutsideMenu, { capture: true, passive: true });
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !menuEntry) return;
  const source = element(`entry-${menuEntry}`);
  closeEntryMenu();
  source?.focus();
});
element("project-scroll").addEventListener("scroll", closeEntryMenu);
window.addEventListener("resize", closeEntryMenu);

installProjectDrag(element("project-scroll"), {
  openMenu: openEntryMenu,
  closeMenu: closeEntryMenu,
  canMove(id, parent) {
    const entry = findEntry(id);
    return Boolean(entry && entry.parent !== parent && !moveError(entry, parent));
  },
  move: dropEntry,
  announce: showProjectStatus,
});

showFile(project.openTabs.includes(project.active) ? project.active : project.openTabs[0]);
selected = project.active;
renderTabs();
renderTree();

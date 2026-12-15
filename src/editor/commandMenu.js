import { editorIcon } from "../icons.js";
import { indentStatements, moveStatement, templateEdit, templates } from "./codeActions.js";
import { activeSelection, editorHasFocus, lockMenuInput, setStatementRange, touchSelectionSpec } from "./structureSelection.js";
import { contextualEdit, selectElementAt, selectParentOf } from "./contextSelection.js";
import { selectedFunctionInfo } from "./functionInfo.js";
import { canWrapStatements } from "./pythonSyntax.js";
import { commandFan, sectorAt, sectorPath, polar, barAt, OUTER, PRIMARY_FAN_OUTER, SUBMENU_CENTER_RADIUS } from "./fanGeometry.js";

const icons = {
  Move: "Move", Ref: "BookOpen",
  "Expand selection": "ExpandSelection", Add: "GitBranch", Wrap: "GitBranch",
};

const primaryBand = { inner: 36, outer: PRIMARY_FAN_OUTER };
const MENU_HIT_SLOP = 5;
const PRIMARY_DELAY_MS = 200;

export function installCommandMenu({ view, menu, caret, openReference, status }) {
  let insertion = null;
  let held = false;
  let center;
  let primaryLayout;
  let primary = [];
  let secondary = [];
  let branch = null;
  let active = null;
  let backButton;
  let drawing;
  let pendingSector = null;
  let pendingTimer;
  let dwellRing;
  let pointer;
  const notify = message => { status.textContent = message; };

  function close() {
    clearPending();
    menu.hidden = true;
    held = false;
    lockMenuInput(view, false);
    branch = null;
    active = null;
    secondary = [];
  }

  function cancel() {
    close();
    caret.hidden = true;
    insertion = null;
  }

  function drawIcons(sectors, inner, outerRadius) {
    if (!sectors.length) return;
    const radius = (inner + outerRadius) / 2;
    const ns = "http://www.w3.org/2000/svg";
    for (const [index, sector] of sectors.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.title = sector.label;
      button.setAttribute("aria-label", sector.label);
      const icon = icons[sector.label];
      if (icon) {
        button.append(editorIcon(icon, menu.classList.contains("fan-compact") ? 16 : 20));
      } else {
        const label = document.createElement("span");
        label.className = "fan-label";
        label.textContent = sector.shortLabel ?? (sector.label === "if/else" ? "if/\nelse" : sector.label);
        button.append(label);
      }
      [sector.x, sector.y] = polar(radius, (sector.start + sector.end) / 2);
      sector.button = button;
      button.style.left = `${sector.x + primaryLayout.offsetX}px`;
      button.style.top = `${sector.y + primaryLayout.offsetY}px`;
      button.style.setProperty("--fan-enter-x", `${-sector.x}px`);
      button.style.setProperty("--fan-enter-y", `${-sector.y}px`);
      button.style.setProperty("--fan-enter-delay", `${index * 9}ms`);
      if (sector.children) button.setAttribute("aria-expanded", "false");
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", sectorPath(sector, inner, outerRadius));
      path.setAttribute("class", "fan-sector");
      path.style.transformOrigin = `${OUTER}px ${OUTER}px`;
      path.style.setProperty("--fan-enter-delay", `${index * 9}ms`);
      sector.path = path;
      drawing.append(path);
      menu.append(button);
    }
  }

  function paint() {
    for (const sector of [...primary, ...secondary]) {
      sector.button.classList.toggle("fan-active", sector === active || sector === branch);
      if (sector.path) {
        sector.button.hidden = Boolean(branch);
        sector.path.classList.toggle("fan-active", sector === active);
      }
      if (sector.children) sector.button.setAttribute("aria-expanded", String(sector === branch));
    }
  }

  function selectBranch(sector) {
    for (const item of secondary) item.button.remove();
    branch = sector;
    backButton.hidden = !branch;
    secondary = sector?.bars ?? [];
    for (const [index, item] of secondary.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "fan-text-bar";
      button.textContent = item.label;
      button.setAttribute("aria-label", item.label);
      button.style.width = `${item.width}px`;
      button.style.height = `${item.height}px`;
      button.style.left = `${item.x}px`;
      button.style.top = `${item.y}px`;
      button.style.setProperty("--fan-enter-x", `${-item.x}px`);
      button.style.setProperty("--fan-enter-y", `${-item.y}px`);
      button.style.setProperty("--fan-enter-delay", `${index * 7}ms`);
      item.button = button;
      menu.append(button);
    }
    menu.classList.toggle("fan-expanded", Boolean(branch));
    paint();
  }

  function execute(sector) {
    close();
    sector.run();
  }

  function templateEntries(wrap, target = null) {
    return Object.keys(templates).map(label => ({ label, run() {
      if (!templateEdit(view, label, wrap, target)) notify("Select text to wrap.");
    } }));
  }

  function startMove() {
    close();
    caret.hidden = true;
    insertion = null;
    notify("Drop at the insertion caret.");
  }

  function commandItems(target) {
    const state = view.state;
    const selection = activeSelection(state);
    const range = selection.empty
      ? selectElementAt(state, editorHasFocus(view) ? selection.head : target ?? selection.head)
      : selectParentOf(state, selection);
    const select = range ? [{
      label: "Expand selection",
      run: () => setStatementRange(view, range),
    }] : [];
    const wrap = !selection.empty && canWrapStatements(state, selection);
    const insertion = selection.empty && !editorHasFocus(view)
      ? target ?? selection.head
      : selection.from;
    const structure = [{ label: wrap ? "Wrap" : "Add",
      children: wrap ? templateEntries(true) : templateEntries(false, insertion) }];
    if (selection.empty) return [...structure, ...select];

    const items = [
      ...structure,
      ...select,
      { label: "Move", run: startMove },
    ];
    if (selectedFunctionInfo(state, selection)) items.push({ label: "Ref", run: openReference });
    const edit = contextualEdit(state, selection);
    if (edit) {
      const replace = insert => view.dispatch({
        changes: { from: edit.from, to: edit.to, insert },
        ...touchSelectionSpec(edit.from, edit.from + insert.length),
        userEvent: "input.structure",
      });
      if (edit.comparisons) {
        items.push({ label: "Comparison", shortLabel: "Compare",
          children: edit.comparisons.map(label => ({ label, run: () => replace(label) })) });
      } else {
        items.push({ label: "Negate condition", shortLabel: "not()",
          run: () => replace(edit.replacement) });
      }
    }
    return items;
  }

  function getEditorBounds() {
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const scroller = view.scrollDOM;
    const rect = scroller.getBoundingClientRect();
    const editorLeft = rect.left + scroller.clientLeft;
    const editorTop = rect.top + scroller.clientTop;
    const left = Math.max(editorLeft, viewportLeft);
    const top = Math.max(editorTop, viewportTop);
    const right = Math.min(editorLeft + (scroller.clientWidth || rect.width),
      viewportLeft + (viewport?.width ?? window.innerWidth));
    const bottom = Math.min(editorTop + (scroller.clientHeight || rect.height),
      viewportTop + (viewport?.height ?? window.innerHeight));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function openHeld(position) {
    const bounds = getEditorBounds();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    clearPending();
    center = position;
    held = true;
    branch = null;
    active = null;
    secondary = [];
    const items = commandItems(position.target);
    const { layout, sectors } = commandFan(items, center, bounds, (primaryBand.inner + primaryBand.outer) / 2);
    primary = sectors;
    primaryLayout = layout;
    menu.classList.toggle("fan-held", held);
    menu.classList.remove("fan-expanded");
    menu.style.left = `${center.x}px`;
    menu.style.top = `${center.y}px`;
    const left = bounds.left - center.x, right = bounds.right - center.x;
    const top = bounds.top - center.y, bottom = bounds.bottom - center.y;
    menu.style.clipPath = `polygon(${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px)`;
    const [haloX, haloY] = polar(54, layout.start + layout.span / 2);
    menu.style.setProperty("--fan-halo-x", `${haloX + layout.offsetX}px`);
    menu.style.setProperty("--fan-halo-y", `${haloY + layout.offsetY}px`);
    drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawing.setAttribute("class", "fan-art");
    drawing.style.translate = `${layout.offsetX}px ${layout.offsetY}px`;
    drawing.setAttribute("viewBox", `${-OUTER} ${-OUTER} ${2 * OUTER} ${2 * OUTER}`);
    drawing.setAttribute("aria-hidden", "true");
    backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "fan-center-back";
    backButton.hidden = true;
    backButton.title = "Back";
    backButton.setAttribute("aria-label", "Back");
    backButton.style.left = "0px";
    backButton.style.top = "0px";
    backButton.style.setProperty("--fan-center-size", `${2 * SUBMENU_CENTER_RADIUS}px`);
    backButton.append(editorIcon("ArrowLeft", 22));
    menu.replaceChildren(drawing, backButton);
    drawIcons(primary, primaryBand.inner, primaryBand.outer);
    menu.hidden = false;
    lockMenuInput(view, true);
  }

  function clearPending() {
    clearTimeout(pendingTimer);
    pendingSector = null;
    dwellRing?.remove();
    dwellRing = null;
  }

  function choosePrimary(sector) {
    active = sector;
    if (sector.children) selectBranch(sector);
    paint();
  }

  function schedule(sector, duration, callback) {
    if (pendingSector === sector) return;
    clearPending();
    pendingSector = sector;
    const ns = "http://www.w3.org/2000/svg";
    dwellRing = document.createElementNS(ns, "svg");
    dwellRing.setAttribute("class", "fan-dwell-ring");
    dwellRing.setAttribute("viewBox", "0 0 32 32");
    dwellRing.setAttribute("aria-hidden", "true");
    dwellRing.style.setProperty("--fan-dwell-duration", `${duration}ms`);
    const circle = document.createElementNS(ns, "circle");
    for (const [name, value] of Object.entries({ cx: 16, cy: 16, r: 14, pathLength: 100 })) {
      circle.setAttribute(name, value);
    }
    dwellRing.append(circle);
    sector.button.append(dwellRing);
    pendingTimer = setTimeout(() => {
      clearPending();
      if (held) callback();
    }, duration);
  }

  function previewPrimary(sector) {
    const isMove = sector.label === "Move";
    if (sector === active) {
      clearPending();
      return;
    }
    schedule(sector, PRIMARY_DELAY_MS, () => {
      if (isMove) {
        startMove();
        view.dom.dispatchEvent(new CustomEvent("structure-menu-move", { detail: pointer }));
      } else {
        choosePrimary(sector);
      }
    });
  }

  function primaryAt(x, y) {
    x -= primaryLayout.offsetX;
    y -= primaryLayout.offsetY;
    const sector = sectorAt(primary, x, y, primaryBand.inner, primaryBand.outer);
    if (!sector?.path.isPointInFill || typeof DOMPoint === "undefined") return sector;
    return sector.path.isPointInFill(new DOMPoint(x, y)) ? sector : null;
  }

  function secondaryAt(x, y) {
    return barAt(secondary, x, y) ?? barAt(secondary, x, y, MENU_HIT_SLOP);
  }

  function updatePoint({ x, y }) {
    pointer = { x, y };
    const dx = x - center.x;
    const dy = y - center.y;
    const radius = Math.hypot(dx, dy);
    const previous = active;
    if (branch) {
      // The first-level sector is outside the center. Only a movement back
      // into the center after opening a submenu can return to the first level.
      if (radius <= SUBMENU_CENTER_RADIUS) {
        clearPending();
        active = null;
        selectBranch(null);
        return;
      }
      active = secondaryAt(dx, dy);
    } else {
      const nearPrimary = primaryAt(dx, dy);
      if (nearPrimary) previewPrimary(nearPrimary);
      else {
        clearPending();
        active = null;
      }
    }
    if (previous !== active) paint();
  }

  view.dom.addEventListener("structure-menu", event => openHeld(event.detail));
  view.dom.addEventListener("structure-menu-track", event => {
    if (held) updatePoint(event.detail);
  });
  view.dom.addEventListener("structure-menu-release", event => {
    if (!held) return;
    const x = event.detail.x - center.x;
    const y = event.detail.y - center.y;
    const outer = secondaryAt(x, y);
    const inner = primaryAt(x, y);
    if (outer) execute(outer);
    else if (!branch && inner && inner === active && !inner.children && inner.label !== "Move") execute(inner);
    else close();
  });
  view.dom.addEventListener("structure-move-preview", event => {
    insertion = event.detail.position;
    const bounds = insertion == null ? null : view.coordsAtPos(insertion);
    caret.hidden = !bounds;
    if (bounds) {
      caret.style.left = `${bounds.left}px`;
      caret.style.top = `${bounds.top}px`;
      caret.style.height = `${bounds.bottom - bounds.top}px`;
    }
  });
  view.dom.addEventListener("structure-move-end", () => {
    const position = insertion;
    cancel();
    if (position != null && moveStatement(view, position)) notify("Moved");
    else notify("Move cancelled.");
  });
  view.dom.addEventListener("structure-cancel", cancel);
  view.dom.addEventListener("structure-indent", event => indentStatements(view, event.detail.direction));
  document.addEventListener("pointerdown", event => {
    if (!held) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  document.addEventListener("keydown", event => {
    if (!held) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") cancel();
  }, true);
  for (const type of ["beforeinput", "copy", "cut", "paste", "contextmenu", "selectstart"]) {
    view.dom.addEventListener(type, event => {
      if (!held) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }
  window.addEventListener("resize", cancel);
  return { cancel };
}

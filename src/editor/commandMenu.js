import { editorIcon } from "../icons.js";
import { indentStatements, moveStatement, templateEdit, templates } from "./codeActions.js";
import { activeSelection, editorHasFocus, lockMenuInput, setStatementRange, touchSelectionSpec } from "./structureSelection.js";
import { contextualEdit, ifBlockActions, selectElementAt, selectParentOf } from "./contextSelection.js";
import { commandFan, sectorAt, sectorPath, arcPath, polar, barAt, OUTER, PRIMARY_FAN_OUTER } from "./fanGeometry.js";

const icons = {
  Move: "Move", Edit: "Pencil", Details: "ListTree", Delete: "Trash2", Duplicate: "CopyPlus",
  "Select parent": "Scaling", "Select condition": "Brackets", "Add branch": "GitBranchPlus",
};

const primaryBand = { inner: 36, outer: PRIMARY_FAN_OUTER };
const MENU_HIT_SLOP = 5;
const PRIMARY_DELAY_MS = 200;
const BACK_DELAY_MS = 180;

export function installCommandMenu({ view, action, menu, caret, details, status }) {
  let insertion = null;
  let held = false;
  let center;
  let primary = [];
  let secondary = [];
  let branch = null;
  let active = null;
  let backedOut = null;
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
    const origin = { x: 0, y: 0 };
    const band = document.createElementNS(ns, "path");
    band.setAttribute("class", "fan-band");
    band.setAttribute("d", arcPath(sectors[0].start, sectors.at(-1).end, radius));
    band.setAttribute("stroke-width", String(outerRadius - inner));
    band.style.transformOrigin = `${origin.x + OUTER}px ${origin.y + OUTER}px`;
    drawing.append(band);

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
      button.style.left = `${sector.x}px`;
      button.style.top = `${sector.y}px`;
      button.style.setProperty("--fan-enter-x", `${origin.x - sector.x}px`);
      button.style.setProperty("--fan-enter-y", `${origin.y - sector.y}px`);
      button.style.setProperty("--fan-enter-delay", `${index * 9}ms`);
      if (sector.children) button.setAttribute("aria-expanded", "false");
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", sectorPath(sector, inner, outerRadius));
      path.setAttribute("class", "fan-sector");
      sector.path = path;
      drawing.append(path);
      menu.append(button);
    }
  }

  function paint() {
    for (const sector of [...primary, ...secondary]) {
      sector.button.classList.toggle("fan-active", sector === active || sector === branch);
      if (sector.path) {
        sector.button.hidden = Boolean(branch && sector !== branch);
        sector.button.classList.toggle("fan-pivot", sector === branch);
      }
      if (sector.children) sector.button.setAttribute("aria-expanded", String(sector === branch));
    }
  }

  function selectBranch(sector) {
    for (const item of secondary) item.button.remove();
    branch = sector;
    secondary = sector?.submenu?.bars ?? [];
    for (const [index, item] of secondary.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = item.back ? "fan-text-bar fan-back-option" : "fan-text-bar";
      if (item.back) button.append(editorIcon("ArrowLeft", 18));
      else button.textContent = item.label;
      button.setAttribute("aria-label", item.label);
      button.style.width = `${item.width}px`;
      button.style.height = `${item.height}px`;
      button.style.left = `${item.x}px`;
      button.style.top = `${item.y}px`;
      button.style.setProperty("--fan-bar-angle", `${item.angle ?? 0}rad`);
      button.style.setProperty("--fan-enter-x", `${sector.x - item.x}px`);
      button.style.setProperty("--fan-enter-y", `${sector.y - item.y}px`);
      button.style.setProperty("--fan-enter-delay", `${index * 7}ms`);
      item.button = button;
      menu.append(button);
    }
    menu.classList.toggle("fan-expanded", Boolean(branch));
    paint();
  }

  function execute(sector) {
    if (sector.back) {
      backedOut = branch;
      active = null;
      selectBranch(null);
      return;
    }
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
      label: selection.empty ? "Select element" : "Select parent",
      shortLabel: selection.empty ? "Select\nelement" : undefined,
      run: () => setStatementRange(view, range),
    }] : [];
    if (selection.empty) return [...select, { label: "Add", children: templateEntries(false, target) }];

    const items = [
      ...select,
      { label: "Move", run: startMove },
      { label: "Wrap", children: templateEntries(true) },
      { label: "Edit", children: [
        { label: "Delete", run: () => void action("delete") },
        { label: "Duplicate", run: () => void action("duplicate") },
      ] },
      { label: "Details", run() {
        if (details.getAttribute("aria-expanded") !== "true") details.click();
      } },
    ];
    const block = ifBlockActions(state, selection);
    if (block) {
      items.unshift(
        { label: "Select condition", run: () => setStatementRange(view, block.condition) },
        { label: "Add branch", children: block.branches.map(branch => ({
          label: branch.label,
          run: () => view.dispatch({
            changes: { from: branch.position, insert: branch.insert },
            ...touchSelectionSpec(branch.from, branch.to),
            scrollIntoView: true,
            userEvent: "input.structure",
          }),
        })) },
      );
    }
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
        items.push({ label: "Negate condition", shortLabel: "Negate",
          run: () => replace(edit.replacement) });
      }
    }
    return items;
  }

  function getViewportBounds() {
    const viewport = window.visualViewport;
    return {
      left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0,
      width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
    };
  }

  function openHeld(position) {
    clearPending();
    center = position;
    held = true;
    branch = null;
    active = null;
    secondary = [];
    backedOut = null;
    const items = commandItems(position.target);
    const viewportBounds = getViewportBounds();
    for (const item of items) {
      if (item.children) item.children.push({ label: "Back", back: true });
    }
    const { layout, sectors } = commandFan(items, center, viewportBounds, (primaryBand.inner + primaryBand.outer) / 2);
    primary = sectors;
    menu.classList.toggle("fan-compact", layout.compact);
    menu.classList.toggle("fan-held", held);
    menu.classList.remove("fan-expanded");
    menu.style.left = `${center.x}px`;
    menu.style.top = `${center.y}px`;
    const [haloX, haloY] = polar(54, layout.start + layout.span / 2);
    menu.style.setProperty("--fan-halo-x", `${haloX}px`);
    menu.style.setProperty("--fan-halo-y", `${haloY}px`);
    drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawing.setAttribute("class", "fan-art");
    drawing.setAttribute("viewBox", `${-OUTER} ${-OUTER} ${2 * OUTER} ${2 * OUTER}`);
    drawing.setAttribute("aria-hidden", "true");
    menu.replaceChildren(drawing);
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
    if (sector !== backedOut) {
      backedOut = null;
      const next = sector.children ? sector : null;
      if (next !== branch) selectBranch(next);
    }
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

  function previewPrimary(sector, dx, dy) {
    const isMove = sector.label === "Move";
    if (sector === backedOut || sector === active || (isMove && Math.hypot(dx - sector.x, dy - sector.y) > 16)) {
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
    return sectorAt(primary, x, y, primaryBand.inner, primaryBand.outer) ??
      sectorAt(primary, x, y, primaryBand.inner - MENU_HIT_SLOP, primaryBand.outer + MENU_HIT_SLOP);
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
    const nearPrimary = primaryAt(dx, dy);
    const nearSecondary = secondaryAt(dx, dy);
    if (branch) {
      active = nearSecondary;
      if (nearSecondary?.back) schedule(nearSecondary, BACK_DELAY_MS, () => execute(nearSecondary));
      else clearPending();
    } else if (nearPrimary) {
      previewPrimary(nearPrimary, dx, dy);
    } else {
      clearPending();
      if (radius < primaryBand.inner) {
        active = null;
        backedOut = null;
        if (branch) selectBranch(null);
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
    if (outer && !outer.back) execute(outer);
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

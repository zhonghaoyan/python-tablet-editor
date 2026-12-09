const MAGNIFIER_WIDTH = 174;
const MAGNIFIER_HEIGHT = 64;
const MAGNIFIER_SCALE = 1.65;

function element(view, className) {
  const node = view.dom.ownerDocument.createElement("div");
  node.className = className;
  node.setAttribute("aria-hidden", "true");
  return node;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

export class SelectionFeedback {
  constructor(view, getSelection) {
    this.view = view;
    this.getSelection = getSelection;
    this.window = view.dom.ownerDocument.defaultView;
    this.handles = ["start", "end"].map(endpoint => {
      const node = element(view, "code-selection-handle");
      node.dataset.selectionEndpoint = endpoint;
      node.hidden = true;
      return node;
    });
    this.lens = element(view, "code-magnifier");
    this.lens.inert = true;
    this.strip = element(view, "cm-scroller code-magnifier-strip");
    this.marker = element(view, "code-magnifier-marker");
    this.lens.append(this.strip, this.marker);
    this.lens.hidden = true;
    view.dom.append(...this.handles, this.lens);

    this.refresh = this.refresh.bind(this);
    view.scrollDOM.addEventListener("scroll", this.refresh);
    this.window?.addEventListener("resize", this.refresh);
    this.viewport = this.window?.visualViewport;
    this.viewport?.addEventListener("resize", this.refresh);
    this.viewport?.addEventListener("scroll", this.refresh);
    this.refresh();
  }

  showMagnifier(position, x, y, side, isHandle) {
    this.drag = { position, x, y, side, isHandle };
    this.refresh();
  }

  hideMagnifier() {
    this.drag = null;
    this.lens.hidden = true;
    this.strip.replaceChildren();
  }

  refresh() {
    this.view.requestMeasure({
      key: this,
      read: view => this.measure(view),
      write: geometry => this.paint(geometry),
    });
  }

  measure(view) {
    const range = this.getSelection(view.state);
    const viewport = view.scrollDOM.getBoundingClientRect();
    const handles = range.empty ? [null, null] : [
      view.coordsAtPos(range.from, 1),
      view.coordsAtPos(range.to, -1),
    ].map((rect, index) => {
      if (!rect) return null;
      const x = (rect.left + rect.right) / 2;
      const y = index === 0 ? rect.top : rect.bottom;
      if (x < viewport.left || x > viewport.right || y < viewport.top || y > viewport.bottom) return null;
      return { x, y };
    });

    const drag = this.drag;
    if (!drag) return { handles };
    const position = view.coordsAtPos(drag.position, drag.side);
    if (!position) return { handles };
    const line = Array.from(view.contentDOM.querySelectorAll(".cm-line")).find(node => {
      const box = node.getBoundingClientRect();
      const y = (position.top + position.bottom) / 2;
      return y >= box.top && y < box.bottom;
    });
    if (!line) return { handles };
    const lineRect = line.getBoundingClientRect();
    const left = this.viewport?.offsetLeft ?? 0;
    const top = this.viewport?.offsetTop ?? 0;
    const width = this.viewport?.width ?? this.window.innerWidth;
    const height = this.viewport?.height ?? this.window.innerHeight;
    return {
      handles,
      magnifier: {
        drag,
        line: line.cloneNode(true),
        x: clamp(drag.x - MAGNIFIER_WIDTH / 2, left + 6, left + width - MAGNIFIER_WIDTH - 6),
        y: clamp(drag.y - MAGNIFIER_HEIGHT - 32, top + 6, top + height - MAGNIFIER_HEIGHT - 6),
        contentX: MAGNIFIER_WIDTH / 2 - (position.left - lineRect.left) * MAGNIFIER_SCALE,
        contentY: MAGNIFIER_HEIGHT / 2 - ((position.top + position.bottom) / 2 - lineRect.top) * MAGNIFIER_SCALE,
        markerHeight: (position.bottom - position.top) * MAGNIFIER_SCALE,
      },
    };
  }

  paint({ handles, magnifier }) {
    this.handles.forEach((node, index) => {
      const endpoint = handles[index];
      node.hidden = !endpoint;
      if (endpoint) {
        node.style.left = `${endpoint.x}px`;
        node.style.top = `${endpoint.y}px`;
      }
    });
    if (!magnifier || this.drag !== magnifier.drag) {
      this.lens.hidden = true;
      return;
    }
    const { drag, line, x, y, contentX, contentY, markerHeight } = magnifier;
    this.lens.style.left = `${x}px`;
    this.lens.style.top = `${y}px`;
    this.strip.style.transform = `translate(${contentX}px, ${contentY}px) scale(${MAGNIFIER_SCALE})`;
    this.strip.replaceChildren(line);
    this.marker.style.height = `${markerHeight}px`;
    this.lens.classList.toggle("code-magnifier-selection", drag.isHandle);
    this.lens.hidden = false;
  }

  destroy() {
    this.hideMagnifier();
    this.view.scrollDOM.removeEventListener("scroll", this.refresh);
    this.window?.removeEventListener("resize", this.refresh);
    this.viewport?.removeEventListener("resize", this.refresh);
    this.viewport?.removeEventListener("scroll", this.refresh);
    for (const handle of this.handles) handle.remove();
    this.lens.remove();
  }
}

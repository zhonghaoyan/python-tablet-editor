import {
  ArrowDown, ArrowLeft, ArrowUp, Brackets, ChevronDown, ChevronRight, Clipboard,
  Command, Copy, CopyPlus, Ellipsis, FileCode, FilePlus, FolderClosed, FolderOpen,
  FolderPlus, GitBranchPlus, Hash, ListTree, Move, PanelLeft, Pencil, Play,
  Redo2, Scaling, Scissors, Square, Trash2, Undo2, X, createElement,
} from "lucide";

const iconNodes = {
  ArrowDown, ArrowLeft, ArrowUp, Brackets, ChevronDown, ChevronRight, Clipboard,
  Command, Copy, CopyPlus, Ellipsis, FileCode, FilePlus, FolderClosed, FolderOpen,
  FolderPlus, GitBranchPlus, Hash, ListTree, Move, PanelLeft, Pencil, Play,
  Redo2, Scaling, Scissors, Square, Trash2, Undo2, X,
};

export function editorIcon(name, size = 22) {
  return createElement(iconNodes[name], {
    class: "editor-icon",
    width: size,
    height: size,
    "stroke-width": 1.8,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false",
  });
}

export function mountEditorIcons(container) {
  for (const placeholder of container.querySelectorAll("[data-editor-icon]")) {
    placeholder.replaceWith(editorIcon(placeholder.dataset.editorIcon, Number(placeholder.dataset.size) || 22));
  }
}

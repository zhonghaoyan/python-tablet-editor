import { cursorCharLeft, cursorCharRight, cursorLineDown, cursorLineUp,
  deleteCharBackward, deleteCharForward, insertNewlineAndIndent, redo, undo } from "@codemirror/commands";
import { EditorView, ViewPlugin } from "@codemirror/view";
import { activeSelection, isMenuInputLocked, touchSelectionSpec } from "./structureSelection.js";

const placeholder = "\u200B";
const arrowCommands = {
  ArrowLeft: cursorCharLeft,
  ArrowRight: cursorCharRight,
  ArrowUp: cursorLineUp,
  ArrowDown: cursorLineDown,
};

const keyboardInput = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.input = view.dom.ownerDocument.createElement("textarea");
    this.input.className = "cm-keyboard-input";
    this.input.setAttribute("aria-label", "Python code input");
    this.input.setAttribute("autocapitalize", "off");
    this.input.setAttribute("autocorrect", "off");
    this.input.spellcheck = false;
    this.input.rows = 1;
    view.dom.append(this.input);
    this.reset();

    this.input.addEventListener("focus", () => view.dom.classList.add("cm-keyboard-focused"));
    this.input.addEventListener("blur", () => {
      view.dom.classList.remove("cm-keyboard-focused");
      this.composing = false;
      this.reset();
    });
    this.input.addEventListener("compositionstart", () => {
      this.composing = true;
      this.committedComposition = false;
    });
    this.input.addEventListener("compositionend", event => {
      if (!this.composing) return;
      this.composing = false;
      this.committedComposition = true;
      if (event.data) this.replace(event.data);
      this.reset();
    });
    this.input.addEventListener("beforeinput", event => this.beforeInput(event));
    this.input.addEventListener("input", event => {
      if (this.composing || event.isComposing) return;
      if (isMenuInputLocked(view) || this.isTrailingComposition(event)) {
        this.reset();
        return;
      }
      const text = this.input.value.replace(placeholder, "");
      if (text) this.replace(text);
      else if (!this.input.value) this.erase(false);
      this.reset();
    });
    this.input.addEventListener("keydown", event => this.keydown(event));
    this.input.addEventListener("paste", event => {
      if (!event.clipboardData) return;
      event.preventDefault();
      if (!isMenuInputLocked(view)) this.replace(event.clipboardData.getData("text/plain"));
      this.reset();
    });
  }

  reset() {
    this.input.value = placeholder;
    this.input.setSelectionRange(placeholder.length, placeholder.length);
  }

  isTrailingComposition(event) {
    const trailing = this.committedComposition &&
      /composition/i.test(event.inputType ?? "");
    this.committedComposition = false;
    return trailing;
  }

  replace(text) {
    if (isMenuInputLocked(this.view)) return;
    const { from, to } = activeSelection(this.view.state);
    text = text.replace(/\r\n?/g, "\n");
    if (from === to && !text) return;
    this.view.dispatch({
      changes: { from, to, insert: text },
      ...touchSelectionSpec(from + text.length),
      scrollIntoView: true,
      userEvent: "input",
    });
  }

  erase(forward) {
    if (!activeSelection(this.view.state).empty) this.replace("");
    else (forward ? deleteCharForward : deleteCharBackward)(this.view);
  }

  newline() {
    if (!activeSelection(this.view.state).empty) this.replace("");
    insertNewlineAndIndent(this.view);
  }

  beforeInput(event) {
    if (isMenuInputLocked(this.view)) {
      event.preventDefault();
      return;
    }
    if (this.composing || event.isComposing || !event.cancelable) return;
    if (this.isTrailingComposition(event)) {
      event.preventDefault();
      this.reset();
      return;
    }

    switch (event.inputType) {
      case "deleteContentBackward": this.erase(false); break;
      case "deleteContentForward": this.erase(true); break;
      case "insertLineBreak":
      case "insertParagraph": this.newline(); break;
      case "historyUndo": undo(this.view); break;
      case "historyRedo": redo(this.view); break;
      case "insertText":
      case "insertReplacementText":
        if (typeof event.data !== "string") return;
        this.replace(event.data);
        break;
      default: return;
    }
    event.preventDefault();
    this.reset();
  }

  keydown(event) {
    if (event.isComposing || this.composing || isMenuInputLocked(this.view)) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "z") {
      (event.shiftKey ? redo : undo)(this.view);
    } else if (mod) {
      return;
    } else if (event.key === "Backspace") {
      this.erase(false);
    } else if (event.key === "Delete") {
      this.erase(true);
    } else if (event.key === "Enter") {
      this.newline();
    } else if (arrowCommands[event.key]) {
      arrowCommands[event.key](this.view);
    } else {
      return;
    }
    event.preventDefault();
    this.reset();
  }

  destroy() {
    this.view.dom.classList.remove("cm-keyboard-focused");
    this.input.remove();
  }
});

export const keyboardProxy = [
  EditorView.editable.of(false),
  EditorView.editorAttributes.of({ class: "cm-keyboard-proxy" }),
  keyboardInput,
];

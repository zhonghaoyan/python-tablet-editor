# Python Tablet Editor

A CodeMirror 6 editing baseline for the tablet interaction experiment.

## Start

Use Node.js 20.19+ on the Node 20 line, or Node.js 22.12+.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To try it on an iPad on the same network, open the Network URL printed by Vite. The page starts with a nested Python example. The initial workspace contains a sample file. Files and edits persist in this browser on the same origin.

```sh
npm run build
npm run preview
```

## Source layout

- `src/editor/createEditor.js` configures the shared editor. It accepts a list of CodeMirror extensions for experiment-specific behavior.
- `src/editor/pythonSyntax.js` provides access to the Lezer syntax tree for a given editor state. Pass a document offset to bound the required parse. Handle a null result and check for parse error nodes before relying on a statement boundary.
- `src/main.js` mounts the editor. `src/sample.py` contains the initial document.
- `src/style.css` defines the workspace layout.

The baseline includes ordinary text selection, line numbers, Python highlighting and indentation, and CodeMirror's undo/redo history. The toolbar exposes Undo and Redo for the current file. Each open file has its own editing history during the browser session.

## Project files

Use the icon on the left to open the project panel. Tap a folder row to expand or collapse it. New items go inside the selected folder, next to the selected file, or in Project root when it is selected.

Hold a file or folder to open its action menu. Release and tap Rename, Move to…, or Delete. To drag instead, keep holding and move away from the row without crossing the menu until the drag preview appears. Release over a highlighted folder or Project root. A regular swipe scrolls. Shift+F10 opens the menu for the focused entry. The workspace uses separate browser storage on each device.

## Tabs and Python output

Click a file in Project files to open its tab. Click the tab name to switch files, or × to close the tab while keeping the file and its contents. Open tabs and the active file are restored on reload.

Run executes the current file in a Pyodide web worker. It needs an internet connection to load the interpreter from jsDelivr. The toolbar button becomes Stop while Python is running. Run supports standalone scripts with standard Python libraries and shows printed output and exceptions. Project files are stored separately from the interpreter, so imports from other project tabs are not supported.

## Text and structural selection

Tap a line number to select all the text on that line. Double-tap it to select the statement or clause on that line, including its body when present. Drag vertically from the gutter to follow one line at a time. Double-tap and drag on the second press to extend the selection across multiple lines.

Use the toolbar icons to copy or cut a selection. Paste replaces the selection or inserts at the caret. Hold in the code area for about 550 ms to open the radial menu, then slide to a command and release. In a submenu, slide back to the original touch point to return to the first level. Expand selection starts with the syntax element at the caret, or at the touched position when the editor has no focus. Each further use selects the next enclosing expression, including across lines, and stops at the outermost expression. The menu offers comparison replacement for a selected comparison operator and Negate for a complete condition. With a selection, hold inside it to see the rest of the commands. The branch icon opens Wrap for complete statements. Otherwise, it opens Add and inserts at the caret or the start of a partial selection. Move accepts partial selections. The condition negation command is displayed as `not()`. A Move dropped inside its original selection uses the touched character offset in the resulting document, up to the end of the remaining text. Details shows editable Python tokens contained in the selection.

A fresh browser workspace contains `structure_selection_test.py`. The same file is available in `examples/`. If you already have files saved in this browser, create a file with that name and paste the fixture into it. Suggested checks:

| Action | Expected range |
| --- | --- |
| Tap line number 4 | `totals = []` |
| Tap line number 5 | Only the loop header on line 5 |
| Double-tap line number 5 | The loop on lines 5–10 |
| Tap line number 7 | `total = sum(group)` |
| Double-tap line number 7 | The entire `if/else` on lines 6–9 |
| Double-tap line number 6 | The conditional on lines 6–9 |
| Tap the blank line 12 | Selection clears |

Run the automated statement-boundary tests with `npm test`.

## Details

Select a statement from its line number and tap the toolbar’s **Details** button. Tap a name or operator in the bottom panel, then use **Apply** to update that occurrence in the editor. Multi-line selections group controls by source line. The Undo button reverses the edit.

The panel supports editing variable, attribute, and parameter names and replacing supported operators. Name changes apply only to the selected occurrence.

## P1 manual testing

Follow [P1-MANUAL-TEST.md](P1-MANUAL-TEST.md) with the fixture in `examples/p1_manual_test.py`.

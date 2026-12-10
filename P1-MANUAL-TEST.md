# P1 manual test checklist

Install dependencies with `npm ci`, then run `npm run dev`. On an iPad on the same network, open the Vite Network URL. In Project files, create `p1_manual_test.py` and paste in `examples/p1_manual_test.py`. Keep the original file handy and undo each destructive test before starting the next one.

Use regular text selection in the code and statement selection in the line-number gutter. Hold inside the highlight, stay in contact while sliding to a first-level item, wait for its progress ring, then slide to a submenu command and release to execute. Releasing at the center or outside all commands dismisses the menu.

| ID | Action | Expected result |
| --- | --- | --- |
| F01 | tap inside `middle`, place the caret and type, then undo. Select part of a word using normal text selection. | Text editing and character selection work normally. |
| F02 | open the keyboard and tap `:` in the fixed symbol row. | The colon is inserted at the caret and the symbol keys keep their positions. Undo it. |
| F03a | On a blank line, type `pri`. Tap the `print` suggestion. | The completion list offers `print` and a tap inserts it. |
| F03b | Type `pri` again, then hold the `print` suggestion for about half a second and release. | A short description appears below the editor. The held suggestion is not applied. |
| F03c | Type `print(` and place the caret inside the parentheses. Try `describe(` in the same file. | The bottom hint shows the builtin or local function's signature. |
| F04 | Hold a blank line and slide to **Add → if/else**. Repeat with another template. | The scaffold is inserted on that line. Undo. |
| F05 | place the caret on `+` in `score = first + second`. Tap `-` in the contextual row. | Only that operator changes. The fixed symbol row remains present. Undo. |
| Selection handoff | Tap the line number beside `total += value`. Then click in the code outside the highlight and type. | Tapping the gutter selects the physical line. Tapping the code places the caret and typing works directly. |
| F07 | Tap the line number beside `total += value`, then the line number of the `if` header. | Each tap selects only the corresponding physical line, including its indentation. |
| F08 | Double-tap the line number beside `total += value`. Then double-tap the line number beside the `if` header. | Both gestures select the nearest `if/else` block. |
| F09 | Drag vertically in the gutter from `before = 10` to `after = 30`. Then tap once and drag on the second contact. Repeat upwards. | A single drag selects the current line. A second-contact drag selects every line between the starting and ending rows in either direction. |
| F09–F10 hold regression | Hold a line number for about one second, then, without lifting, drag vertically. Repeat with a horizontal swipe. | The gutter never opens the code menu. Vertical movement still selects lines, and horizontal movement still changes indentation. Holding the highlighted code itself still opens the code menu. |
| F10 | Select `score = first + second`. Swipe right horizontally on the line-number gutter, then swipe left. | Right adds four spaces to the selected line, left removes one indentation level. |
| F11 | With a statement or range selected, tap **#** twice. Then test **Undo** and **Redo**. Try **#** at the caret as well. | Each selected nonblank line is commented, then uncommented. Undo and redo change the same file. |
| F12a | Select `middle = 20`, then tap **Copy** in the top toolbar. Select `copy_here = 0` and tap **Paste**. | Paste replaces the selected assignment with `middle = 20`. Undo. |
| F12b | Select `middle = 20` and tap **Cut** in the top toolbar. Select `copy_here = 0` and tap **Paste**. Try **Delete** separately. | Cut removes the selection and makes it available for paste. Delete removes the selection without changing the app clipboard. Undo the edits. |
| F13 | Select `before = 10` and choose **Edit → Duplicate**. | A second copy appears immediately after it. Undo. |
| Long-press feedback | Hold briefly inside a selection, lift before the ring fills, then try again and wait. Also try dragging early and holding an unselected word. | The ring appears after roughly 200 ms and the menu after 550 ms. Lifting or moving early cancels the hold. Holding an unselected word opens the menu with Add. |
| Radial edge approach | Open a long submenu near the left or right edge, then slide toward its command bars. | The fan uses the available space. Only the selected first-level item remains visible. |
| Radial return | Enter **Wrap**, slide onto the blue-grey left arrow, and keep holding until its progress ring finishes. Slide to another primary command using the same continuous gesture. | The first level returns with no highlighted primary item. Sliding off the arrow early cancels its progress. |
| Radial cancellation | In a submenu, lift in the blank center or outside all command bars. | The menu clears and the document stays unchanged. |
| F14 | Select `middle = 20`, hold the highlighted code, slide onto **Move** and wait for its progress ring to finish, then drag to the start of an empty line and release. Repeat with a drop inside the original highlight. | An insertion caret follows the pointer over the editor. The first drop moves the text. For a drop inside the highlight, the moved text starts at the touched offset in the resulting document, up to the end of the remaining text. Undo the successful move. |
| F15 | Drag over the line numbers beside the two `score = ...` assignments. Choose **Wrap → if**. Repeat with `for`, `while`, or `def`. | The wrapper is inserted at the original indentation and both statements are indented inside it. Undo each try. |
| F16 | Select the `describe` function, hold the selection, slide directly to **Details** and release. Expand a body line, then close the panel. | Details keeps the main selection and reveals token buttons under each source line. The toolbar Details icon is also a shortcut. |
| F17 | Select `score = first + second`, open Details, tap `first`, type `left_value` and tap **Apply**. | The selected occurrence alone changes. Try entering `for` to see validation, then undo the valid edit. |
| F18 | Select the same assignment, open Details, tap `+`, choose `-` and apply. | The operator changes and the main selection stays highlighted. Undo. |
| F19 | Select the `def describe(...)` header. In Details, tap `second`, then tap ↑. Try renaming a parameter using **Apply**. | The signature becomes `describe(second, first, third=3)`. The body and call sites keep their original text. Undo. |

## Prototype boundaries

- Completion documentation is available for a set of common builtins and signatures declared in the current file.
- The app clipboard keeps the most recently copied or cut text. OS clipboard access depends on browser permissions, especially on local HTTP.
- Move inserts exactly at the caret and can produce invalid Python. Wrap can use partial text and can produce invalid Python.
- Parameter arrows reorder adjacent compatible parameters. An arrow is disabled when it would cross a separator, a variadic parameter, or a required/default boundary.
- On a touch device, keep the same finger down through **Move**.

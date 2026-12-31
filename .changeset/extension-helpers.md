---
"@primavista/core": minor
"@primavista/react": minor
"@primavista/sulu": minor
---

Extensions without Lexical code. `inlineElement()`, `blockElement()` and `voidElement()` build the node, import, export, paste handling and toolbar button for a project's own element, matched by class or required attributes. An inline element with attributes asks for their values in a small form. Plugins declare their markup in `schema`, `getSchema(plugins)` returns it for a server-side sanitizer. The editor gets `insertText`, `insertHtml`, `getSelectedText`, `toggleFormat`, `getSelection()` and a `selectionchange` event, and plugins reach it through `context.primavista`. `internalLinks()` keeps its format per editor instead of in static fields.

`suluElement()` turns an entry of `primavista_sulu.elements` into its plugin, `offersElement()`, `unallowedElements()`, `serverRemoves()` and `describeDiscarded()` keep the admin and the server in step.

---
"@primavista/core": minor
"@primavista/react": minor
---

Keep content when an extension fails. A plugin that throws while registering, or that brings node classes from a second copy of Lexical, is skipped and reported through `onPluginError` instead of taking the editor down. Markup the editor loads but cannot write back is reported through `onDiscard` and `getDiscarded()`, so a host can lock the field before the first save drops it.

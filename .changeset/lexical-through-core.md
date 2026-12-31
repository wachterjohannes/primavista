---
"@primavista/core": minor
---

Import Lexical through `@primavista/core/lexical` and its subpaths, so an extension never installs a second copy. `@primavista/core/testing` is a test kit for extensions, `primavista-check-lexical` fails when a project has more than one Lexical version installed, and `LEXICAL_VERSION` names the installed one.

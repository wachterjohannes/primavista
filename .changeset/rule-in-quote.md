---
"@primavista/core": patch
---

A horizontal rule or a void element inside a block quote or block element loads unchanged. Before, it was wrapped in a paragraph and every save added empty ones. Inserting one there no longer splits the quote or block in two.

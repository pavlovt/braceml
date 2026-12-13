---
'@braceml/cli': patch
---

cli: `fmt --sort-classes` loads the Tailwind sorter once per project and configuration, not once per file.

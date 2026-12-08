---
'@braceml/react': patch
---

The package resolves with `require` too, which Vite uses for the config of a package without
`"type": "module"`.

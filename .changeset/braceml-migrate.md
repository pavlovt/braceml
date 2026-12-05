---
'@braceml/cli': minor
---

`braceml migrate [dir] [--dry-run]` converts the `.svelte` files of a Svelte project to BraceML in place. A file is written only when the BraceML compiles back to the same markup; the others are listed with a reason. It refuses a working tree with uncommitted changes and prints the setup steps instead of editing the configuration.

---
'@braceml/cli': minor
---
`braceml agents --target <name>` (repeatable: html, svelte, react, angular, vue, astro, server) writes only the sections for those targets; without it the targets come from the `@braceml/*` packages in the `package.json` next to AGENTS.md, and none found writes all. It prints a line when a `CLAUDE.md` next to AGENTS.md doesn't have `@AGENTS.md`.

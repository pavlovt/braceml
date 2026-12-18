---
'@braceml/cli': patch
'@braceml/convert': patch
---
`braceml migrate` says to turn off ESLint's `svelte/valid-compile` and unused-variable rules for `.svelte` files when `eslint-plugin-svelte` is used, and tells a lower-case member component such as `<tool.icon />` to be bound to an upper-case name with `{@const Icon = tool.icon}`.

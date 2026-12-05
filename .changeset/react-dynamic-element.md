---
'@braceml/react': minor
---

`svelte:element this={tag}` compiles to a dynamic tag, `(($Tag) => <$Tag …>…</$Tag>)(tag)`, instead of an error.

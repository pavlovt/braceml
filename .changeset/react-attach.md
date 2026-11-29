---
'@braceml/react': minor
---

`{@attach fn}` compiles to a React 19 ref callback: `ref={fn}` for one attachment, and one callback that runs each attachment, sets `bind:this` and cleans both up for several.

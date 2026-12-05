---
'@braceml/core': minor
'@braceml/convert': minor
'@braceml/cli': minor
---

Fixes from converting svelte.dev, chat-ui and Immich. Core: a `//` or `/* */` comment inside an `{expression}` no longer has its apostrophes read as a string, `then { default: Map } {` and `catch { message } {` take a destructuring pattern, the svelte target keeps a `class` that is written after a spread after it (it used to move before the spread, which changed which value won), and `marquee`, `center`, `font` and a few other obsolete tags are known. Convert: a special tag that Svelte wrote over several lines is joined into one line, sibling components are no longer put on one line, and the comparison ignores comment layout, an empty `class=""` and an empty pending part. Cli: `braceml migrate` says when a file is left because text sits right against an element, and names a lower-case component (`<data.component>`) a `{const x = $derived()}` declaration and `<enhanced:img>` (read by its plugin before preprocessing) as unsupported.

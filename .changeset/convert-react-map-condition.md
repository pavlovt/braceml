---
'@braceml/convert': patch
---
`braceml migrate` converts a React `.map` inside an HTML element whose callback returns a condition (`c ? <a key={k}/> : <b key={k}/>`, `c && <a key={k}/>`) or starts with `if (c) return null;` guards, to `each` with an `if` inside, when every element it renders has the same key and the key is safe to read for the items that render nothing.

---
'@braceml/react': patch
'@braceml/vue': patch
'@braceml/angular': patch
'@braceml/astro': patch
'@braceml/cli': patch
'@braceml/language-server': patch
---

A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.

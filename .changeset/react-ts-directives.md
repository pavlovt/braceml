---
'@braceml/react': minor
'@braceml/convert': minor
---

React: a `// @ts-expect-error` or `@ts-ignore` comment in a `tag(` … `)` group is printed on its own line above the attribute after it, and each attribute of that element on a line of its own, so that `braceml check` has the type checker read it above the same attribute; it is an error above `class`, `style`, `{@attach}` and `bind:this`. `braceml migrate` converts such a comment above an attribute, and a `{/* @ts-expect-error */}` child above an element whose opening tag is on one line, and `sameReactCode` compares what each directive covers in the original and in the compiled code, so a file where one would cover other code stays JSX.

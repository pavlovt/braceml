---
'@braceml/convert': patch
---
React: a blank `//` line in a comment no longer hides the comments after it, a comment before the expression of an attribute value and above a `const` of a `.map` or a render prop is kept, a `//` comment inside an expression in a text makes a multi-line `'''` text, a `{/*// … */}` child is kept, and a line break inside the `${…}` of a template literal is joined, unless joining changes the code.

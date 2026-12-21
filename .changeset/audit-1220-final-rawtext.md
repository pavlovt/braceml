---
'@braceml/core': minor
---
Audit 12-20 final: more of what a template prints inside `script` and `style` is checked for the element's own closing tag, as new errors on input that compiled before: a block comment (`script { /* </script> */ }`), and the id, classes and unquoted attribute values of an element inside (`script { a href=</script/ }`). A `script` inside a `script`, a `style` inside a `style` and a `Script` or `Style` component with children inside the same raw element are errors, and so is script text, or an attribute value in a script, that leaves `<!--` and `<script` open (`script '<!--<script>'`), where a browser would read past the `</script>`.

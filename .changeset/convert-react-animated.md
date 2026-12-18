---
'@braceml/convert': patch
---
The React converter binds a lower-case member of an import, such as `<animated.div>`, to an upper-case name (`const AnimatedDiv = animated.div;`) so BraceML reads it as a component, and writes a quote in the text of JSX in an attribute as an entity (`&apos;`, `&quot;`) instead of leaving the tree as JSX.

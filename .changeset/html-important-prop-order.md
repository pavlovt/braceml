---
'@braceml/html': patch
---

html: in render functions, `style:x|important` prints `!important`, and a component with a selector class and no spread gets `class` after its other props again.

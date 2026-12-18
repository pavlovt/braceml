---
'@braceml/convert': patch
---
`braceml migrate` leaves a Vue file as it is, with a message that says what to do, when a `<template v-if>`, `<template v-for>`, slot or the top of the template has a text right next to an element with no space (`{{ t }}<br>`). BraceML prints a block body one node per line, which Vue reads as a space.

---
'@braceml/core': minor
'@braceml/cli': minor
---

`braceml classes [dir] [-o file] [--watch]` writes every class the BraceML templates under a folder use to `.braceml/classes.txt`, for Tailwind's `@source`, because Tailwind reads only the last class of a selector chain such as `.card.flex.gap-2`. `@braceml/core` exports `classNames(text, kind)`.

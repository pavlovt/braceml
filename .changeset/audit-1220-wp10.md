---
'@braceml/angular': patch
---
`x={e}` on an HTML element prints `[attr.x]` for an attribute Angular's DOM schema has no property of that name for (`td colspan={n}`, `div role={r}`, `input maxlength={n}`), where `[x]` was NG8002; `online={x}` and `once={x}` on a component are inputs, and only `on` + a DOM event is an event; `@const x = 1, y = 2` is an error, not an invalid `@let`; `class:on="{x}"` is `class:on={x}`; an ICU message may start with any expression (`{items().length, plural, …}`); `@render` takes the snippet of that name in its own scope; `compileAngular` reports every error of a template, as the other compilers do.

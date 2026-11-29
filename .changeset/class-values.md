---
'@braceml/core': minor
'@braceml/react': minor
---

`class={…}` takes a string, an array or an object, nested, as clsx does, in every target. `@braceml/react` exports `cx`, and the react target prints `className={cx('a', e)}` for `class={e}` and `class:x`, so objects and nested arrays work. The svelte target prints `class={['a', e]}` on an element, so a falsy value is dropped instead of printing the class `false`.

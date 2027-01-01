# @braceml/convert

## 0.9.0

### Minor Changes

- f118072: `migrate` converts a Vue `<component :is="x">` to `component is={x}` instead of leaving the file.
- e6b497c: `@const x = $derived(…)` prints Svelte 5.56's `{const x = …}` declaration tag on the svelte target, other targets report the rune as an error, and `braceml migrate` converts `{const x = $derived(…)}`.
- 1c6a6f1: React: a `// @ts-expect-error` or `@ts-ignore` comment in a `tag(` … `)` group is printed on its own line above the attribute after it, and each attribute of that element on a line of its own, so that `braceml check` has the type checker read it above the same attribute; it is an error above `class`, `style`, `{@attach}` and `bind:this`. `braceml migrate` converts such a comment above an attribute, and a `{/* @ts-expect-error */}` child above an element whose opening tag is on one line, and `sameReactCode` compares what each directive covers in the original and in the compiled code, so a file where one would cover other code stays JSX.

### Patch Changes

- fd5eced: `braceml migrate` for React keeps what a program does: `Array.from(rows, fn)` becomes `each Array.from(rows)`, since `each rows` spreads its value and throws for an array-like such as `{ length: n }`, and `sameReactCode` no longer calls the two the same; an alias for `animated.div` or `_Card` is not used where a parameter or a local of that name hides the import or the function; `<Icons._Arrow />` keeps its property and `<_UI.button />` is read as a member of the import `_UI`; `import { type Fragment, useState }` is no longer cut.
- fd5eced: `braceml migrate`: a Svelte special tag or snippet header with a regex or a comment in it is read with the shared scanner (`{@html a.replace(/\/\//g, '')}` no longer fails, a `}` in a snippet header's regex or comment no longer ends it); Vue's `<template #children>` and `<slot name="children">`, which are not the default slot, stay Vue's own elements; Angular's `attr.x="{{ … }}"` keeps its `attr.` where the target would not add it (`attr.title`).
- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
- e54c48d: An expression whose brackets nest more than 500 levels is a compile error with its place, on every Node version and platform. `braceml check` no longer stops with `ENOTDIR` on Linux and macOS when a file became a folder, and copies a file again when its copy has the same size and time. parse5 is 8.1.1, which fixes a denial of service.
- 5008361: An empty `class=""` on a component is kept (`class: ''` in Svelte, Astro, Vue and the html renderer, `className=""` in React), so the component receives the prop, which differs from none when it gives `class` a default. On an element it is still dropped. `braceml migrate`'s check tells a component with an empty class from one without.
- 272c61c: `braceml migrate` converts an Angular `@if ({ a: x | async }; as v)` (the object literal is written in parentheses) and a `@for` header with `let last = $last`, `$first`, `$even`, `$odd` or `$count` (an `@const` line first in the loop). The round-trip check treats these two spellings as the same template, and nothing else.
- 6e7b5dc: `{#await p then v}` becomes `await p then v { }` when `braceml migrate` converts a Svelte file, not an empty pending block that Svelte warns about.
- 5729a73: A line break between two blocks or elements inside text keeps its space when `braceml migrate` converts a Svelte file.
- 7c26b4a: `braceml migrate` compares the markup as Svelte keeps it, so it no longer adds or drops the space between two elements or blocks. A file where BraceML can't keep that space is left alone and listed.
- 379a1d0: `braceml migrate` converts a Svelte file that starts with a comment, such as `<!-- @component -->`, before its `<script>`; the comment stays where it is.
- 84280fd: `braceml migrate` joins an expression written over several lines in a Vue or Angular template (an object in `:style`, a conditional in `{{ … }}`, a `v-if`, `@if` or `@for` header) when no string or template literal has a line break in it, instead of leaving the file as it is for any quote or `//`. A template literal over lines, a `//` comment, a block comment over lines and a line break between statements (also after `++` or `--`) are still refused. The check that the BraceML compiles back to the same template now compares the whitespace inside a string in a Vue expression exactly, and a spaced string in the text of a Vue or Svelte expression is no longer collapsed to one space.
- 926dd3a: The React converter binds a lower-case member of an import, such as `<animated.div>`, to an upper-case name (`const AnimatedDiv = animated.div;`) so BraceML reads it as a component, and writes a quote in the text of JSX in an attribute as an entity (`&apos;`, `&quot;`) instead of leaving the tree as JSX.
- dbe306b: React: a blank `//` line in a comment no longer hides the comments after it, a comment before the expression of an attribute value and above a `const` of a `.map` or a render prop is kept, a `//` comment inside an expression in a text makes a multi-line `'''` text, a `{/*// … */}` child is kept, and a line break inside the `${…}` of a template literal is joined, unless joining changes the code.
- 732fb0b: `braceml migrate` converts a React `.map` inside an HTML element whose callback returns a condition (`c ? <a key={k}/> : <b key={k}/>`, `c && <a key={k}/>`) or starts with `if (c) return null;` guards, to `each` with an `if` inside, when every element it renders has the same key and the key is safe to read for the items that render nothing.
- 28e8642: `braceml migrate` converts a comment between the branches of a Vue `v-if` chain, a `v-for` on the same element as `v-if`, `v-else-if` or `v-else`, an Angular `@for` with `track i; let i = $index`, an empty Angular `class=""`, and a Svelte file with `<svelte:options>` above or below the markup.
- fa3f742: `braceml migrate` no longer joins a multi-line arrow function or event handler whose line breaks separate statements (`a = 1` and `b = true` on two lines) into one line that does not parse. The file is left as it is and listed, and the check that compares the Vue templates sees such a break.
- fbd817e: `braceml migrate` leaves a Vue file as it is, with a message that says what to do, when a `<template v-if>`, `<template v-for>`, slot or the top of the template has a text right next to an element with no space (`{{ t }}<br>`). BraceML prints a block body one node per line, which Vue reads as a space.
- d3769ca: The check of `braceml migrate` for Vue files ignores the place of `class` and `style` next to a `v-bind` object, since Vue merges them. Any other attribute moved across the object still differs.
- 6221f99: `braceml migrate` keeps a Vue event whose name is not all lower case (`@pageChanged`, `@update:modelValue`) as Vue writes it. It no longer writes `onpageChanged={…}`, which compiles to a different prop than the `onPageChanged` listener, so those files convert now.
- 65f6635: The check of `braceml migrate` for Vue files treats `#trigger="{toggle, open}"` and `{ toggle, open }` (and the same in `v-bind` on a `<slot>`) as the same slot props, so those files convert.
- f34996c: convert: `braceml migrate` converts a Vue `<slot>` with fallback content or other props, and a slot template whose props aren't `{ a, b }`, whose name has a dash or is dynamic, that has a `v-if`, or that sits in a lower-case component (`i18n-t`), writing Vue's own `slot` and `template #x` elements, which the Vue target passes through (roadmap 29.2 step 9).
- 85b96dd: `braceml migrate` says to turn off ESLint's `svelte/valid-compile` and unused-variable rules for `.svelte` files when `eslint-plugin-svelte` is used, and tells a lower-case member component such as `<tool.icon />` to be bound to an upper-case name with `{@const Icon = tool.icon}`.
- 68ec89d: The `braceml migrate` refusal for a node that sits right against the one before it says the line, as the other refusals do.
- b061c77: `braceml migrate` converts a React `<Fragment key="a">` (a key that is a string) to `key "a" { … }`, and a component whose name starts with an underscore, `<_Chat>`, which BraceML can't read as a tag: `const Chat = _Chat;` goes after the imports, for an import or a function declaration of the file. An empty fragment (`return <></>;`) and a list item without a key stay JSX, as before: `null` is not the same element, and a made-up key changes the code.
- Updated dependencies [f91827f]
- Updated dependencies [f91827f]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [f3fa3a0]
- Updated dependencies [7d08513]
- Updated dependencies [5008361]
- Updated dependencies [39c46a4]
- Updated dependencies [e6b497c]
- Updated dependencies [7daacba]
- Updated dependencies [fd7be2b]
- Updated dependencies [f3a24dc]
- Updated dependencies [7a091de]
- Updated dependencies [b111341]
  - @braceml/core@0.9.0

## 0.8.1

### Patch Changes

- @braceml/core@0.8.1

## 0.8.0

### Minor Changes

- fa73121: `braceml migrate` converts Angular projects, with `@braceml/convert/angular`.
- e72e28c: `braceml migrate` converts the JSX inside a tree that stays JSX, and the formatter indents a second template on a line.
- f15875b: `braceml migrate` converts Vue projects, with `@braceml/convert/vue`.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- efe99d6: `braceml migrate` converts React projects, with `@braceml/convert/react`. The React Vite plugin now keeps
  directives such as `'use client'` first.

### Patch Changes

- 3c40734: convert: a literal brace in HTML text or in a quoted attribute value is written as a character reference, so it stays text instead of becoming an expression.
- b4df67c: convert: whitespace inside `pre` and `textarea` is kept in nested elements, by `htmlToBraceml` (which no longer drops the elements inside `pre`), and compared exactly by the Svelte, Vue and Angular normalizers. The Vue converter reports an empty `:key` instead of crashing, and writes `<slot v-if>` and `<slot v-for>` as `@render`.
- c6402b3: `each` compiles to `[...(xs ?? [])].map(…)` in React, not `Array.from(xs ?? [], …)`. It still loops over every iterable, and TypeScript types the items of a union of arrays or an `any`, so `braceml check` no longer reports `unknown` for them. An array-like that isn't iterable has to be written `each { length: n }` or `each Array.from(x)`. `braceml migrate` reads the new form as the `.map` it came from.
- 7e6130a: `braceml migrate` leaves a tree with type arguments on a tag, `<List<T>>`, as JSX instead of dropping them.
- 031341a: `braceml migrate` keeps comments between attributes and above a branch as `//` lines.
- d0525b5: `braceml migrate` converts trees with `@ts-expect-error` or `@ts-ignore` inside an attribute value or a spread.
- ad27803: `braceml migrate` converts `??` and `||` with JSX after a name, and `Array.from` over JSX.
- 2ebb350: `braceml migrate` converts a tree with an `eslint-disable`, `oxlint-disable`, `biome-ignore` or `prettier-ignore` comment. A linter or a formatter doesn't read a template. The comment stays as a `//` line where the template has a place for it, and is dropped where it has none. `@ts-expect-error` and `@ts-ignore` keep a tree as JSX as before, since they change the type check.
- ec7e144: `braceml migrate` converts render props, as `snippet children`, and `.map` callbacks with `const` lines.
- e34fbba: `braceml migrate` writes template literals in attributes as quoted values, removes an unused `Fragment` import and
  says what keeps each expression as JSX.
- bd7249b: `braceml migrate` converts a `.map` over a list written with `as` or `satisfies`.
- 50583d9: Each text is one child of its element, so react-i18next's `Trans` numbers the children as written. `braceml
migrate` keeps the children of an element as they were.
- faaba9f: Every entry loads with `require`.
- b15e633: Type arguments on a component, `List<User> items={users}`, for the react target in `.tsx` files. `braceml migrate`
  writes them for `<List<User>>`.
- Updated dependencies [bbe9f02]
- Updated dependencies [0b412ce]
- Updated dependencies [7b400e4]
- Updated dependencies [4f845d4]
- Updated dependencies [48b8eae]
- Updated dependencies [ce5537a]
- Updated dependencies [af14883]
- Updated dependencies [e39258c]
- Updated dependencies [96f2f08]
- Updated dependencies [17c2450]
- Updated dependencies [bff7a78]
- Updated dependencies [e0f17f2]
- Updated dependencies [b07cab3]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [bfe2008]
- Updated dependencies [2fd2c31]
- Updated dependencies [c73a589]
- Updated dependencies [3bcfd1b]
- Updated dependencies [7669613]
- Updated dependencies [f27d853]
- Updated dependencies [110390f]
- Updated dependencies [e72e28c]
- Updated dependencies [4aeae8c]
- Updated dependencies [e044528]
- Updated dependencies [ca2124a]
- Updated dependencies [9a3f867]
- Updated dependencies [71fa8d0]
- Updated dependencies [faaba9f]
- Updated dependencies [ec1ffc3]
- Updated dependencies [f9cdbe9]
- Updated dependencies [4a4ebcb]
- Updated dependencies [67b04cc]
- Updated dependencies [b3ae867]
- Updated dependencies [8bacd8a]
- Updated dependencies [bff3500]
- Updated dependencies [2f12dc9]
- Updated dependencies [281dd02]
- Updated dependencies [715df48]
- Updated dependencies [65d0fc7]
- Updated dependencies [f7709ea]
- Updated dependencies [8a36751]
- Updated dependencies [b15e633]
  - @braceml/core@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 46c8bb2: `@braceml/convert/svelte` exports `svelteToBraceml(source)`, which converts the markup of a .svelte file to a `<template lang="braceml">` block, and `sameSvelteMarkup(a, b)`, which compares two files' markup. `svelte` is an optional peer dependency. The formatter no longer adds spaces to a one-line children block inside an embedded template.
- 3aac202: Fixes from converting svelte.dev, chat-ui and Immich. Core: a `//` or `/* */` comment inside an `{expression}` no longer has its apostrophes read as a string, `then { default: Map } {` and `catch { message } {` take a destructuring pattern, the svelte target keeps a `class` that is written after a spread after it (it used to move before the spread, which changed which value won), and `marquee`, `center`, `font` and a few other obsolete tags are known. Convert: a special tag that Svelte wrote over several lines is joined into one line, sibling components are no longer put on one line, and the comparison ignores comment layout, an empty `class=""` and an empty pending part. Cli: `braceml migrate` says when a file is left because text sits right against an element, and names a lower-case component (`<data.component>`) a `{const x = $derived()}` declaration and `<enhanced:img>` (read by its plugin before preprocessing) as unsupported.

### Patch Changes

- Updated dependencies [fae71bb]
- Updated dependencies [db66de4]
- Updated dependencies [46c8bb2]
- Updated dependencies [46cae73]
- Updated dependencies [de9679a]
- Updated dependencies [b306d55]
- Updated dependencies [3aac202]
- Updated dependencies [1ed7b91]
  - @braceml/core@0.6.0

## 0.5.0

### Minor Changes

- 3892655: Add `doctype`: `doctype html` prints `<!DOCTYPE html>` in the html target, so a whole page can be written in BraceML. The svelte and react targets report it as an error. The HTML converter now writes `doctype html` instead of a quoted `'<!doctype html>'` string, and the language server completes and explains it.
- 3892655: Add triple-quoted text: `'''…'''` and `"""…"""` need no escape for the quote, and across lines the indentation of the closing quotes is removed from every line, so code in `pre` can be indented with the template. The formatter re-indents these strings and the HTML converter writes multi-line `pre` content with them.

  Whitespace inside `pre` and `textarea` is no longer added to: the html and svelte targets print their subtree on one line, so `pre > code 'x'` prints `<pre><code>x</code></pre>`. The react target prints multi-line text inside them as a string, which keeps its line breaks.

### Patch Changes

- Updated dependencies [0d07d06]
- Updated dependencies [f8752b5]
- Updated dependencies [8d3221e]
- Updated dependencies [4b6fbd7]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [3b16b0d]
- Updated dependencies [5619d76]
- Updated dependencies [d947510]
- Updated dependencies [3892655]
- Updated dependencies [861ff83]
- Updated dependencies [3892655]
- Updated dependencies [49de610]
- Updated dependencies [85361b7]
- Updated dependencies [a553398]
- Updated dependencies [f0b7d21]
- Updated dependencies [8f0e6fe]
- Updated dependencies [827be6a]
- Updated dependencies [3892655]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [827be6a]
- Updated dependencies [f687802]
- Updated dependencies [861ff83]
  - @braceml/core@0.5.0

## 0.4.0

### Patch Changes

- @braceml/core@0.4.0

## 0.3.0

### Minor Changes

- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

### Patch Changes

- Updated dependencies [6e5f91f]
  - @braceml/core@0.3.0

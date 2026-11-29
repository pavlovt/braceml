# @braceml/language-server

A [Language Server Protocol](https://microsoft.github.io/language-server-protocol/) server for
[BraceML](https://github.com/pavlovt/braceml). It works in `.braceml` files and in
`<template lang="braceml">` blocks inside `.svelte` files.

The [VS Code extension](https://github.com/pavlovt/braceml/tree/main/editors/vscode) includes it,
so VS Code users don't need to install anything else.

## Features

- **Diagnostics while typing:** the compiler's own errors, plus warnings for code that compiles
  but doesn't do what it looks like, such as `Card {title}` and `.w-1.5`. Every syntax error in a
  template is shown: after an error the parser skips the broken node and goes on at the next line.
  Target errors, such as a Svelte-only feature in a Vue file, show once the syntax is valid.
- **Completion:** elements, blocks, `@` tags, attributes and their values, events, Svelte
  directives, imported components, and snippet names after `@render`.
- **Hover:** syntax and the Svelte equivalent for block keywords and `@` tags.
- **Go to definition and find references** for snippets (`@render row(x)` ↔ `snippet row`),
  `@const` names and components. A component goes to the file it's imported from, or, in a
  `.braceml` file, to `Name.braceml` in the file's directory or one above it, up to the package root.
- **Rename** for snippets and `@const` names. A name declared again in an inner block (an `each`
  item, a snippet parameter, another `@const`) is left alone there.
- **Document symbols** for snippets, `@const` names, components and elements with an `id`, and
  **folding** for children blocks, multi-line text and block comments.
- **Quick fixes** for the common mistakes: quote `p {x}` as `p '{x}'`, turn `img {src}` into
  `img src={src}` or `img({src})`, and move text that follows a void element onto its own line.

JS expressions get no completion or diagnostics from the server itself. In VS Code, the extension
asks the Svelte or Vue extension about them (see its README).

## Other editors

```sh
npm i -g @braceml/language-server
braceml-language-server --stdio
```

Use `braceml` as the language ID for `.braceml` files and `svelte` for `.svelte` files.

Pass `{ "allowUnknownTags": true }` as `initializationOptions` to accept any lower-case tag name,
matching the option of the same name in the compiler.

## Use from code

```js
import { getDiagnostics } from '@braceml/language-server';
```

`getDiagnostics`, `getCompletions`, `getHover`, `getDefinition`, `getReferences`, `getRename`,
`prepareRename`, `getDocumentSymbols`, `getFoldingRanges` and `getCodeActions` take a `TextDocument` from
`vscode-languageserver-textdocument`.

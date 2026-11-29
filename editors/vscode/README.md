# BraceML for VS Code

Language support for [BraceML](https://github.com/pavlovt/braceml) in VS Code 1.91 or later.

- Works in `.braceml` files and `<template lang="braceml">` blocks inside `.svelte` files
- Works in `` braceml`…` `` templates in `.jsx` and `.tsx` files
- Syntax highlighting, including ```` ```braceml ```` code blocks in Markdown files
- Errors while you type, plus warnings for code that compiles but doesn't do what it looks like
- Completion for elements, blocks, `@` tags, attributes, directives and imported components
- Hover help for block keywords and `@` tags
- In `.svelte` and `.vue` files, completion and hover inside expressions, from the Svelte or Vue extension
- Format Document
- Go to Definition, Find All References and Rename for snippets and `@const` names; Go to Definition for components
- Outline (snippets, `@const`, components and ids), folding, and quick fixes for the common mistakes
- Snippets: `if`, `ife`, `each`, `await`, `snippet`, `el`, `template-braceml`

## Settings

- `braceml.allowUnknownTags`: accept any lower-case tag name. Match the `allowUnknownTags` option of your compiler.
- `braceml.forwardExpressions` (default on): completion and hover inside expressions in `.svelte` and `.vue`
  files. The extension writes the compiled file to `.braceml-check/` in the project, the copy `braceml check`
  uses, and asks the Svelte or Vue extension about it. Add `"files.exclude": { "**/.braceml-check": true }` to
  hide the copy in the Explorer.

## With the Svelte extension

The Svelte extension can't parse BraceML, so it shows a false `Expected token }` error in each file with a
BraceML block. See [Editor support](https://github.com/pavlovt/braceml/blob/main/docs/svelte.md#4-optional-editor-support)
for the setting that turns it off.

## Develop

Run `pnpm build` in this folder, then open it in VS Code and press <kbd>F5</kbd> to start an Extension
Development Host.

## Package / publish

```sh
npx @vscode/vsce package --no-dependencies     # creates braceml-vscode-0.1.0.vsix
npx @vscode/vsce publish     # needs a Marketplace publisher "pavlovt" and a token
```

# BraceML issues found by the playground

Each bug becomes a fixture in `spec/fixtures` before it is fixed (see AGENTS.md).

## Open

None.

## Fixed

### 5. Double quotes inside a `class={…}` expression are HTML-escaped

The svelte target printed `class="{on ? &quot;a&quot; : &quot;b&quot;}"`. It now prints
`class={on ? "a" : "b"}` when there are no selector classes, and escapes only outside the
`{…}` when there are: `class="tab {f("x")}"` (fixture `class-expression-quotes`).

### 2. A quote inside a text expression ends the text silently

Quotes inside a `{…}` that closes on the same line now belong to the JavaScript, so
``code '{a ? `x` : ''}'`` is one text (fixture `text-expression-quotes`).

### 1. Dotted component names compile to a class

`Tabs.Root` is now a member component: after an upper-case tag, `.` followed by an
upper-case letter continues the name (fixture `member-components`).

### 4. No type-checking for BraceML templates

`svelte-check` parsed `<template lang="braceml">` as Svelte and reported `Expected token }`
in every file. `braceml check` now runs it on compiled copies of the files and maps each
diagnostic back to the template, and the playground's `check` script runs it in CI.

### 3. Text next to an inline element gets an extra space

`p { 'No closing tags, and ' strong 'text is always quoted' '.' }` printed each child on
its own line, so the browser showed a space before the period. The html and svelte
targets now print an element whose children mix text and other nodes on one line
(fixture `inline-text`).

## Not BraceML

- Svelte's style preprocessing matches a `<style>` tag inside a JavaScript string in
  `<script>` and rewrites it. The preview builds its document without a `<style>` tag.

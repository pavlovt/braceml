# BraceML todo app: Vue

The [todo app](../todo-react) with Vue 3 templates written in BraceML. Each `.vue` file keeps
its `<script setup>` and puts the markup in `<template lang="braceml">`, which the Vite plugin
from `@braceml/vue/vite` compiles before `@vitejs/plugin-vue` sees the file.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-todo-vue dev
pnpm --filter braceml-example-todo-vue check   # type-check the templates with vue-tsc
```

The app shows a list (`v-for` with `:key`), a form (`v-model`), and a component,
`TodoItem`, that renders a named slot the parent fills with a snippet.

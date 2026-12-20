---
'@braceml/prettier-plugin': patch
'@braceml/react': patch
---
Prettier plugin: a Tailwind sorter that can't be created (an unreadable stylesheet or config) no longer fails every format: the file is formatted without sorting, and the failure isn't kept. A `<template lang="braceml">` whose opening tag is longer than 200 characters is no longer handed to the Svelte embed. React: a warning of the Vite plugin points at its line and column in the file, also after an escaped backtick; the import the plugin adds goes after the comments at the top of the file, so a `// @ts-nocheck` pragma stays first; an `await` of `NaN` shows its value instead of staying pending.

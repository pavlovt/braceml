# @braceml/cli

## 0.4.0

### Minor Changes

- 421ebfa: Add `braceml agents`, which writes the BraceML reference for AI assistants into the project's AGENTS.md (https://agents.md/).

### Patch Changes

- f87d5f6: `braceml <file>`, `braceml fmt` and `braceml convert` print "Can't read '<file>': file not found." and exit with code 1 when an input file doesn't exist, instead of a Node stack trace.
- @braceml/convert@0.4.0
  - @braceml/core@0.4.0
  - @braceml/html@0.4.0
  - @braceml/react@0.4.0
  - @braceml/svelte@0.4.0

## 0.3.0

### Minor Changes

- f74fa82: Add the React target: `` braceml`…` `` templates in `.jsx` and `.tsx` files, a Vite plugin, and `-t react` in the CLI.
- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

### Patch Changes

- Updated dependencies [f74fa82]
- Updated dependencies [6e5f91f]
  - @braceml/react@0.3.0
  - @braceml/core@0.3.0
  - @braceml/convert@0.3.0
  - @braceml/svelte@0.3.0
  - @braceml/html@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [0bb847b]
  - @braceml/core@0.2.0
  - @braceml/html@0.2.0
  - @braceml/svelte@0.2.0

## 0.1.0

The first version, not published to npm.

### Minor Changes

- 930a016: The `braceml` command: `braceml <file> -t html|svelte -o <file>`. Published from 0.2.0 on as `@braceml/cli`, since npm rejected the name `braceml`.

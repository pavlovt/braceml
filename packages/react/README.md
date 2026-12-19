# @braceml/react

Write React components with [BraceML](https://github.com/pavlovt/braceml) templates.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/react/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```tsx
import { braceml } from '@braceml/react';

export function Users({ users }) {
  return braceml`
    ul {
      each users as user (user.id) {
        li '{user.name}'
      }
    }
  `;
}
```

See the [React guide](https://github.com/pavlovt/braceml/blob/main/docs/react.md).

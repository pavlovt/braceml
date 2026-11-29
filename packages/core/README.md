# @braceml/core

Parser, AST and error reporting for [BraceML](https://github.com/pavlovt/braceml).

```js
import { parse, BraceMLError } from "@braceml/core";

const ast = parse(".row { p 'Hello' }");
```

Errors are `BraceMLError` instances with `line`, `column` and a `frame` (code excerpt).

`parse` throws the first error. An editor can pass an array to collect every error instead: the
parser skips the broken node, goes on at the next line, and returns the nodes it could read.

```js
const errors = [];
const ast = parse(source, { errors });
```

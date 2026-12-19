# @braceml/express

An Express view engine for [BraceML](https://github.com/pavlovt/braceml). It works with
NestJS on its default Express platform too.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/express/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```sh
npm i @braceml/express
```

```js
import express from 'express';
import { braceml } from '@braceml/express';

const app = express();
app.engine('braceml', braceml());
app.set('view engine', 'braceml');
app.get('/', (req, res) => res.render('home', { title: 'Hi' }));
```

Upper-case tags such as `Layout` are components found in the views directory. See the
[server guide](https://github.com/pavlovt/braceml/blob/main/docs/server.md).

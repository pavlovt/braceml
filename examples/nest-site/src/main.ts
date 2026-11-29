import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { braceml } from '@braceml/express';
import { AppModule } from './app.module.js';
import { NotFoundFilter } from './not-found.filter.js';
import { formatDate } from './posts.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);

// Nest's default platform is Express, so the Express view engine works as is.
// Components (Layout, PostCard) are found in the views directory.
app.engine('braceml', braceml({ globals: { formatDate } }));
app.setViewEngine('braceml');
app.setBaseViewsDir(fileURLToPath(new URL('../views', import.meta.url)));
app.useStaticAssets(fileURLToPath(new URL('../public', import.meta.url)));
app.setLocal('site', 'BraceML on NestJS');
app.useGlobalFilters(new NotFoundFilter());

const port = Number(process.env.PORT ?? 3001);
await app.listen(port);
console.log(`http://localhost:${port}`);

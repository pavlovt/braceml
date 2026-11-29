import svelte from '@astrojs/svelte';
import braceml from '@braceml/astro';
import { defineConfig } from 'astro/config';

// braceml() compiles <template lang="braceml"> in .astro files; Svelte islands get
// BraceML from svelte.config.js
export default defineConfig({ integrations: [braceml(), svelte()] });

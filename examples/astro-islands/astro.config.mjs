import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import vue from '@astrojs/vue';
import { braceml as bracemlReact } from '@braceml/react/vite';
import { braceml as bracemlVue } from '@braceml/vue/vite';
import { defineConfig } from 'astro/config';

// Svelte islands get BraceML from svelte.config.js. The Vue and React plugins run before
// the frameworks' own plugins, because both use enforce: 'pre'.
export default defineConfig({
  integrations: [svelte(), vue(), react()],
  vite: { plugins: [bracemlVue(), bracemlReact()] },
});

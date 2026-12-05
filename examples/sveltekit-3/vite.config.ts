import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { braceml } from '@braceml/svelte';
import { defineConfig } from 'vite';

// SvelteKit 3 has no svelte.config.js: its options go to the sveltekit() plugin
export default defineConfig({
  plugins: [
    sveltekit({
      // braceml() must run before vitePreprocess so <script lang="ts"> keeps working
      preprocess: [braceml(), vitePreprocess()],
      adapter: adapter(),
    }),
  ],
});

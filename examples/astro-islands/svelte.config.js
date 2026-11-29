import { vitePreprocess } from '@astrojs/svelte';
import { braceml } from '@braceml/svelte';

// braceml() must run before vitePreprocess so <script lang="ts"> keeps working
export default { preprocess: [braceml(), vitePreprocess()] };

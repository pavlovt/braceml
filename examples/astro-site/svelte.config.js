import { vitePreprocess } from '@astrojs/svelte';
import { braceml } from '@braceml/svelte';

export default { preprocess: [braceml(), vitePreprocess()] };

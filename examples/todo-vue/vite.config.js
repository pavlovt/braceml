import vue from '@vitejs/plugin-vue';
import { braceml } from '@braceml/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // braceml() must run before vue()
  plugins: [braceml(), vue()],
});

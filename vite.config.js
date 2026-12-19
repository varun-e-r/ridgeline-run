import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // so the built game works from any folder on a web host
  server: { port: 5173, strictPort: true },
});

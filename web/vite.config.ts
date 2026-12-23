import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = fileURLToPath(new URL('./dist', import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    // Go embeds dist/, so the folder must exist in a fresh clone; keep its placeholder after every build
    { name: 'keep-dist', closeBundle: () => writeFileSync(`${dist}/.gitkeep`, '') },
  ],
  // "@/lib" and "@/data" are shared with the Next.js site in the repository root
  resolve: { alias: { '@': root.replace(/[\\/]$/, '') }, dedupe: ['react', 'react-dom'] },
  publicDir: '../public', // widget thumbnails
  build: { outDir: dist, emptyOutDir: true },
  server: {
    port: 5173,
    fs: { allow: [root] },
    // the Go program, started with `go run ./backend/cmd/widget-library`
    proxy: { '/api': 'http://localhost:8080', '/auth': 'http://localhost:8080' },
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
// build id shown in benchmark results: Vercel commit sha, else local git sha, plus build time
const sha = (process.env.VERCEL_GIT_COMMIT_SHA || (() => { try { return execSync('git rev-parse HEAD').toString().trim(); } catch { return 'local'; } })()).slice(0, 7);
const BUILD = `${sha}-${new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '')}`;
export default defineConfig({
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500, rollupOptions: { input: { main: 'index.html', lab: 'lab.html', diag: 'diag.html' } } },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
} as any);

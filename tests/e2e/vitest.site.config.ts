// Runs the website e2e suite with vitest + the playwright library (no extra deps):
//   npx vitest run --config tests/e2e/vitest.site.config.ts
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/e2e/site*.spec.ts'], environment: 'node', testTimeout: 120_000, hookTimeout: 120_000, fileParallelism: false } });

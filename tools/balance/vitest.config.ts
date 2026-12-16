import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tools/balance/**/*.test.ts'], testTimeout: 3600000 } });

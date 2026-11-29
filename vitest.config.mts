import { defineConfig } from 'vitest/config'
import path from 'node:path'

// 單元測試（純函式）：npm test
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname) } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
})

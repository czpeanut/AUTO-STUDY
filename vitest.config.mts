import { defineConfig } from 'vitest/config'
import path from 'node:path'

// 單元測試（純函式）：npm test
export default defineConfig({
  // tsconfig 的 jsx 是 preserve（Next 用），測試要自己轉
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: { alias: { '@': path.resolve(import.meta.dirname) } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
})

import type { Config } from 'tailwindcss'

// 色彩用 Tailwind 內建 sky／emerald／orange／violet／rose／slate（同設計稿），不另訂色票
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'sans-serif'],
        hud: ['var(--font-hud)', 'var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
    },
  },
  plugins: [],
}
export default config

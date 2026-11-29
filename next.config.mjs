/** @type {import('next').NextConfig} */
const nextConfig = {
  // 題目池是執行時用 fs 讀的 JSON（約 116 MB），只打包進真的會讀題目的 API 函式
  outputFileTracingIncludes: {
    '/api/placement/**/*': ['./data/pool/**/*'],
    '/api/workbooks': ['./data/pool/**/*'],
    '/api/tutor/lesson': ['./data/pool/**/*'],
    '/api/tutor/ask': ['./data/pool/**/*'],
  },
}

export default nextConfig

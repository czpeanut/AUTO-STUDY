/** @type {import('next').NextConfig} */
const nextConfig = {
  // 題目池是執行時用 fs 讀的 JSON，部署時要一起打包進 API 函式
  outputFileTracingIncludes: { '/api/placement/**/*': ['./data/pool/**/*'], '/api/workbooks/**/*': ['./data/pool/**/*'], '/api/tutor/**/*': ['./data/pool/**/*'] },
}

export default nextConfig

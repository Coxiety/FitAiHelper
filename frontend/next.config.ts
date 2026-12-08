import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Required for optimised Docker image (copies only needed files)
  output: "standalone",

  // Disable Turbopack for production build — fixes route group discovery bug in Next.js 16
  bundlePagesRouterDependencies: true,

  // Rewrite /api/* mặc định cắt sau 30 giây; các endpoint gọi LLM (OpenRouter Qwen ~13 s/lượt) cần lâu hơn.
  experimental: {
    proxyTimeout: 60_000,
  },

  // Proxy /api/* → FastAPI backend (avoids CORS in production)
  async rewrites() {
    return [
      {
        // Proxy /api/v1/* → FastAPI backend container (Docker internal network)
        // Trình duyệt gọi localhost:3000/api/v1/... 
        // → Next.js server forward sang backend:8000/api/v1/... (mạng nội bộ Docker)
        source: "/api/:path*",
        destination: `${process.env.BACKEND_INTERNAL_URL || "http://backend:8000"}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

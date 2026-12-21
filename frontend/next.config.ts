import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot: path.resolve(__dirname, '..'),
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        // Where the backend runs. Same VPS as the frontend by default;
        // override with BACKEND_URL if the backend lives elsewhere.
        destination: `${process.env.BACKEND_URL || 'http://localhost:5000'}/api/:path*`
      }
    ];
  }
};

export default nextConfig;

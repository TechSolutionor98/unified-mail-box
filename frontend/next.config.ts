import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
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

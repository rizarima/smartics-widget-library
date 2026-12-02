/** @type {import('next').NextConfig} */
// /api/v1/* is the Go backend (Vercel Go Functions in /api/v1). While developing locally,
// run it with `npm run dev:api` and these requests are forwarded to it.
const GO_API = process.env.GO_API_URL || 'http://localhost:8080';
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (process.env.NODE_ENV !== 'development') return [];
    return [{ source: '/api/v1/:path*', destination: `${GO_API}/api/v1/:path*` }];
  },
};
export default nextConfig;

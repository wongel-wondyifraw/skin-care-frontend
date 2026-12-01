import type { NextConfig } from "next";

function proxyTarget() {
  const raw =
    process.env.API_PROXY_TARGET?.trim() ||
    // Default so Vercel deploys with NEXT_PUBLIC_API_BASE_URL=/api still reach Render
    (process.env.VERCEL ? "https://skin-care-backend-br1d.onrender.com" : "");
  if (!raw) return null;
  return raw.replace(/\/+$/, "").replace(/\/api$/i, "");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Shared hosting (cPanel/CloudLinux) caps processes and memory per account.
  // Build with a single worker and no parallel compiles so `next build`
  // never hits the process limit ("EAGAIN" / "Resource temporarily unavailable").
  experimental: {
    cpus: 1,
    workerThreads: false,
    memoryBasedWorkersCount: false,
    webpackBuildWorker: false,
    parallelServerCompiles: false,
    parallelServerBuildTraces: false,
    webpackMemoryOptimizations: true,
    staticGenerationMaxConcurrency: 1,
    staticGenerationMinPagesPerWorker: 1000,
  },
  images: {
    // Next 16 refuses to optimize images that resolve to private IPs. In local
    // dev, product uploads are served by the backend on localhost:4000, so
    // every product image 400'd. Allow it in dev only — never in production.
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production",
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      },
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  async rewrites() {
    const target = proxyTarget();
    if (!target) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${target}/api/:path*`,
      },
      {
        source: "/uploads/:path*",
        destination: `${target}/uploads/:path*`,
      },
      {
        source: "/products/:path*",
        destination: `${target}/products/:path*`,
      },
      {
        source: "/recipient/:path*",
        destination: `${target}/recipient/:path*`,
      },
      {
        source: "/receipts/:path*",
        destination: `${target}/receipts/:path*`,
      },
      {
        source: "/face/:path*",
        destination: `${target}/face/:path*`,
      },
    ];
  },
};

export default nextConfig;

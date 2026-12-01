import type { NextConfig } from "next";

// Static export: the site is plain files on Cloudflare Pages. All data access goes
// through Supabase with Row Level Security, so there is no server to secure here.
// Security headers live in public/_headers (Cloudflare Pages applies them).
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

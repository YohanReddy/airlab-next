import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // NIH 3D sends no CORS headers, so downloads go through this site.
  async rewrites() {
    return [{ source: "/nih/:path*", destination: "https://3d.nih.gov/api/:path*" }];
  },
  cacheComponents: true,
  partialPrefetching: true,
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

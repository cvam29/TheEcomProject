import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e builds into .next-e2e (NEXT_DIST_DIR, see playwright.config.ts) so it never touches a running dev/prod .next.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The dev-only "N" badge defaults to bottom-left, on top of the sidebar's Log out button.
  devIndicators: { position: "bottom-right" },
  // Product and collection forms post their image files through a Server Action (the API takes up to 5 MB each).
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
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

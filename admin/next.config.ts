import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e builds into .next-e2e (NEXT_DIST_DIR, see playwright.config.ts) so it never touches a running dev/prod .next.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The dev-only "N" badge defaults to bottom-left, on top of the sidebar's Log out button.
  devIndicators: { position: "bottom-right" },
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

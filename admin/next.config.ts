import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e builds into .next-e2e (NEXT_DIST_DIR, see playwright.config.ts) so it never touches a running dev/prod .next.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The dev-only "N" badge defaults to bottom-left, on top of the sidebar's Log out button.
  devIndicators: { position: "bottom-right" },
  // Product and collection forms post their image files through a Server Action: at most 5 files of 5 MB each per
  // submit (MAX_FILES_PER_POST in lib/upload.ts), so 30 MB always covers them. Next can't catch a body over the limit.
  experimental: { serverActions: { bodySizeLimit: "30mb" } },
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

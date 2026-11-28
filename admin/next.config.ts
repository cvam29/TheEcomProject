import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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

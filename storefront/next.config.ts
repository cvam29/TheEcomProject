import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e builds into .next-e2e (NEXT_DIST_DIR, see playwright.config.ts) so it never touches a running dev/prod .next.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  devIndicators: { position: "bottom-right" },
  // The help pages read their Markdown at request time (src/app/help/[page]/page.tsx), so it must ship with the server.
  outputFileTracingIncludes: { "/help/*": ["src/content/help/*.md"] },
  images: {
    // The API's blob host (Blob__PublicBaseUrl): Azurite in dev (:10000) and in the storefront e2e stack (:30000).
    // A fork adds its real blob or CDN host here.
    remotePatterns: [new URL("http://localhost:10000/devstoreaccount1/**"), new URL("http://localhost:30000/devstoreaccount1/**")],
    // Only so the local Azurite hosts above can be optimised; remotePatterns still limits which hosts are fetched.
    // ponytail: drop it once the only blob host is a public one.
    dangerouslyAllowLocalIP: true,
  },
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

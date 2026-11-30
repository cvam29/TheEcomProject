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
    // ponytail: off in production unless a fork sets ALLOW_LOCAL_IMAGE_HOSTS=1 (BRANDING.md "Going live").
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_IMAGE_HOSTS === "1",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          // The guest order link carries ?token=; it must not leave the site in a Referer.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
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

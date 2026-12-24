import type { NextConfig } from "next";

import { getSupabaseConfig } from "./src/lib/env";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Standalone output is only needed by the Docker image; `next start` does not use it.
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  // Enables version-skew protection during rolling deployments.
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
  poweredByHeader: false,
  // Keeps the development badge off the sidebar.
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
  async redirects() {
    // The product website will live at "/". Until then, open the app.
    return [{ source: "/", destination: "/app", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(
          process.env.NODE_ENV === "development",
          getSupabaseConfig()?.url,
        ),
      },
    ];
  },
};

export default nextConfig;

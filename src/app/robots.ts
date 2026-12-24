import type { MetadataRoute } from "next";

import { getPublicEnv } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/app", "/auth/"],
    },
    sitemap: new URL("/sitemap.xml", getPublicEnv().NEXT_PUBLIC_SITE_URL).href,
  };
}

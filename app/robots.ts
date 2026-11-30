import type { MetadataRoute } from "next"

import {
  SITE_URL,
  IS_PUBLIC_PRODUCTION,
} from "@/lib/seo"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/"],
    },

    ...(IS_PUBLIC_PRODUCTION
      ? { sitemap: `${SITE_URL}/sitemap.xml` }
      : {}),
  }
}
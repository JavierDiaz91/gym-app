import type { MetadataRoute } from "next"

import {
  SITE_URL,
  IS_PUBLIC_PRODUCTION,
} from "@/lib/seo"

export default function sitemap(): MetadataRoute.Sitemap {
  if (!IS_PUBLIC_PRODUCTION) {
    return []
  }

  return [
    {
      url: SITE_URL,
      changeFrequency: "weekly",
      priority: 1,
    },
  ]
}
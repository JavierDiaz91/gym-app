"use client"

import { Analytics } from "@vercel/analytics/next"

const publicPaths = new Set(["/", "/privacidad", "/terminos", "/cookies", "/tratamiento-datos"])

export function PublicAnalytics() {
  return <Analytics beforeSend={(event) => {
    try {
      const url = new URL(event.url, window.location.origin)
      if (url.origin !== window.location.origin || !publicPaths.has(url.pathname) || event.type !== "pageview") return null
      url.search = ""
      url.hash = ""
      return { ...event, url: url.toString() }
    } catch {
      return null
    }
  }} />
}

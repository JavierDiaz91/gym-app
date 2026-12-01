import type { Metadata } from "next"

import { Header } from "@/components/landing/header"
import { Hero } from "@/components/landing/hero"
import { Services } from "@/components/landing/services"
import { Showcase } from "@/components/landing/showcase"
import { Classes } from "@/components/landing/classes"
import { Pricing } from "@/components/landing/pricing"
import { PaymentTrust } from "@/components/landing/payment-trust"
import { CTA } from "@/components/landing/cta"
import { Footer } from "@/components/landing/footer"

import {
  SITE_URL,
  SITE_NAME,
  SITE_TITLE,
  SITE_DESCRIPTION,
  SITE_OG_IMAGE,
  IS_PUBLIC_PRODUCTION,
} from "@/lib/seo"

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,

  alternates: {
    canonical: SITE_URL,
  },

  robots: {
    index: IS_PUBLIC_PRODUCTION,
    follow: IS_PUBLIC_PRODUCTION,
  },

  openGraph: {
    type: "website",
    locale: "es_AR",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: SITE_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: "Kivra - Tu gimnasio. Todo conectado.",
        type: "image/png",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
}

export default function Home() {
  return (
    <main className="min-h-screen">
      <Header />
      <Hero />
      <Services />
      <Showcase />
      <Classes />
      <Pricing />
      <PaymentTrust />
      <CTA />
      <Footer />
    </main>
  )
}
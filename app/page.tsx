import type { Metadata } from "next"

import { Header } from "@/components/landing/header"
import { Hero } from "@/components/landing/hero"
import { Solutions } from "@/components/landing/solutions"
import { Services } from "@/components/landing/services"
import { Showcase } from "@/components/landing/showcase"
import { Classes } from "@/components/landing/classes"
import { Pricing } from "@/components/landing/pricing"
import { PaymentTrust } from "@/components/landing/payment-trust"
import { FAQ } from "@/components/landing/faq"
import { CTA } from "@/components/landing/cta"
import { Footer } from "@/components/landing/footer"

import {
  getPublicLandingMedia,
  resolveLandingImage,
} from "@/lib/landing/media"

import {
  SITE_URL,
  SITE_NAME,
  SITE_TITLE,
  SITE_DESCRIPTION,
  SITE_OG_IMAGE,
  IS_PUBLIC_PRODUCTION,
} from "@/lib/seo"

export const revalidate = 300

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
        alt: "Kivra - Tu negocio. Todo conectado.",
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

export default async function Home() {
  const media = await getPublicLandingMedia()

  const images = {
    dashboard: resolveLandingImage(media, "dashboard"),
    members: resolveLandingImage(media, "members"),
    reports: resolveLandingImage(media, "reports"),
    memberships: resolveLandingImage(media, "memberships"),
    trainer: resolveLandingImage(media, "trainer"),
    planner: resolveLandingImage(media, "planner"),
    student: resolveLandingImage(media, "student"),
    classes: resolveLandingImage(media, "classes"),
    attendance: resolveLandingImage(media, "attendance"),
  }

  return (
  <main className="min-h-screen overflow-x-clip">
    <Header />
    <Hero images={images} />
    <Solutions />
    <Services images={images} />
    <Showcase images={images} />
    <PaymentTrust />
    <Classes />
    <Pricing />
    <FAQ />
    <CTA />
    <Footer />
  </main>
)
}
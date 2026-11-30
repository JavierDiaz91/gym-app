export const SITE_URL = "https://kivrasaas.vercel.app"

export const SITE_NAME = "Kivra"

export const SITE_TITLE =
  "Kivra | Gestión inteligente para gimnasios"

export const SITE_DESCRIPTION =
  "Gestioná miembros, membresías, cobros, asistencias, clases, entrenadores y rutinas desde una única plataforma de gestión para gimnasios."

export const SITE_OG_IMAGE = "/landing/og-kivra.png"

export const IS_PUBLIC_PRODUCTION =
  process.env.VERCEL_ENV === "production" &&
  process.env.VERCEL_PROJECT_PRODUCTION_URL ===
    "kivrasaas.vercel.app"
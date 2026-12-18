export const SITE_URL = "https://kivrasaas.vercel.app"

export const SITE_NAME = "Kivra"

export const SITE_TITLE =
  "Kivra | Software de gestión y entrenamiento"

export const SITE_DESCRIPTION =
  "Gestioná alumnos, membresías, cobros, rutinas y clases. Kivra conecta la gestión de gimnasios, entrenadores y centros de entrenamiento."

export const SITE_OG_IMAGE = "/landing/og-kivra.png"

export const IS_PUBLIC_PRODUCTION =
  process.env.VERCEL_ENV === "production" &&
  process.env.VERCEL_PROJECT_PRODUCTION_URL ===
    "kivrasaas.vercel.app"
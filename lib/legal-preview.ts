// Los textos en revisión nunca sustituyen los documentos vigentes en producción.
export function legalPreviewEnabled() {
  return process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV === "development"
}

export const legalLinks = [
  { href: "/privacidad", label: "Política de privacidad" },
  { href: "/terminos", label: "Términos y condiciones" },
  { href: "/cookies", label: "Cookies y almacenamiento" },
  { href: "/tratamiento-datos", label: "Acuerdo de tratamiento de datos" },
] as const

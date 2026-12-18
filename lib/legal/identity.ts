import "server-only"

// Configurar por entorno en Vercel. No incluir datos fiscales ni domicilios en Git.
// Los datos configurados se mostrarán en documentos legales del entorno habilitado.
// La modalidad inicial es propuesta comercial individual y acuerdo previo.
function value(key: string): string | null {
  return process.env[key]?.trim() || null
}

export const legalIdentity = {
  brand: "Kivra",
  owner: value("KIVRA_LEGAL_OWNER"),
  taxId: value("KIVRA_LEGAL_TAX_ID"),
  address: value("KIVRA_LEGAL_ADDRESS"),
  locality: value("KIVRA_LEGAL_LOCALITY"),
  province: value("KIVRA_LEGAL_PROVINCE"),
  country: "Argentina",
  contactEmail: value("KIVRA_LEGAL_CONTACT_EMAIL") ?? "kivrasaas@gmail.com",
} as const

export const legalDocumentVersion = "0.2"
export const legalDocumentUpdatedAt = "18/12/2026"

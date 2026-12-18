import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { LegalDraft } from "@/components/legal/legal-draft"
import { document } from "@/lib/legal/processing-draft"
import { legalPreviewEnabled } from "@/lib/legal-preview"

export const metadata: Metadata = {
  title: document.title + " | Kivra",
  robots: { index: false, follow: false },
}

export default function Page() {
  if (!legalPreviewEnabled()) notFound()
  return <LegalDraft document={document} />
}

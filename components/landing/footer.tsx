
import Link from "next/link"

import {
  Activity,
  Dumbbell,
  MessageSquare,
  Instagram,
  ArrowUpRight,
} from "lucide-react"

import { legalLinks, legalPreviewEnabled } from "@/lib/legal-preview"
import { CertificationBadge } from "./certification-badge"

const platformLinks = [
  {
    label: "Soluciones",
    href: "#soluciones",
  },
  {
    label: "Funcionalidades",
    href: "#modulos",
  },
  {
    label: "Perfiles de usuario",
    href: "#perfiles",
  },
  {
    label: "Cobros online",
    href: "#cobros",
  },
  {
    label: "Diferenciales",
    href: "#diferenciales",
  },
]

const commercialLinks = [
  {
    label: "Propuestas comerciales",
    href: "#planes",
  },
  {
    label: "Preguntas frecuentes",
    href: "#preguntas",
  },
  {
    label: "Iniciar sesión",
    href: "/login",
  },
]

const linkClass =
  "w-fit max-w-full text-sm leading-relaxed text-slate-400 transition-colors hover:text-[#00d5d0] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00d5d0]"

export function Footer() {
  return (
    <footer className="relative isolate overflow-hidden border-t border-white/[0.08] bg-[#060f1a] text-slate-400">

      {/* Iluminación ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-32 top-0 size-80 rounded-full bg-[#00d5d0]/[0.04] blur-[120px]" />

        <div className="absolute -right-32 bottom-0 size-80 rounded-full bg-blue-600/[0.04] blur-[120px]" />
      </div>

      <div className="mx-auto w-full max-w-[1440px] px-4 pt-7 sm:px-6 sm:pt-9 lg:px-10">

        {/* Contenido principal */}
        <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-6 sm:gap-x-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-6">

          {/* Identidad Kivra */}
          <div className="col-span-2 min-w-0 lg:col-span-1">

            <Link
              href="/"
              aria-label="Kivra - Inicio"
              className="inline-flex items-center gap-3"
            >

              {/* Logo original */}
              <div className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-cyan-400 bg-[#081827] shadow-[0_0_18px_rgba(0,213,208,0.20)]">

                <Dumbbell
                  aria-hidden="true"
                  className="absolute h-7 w-7 text-cyan-400 opacity-80"
                  strokeWidth={1.6}
                />

                <Activity
                  aria-hidden="true"
                  className="relative h-5 w-5 text-white"
                  strokeWidth={2.6}
                />

              </div>

              <span className="text-2xl font-semibold tracking-tight text-white">
                kivra
              </span>

            </Link>

            <p className="mt-3 text-base font-medium text-slate-200">

              Tu negocio.

              <span className="block text-[#00d5d0]">
                Todo conectado.
              </span>

            </p>

            <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-slate-400">
              Software de gestión y entrenamiento.
              Administración, entrenamiento y alumnos
              conectados en una única plataforma.
            </p>

          </div>

          {/* Plataforma */}
          <nav
            aria-label="Plataforma Kivra"
            className="min-w-0 border-t border-white/[0.07] pt-4 lg:border-t-0 lg:pt-0"
          >

            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-white sm:tracking-[0.16em]">
              Plataforma
            </h3>

            <div className="grid gap-2.5">

              {platformLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={linkClass}
                >
                  {item.label}
                </Link>
              ))}

            </div>

          </nav>

          {/* Comercial */}
          <nav
            aria-label="Información comercial"
            className="min-w-0 border-t border-white/[0.07] pt-4 lg:border-t-0 lg:pt-0"
          >

            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-white sm:tracking-[0.16em]">
              Comercial
            </h3>

            <div className="grid gap-2.5">

              {commercialLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={linkClass}
                >
                  {item.label}
                </Link>
              ))}

            </div>

          </nav>

          {/* Contacto y redes sociales */}
          <div className="col-span-2 min-w-0 border-t border-white/[0.07] pt-4 lg:col-span-1 lg:border-t-0 lg:pt-0">

            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-white">
              Contacto
            </h3>

            <Link
              href="#contacto"
              className="group inline-flex max-w-full items-center gap-2 text-sm font-semibold text-[#00d5d0] transition-colors hover:text-white"
            >

              <MessageSquare
                aria-hidden="true"
                className="size-4 shrink-0"
              />

              Solicitar una demo

              <ArrowUpRight
                aria-hidden="true"
                className="size-3.5 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              />

            </Link>

            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Consultas comerciales y demostraciones.
            </p>

            {/* Instagram oficial */}
            <div className="mt-4">

              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                Seguinos en Instagram
              </p>

              <a
                href="https://www.instagram.com/kivra.saas/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Seguir a Kivra en Instagram, abre en una nueva pestaña"
                className="group inline-flex w-full max-w-sm items-center gap-2.5 rounded-xl border border-white/10 bg-[#0b1927] px-3 py-2 transition-colors duration-200 hover:border-[#00d5d0]/35 hover:bg-[#0d2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00d5d0]"
              >

                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                  <Instagram
                    aria-hidden="true"
                    className="size-5 text-[#00d5d0]"
                    strokeWidth={1.8}
                  />

                </div>

                <div className="min-w-0 flex-1">

                  <p className="text-sm font-semibold text-white transition-colors group-hover:text-[#00d5d0]">
                    @Kivra.saas
                  </p>

                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                    Novedades y actualizaciones
                  </p>

                </div>

                <ArrowUpRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-slate-500 transition-colors group-hover:text-[#00d5d0]"
                />

              </a>

            </div>

          </div>

        </div>

        {/* Información legal y certificaciones */}
        <div className="mt-6 grid min-w-0 items-center gap-4 border-t border-white/[0.08] py-4 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:gap-6">

          {/* Derechos reservados */}
          <div className="min-w-0 text-xs leading-relaxed">

            <p className="text-slate-400">
              &copy; {new Date().getFullYear()} Kivra.
              Todos los derechos reservados.
            </p>

            <p className="mt-1 text-slate-500">
              Desarrollado en Argentina 🇦🇷
            </p>

          </div>

          {/* Información legal: los borradores están limitados a preview y desarrollo. */}
          <nav aria-label="Información legal" className="flex min-w-0 flex-col gap-1.5 text-xs">
            <p className="font-semibold uppercase tracking-wider text-white">Legal</p>
            {(legalPreviewEnabled() ? legalLinks : legalLinks.slice(0, 1)).map(link => (
              <Link key={link.href} href={link.href} className="w-fit text-slate-400 transition-colors hover:text-[#00d5d0]">{link.label}</Link>
            ))}
            {legalPreviewEnabled() && <p className="text-amber-300">Documentos en revisión</p>}
          </nav>

          {/* Certificación Mercado Pago */}
          <div className="flex min-w-0 justify-start lg:justify-end">

            <CertificationBadge variant="footer" />

          </div>

        </div>

      </div>

      {/* Línea de identidad visual */}
      <div
        aria-hidden="true"
        className="h-0.5 bg-gradient-to-r from-transparent via-[#00d5d0]/40 to-transparent"
      />

    </footer>
  )
}

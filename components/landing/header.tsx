"use client"

import Link from "next/link"
import { useState } from "react"

import {
  Menu,
  Activity,
  Dumbbell,
  ArrowRight,
  Instagram,
  ArrowUpRight,
  LogIn,
} from "lucide-react"

import { Button } from "@/components/ui/button"

import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

const navLinks = [
  { href: "#producto", label: "Producto" },
  { href: "#modulos", label: "Módulos" },
  { href: "#perfiles", label: "Para cada rol" },
  { href: "#planes", label: "Planes" },
  { href: "#contacto", label: "Contacto" },
]

interface BrandProps {
  onClick?: () => void
  compact?: boolean
}

function Brand({
  onClick,
  compact = false,
}: BrandProps) {
  return (
    <Link
      href="/"
      onClick={onClick}
      aria-label="Kivra - Inicio"
      className="flex min-w-0 shrink-0 items-center gap-3"
    >

      {/* Logo original de Kivra */}
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-cyan-400 bg-[#081827] shadow-[0_0_22px_rgba(0,213,208,0.24)]">

        <Dumbbell
          aria-hidden="true"
          className="absolute h-7 w-7 text-cyan-400 opacity-80"
          strokeWidth={1.6}
        />

        <Activity
          aria-hidden="true"
          className="relative h-5 w-5 text-white drop-shadow-[0_0_5px_#00d5d0]"
          strokeWidth={2.6}
        />

      </div>

      <div className="min-w-0 leading-none">

        <span className="block text-xl font-semibold tracking-[-0.04em] text-white">
          kivra
        </span>

        <span
          className={`mt-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-slate-400 ${
            compact
              ? "block"
              : "hidden sm:block lg:hidden xl:block"
          }`}
        >
          Gestión inteligente de gimnasios
        </span>

      </div>

    </Link>
  )
}

export function Header() {
  const [isOpen, setIsOpen] = useState(false)

  function closeMenu() {
    setIsOpen(false)
  }

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.08] bg-[#071320]/90 text-white shadow-[0_4px_30px_rgba(0,0,0,0.12)] backdrop-blur-xl">

      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">

        <div className="flex h-18 min-w-0 items-center justify-between gap-4">

          {/* Identidad visual */}
          <Brand />

          {/* Navegación de escritorio */}
          <nav
            aria-label="Navegación principal"
            className="hidden items-center gap-5 lg:flex xl:gap-7"
          >

            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="group relative whitespace-nowrap py-2 text-sm font-medium text-slate-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00d5d0]"
              >

                {link.label}

                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-px origin-center scale-x-0 bg-[#00d5d0] transition-transform duration-200 group-hover:scale-x-100"
                />

              </Link>
            ))}

          </nav>

          {/* Acciones de escritorio */}
          <div className="hidden shrink-0 items-center gap-2 lg:flex xl:gap-3">

            <Button
              variant="ghost"
              className="min-h-10 rounded-xl px-3 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              asChild
            >

              <Link href="/login">
                Iniciar sesión
              </Link>

            </Button>

            <Button
              className="min-h-10 rounded-xl bg-[#00d5d0] px-4 text-sm font-semibold text-[#071320] shadow-[0_0_20px_rgba(0,213,208,0.12)] transition-colors hover:bg-[#2ae8e2]"
              asChild
            >

              <Link href="#contacto">

                Solicitar una demo

                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />

              </Link>

            </Button>

          </div>

          {/* Acciones y menú móvil */}
          <div className="flex shrink-0 items-center gap-2 lg:hidden">

            <Button
              variant="ghost"
              className="hidden rounded-xl text-sm font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white sm:inline-flex"
              asChild
            >

              <Link href="/login">
                Iniciar sesión
              </Link>

            </Button>

            <Sheet
              open={isOpen}
              onOpenChange={setIsOpen}
            >

              <SheetTrigger asChild>

                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Abrir menú de navegación"
                  className="size-11 rounded-xl border border-white/10 bg-white/[0.03] text-white transition-colors hover:border-[#00d5d0]/25 hover:bg-[#00d5d0]/10 hover:text-[#00d5d0]"
                >

                  <Menu
                    aria-hidden="true"
                    className="size-5"
                  />

                </Button>

              </SheetTrigger>

              <SheetContent
                side="right"
                aria-describedby={undefined}
                className="flex h-full w-[min(360px,100vw)] max-w-full flex-col gap-0 overflow-y-auto border-white/10 bg-[#081522] p-0 text-white sm:max-w-[360px]"
              >

                <SheetHeader className="sr-only">

                  <SheetTitle>
                    Menú de navegación
                  </SheetTitle>

                </SheetHeader>

                {/* Identidad del menú */}
                <div className="border-b border-white/[0.08] px-5 pb-6 pt-14">

                  <Brand
                    compact
                    onClick={closeMenu}
                  />

                  <p className="mt-5 text-sm font-medium text-slate-300">

                    Tu gimnasio.

                    <span className="ml-1 text-[#00d5d0]">
                      Todo conectado.
                    </span>

                  </p>

                </div>

                {/* Navegación móvil */}
                <div className="flex-1 px-5 py-6">

                  <p className="mb-4 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Explorá Kivra
                  </p>

                  <nav
                    aria-label="Navegación móvil"
                    className="flex flex-col gap-1"
                  >

                    {navLinks.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={closeMenu}
                        className="group flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-300 transition-colors hover:bg-[#00d5d0]/[0.07] hover:text-[#00d5d0]"
                      >

                        {link.label}

                        <ArrowRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-slate-600 transition-colors group-hover:text-[#00d5d0]"
                        />

                      </Link>
                    ))}

                  </nav>

                  {/* Acciones comerciales */}
                  <div className="mt-6 grid gap-3 border-t border-white/[0.08] pt-6">

                    <Button
                      variant="outline"
                      className="min-h-12 rounded-xl border-white/10 bg-[#0b1927] font-medium text-white hover:border-[#00d5d0]/25 hover:bg-[#0d2430] hover:text-white"
                      asChild
                    >

                      <Link
                        href="/login"
                        onClick={closeMenu}
                      >

                        <LogIn
                          aria-hidden="true"
                          className="size-4"
                        />

                        Iniciar sesión

                      </Link>

                    </Button>

                    <Button
                      className="min-h-12 rounded-xl bg-[#00d5d0] font-semibold text-[#071320] shadow-[0_0_20px_rgba(0,213,208,0.12)] hover:bg-[#2ae8e2]"
                      asChild
                    >

                      <Link
                        href="#contacto"
                        onClick={closeMenu}
                      >

                        Solicitar una demo

                        <ArrowRight
                          aria-hidden="true"
                          className="size-4"
                        />

                      </Link>

                    </Button>

                  </div>

                </div>

                {/* Redes sociales */}
                <div className="border-t border-white/[0.08] px-5 py-6">

                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Seguinos
                  </p>

                  <a
                    href="https://www.instagram.com/kivra.saas/"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Kivra en Instagram, abre en una nueva pestaña"
                    className="group flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0b1927] p-3 transition-colors hover:border-[#00d5d0]/25 hover:bg-[#0d2430]"
                  >

                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                      <Instagram
                        aria-hidden="true"
                        className="size-5 text-[#00d5d0]"
                        strokeWidth={1.8}
                      />

                    </div>

                    <div className="min-w-0 flex-1">

                      <p className="text-sm font-semibold text-white">
                        @Kivra.saas
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        Novedades y actualizaciones
                      </p>

                    </div>

                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-slate-500 group-hover:text-[#00d5d0]"
                    />

                  </a>

                  <p className="mt-5 text-center text-[11px] text-slate-500">
                    Desarrollado en Argentina 🇦🇷
                  </p>

                </div>

              </SheetContent>

            </Sheet>

          </div>

        </div>
      </div>
    </header>
  )
}
"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Menu, Activity, Dumbbell } from "lucide-react";
import { useState } from "react";

const navLinks = [
  { href: "#producto", label: "Producto" },
  { href: "#modulos", label: "Módulos" },
  { href: "#perfiles", label: "Para cada rol" },
  { href: "#planes", label: "Planes" },
  { href: "#contacto", label: "Contacto" },
];

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3">
      <div className="relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-cyan-400 bg-[#081827] shadow-[0_0_22px_rgba(0,213,208,0.24)]"><Dumbbell className="absolute h-7 w-7 text-cyan-400 opacity-80" strokeWidth={1.6} /><Activity className="relative h-5 w-5 text-white drop-shadow-[0_0_5px_#00d5d0]" strokeWidth={2.6} /></div>
      <div className="leading-none">
        <span className="block text-xl font-semibold tracking-[-0.04em] text-white">kivra</span>
        <span className="mt-1 block text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-500">Gestión inteligente de gimnasios</span>
      </div>
    </Link>
  );
}

export function Header() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.06] bg-[#071320]/85 backdrop-blur-xl">
      <div className="container mx-auto px-4">
        <div className="flex h-18 items-center justify-between">
          <Brand />

          <nav className="hidden items-center gap-8 lg:flex">
            {navLinks.map((link) => (
              <Link key={link.href} href={link.href} className="text-sm font-medium text-zinc-400 transition-colors hover:text-white">
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Button variant="ghost" className="rounded-xl text-zinc-300 hover:bg-white/[0.06] hover:text-white" asChild>
              <Link href="/login">Iniciar sesión</Link>
            </Button>
            <Button className="rounded-xl bg-[#00d5d0] text-[#071320] hover:bg-[#2ae8e2]" asChild>
              <Link href="#contacto">Solicitar una demo</Link>
            </Button>
          </div>

          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button variant="ghost" size="icon" className="rounded-xl text-zinc-300 hover:bg-white/10">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Abrir menú</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[310px] border-white/10 bg-[#081827] text-white">
              <SheetHeader><SheetTitle className="sr-only">Menú de navegación</SheetTitle></SheetHeader>
              <div className="mt-6"><Brand /></div>
              <nav className="mt-10 flex flex-col gap-2">
                {navLinks.map((link) => (
                  <Link key={link.href} href={link.href} onClick={() => setIsOpen(false)} className="rounded-xl px-3 py-3 text-base font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white">
                    {link.label}
                  </Link>
                ))}
                <div className="mt-5 grid gap-3 border-t border-white/10 pt-5">
                  <Button variant="outline" className="rounded-xl border-white/10 bg-transparent text-white" asChild>
  <Link href="/login" onClick={() => setIsOpen(false)}>
    Iniciar sesión
  </Link>
</Button>
                  <Button className="rounded-xl bg-[#00d5d0] text-[#071320]" asChild>
  <Link href="#contacto" onClick={() => setIsOpen(false)}>
    Solicitar una demo
  </Link>
</Button>
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

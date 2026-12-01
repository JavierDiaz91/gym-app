
import Link from "next/link";
import { Activity, Dumbbell, MessageSquare } from "lucide-react";
import { CertificationBadge } from "./certification-badge";

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06] bg-[#071320] py-14 text-slate-400">
      <div className="mx-auto max-w-7xl px-6 sm:px-8">

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.8fr_1fr]">

          {/* Identidad Kivra */}
          <div className="max-w-sm">
            <Link href="/" className="inline-flex items-center gap-3">
              <div className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-cyan-400 bg-[#081827] shadow-[0_0_18px_rgba(0,213,208,0.20)]">
                <Dumbbell
                  className="absolute h-7 w-7 text-cyan-400 opacity-80"
                  strokeWidth={1.6}
                />

                <Activity
                  className="relative h-5 w-5 text-white"
                  strokeWidth={2.6}
                />
              </div>

              <span className="text-2xl font-semibold tracking-tight text-white">
                kivra
              </span>
            </Link>

            <p className="mt-5 text-sm leading-7">
              Gestión inteligente de gimnasios.
              Conectamos la administración, el entrenamiento
              y la experiencia de tus alumnos en una única plataforma.
            </p>
          </div>

          {/* Plataforma */}
          <div>
            <h3 className="mb-5 text-xs font-semibold uppercase tracking-[0.16em] text-white">
              Plataforma
            </h3>

            <div className="grid gap-4 text-sm">
              <Link
                href="#producto"
                className="transition-colors hover:text-cyan-300"
              >
                Producto
              </Link>

              <Link
                href="#modulos"
                className="transition-colors hover:text-cyan-300"
              >
                Funcionalidades
              </Link>

              <Link
                href="#perfiles"
                className="transition-colors hover:text-cyan-300"
              >
                Perfiles de usuario
              </Link>

              <Link
                href="#diferenciales"
                className="transition-colors hover:text-cyan-300"
              >
                Diferenciales
              </Link>
            </div>
          </div>

          {/* Comercial */}
          <div>
            <h3 className="mb-5 text-xs font-semibold uppercase tracking-[0.16em] text-white">
              Comercial
            </h3>

            <div className="grid gap-4 text-sm">
              <Link
                href="#planes"
                className="transition-colors hover:text-cyan-300"
              >
                Planes comerciales
              </Link>

              <Link
                href="/login"
                className="transition-colors hover:text-cyan-300"
              >
                Iniciar sesión
              </Link>
            </div>
          </div>

          {/* Contacto */}
          <div>
            <h3 className="mb-5 text-xs font-semibold uppercase tracking-[0.16em] text-white">
              Contacto
            </h3>

            <Link
              href="#contacto"
              className="inline-flex items-center gap-2 text-sm font-medium text-cyan-300 transition-colors hover:text-white"
            >
              <MessageSquare className="h-4 w-4 shrink-0" />
              Solicitar una demo
            </Link>

            <p className="mt-4 text-sm leading-6">
              Consultas comerciales y demostraciones
              de la plataforma.
            </p>
          </div>

        </div>

        {/* Información legal y certificaciones */}
        <div className="mt-12 grid items-center gap-6 border-t border-white/[0.08] pt-7 lg:grid-cols-[1fr_auto_auto] lg:gap-10">

          {/* Derechos reservados */}
          <div className="text-xs leading-6">
            <p>
              &copy; {new Date().getFullYear()} Kivra.
              Todos los derechos reservados.
            </p>

            <p className="mt-1 text-slate-500">
              Desarrollado en Argentina 🇦🇷
            </p>
          </div>

          {/* Privacidad */}
          <div className="flex flex-col gap-2 text-xs">
            <Link
              href="/privacidad"
              className="transition-colors hover:text-[#00d5d0]"
            >
              Política de privacidad
            </Link>

            <span className="text-slate-500">
              Tecnología para conectar tu gimnasio.
            </span>
          </div>

          {/* Certificación Mercado Pago */}
          <div className="flex justify-start lg:justify-end">
            <CertificationBadge variant="footer" />
          </div>

        </div>

      </div>
    </footer>
  );
}

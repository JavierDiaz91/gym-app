
import {
  ShieldCheck,
  Building2,
  SlidersHorizontal,
  MonitorSmartphone,
  Cloud,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";

const principles = [
  {
    icon: ShieldCheck,
    title: "Seguridad y control de accesos",
    description:
      "Autenticación segura, recuperación de contraseña y permisos diferenciados para cada perfil de usuario.",
  },
  {
    icon: Building2,
    title: "Cada gimnasio, su propio espacio",
    description:
      "La información de alumnos, entrenadores y operaciones se mantiene separada entre gimnasios.",
  },
  {
    icon: SlidersHorizontal,
    title: "Una plataforma que se adapta a vos",
    description:
      "Módulos configurables según las necesidades de cada gimnasio y las responsabilidades de sus usuarios.",
  },
  {
    icon: MonitorSmartphone,
    title: "Disponible desde cualquier dispositivo",
    description:
      "Accedé desde tu computadora, tablet o celular, con una interfaz adaptada a cada pantalla.",
  },
  {
    icon: Cloud,
    title: "Toda tu gestión en la nube",
    description:
      "Sin instalaciones locales, con acceso online y actualizaciones centralizadas de la plataforma.",
  },
  {
    icon: TrendingUp,
    title: "Preparado para acompañar tu crecimiento",
    description:
      "Una plataforma diseñada para acompañar la evolución de tu gimnasio, tus alumnos y tu equipo de trabajo.",
  },
];

export function Classes() {
  return (
    <section
      id="diferenciales"
      className="relative scroll-mt-20 overflow-hidden border-t border-white/[0.06] bg-[#081827] py-16 text-white lg:py-24"
    >
      {/* Fondo ambiental */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 top-20 h-96 w-96 rounded-full bg-cyan-400/[0.06] blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-7xl px-6 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">

          {/* Presentación */}
          <div className="max-w-xl lg:pt-6">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
              Tecnología al servicio de tu gimnasio
            </span>

            <h2 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-[-0.045em] sm:text-5xl">
              Diseñado para hoy.
              <span className="mt-1 block text-cyan-300">
                Preparado para crecer.
              </span>
            </h2>

            <p className="mt-6 text-base leading-8 text-slate-400 sm:text-lg">
              Cada gimnasio tiene su propia forma de trabajar.
              Por eso, Kivra combina tecnología, flexibilidad
              y herramientas de gestión en una plataforma
              que se adapta a tu negocio.
            </p>

            <div className="mt-8 border-l-2 border-cyan-400 pl-5">
              <p className="text-lg font-medium leading-7 text-slate-200">
                Vos enfocáte en tu gimnasio.
                <span className="mt-1 block text-cyan-300">
                  Kivra conecta tu gestión.
                </span>
              </p>
            </div>

            <Link
              href="#contacto"
              className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-cyan-300 transition-colors hover:text-white"
            >
              Descubrí cómo Kivra puede ayudarte
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Diferenciales */}
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {principles.map((item) => (
              <article
                key={item.title}
                className="group flex items-start gap-5 py-6"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/15 bg-cyan-400/[0.07] transition-colors group-hover:bg-cyan-400/15">
                  <item.icon
                    className="h-6 w-6 text-cyan-300"
                    strokeWidth={1.7}
                  />
                </div>

                <div>
                  <h3 className="text-lg font-semibold tracking-tight text-white">
                    {item.title}
                  </h3>

                  <p className="mt-2 text-sm leading-6 text-slate-400 sm:text-base">
                    {item.description}
                  </p>
                </div>
              </article>
            ))}
          </div>

        </div>
      </div>
    </section>
  );
}

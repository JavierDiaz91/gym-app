
import {
  LayoutDashboard,
  Dumbbell,
  Smartphone,
  CheckCircle2,
  SlidersHorizontal,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";

const areas = [
  {
    icon: LayoutDashboard,
    number: "01",
    title: "Gestión administrativa",
    description:
      "Organizá tu negocio, simplificá las tareas diarias y mantené el control de cada operación.",
    items: [
      "Administración de alumnos y entrenadores",
      "Membresías, vencimientos y renovaciones",
      "Registro de cobros e historial de pagos",
      "Control de ingresos mediante QR",
      "Pases diarios y paquetes de ingresos",
      "Reportes y seguimiento de asistencias",
    ],
  },
  {
    icon: Dumbbell,
    number: "02",
    title: "Gestión deportiva",
    description:
      "Profesionalizá el trabajo de tus entrenadores con herramientas pensadas para la planificación deportiva.",
    items: [
      "Planificador semanal de entrenamientos",
      "Biblioteca de ejercicios con imágenes",
      "Planes de entrenamiento personalizados",
      "Asignación y seguimiento de rutinas",
      "Categorías de entrenamiento",
      "Clases, horarios, cupos y reservas",
    ],
  },
  {
    icon: Smartphone,
    number: "03",
    title: "Experiencia del alumno",
    description:
      "Ofrecé una experiencia digital que conecte a cada alumno con su gimnasio, esté donde esté.",
    items: [
      "Portal personal desde el celular",
      "Consulta de membresías y vencimientos",
      "Visualización de planes de entrenamiento",
      "Registro y seguimiento de entrenamientos",
      "Reserva y cancelación de clases",
      "Historial de pagos y actividad",
    ],
  },
];

export function Services() {
  return (
    <section
      id="modulos"
      className="scroll-mt-20 border-t border-white/[0.06] bg-[#081827] py-16 text-white lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-8">

        {/* Encabezado de sección */}
        <div className="mx-auto mb-12 max-w-3xl text-center">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Mucho más que un sistema de gestión
          </span>

          <h2 className="mt-4 text-3xl font-semibold tracking-[-0.045em] sm:text-4xl lg:text-5xl">
            Todo lo que tu gimnasio necesita
            <span className="block text-cyan-300">
              para crecer.
            </span>
          </h2>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-400 sm:text-lg">
            Simplificá tu administración, profesionalizá
            tus entrenamientos y ofrecé una mejor
            experiencia a tus alumnos.
          </p>
        </div>

        {/* Áreas funcionales */}
        <div className="grid gap-5 lg:grid-cols-3">
          {areas.map((area) => (
            <article
              key={area.title}
              className="group flex h-full flex-col rounded-[24px] border border-white/[0.08] bg-[#0c1e2d] p-6 transition-colors duration-300 hover:border-cyan-400/30 sm:p-7"
            >
              {/* Icono y numeración */}
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/15 bg-cyan-400/10">
                  <area.icon
                    className="h-6 w-6 text-cyan-300"
                    strokeWidth={1.8}
                  />
                </div>

                <span className="text-sm font-medium tracking-widest text-slate-500">
                  {area.number}
                </span>
              </div>

              {/* Presentación */}
              <h3 className="mt-6 text-xl font-semibold tracking-tight sm:text-2xl">
                {area.title}
              </h3>

              <p className="mt-3 flex-1 text-sm leading-7 text-slate-400">
                {area.description}
              </p>

              {/* Funcionalidades */}
              <ul className="mt-6 space-y-4 border-t border-white/[0.08] pt-6">
                {area.items.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300"
                      strokeWidth={1.8}
                    />

                    <span className="text-sm leading-6 text-slate-300">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        {/* Personalización de módulos */}
        <div className="relative mt-8 overflow-hidden rounded-[24px] border border-cyan-400/15 bg-gradient-to-r from-cyan-400/[0.07] to-blue-500/[0.04] p-6 sm:p-8">

          <div className="pointer-events-none absolute right-0 top-0 h-48 w-48 rounded-full bg-cyan-400/10 blur-[100px]" />

          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">

            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10">
                <SlidersHorizontal
                  className="h-7 w-7 text-cyan-300"
                  strokeWidth={1.8}
                />
              </div>

              <div>
                <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">
                  Tu gimnasio, tu configuración.
                </h3>

                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
                  Kivra se adapta a las necesidades de cada
                  gimnasio, con módulos configurables y
                  funcionalidades diferenciadas según el
                  perfil de cada usuario.
                </p>
              </div>
            </div>

            <Link
              href="#contacto"
              className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-cyan-300 transition-colors hover:text-white"
            >
              Conocé las posibilidades
              <ArrowRight className="h-4 w-4" />
            </Link>

          </div>
        </div>

      </div>
    </section>
  );
}

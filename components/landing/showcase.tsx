
"use client";

import { useState } from "react";
import Image from "next/image";
import {
  LayoutDashboard,
  Dumbbell,
  Smartphone,
  CalendarDays,
  CheckCircle2,
  Maximize2,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

const profiles = [
  {
    id: "admin",
    label: "Administrador",
    icon: LayoutDashboard,
    title: "El control de tu gimnasio, en tus manos.",
    description:
      "Centralizá la gestión administrativa y financiera de tu gimnasio desde un único panel.",
    image: "/landing/administrador.png",
    features: [
      "Indicadores de actividad e ingresos",
      "Gestión de alumnos y membresías",
      "Control de cobros y asistencias",
      "Reportes y configuración del gimnasio",
    ],
  },
  {
    id: "trainer",
    label: "Entrenador",
    icon: Dumbbell,
    title: "Profesionalizá cada entrenamiento.",
    description:
      "Organizá tus alumnos, planificá entrenamientos y realizá el seguimiento de su evolución.",
    image: "/landing/entrenador.png",
    features: [
      "Administración de alumnos vinculados",
      "Biblioteca personal de ejercicios",
      "Asignación de entrenamientos",
      "Seguimiento deportivo",
    ],
  },
  {
    id: "planner",
    label: "Planificador",
    icon: CalendarDays,
    title: "Entrenamientos con una estructura profesional.",
    description:
      "Diseñá planes deportivos organizados por semanas, días y bloques de entrenamiento.",
    image: "/landing/planificador.png",
    features: [
      "Planificación de múltiples semanas",
      "Entrada en calor, fuerza y circuitos",
      "Ejercicios con imágenes",
      "Publicación y asignación de planes",
    ],
  },
  {
    id: "member",
    label: "Alumno",
    icon: Smartphone,
    title: "Tu gimnasio, siempre con vos.",
    description:
      "Una experiencia personal para consultar entrenamientos, membresías y actividad desde cualquier dispositivo.",
    image: "/landing/alumno.png",
    features: [
      "Consulta de membresía y vencimiento",
      "Planes de entrenamiento asignados",
      "Reservas de clases",
      "Historial de pagos y actividad",
    ],
  },
];

export function Showcase() {
  const [active, setActive] = useState("admin");
  const [expanded, setExpanded] = useState(false);

  const profile =
    profiles.find((item) => item.id === active) ?? profiles[0];

  return (
    <section
      id="perfiles"
      className="scroll-mt-20 border-t border-white/[0.06] bg-[#071320] py-16 text-white lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-8">

        {/* Encabezado */}
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Conocé Kivra por dentro
          </p>

          <h2 className="mt-4 text-3xl font-semibold tracking-[-0.045em] sm:text-4xl lg:text-5xl">
            Tres experiencias.
            <span className="block text-cyan-300">
              Un mismo gimnasio.
            </span>
          </h2>

          <p className="mt-5 text-base leading-7 text-slate-400 sm:text-lg">
            Descubrí cómo funciona Kivra con herramientas
            específicas para cada perfil.
          </p>
        </div>

        {/* Selector de perfiles */}
        <div className="mx-auto mb-10 grid max-w-3xl grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.025] p-2 sm:grid-cols-4">
          {profiles.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={active === item.id}
              onClick={() => setActive(item.id)}
              className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
                active === item.id
                  ? "bg-[#00d5d0] text-[#071320]"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {item.label}
            </button>
          ))}
        </div>

        {/* Presentación del perfil */}
        <div className="grid items-center gap-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-12">

          {/* Información comercial */}
          <div key={profile.id}>
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10">
              <profile.icon className="h-6 w-6 text-cyan-300" />
            </div>

            <h3 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              {profile.title}
            </h3>

            <p className="mt-4 text-base leading-7 text-slate-400">
              {profile.description}
            </p>

            <ul className="mt-7 space-y-4">
              {profile.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-3"
                >
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-cyan-300" />

                  <span className="text-sm leading-6 text-slate-300">
                    {feature}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Captura real del sistema */}
          <div className="relative min-w-0">
            <div className="pointer-events-none absolute -inset-4 rounded-3xl bg-cyan-400/10 blur-3xl" />

            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1b2b] shadow-2xl">

              {/* Barra superior */}
              <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
                <div className="flex gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                </div>

                <span className="text-xs text-slate-400">
                  Kivra · {profile.label}
                </span>

                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  aria-label="Ampliar captura"
                  className="ml-auto rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-cyan-300"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>

              {/* Imagen */}
              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-label={`Ampliar vista de ${profile.label}`}
                className="block w-full cursor-zoom-in"
              >
                <div className="relative w-full bg-[#050a12]">
                  <Image
  src={profile.image}
  alt={`Captura real de Kivra - ${profile.label}`}
  width={1920}
  height={1080}
  sizes="(max-width: 1024px) 100vw, 70vw"
  className="block h-auto w-full"
/>
                </div>
              </button>
            </div>

            <p className="mt-4 text-center text-xs text-slate-400">
              Captura real de Kivra · Entorno de demostración
            </p>
          </div>
        </div>
      </div>

      {/* Visor ampliado */}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="max-h-[95vh] w-[95vw] max-w-[1400px] overflow-auto border-white/10 bg-[#071320] p-3 text-white sm:max-w-[1400px] sm:p-5">

          <DialogTitle className="flex items-center gap-3 pr-8 text-base">
            <profile.icon className="h-5 w-5 text-cyan-300" />
            Kivra · {profile.label}
          </DialogTitle>

          <div className="relative h-[75vh] w-full">
            <Image
              src={profile.image}
              alt={`Vista ampliada de ${profile.label}`}
              fill
              sizes="95vw"
              className="object-contain"
            />
          </div>

          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="mx-auto flex items-center gap-2 rounded-xl border border-white/10 px-5 py-2 text-sm text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
            Cerrar vista
          </button>

        </DialogContent>
      </Dialog>
    </section>
  );
}

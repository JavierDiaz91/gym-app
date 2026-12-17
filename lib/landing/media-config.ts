export const LANDING_MEDIA_SLOTS = [
  {
    key: "dashboard",
    title: "Dashboard Premium",
    description: "Portada principal de Kivra",
    fallback: "/landing/administrador.png",
  },
  {
    key: "members",
    title: "Gestión de alumnos",
    description: "Directorio y fichas de alumnos",
    fallback: null,
  },
  {
    key: "reports",
    title: "Ingresos y reportes",
    description: "Estadísticas y análisis financiero",
    fallback: null,
  },
  {
    key: "memberships",
    title: "Membresías y pagos",
    description: "Gestión de planes y cobranzas",
    fallback: null,
  },
  {
    key: "trainer",
    title: "Panel del entrenador",
    description: "Gestión y seguimiento deportivo",
    fallback: "/landing/entrenador.png",
  },
  {
    key: "planner",
    title: "Planificador deportivo",
    description: "Planes y rutinas de entrenamiento",
    fallback: "/landing/planificador.png",
  },
  {
    key: "student",
    title: "Experiencia del alumno",
    description: "Entrenamiento desde el celular",
    fallback: "/landing/alumno.png",
  },
  {
    key: "classes",
    title: "Clases y reservas",
    description: "Calendario y gestión de actividades",
    fallback: null,
  },
  {
    key: "attendance",
    title: "Asistencias y QR",
    description: "Control de ingresos al gimnasio",
    fallback: null,
  },
] as const;

export type LandingMediaKey =
  (typeof LANDING_MEDIA_SLOTS)[number]["key"];

export interface LandingMediaAsset {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
  updatedAt: string;
}

export type LandingMediaConfig = Partial<
  Record<LandingMediaKey, LandingMediaAsset>
>;

export const LANDING_MEDIA_MAX_BYTES = 2 * 1024 * 1024;

export const LANDING_MEDIA_ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const LANDING_MEDIA_PREFIX = "kivra-landing/";

export function isLandingMediaKey(
  value: unknown
): value is LandingMediaKey {
  return LANDING_MEDIA_SLOTS.some(
    (slot) => slot.key === value
  );
}
export type LandingImages = Record<
  LandingMediaKey,
  string | null
>;
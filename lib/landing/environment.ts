
import "server-only";

const LANDING_ENVIRONMENTS = {
  development: {
    databaseHosts: [
      "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech",
      "ep-cold-night-ahc1wyc1.c-3.us-east-1.aws.neon.tech",
    ],
    databaseName: "neondb",
    blobHostname:
      "3bjnylpvcrluotrq.public.blob.vercel-storage.com",
  },

  production: {
    databaseHosts: [
      "ep-damp-recipe-ah8rktyk-pooler.c-3.us-east-1.aws.neon.tech",
      "ep-damp-recipe-ah8rktyk.c-3.us-east-1.aws.neon.tech",
    ],
    databaseName: "neondb",
    blobHostname:
      "uhm73niokmnlt0ac.public.blob.vercel-storage.com",
  },
} as const;

export type LandingEnvironment =
  keyof typeof LANDING_ENVIRONMENTS;

export function getLandingEnvironment(): LandingEnvironment {
  const environment = process.env.VERCEL_ENV;

  if (environment === "production") {
    return "production";
  }

  if (
    environment === "preview" ||
    environment === "development"
  ) {
    return "development";
  }

  if (!environment && !process.env.VERCEL) {
    return "development";
  }

  throw new Error(
    "Entorno comercial desconocido o no autorizado."
  );
}

export function isLandingDatabaseAuthorized(): boolean {
  try {
    const environment = getLandingEnvironment();
    const expected = LANDING_ENVIRONMENTS[environment];

    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      return false;
    }

    const url = new URL(connectionString);

    const allowedHosts: readonly string[] =
      expected.databaseHosts;

    return (
      ["postgresql:", "postgres:"].includes(url.protocol) &&
      allowedHosts.includes(url.hostname) &&
      url.pathname === `/${expected.databaseName}` &&
      (!url.port || url.port === "5432") &&
      !url.hash &&
      url.searchParams.get("sslmode") === "require" &&
      !url.searchParams.has("host") &&
      !url.searchParams.has("hostaddr") &&
      !url.searchParams.has("port") &&
      !url.searchParams.has("dbname") &&
      !url.searchParams.has("service")
    );
  } catch {
    return false;
  }
}

export function assertLandingDatabaseAuthorized(): void {
  if (!isLandingDatabaseAuthorized()) {
    throw new Error(
      "La conexión comercial no corresponde al entorno autorizado."
    );
  }
}

export function getExpectedLandingBlobHostname(): string {
  const environment = getLandingEnvironment();

  return LANDING_ENVIRONMENTS[environment].blobHostname;
}

export function isLandingBlobUrlAuthorized(
  value: string
): boolean {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === getExpectedLandingBlobHostname() &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

export function areLandingMediaWritesEnabled(): boolean {
  return (
    process.env.KIVRA_LANDING_MEDIA_WRITES_ENABLED === "true" &&
    isLandingDatabaseAuthorized()
  );
}

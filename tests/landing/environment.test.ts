
import assert from "node:assert/strict";

import {
  getLandingEnvironment,
  isLandingDatabaseAuthorized,
  assertLandingDatabaseAuthorized,
  isLandingBlobUrlAuthorized,
  areLandingMediaWritesEnabled,
} from "../../lib/landing/environment";

const DEV_HOST =
  "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech";

const PROD_HOST =
  "ep-damp-recipe-ah8rktyk-pooler.c-3.us-east-1.aws.neon.tech";

const DEV_BLOB =
  "https://3bjnylpvcrluotrq.public.blob.vercel-storage.com";

const PROD_BLOB =
  "https://uhm73niokmnlt0ac.public.blob.vercel-storage.com";

const originalEnv = { ...process.env };

let passed = 0;
let failed = 0;

function resetEnvironment() {
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;

  process.env.DATABASE_URL =
    `postgresql://test:test@${DEV_HOST}/neondb?sslmode=require`;

  process.env.KIVRA_LANDING_MEDIA_WRITES_ENABLED =
    "true";
}

function test(name: string, fn: () => void) {
  resetEnvironment();

  try {
    fn();
    passed++;
    console.log(`[OK] ${name}`);
  } catch {
    failed++;
    console.error(`[FAIL] ${name}`);
  }
}

try {
  test("Local utiliza entorno DEV", () => {
    assert.equal(getLandingEnvironment(), "development");
  });

  test("Preview utiliza entorno DEV", () => {
    process.env.VERCEL_ENV = "preview";

    assert.equal(getLandingEnvironment(), "development");
  });

  test("Production utiliza entorno PROD", () => {
    process.env.VERCEL_ENV = "production";

    assert.equal(getLandingEnvironment(), "production");
  });

  test("Neon DEV autorizado en local", () => {
    assert.equal(isLandingDatabaseAuthorized(), true);
  });

  test("Neon PROD bloqueado en local", () => {
    process.env.DATABASE_URL =
      `postgresql://test:test@${PROD_HOST}/neondb?sslmode=require`;

    assert.equal(isLandingDatabaseAuthorized(), false);
    assert.throws(() => assertLandingDatabaseAuthorized());
  });

  test("Neon PROD bloqueado en Preview", () => {
    process.env.VERCEL_ENV = "preview";

    process.env.DATABASE_URL =
      `postgresql://test:test@${PROD_HOST}/neondb?sslmode=require`;

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Neon DEV bloqueado en Production", () => {
    process.env.VERCEL_ENV = "production";

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Neon PROD autorizado en Production", () => {
    process.env.VERCEL_ENV = "production";

    process.env.DATABASE_URL =
      `postgresql://test:test@${PROD_HOST}/neondb?sslmode=require`;

    assert.equal(isLandingDatabaseAuthorized(), true);
  });

  test("Hostname desconocido bloqueado", () => {
    process.env.DATABASE_URL =
      "postgresql://test:test@example.com/neondb?sslmode=require";

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Base de datos incorrecta bloqueada", () => {
    process.env.DATABASE_URL =
      `postgresql://test:test@${DEV_HOST}/otra_db?sslmode=require`;

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Conexion sin SSL requerido bloqueada", () => {
    process.env.DATABASE_URL =
      `postgresql://test:test@${DEV_HOST}/neondb?sslmode=disable`;

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("DATABASE_URL ausente bloqueada", () => {
    delete process.env.DATABASE_URL;

    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Entorno desconocido bloqueado", () => {
    process.env.VERCEL_ENV = "unknown";

    assert.throws(() => getLandingEnvironment());
    assert.equal(isLandingDatabaseAuthorized(), false);
  });

  test("Vercel sin entorno identificado bloqueado", () => {
    process.env.VERCEL = "1";

    assert.throws(() => getLandingEnvironment());
  });

  test("Blob DEV autorizado en local", () => {
    assert.equal(
      isLandingBlobUrlAuthorized(`${DEV_BLOB}/test.webp`),
      true
    );
  });

  test("Blob PROD bloqueado en local", () => {
    assert.equal(
      isLandingBlobUrlAuthorized(`${PROD_BLOB}/test.webp`),
      false
    );
  });

  test("Blob DEV bloqueado en Production", () => {
    process.env.VERCEL_ENV = "production";

    assert.equal(
      isLandingBlobUrlAuthorized(`${DEV_BLOB}/test.webp`),
      false
    );
  });

  test("Blob PROD autorizado en Production", () => {
    process.env.VERCEL_ENV = "production";

    assert.equal(
      isLandingBlobUrlAuthorized(`${PROD_BLOB}/test.webp`),
      true
    );
  });

  test("Blob externo bloqueado", () => {
    assert.equal(
      isLandingBlobUrlAuthorized(
        "https://example.com/test.webp"
      ),
      false
    );
  });

  test("Blob con HTTP bloqueado", () => {
    assert.equal(
      isLandingBlobUrlAuthorized(
        DEV_BLOB.replace("https:", "http:") + "/test.webp"
      ),
      false
    );
  });

  test("Blob con parametros bloqueado", () => {
    assert.equal(
      isLandingBlobUrlAuthorized(
        `${DEV_BLOB}/test.webp?unexpected=true`
      ),
      false
    );
  });

  test("Escrituras DEV autorizadas", () => {
    assert.equal(areLandingMediaWritesEnabled(), true);
  });

  test("Escrituras deshabilitadas explicitamente", () => {
    process.env.KIVRA_LANDING_MEDIA_WRITES_ENABLED =
      "false";

    assert.equal(areLandingMediaWritesEnabled(), false);
  });

  test("Escrituras deshabilitadas por defecto", () => {
    delete process.env.KIVRA_LANDING_MEDIA_WRITES_ENABLED;

    assert.equal(areLandingMediaWritesEnabled(), false);
  });

  test("Escrituras bloqueadas con Neon incorrecto", () => {
    process.env.DATABASE_URL =
      `postgresql://test:test@${PROD_HOST}/neondb?sslmode=require`;

    assert.equal(areLandingMediaWritesEnabled(), false);
  });

} finally {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, originalEnv);
}

console.log("\n==============================");
console.log(`Total:     ${passed + failed}`);
console.log(`Correctas: ${passed}`);
console.log(`Fallidas:  ${failed}`);
console.log("==============================");

process.exitCode = failed > 0 ? 1 : 0;

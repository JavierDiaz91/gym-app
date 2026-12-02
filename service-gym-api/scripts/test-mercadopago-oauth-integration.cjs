
require("dotenv").config();

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const databaseUrl = new URL(process.env.DATABASE_URL);

const EXPECTED_HOST =
  "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech";

// Protección contra ejecución accidental en producción.
if (
  databaseUrl.hostname !== EXPECTED_HOST ||
  databaseUrl.pathname !== "/neondb"
) {
  throw new Error("Base de datos de desarrollo incorrecta.");
}

if (
  !/^[a-fA-F0-9]{64}$/.test(
    process.env.MP_TOKEN_ENCRYPTION_KEY || ""
  )
) {
  throw new Error("Clave de cifrado inválida.");
}

const { sql } = require("../dist/db/neon.js");

const {
  createMercadoPagoOAuthState,
  consumeMercadoPagoOAuthState,
  generateMercadoPagoBrowserBinding,
  generateMercadoPagoPkceChallenge,
} = require("../dist/services/mercadopago-oauth-state.js");

const context = {
  gymId: 5,
  userId: 22,
  sessionVersion: 2,
};

const browserBinding =
  generateMercadoPagoBrowserBinding();

const createdHashes = [];

async function run() {
  console.log("=== KIVRA: INTEGRACION OAUTH + PKCE ===");
  console.log("Base de desarrollo verificada.");

  try {
    // 1. Crear una autorización real.
    const created = await createMercadoPagoOAuthState({
      ...context,
      browserBinding,
    });

    const stateHash = createHash("sha256")
      .update(created.state, "utf8")
      .digest("hex");

    createdHashes.push(stateHash);

    assert.match(created.state, /^[A-Za-z0-9_-]{43}$/);
    assert.match(created.codeChallenge, /^[A-Za-z0-9_-]{43}$/);

    console.log("OK 1 - Autorizacion OAuth creada.");

    // 2. Verificar almacenamiento cifrado.
    const rows = await sql`
      SELECT
        browser_binding_hash,
        pkce_verifier_encrypted,
        consumed_at
      FROM public.mercadopago_oauth_states
      WHERE state_hash = ${stateHash}
    `;

    assert.equal(rows.length, 1);

    const stored = rows[0];

    assert.match(stored.pkce_verifier_encrypted, /^v1:/);

    assert.equal(
      stored.browser_binding_hash,
      createHash("sha256")
        .update(browserBinding, "utf8")
        .digest("hex")
    );

    assert.equal(stored.consumed_at, null);

    console.log("OK 2 - Verificador cifrado en PostgreSQL.");

    // 3. Rechazar otro navegador.
    await assert.rejects(
      () => consumeMercadoPagoOAuthState(
        created.state,
        generateMercadoPagoBrowserBinding(),
        context
      ),
      { code: "OAUTH_STATE_REJECTED" }
    );

    console.log("OK 3 - Otro navegador rechazado.");

    // 4. Rechazar otro gimnasio.
    await assert.rejects(
      () => consumeMercadoPagoOAuthState(
        created.state,
        browserBinding,
        {
          gymId: 7,
          userId: 27,
          sessionVersion: 0,
        }
      ),
      { code: "OAUTH_STATE_REJECTED" }
    );

    console.log("OK 4 - Otro gimnasio rechazado.");

    // 5. Rechazar módulo de pagos deshabilitado.
    await assert.rejects(
      () => createMercadoPagoOAuthState({
        gymId: 6,
        userId: 25,
        sessionVersion: 0,
        browserBinding,
      }),
      { code: "OAUTH_NOT_AUTHORIZED" }
    );

    console.log("OK 5 - Modulo de pagos deshabilitado.");

    // 6. Comprobar consumo concurrente real.
    const results = await Promise.allSettled([
      consumeMercadoPagoOAuthState(
        created.state,
        browserBinding,
        context
      ),
      consumeMercadoPagoOAuthState(
        created.state,
        browserBinding,
        context
      ),
    ]);

    const fulfilled = results.filter(
      result => result.status === "fulfilled"
    );

    const rejected = results.filter(
      result => result.status === "rejected"
    );

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    assert.equal(
      rejected[0].reason.code,
      "OAUTH_STATE_REJECTED"
    );

    console.log("OK 6 - Consumo atomico concurrente.");

    // 7. Verificar correspondencia PKCE.
    const consumed = fulfilled[0].value;

    assert.equal(
      generateMercadoPagoPkceChallenge(
        consumed.codeVerifier
      ),
      created.codeChallenge
    );

    assert.notEqual(
      stored.pkce_verifier_encrypted,
      consumed.codeVerifier
    );

    console.log("OK 7 - Challenge y verifier coinciden.");

    // 8. Rechazar reutilización.
    await assert.rejects(
      () => consumeMercadoPagoOAuthState(
        created.state,
        browserBinding,
        context
      ),
      { code: "OAUTH_STATE_REJECTED" }
    );

    console.log("OK 8 - Reutilizacion rechazada.");

  } finally {
    // Eliminar exclusivamente los estados registrados
    // por esta ejecución.
    for (const hash of createdHashes) {
      await sql`
        DELETE FROM public.mercadopago_oauth_states
        WHERE state_hash = ${hash}
      `;
    }

    console.log("Limpieza de registros completada.");
  }

  console.log("=== 8/8 PRUEBAS APROBADAS ===");
}

run().catch(error => {
  console.error(
    "ERROR DE INTEGRACION:",
    error.code || error.name
  );

  process.exitCode = 1;
});

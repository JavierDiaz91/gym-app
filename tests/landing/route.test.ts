import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(
  "app/api/admin/landing-media/route.ts",
  "utf8"
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const ORIGIN = "http://localhost:3000";

const pathname =
  "kivra-landing/dashboard/12345678-1234-4234-8234-123456789abc.webp";

const previousPathname =
  "kivra-landing/dashboard/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp";

const asset = {
  pathname,
  url:
    "https://3bjnylpvcrluotrq.public.blob.vercel-storage.com/" +
    pathname,
  contentType: "image/webp",
  size: 100,
  updatedAt: new Date().toISOString(),
};

interface ApiModule {
  GET(): Promise<Response>;
  POST(request: Request): Promise<Response>;
  DELETE(request: Request): Promise<Response>;
}

interface Options {
  persistence?: "success" | "rejected" | "error";
  verification?: "active" | "superseded" | "unknown" | "error";
  compensationFails?: boolean;
  cacheFails?: boolean;
  writesEnabled?: boolean;
  databaseAuthorized?: boolean;
  role?: string;
  gymId?: number | null;
  noSession?: boolean;
  uploadFails?: boolean;
  currentPathname?: string | null;
}

function createApi(options: Options = {}) {
  const calls = {
    session: 0,
    upload: 0,
    persist: 0,
    expectedReferences: [] as unknown[],
    verify: 0,
    compensate: 0,
    cache: [] as string[],
    deletedAssets: [] as unknown[],
    warnings: [] as unknown[][],
    errors: [] as unknown[][],
  };

  const exports = {} as ApiModule;

  const dependencies: Record<string, unknown> = {
    "next/server": {
      NextResponse: {
        json(
          data: unknown,
          init?: ResponseInit
        ) {
          return Response.json(data, init);
        },
      },
    },

    "next/cache": {
      revalidatePath(path: string) {
        calls.cache.push(path);

        if (options.cacheFails) {
          throw new Error("Simulated cache failure");
        }
      },
    },

    "@/app/actions": {
      async getSession() {
        calls.session++;

        if (options.noSession) {
          return null;
        }

        return {
          id: 1,
          role: options.role ?? "superadmin",
          gymId: options.gymId ?? null,
          sessionVersion: 1,
        };
      },
    },

    "@/lib/db": {
      async sql(
        strings: TemplateStringsArray,
        ..._values: unknown[]
      ) {
        const query = strings.join("?");

        if (query.includes("WITH authorized AS")) {
          calls.persist++;
          const index = strings.findIndex((part) =>
            part.includes("IS NOT DISTINCT FROM")
          );
          assert.ok(index >= 0, "Missing atomic SQL comparison");
          const expected = _values[index];
          calls.expectedReferences.push(expected);
          if (options.currentPathname !== undefined &&
              expected !== options.currentPathname) return [];


          if (options.persistence === "error") {
            throw new Error("Simulated SQL failure");
          }

          if (options.persistence === "rejected") {
            return [];
          }

          return [{ id: 1 }];
        }

        if (
          query.includes("AS active") &&
          query.includes("AS audited")
        ) {
          calls.verify++;

          if (options.verification === "error") {
            throw new Error(
              "Simulated verification failure"
            );
          }

          return [
            {
              active:
                options.verification === "active",

              audited:
                options.verification === "active" ||
                options.verification === "superseded",
            },
          ];
        }

        throw new Error(
          "Unexpected SQL statement in test"
        );
      },
    },

    "@/lib/landing/media-config": {
      LANDING_MEDIA_MAX_BYTES: 2 * 1024 * 1024,

      isLandingMediaKey(value: unknown) {
        return [
          "dashboard",
          "members",
          "reports",
          "memberships",
          "trainer",
          "planner",
          "student",
          "classes",
          "attendance",
        ].includes(String(value));
      },
    },

    "@/lib/landing/media": {
      async getLandingMediaConfig() {
        return {
          dashboard: asset,
        };
      },
    },

    "@/lib/landing/storage": {
      async uploadLandingImage(
        key: string,
        _file: File
      ) {
        calls.upload++;

        assert.equal(key, "dashboard");

        if (options.uploadFails) {
          throw new Error("Simulated upload failure");
        }

        return asset;
      },

      async deleteUncommittedLandingImage(
        key: string,
        deletedAsset: unknown
      ) {
        calls.compensate++;
        calls.deletedAssets.push(deletedAsset);

        assert.equal(key, "dashboard");
        assert.equal(deletedAsset, asset);

        if (options.compensationFails) {
          throw new Error(
            "Simulated compensation failure"
          );
        }
      },
    },

    "@/lib/landing/environment": {
      assertLandingDatabaseAuthorized() {
        if (options.databaseAuthorized === false) {
          throw new Error(
            "Simulated unauthorized database"
          );
        }
      },

      areLandingMediaWritesEnabled() {
        return (
          options.writesEnabled !== false &&
          options.databaseAuthorized !== false
        );
      },
    },
  };

  runInNewContext(compiled, {
    exports,

    require(name: string) {
      if (
        !Object.prototype.hasOwnProperty.call(
          dependencies,
          name
        )
      ) {
        throw new Error(
          `Unexpected dependency: ${name}`
        );
      }

      return dependencies[name];
    },

    URL,
    File,
    Request,
    Response,
    Error,

    console: {
      info() {},

      warn(...args: unknown[]) {
        calls.warnings.push(args);
      },

      error(...args: unknown[]) {
        calls.errors.push(args);
      },
    },
  });

  return {
    api: exports,
    calls,
  };
}

function createPostRequest(
  origin = ORIGIN,
  slot = "dashboard",
  mime = "image/webp",
  expected: string | null = ""
): Request {
  const form = new FormData();

  form.set("slot", slot);
  if (expected !== null) form.set("expectedPathname", expected);

  form.set(
    "image",
    new File(
      ["simulated-image"],
      "test.webp",
      { type: mime }
    )
  );

  const request = new Request(
    `${ORIGIN}/api/admin/landing-media`,
    {
      method: "POST",
      headers: {
        origin,
        "content-length": "512",
      },
      body: form,
    }
  );

  Object.defineProperty(request, "nextUrl", {
    value: new URL(request.url),
  });

  return request;
}

function createDeleteRequest(
  origin = ORIGIN,
  slot = "dashboard",
  expected: string | null = previousPathname
): Request {
  const params = new URLSearchParams({ slot });
  if (expected !== null) params.set("expectedPathname", expected);
  const request = new Request(
    `${ORIGIN}/api/admin/landing-media?${params}`,
    {
      method: "DELETE",
      headers: { origin },
    }
  );

  Object.defineProperty(request, "nextUrl", {
    value: new URL(request.url),
  });

  return request;
}

let passed = 0;
let failed = 0;

async function test(
  name: string,
  fn: () => Promise<void>
) {
  try {
    await fn();

    passed++;
    console.log(`[OK] ${name}`);
  } catch (error) {
    failed++;
    console.error(`[FAIL] ${name}`);
    console.error(error);
  }
}

async function main() {
  await test("Publicacion exitosa conserva imagen", async () => {
    const { api, calls } = createApi();

    const result = await api.POST(
      createPostRequest()
    );

    const body = await result.json();

    assert.equal(result.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.asset.pathname, pathname);

    assert.equal(calls.upload, 1);
    assert.equal(calls.persist, 1);
    assert.equal(calls.compensate, 0);
    assert.equal(calls.verify, 0);
    assert.equal(calls.cache.length, 2);
  });

  await test("Persistencia rechazada compensa imagen", async () => {
    const { api, calls } = createApi({
      persistence: "rejected",
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 409);
    assert.equal(calls.upload, 1);
    assert.equal(calls.persist, 1);
    assert.equal(calls.compensate, 1);
    assert.equal(calls.cache.length, 0);
    assert.equal(calls.deletedAssets[0], asset);
  });

  await test("Compensacion fallida registra incidente", async () => {
    const { api, calls } = createApi({
      persistence: "rejected",
      compensationFails: true,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 409);
    assert.equal(calls.compensate, 1);
    assert.ok(calls.errors.length > 0);
  });

  await test("Publicacion recuperada mediante verificacion", async () => {
    const { api, calls } = createApi({
      persistence: "error",
      verification: "active",
    });

    const result = await api.POST(
      createPostRequest()
    );

    const body = await result.json();

    assert.equal(result.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.asset.pathname, pathname);
    assert.equal(calls.verify, 1);
    assert.equal(calls.compensate, 0);
    assert.equal(calls.cache.length, 2);
  });

  await test("Publicacion reemplazada conserva archivo", async () => {
    const { api, calls } = createApi({
      persistence: "error",
      verification: "superseded",
    });

    const result = await api.POST(
      createPostRequest()
    );

    const body = await result.json();

    assert.equal(result.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.asset, undefined);
    assert.equal(calls.verify, 1);
    assert.equal(calls.compensate, 0);
  });

  await test("Persistencia incierta conserva archivo", async () => {
    const { api, calls } = createApi({
      persistence: "error",
      verification: "unknown",
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 503);
    assert.equal(calls.verify, 1);
    assert.equal(calls.compensate, 0);
    assert.ok(calls.errors.length > 0);
  });

  await test("Error verificando persistencia conserva archivo", async () => {
    const { api, calls } = createApi({
      persistence: "error",
      verification: "error",
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 503);
    assert.equal(calls.verify, 1);
    assert.equal(calls.compensate, 0);
  });

  await test("Error de cache POST no invalida publicacion", async () => {
    const { api, calls } = createApi({
      cacheFails: true,
    });

    const result = await api.POST(
      createPostRequest()
    );

    const body = await result.json();

    assert.equal(result.status, 200);
    assert.equal(body.success, true);
    assert.ok(body.warning);
    assert.equal(calls.compensate, 0);
    assert.equal(calls.cache.length, 2);
    assert.equal(calls.warnings.length, 2);
  });

  await test("Error de cache DELETE no invalida restauracion", async () => {
    const { api, calls } = createApi({
      cacheFails: true,
    });

    const result = await api.DELETE(
      createDeleteRequest()
    );

    const body = await result.json();

    assert.equal(result.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.asset, null);
    assert.ok(body.warning);
    assert.equal(calls.compensate, 0);
    assert.equal(calls.cache.length, 2);
  });

  await test("Restauracion no elimina archivos historicos", async () => {
    const { api, calls } = createApi();

    const result = await api.DELETE(
      createDeleteRequest()
    );

    assert.equal(result.status, 200);
    assert.equal(calls.persist, 1);
    assert.equal(calls.upload, 0);
    assert.equal(calls.compensate, 0);
  });

  await test("Restauracion rechazada no elimina archivos", async () => {
    const { api, calls } = createApi({
      persistence: "rejected",
    });

    const result = await api.DELETE(
      createDeleteRequest()
    );

    assert.equal(result.status, 409);
    assert.equal(calls.compensate, 0);
    assert.equal(calls.cache.length, 0);
  });

  await test("POST bloqueado con escrituras deshabilitadas", async () => {
    const { api, calls } = createApi({
      writesEnabled: false,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 503);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("DELETE bloqueado con escrituras deshabilitadas", async () => {
    const { api, calls } = createApi({
      writesEnabled: false,
    });

    const result = await api.DELETE(
      createDeleteRequest()
    );

    assert.equal(result.status, 503);
    assert.equal(calls.persist, 0);
    assert.equal(calls.compensate, 0);
  });

  await test("Administrador de gimnasio bloqueado", async () => {
    const { api, calls } = createApi({
      role: "admin",
      gymId: 8,
    });

    const get = await api.GET();

    const post = await api.POST(
      createPostRequest()
    );

    const remove = await api.DELETE(
      createDeleteRequest()
    );

    assert.equal(get.status, 403);
    assert.equal(post.status, 403);
    assert.equal(remove.status, 403);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Usuario sin sesion bloqueado", async () => {
    const { api, calls } = createApi({
      noSession: true,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 403);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Superadmin asociado a gimnasio bloqueado", async () => {
    const { api, calls } = createApi({
      role: "superadmin",
      gymId: 8,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 403);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Origen externo bloqueado en POST y DELETE", async () => {
    const { api, calls } = createApi();

    const post = await api.POST(
      createPostRequest("https://example.com")
    );

    const remove = await api.DELETE(
      createDeleteRequest("https://example.com")
    );

    assert.equal(post.status, 403);
    assert.equal(remove.status, 403);
    assert.equal(calls.session, 0);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Base de datos incorrecta bloqueada antes de sesion", async () => {
    const { api, calls } = createApi({
      databaseAuthorized: false,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 500);
    assert.equal(calls.session, 0);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Slot invalido bloqueado", async () => {
    const { api, calls } = createApi();

    const result = await api.POST(
      createPostRequest(
        ORIGIN,
        "invalid-slot"
      )
    );

    assert.equal(result.status, 400);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Formato de imagen invalido bloqueado", async () => {
    const { api, calls } = createApi();

    const result = await api.POST(
      createPostRequest(
        ORIGIN,
        "dashboard",
        "image/gif"
      )
    );

    assert.equal(result.status, 415);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("Error de subida no ejecuta persistencia", async () => {
    const { api, calls } = createApi({
      uploadFails: true,
    });

    const result = await api.POST(
      createPostRequest()
    );

    assert.equal(result.status, 500);
    assert.equal(calls.upload, 1);
    assert.equal(calls.persist, 0);
    assert.equal(calls.compensate, 0);
  });

  await test("GET autorizado devuelve configuracion", async () => {
    const { api, calls } = createApi();

    const result = await api.GET();
    const body = await result.json();

    assert.equal(result.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.writesEnabled, true);

    assert.equal(
      body.media.dashboard.pathname,
      pathname
    );

    assert.equal(
      result.headers.get("cache-control"),
      "no-store"
    );

    assert.equal(
      result.headers.get("x-content-type-options"),
      "nosniff"
    );

    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("POST sin referencia rechaza antes de subir", async () => {
    const { api, calls } = createApi();
    assert.equal((await api.POST(createPostRequest(ORIGIN, "dashboard", "image/webp", null))).status, 400);
    assert.equal(calls.upload, 0);
    assert.equal(calls.persist, 0);
  });

  await test("POST referencia de otro slot rechazada", async () => {
    const { api, calls } = createApi();
    assert.equal((await api.POST(createPostRequest(ORIGIN, "dashboard", "image/webp", previousPathname.replace("dashboard", "classes")))).status, 400);
    assert.equal(calls.upload, 0);
  });

  await test("POST referencia vacia se convierte en null", async () => {
    const { api, calls } = createApi({ currentPathname: null });
    assert.equal((await api.POST(createPostRequest())).status, 200);
    assert.deepEqual(calls.expectedReferences, [null]);
  });

  await test("POST reemplazo con referencia vigente", async () => {
    const { api, calls } = createApi({ currentPathname: previousPathname });
    assert.equal((await api.POST(createPostRequest(ORIGIN, "dashboard", "image/webp", previousPathname))).status, 200);
    assert.deepEqual(calls.expectedReferences, [previousPathname]);
    assert.equal(calls.compensate, 0);
  });

  await test("POST referencia obsoleta compensa solo archivo nuevo", async () => {
    const { api, calls } = createApi({ currentPathname: previousPathname });
    assert.equal((await api.POST(createPostRequest())).status, 409);
    assert.deepEqual(calls.expectedReferences, [null]);
    assert.equal(calls.compensate, 1);
    assert.equal(calls.deletedAssets[0], asset);
    assert.equal(calls.cache.length, 0);
  });

  await test("DELETE sin referencia o vacia rechaza", async () => {
    const { api, calls } = createApi();
    for (const expected of [null, ""]) {
      assert.equal((await api.DELETE(createDeleteRequest(ORIGIN, "dashboard", expected))).status, 400);
    }
    assert.equal(calls.persist, 0);
  });

  await test("DELETE referencia vigente restaura", async () => {
    const { api, calls } = createApi({ currentPathname: previousPathname });
    assert.equal((await api.DELETE(createDeleteRequest())).status, 200);
    assert.deepEqual(calls.expectedReferences, [previousPathname]);
    assert.equal(calls.compensate, 0);
  });

  await test("DELETE referencia obsoleta o espacio vacio rechaza", async () => {
    for (const currentPathname of [pathname, null]) {
      const { api, calls } = createApi({ currentPathname });
      assert.equal((await api.DELETE(createDeleteRequest())).status, 409);
      assert.equal(calls.compensate, 0);
      assert.equal(calls.cache.length, 0);
    }
  });

  console.log("\n==============================");
  console.log(`Total:     ${passed + failed}`);
  console.log(`Correctas: ${passed}`);
  console.log(`Fallidas:  ${failed}`);
  console.log("==============================");

  process.exitCode = failed > 0 ? 1 : 0;
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

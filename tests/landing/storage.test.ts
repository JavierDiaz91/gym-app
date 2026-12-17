
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";
import ts from "typescript";

const HOST =
  "3bjnylpvcrluotrq.public.blob.vercel-storage.com";

const WRONG_HOST =
  "incorrect-store.public.blob.vercel-storage.com";

const TOKEN = "simulated-dev-token";

const source = readFileSync(
  "lib/landing/storage.ts",
  "utf8"
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

interface Asset {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
  updatedAt: string;
}

interface StorageModule {
  uploadLandingImage(
    key: string,
    file: File
  ): Promise<Asset>;

  deleteUncommittedLandingImage(
    key: string,
    asset: Asset
  ): Promise<void>;
}

interface Options {
  writesEnabled?: boolean;
  token?: string;
  hostname?: string;
  emptyStore?: boolean;
  listFails?: boolean;
  deleteFails?: boolean;
  validAsset?: boolean;
  production?: boolean;
}

function createStorage(options: Options = {}) {
  const calls = {
    list: 0,
    put: 0,
    del: 0,
    tokens: [] as string[],
    deletedUrls: [] as string[],
  };

  const exports = {} as StorageModule;

  const hostname = options.hostname ?? HOST;

  function authorizedUrl(value: string): boolean {
    try {
      const url = new URL(value);

      return (
        url.protocol === "https:" &&
        url.hostname === HOST &&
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

  const dependencies: Record<string, unknown> = {
    "server-only": {},

    "@vercel/blob": {
      async list(args: { token: string }) {
        calls.list++;
        calls.tokens.push(args.token);

        if (options.listFails) {
          throw new Error("Simulated list failure");
        }

        return {
          blobs: options.emptyStore
            ? []
            : [
                {
                  url: `https://${hostname}/existing.webp`,
                },
              ],
        };
      },

      async put(
        pathname: string,
        _data: unknown,
        args: {
          token: string;
          allowOverwrite: boolean;
          addRandomSuffix: boolean;
        }
      ) {
        calls.put++;
        calls.tokens.push(args.token);

        assert.equal(args.allowOverwrite, false);
        assert.equal(args.addRandomSuffix, false);

        return {
          pathname,
          url: `https://${hostname}/${pathname}`,
        };
      },

      async del(
        url: string,
        args: { token: string }
      ) {
        calls.del++;
        calls.tokens.push(args.token);
        calls.deletedUrls.push(url);

        if (options.deleteFails) {
          throw new Error("Simulated delete failure");
        }
      },
    },

    "./media-config": {
      LANDING_MEDIA_PREFIX: "kivra-landing/",
    },

    "./image-validation": {
      async prepareLandingImage() {
        return {
          data: Buffer.from("simulated-image"),
          extension: "webp",
          contentType: "image/webp",
          size: 100,
        };
      },
    },

    "./environment": {
      getLandingEnvironment() {
        return options.production
          ? "production"
          : "development";
      },

      areLandingMediaWritesEnabled() {
        return options.writesEnabled ?? true;
      },

      isLandingBlobUrlAuthorized: authorizedUrl,
    },

    "./media": {
      isValidAsset(asset: Asset, key: string) {
        return (
          (options.validAsset ?? true) &&
          authorizedUrl(asset.url) &&
          asset.pathname.startsWith(
            `kivra-landing/${key}/`
          ) &&
          new URL(asset.url).pathname ===
            `/${asset.pathname}`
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

    process: {
      env: {
        BLOB_DEV_READ_WRITE_TOKEN:
          options.token ?? TOKEN,

        BLOB_READ_WRITE_TOKEN:
          "simulated-prod-token",
      },
    },

    crypto: { randomUUID },
    URL,
    Date,
    Error,
    console,
  });

  return {
    storage: exports,
    calls,
  };
}

function createAsset(
  key = "dashboard"
): Asset {
  const pathname =
    `kivra-landing/${key}/${randomUUID()}.webp`;

  return {
    pathname,
    url: `https://${HOST}/${pathname}`,
    contentType: "image/webp",
    size: 100,
    updatedAt: new Date().toISOString(),
  };
}

const file = new File(
  ["simulated-image"],
  "test.webp",
  { type: "image/webp" }
);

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
  await test("Publicacion autorizada", async () => {
    const { storage, calls } = createStorage();

    const asset = await storage.uploadLandingImage(
      "dashboard",
      file
    );

    assert.equal(calls.list, 1);
    assert.equal(calls.put, 1);
    assert.equal(calls.del, 0);

    assert.ok(
      asset.pathname.startsWith(
        "kivra-landing/dashboard/"
      )
    );

    assert.ok(
      calls.tokens.every((token) => token === TOKEN)
    );
  });

  await test("Almacenamiento incorrecto bloqueado", async () => {
    const { storage, calls } = createStorage({
      hostname: WRONG_HOST,
    });

    await assert.rejects(() =>
      storage.uploadLandingImage("dashboard", file)
    );

    assert.equal(calls.list, 1);
    assert.equal(calls.put, 0);
    assert.equal(calls.del, 0);
  });

  await test("Escrituras deshabilitadas", async () => {
    const { storage, calls } = createStorage({
      writesEnabled: false,
    });

    await assert.rejects(() =>
      storage.uploadLandingImage("dashboard", file)
    );

    assert.equal(calls.list, 0);
    assert.equal(calls.put, 0);
  });

  await test("Token ausente o vacio bloqueado", async () => {
    const { storage, calls } = createStorage({
      token: "",
    });

    await assert.rejects(() =>
      storage.uploadLandingImage("dashboard", file)
    );

    assert.equal(calls.list, 0);
    assert.equal(calls.put, 0);
  });

  await test("Almacenamiento vacio bloqueado", async () => {
    const { storage, calls } = createStorage({
      emptyStore: true,
    });

    await assert.rejects(() =>
      storage.uploadLandingImage("dashboard", file)
    );

    assert.equal(calls.put, 0);
  });

  await test("Error verificando almacenamiento", async () => {
    const { storage, calls } = createStorage({
      listFails: true,
    });

    await assert.rejects(() =>
      storage.uploadLandingImage("dashboard", file)
    );

    assert.equal(calls.put, 0);
  });

  await test("Compensacion de imagen valida", async () => {
    const { storage, calls } = createStorage();

    const asset = createAsset();

    await storage.deleteUncommittedLandingImage(
      "dashboard",
      asset
    );

    assert.equal(calls.del, 1);
    assert.equal(calls.put, 0);

    assert.deepEqual(
      calls.deletedUrls,
      [asset.url]
    );
  });

  await test("Compensacion con slot incorrecto bloqueada", async () => {
    const { storage, calls } = createStorage();

    const asset = createAsset("members");

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        asset
      )
    );

    assert.equal(calls.del, 0);
  });

  await test("Compensacion con dominio externo bloqueada", async () => {
    const { storage, calls } = createStorage();

    const asset = createAsset();

    asset.url =
      `https://${WRONG_HOST}/${asset.pathname}`;

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        asset
      )
    );

    assert.equal(calls.del, 0);
  });

  await test("Compensacion con UUID invalido bloqueada", async () => {
    const { storage, calls } = createStorage();

    const asset = createAsset();

    asset.pathname =
      "kivra-landing/dashboard/invalid.webp";

    asset.url =
      `https://${HOST}/${asset.pathname}`;

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        asset
      )
    );

    assert.equal(calls.del, 0);
  });

  await test("Compensacion con escrituras deshabilitadas", async () => {
    const { storage, calls } = createStorage({
      writesEnabled: false,
    });

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        createAsset()
      )
    );

    assert.equal(calls.list, 0);
    assert.equal(calls.del, 0);
  });

  await test("Compensacion en almacenamiento incorrecto bloqueada", async () => {
    const { storage, calls } = createStorage({
      hostname: WRONG_HOST,
    });

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        createAsset()
      )
    );

    assert.equal(calls.list, 1);
    assert.equal(calls.del, 0);
  });

  await test("Error de eliminacion propagado", async () => {
    const { storage, calls } = createStorage({
      deleteFails: true,
    });

    await assert.rejects(() =>
      storage.deleteUncommittedLandingImage(
        "dashboard",
        createAsset()
      )
    );

    assert.equal(calls.del, 1);
  });

  await test("Seleccion exclusiva de token PROD", async () => {
    const { storage, calls } = createStorage({
      production: true,
    });

    await storage.uploadLandingImage(
      "dashboard",
      file
    );

    assert.equal(calls.put, 1);

    assert.ok(
      calls.tokens.every(
        (token) => token === "simulated-prod-token"
      )
    );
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

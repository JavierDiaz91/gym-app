
const test = require('node:test');
const assert = require('node:assert/strict');

const GYM_ID = 5;
const USER_ID = 22;

const originalEnv = { ...process.env };
const originalFetch = global.fetch;

let calls, memberRows, configRows, databaseError, externalCalls;

// =====================================================
// Mock de PostgreSQL
// =====================================================

const dbPath = require.resolve('../dist/db/neon.js');

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join('?');

      calls.push({ text, values });

      if (databaseError) throw databaseError;

      if (/FROM public\.members m/i.test(text)) {
        return memberRows;
      }

      if (/FROM public\.tenant_payment_configs/i.test(text)) {
        return configRows;
      }

      throw new Error('Unexpected SQL query');
    }
  }
};

function forbiddenOperation() {
  externalCalls++;
  throw new Error('Unexpected external operation');
}

// =====================================================
// Mock de tokens
// =====================================================

const tokenPath = require.resolve(
  '../dist/services/mercadopago-tokens.js'
);

const realTokens = require(tokenPath);

require.cache[tokenPath] = {
  id: tokenPath,
  filename: tokenPath,
  loaded: true,
  exports: {
    ...realTokens,
    getMercadoPagoAccessToken: forbiddenOperation
  }
};

// =====================================================
// Mock de Preferences
// =====================================================

const preferencePath = require.resolve(
  '../dist/services/mercadopago-preferences.js'
);

require.cache[preferencePath] = {
  id: preferencePath,
  filename: preferencePath,
  loaded: true,
  exports: {
    getMercadoPagoPreferenceContext: forbiddenOperation,
    reserveMercadoPagoPreferenceOperation: forbiddenOperation,
    completeMercadoPagoPreferenceOperation: forbiddenOperation
  }
};

const {
  getMemberPaymentAvailability
} = require('../dist/controllers/mercadopago.controller.js');

// =====================================================
// Helpers
// =====================================================

function request(overrides = {}) {
  return {
    auth: {
      userId: USER_ID,
      gymId: GYM_ID,
      role: 'member',
      gymStatus: 'active',
      sessionVersion: 2,
      ...overrides
    },
    body: {
      gymId: 999
    },
    query: {
      gymId: '999'
    }
  };
}

function response() {
  return {
    statusCode: 200,
    body: null,
    headers: {},

    setHeader(n, v) {
      this.headers[n] = v;
      return this;
    },

    status(n) {
      this.statusCode = n;
      return this;
    },

    json(b) {
      this.body = b;
      return this;
    }
  };
}

async function check(
  available,
  status = 200,
  req = request()
) {
  const res = response();

  await getMemberPaymentAvailability(req, res);

  assert.equal(res.statusCode, status);

  assert.deepEqual(res.body, {
    success: status === 200,
    available
  });

  assert.equal(
    res.headers['Cache-Control'],
    'no-store'
  );

  assert.equal(externalCalls, 0);

  return res;
}

// =====================================================
// Configuración inicial
// =====================================================

test.beforeEach(() => {
  calls = [];
  externalCalls = 0;
  databaseError = null;

  memberRows = [{ id: 1 }];

  configRows = [{
    mp_user_id: '3437324738',
    disconnected_at: null,
    live_mode: true,
    has_access_token: true,
    has_refresh_token: true
  }];

  Object.assign(process.env, {
    MP_CHECKOUT_API: 'preferences',
    MP_OAUTH_TEST_MODE: 'false',
    MP_OAUTH_REQUEST_TEST_TOKEN: 'false',
    MP_USE_TEST_CREDENTIALS: 'false',
    FRONTEND_URL: 'https://example.com',
    PUBLIC_URL: 'https://api.example.com',
    MP_CLIENT_ID: '123456'
  });

  delete process.env.MP_TEST_TENANT_ID;
  delete process.env.MP_TEST_ACCESS_TOKEN;
  delete process.env.MP_TEST_SELLER_USER_ID;

  global.fetch = forbiddenOperation;
});

test.afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, originalEnv);

  global.fetch = originalFetch;

  assert.equal(externalCalls, 0);
});

// =====================================================
// 1. Disponibilidad de la cuenta
// =====================================================

test('connected Preferences account is available', async () => {
  await check(true);

  assert.equal(calls.length, 2);
});

test('disconnected account is unavailable even with retained credentials', async () => {
  configRows[0].disconnected_at =
    '2026-12-06T00:00:00Z';

  await check(false);
});

test('missing account is unavailable', async () => {
  configRows = [];

  await check(false);
});

for (const field of [
  'has_access_token',
  'has_refresh_token'
]) {
  test(`missing ${field} is unavailable`, async () => {
    configRows[0][field] = false;

    await check(false);
  });
}

test('invalid seller is unavailable', async () => {
  configRows[0].mp_user_id = 'invalid';

  await check(false);
});

test('unknown live mode is unavailable', async () => {
  configRows[0].live_mode = null;

  await check(false);
});

test('duplicate configurations fail closed', async () => {
  configRows.push({ ...configRows[0] });

  await check(false);
});

test('missing or inactive member is unavailable', async () => {
  memberRows = [];

  await check(false);

  assert.equal(calls.length, 1);

  assert.match(
    calls[0].text,
    /m\.status\s*=\s*'active'/i
  );
});

// =====================================================
// 2. Autenticación y aislamiento multi-tenant
// =====================================================

test('unauthenticated request is rejected', async () => {
  await check(false, 401, {});

  assert.equal(calls.length, 0);
});

for (const role of [
  'admin',
  'trainer',
  'superadmin'
]) {
  test(`rejects ${role}`, async () => {
    await check(
      false,
      403,
      request({ role })
    );

    assert.equal(calls.length, 0);
  });
}

test('inactive gym is rejected', async () => {
  await check(
    false,
    403,
    request({ gymStatus: 'inactive' })
  );

  assert.equal(calls.length, 0);
});

for (const gymId of [
  null,
  0,
  -1,
  1.5,
  '5'
]) {
  test(
    `rejects invalid gym ${JSON.stringify(gymId)}`,
    async () => {
      await check(
        false,
        403,
        request({ gymId })
      );

      assert.equal(calls.length, 0);
    }
  );
}

test('uses authenticated tenant and user, not request parameters', async () => {
  await check(true);

  assert.deepEqual(
    calls[0].values,
    [USER_ID, GYM_ID]
  );

  assert.deepEqual(
    calls[1].values,
    [String(GYM_ID)]
  );

  assert.match(
    calls[0].text,
    /m\.gym_id\s*=\s*\?/i
  );

  assert.match(
    calls[1].text,
    /tenant_id\s*=\s*\?/i
  );
});

// =====================================================
// 3. Configuración Orders DEV y PROD
// =====================================================

test('valid Orders configuration is available', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'true';

  await check(true);
});

test('valid production Orders configuration is available', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'false';
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'false';

  await check(true, 200);
});

test('Orders requires live mode', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'true';

  configRows[0].live_mode = false;

  await check(false);
});

test('Orders requires numeric client id', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'true';
  process.env.MP_CLIENT_ID = 'invalid';

  await check(false);
});

test('Orders requires HTTPS frontend', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'true';
  process.env.FRONTEND_URL = 'http://example.com';

  await check(false);
});

test('Preferences requires public URL', async () => {
  delete process.env.PUBLIC_URL;

  await check(false);
});

// =====================================================
// 4. Credenciales estáticas
// =====================================================

function staticCredentials() {
  Object.assign(process.env, {
    MP_OAUTH_TEST_MODE: 'true',
    MP_USE_TEST_CREDENTIALS: 'true',
    MP_TEST_TENANT_ID: String(GYM_ID),
    MP_TEST_ACCESS_TOKEN: 'FAKE_TOKEN',
    MP_TEST_SELLER_USER_ID: '123456'
  });
}

test('static test Preferences credentials are available for configured tenant', async () => {
  staticCredentials();

  configRows = [];

  await check(true);
});

test('static credentials cannot bypass local disconnection', async () => {
  staticCredentials();

  configRows[0].disconnected_at = '2026-12-06';

  await check(false);
});

test('static credentials cannot be used by another tenant', async () => {
  staticCredentials();

  configRows = [];

  await check(
    false,
    200,
    request({ gymId: 6 })
  );
});

test('Orders rejects static credentials', async () => {
  staticCredentials();

  process.env.MP_CHECKOUT_API = 'orders';

  await check(false);
});

// =====================================================
// 5. Seguridad y errores
// =====================================================

test('database error fails closed without exposing details', async () => {
  databaseError = new Error(
    'PRIVATE_DATABASE_ERROR'
  );

  await check(false, 503);
});

test('response never exposes credentials or seller id', async () => {
  configRows[0].access_token = 'PRIVATE_TOKEN';
  configRows[0].refresh_token = 'PRIVATE_REFRESH';

  await check(true);

  assert.match(
    calls[1].text,
    /AS has_access_token/i
  );

  assert.match(
    calls[1].text,
    /AS has_refresh_token/i
  );
});

// =====================================================
// 6. Validación de ambientes OAuth
// =====================================================

test('production rejects sandbox OAuth credentials', async () => {
  configRows[0].live_mode = false;

  await check(false);
});

test('sandbox Preferences accepts sandbox OAuth credentials', async () => {
  process.env.MP_OAUTH_TEST_MODE = 'true';
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'true';

  configRows[0].live_mode = false;

  await check(true);
});

test('sandbox Preferences rejects live OAuth credentials', async () => {
  process.env.MP_OAUTH_TEST_MODE = 'true';
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'true';

  configRows[0].live_mode = true;

  await check(false);
});

test('production rejects sandbox token configuration', async () => {
  process.env.MP_OAUTH_TEST_MODE = 'false';
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'true';

  await check(false, 503);
});

test('missing OAuth environment fails closed', async () => {
  delete process.env.MP_OAUTH_TEST_MODE;

  await check(false, 503);
});

test('Orders rejects incompatible OAuth token environment', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'true';
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'true';

  await check(false, 503);
});

test('static Preferences credentials do not require OAuth live mode', async () => {
  staticCredentials();

  process.env.MP_OAUTH_REQUEST_TEST_TOKEN = 'true';

  configRows = [];

  await check(true);
});

// =====================================================
// 7. Tests adicionales Orders producción
// =====================================================

test('production Orders rejects sandbox credentials', async () => {
  process.env.MP_CHECKOUT_API = 'orders';

  configRows[0].live_mode = false;

  await check(false);
});

test('Orders rejects missing OAuth environment', async () => {
  process.env.MP_CHECKOUT_API = 'orders';

  delete process.env.MP_OAUTH_TEST_MODE;

  await check(false, 503);
});

test('Orders rejects invalid OAuth environment', async () => {
  process.env.MP_CHECKOUT_API = 'orders';
  process.env.MP_OAUTH_TEST_MODE = 'invalid';

  await check(false, 503);
});

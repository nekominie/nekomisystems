import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useAuthStore.ts';
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/utils/countries.ts';
      export { createPinia, setActivePinia } from 'pinia';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

const {
  useAuthStore,
  useDickifierStore,
  createDefaultModel,
  getCountry,
  getCountryFlag,
  getCountryName,
  COUNTRIES,
  createPinia,
  setActivePinia,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

let storage;
beforeEach(() => {
  setActivePinia(createPinia());
  storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
      clear: () => storage.clear(),
    },
  });
});

test('countries utility: flags y nombres ISO correctos', () => {
  assert.ok(COUNTRIES.length >= 20, 'Debe haber al menos 20 países en la lista');

  const es = getCountry('ES');
  assert.equal(es?.name, 'España');
  assert.equal(es?.flag, '🇪🇸');

  const mx = getCountry('mx');
  assert.equal(mx?.name, 'México');
  assert.equal(mx?.flag, '🇲🇽');

  assert.equal(getCountryFlag('US'), '🇺🇸');
  assert.equal(getCountryFlag(null), '🌐');
  assert.equal(getCountryName('AR'), 'Argentina');
  assert.equal(getCountryName(null), 'Internacional');
});

test('useAuthStore: gestión de tokens anónimos, votos y sesión', async () => {
  const authStore = useAuthStore();

  assert.equal(authStore.isAuthenticated, false);
  assert.equal(authStore.currentUser, null);

  // Guardar token anónimo
  const modelId = 'test-model-uuid-1';
  const secretEditToken = 'sec_tok_xyz123';
  authStore.saveAnonymousToken(modelId, secretEditToken);

  assert.equal(authStore.hasEditToken(modelId), true);
  assert.equal(authStore.getEditToken(modelId), secretEditToken);
  assert.equal(authStore.hasEditToken('unknown-id'), false);

  // Votación local
  assert.equal(authStore.hasVoted(modelId), false);
  authStore.markVoted(modelId);
  assert.equal(authStore.hasVoted(modelId), true);

  // Logout limpia
  authStore.token = 'fake_jwt';
  authStore.currentUser = { id: 'u1', username: 'TestUser' };
  assert.equal(authStore.isAuthenticated, true);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try { await authStore.logout(); } finally { globalThis.fetch = originalFetch; }
  assert.equal(authStore.isAuthenticated, false);
  assert.equal(authStore.currentUser, null);
  assert.equal(storage.get('dickifier_jwt'), undefined);
});

test('useDickifierStore: setModel carga el modelo y activa la pestaña studio', () => {
  const store = useDickifierStore();

  store.activeTab = 'community';
  assert.equal(store.activeTab, 'community');

  const incomingModel = createDefaultModel();
  incomingModel.name = 'Modelo Comunitario Traído de la API';
  incomingModel.dimensions.length = 16.5;

  store.setModel(incomingModel);

  assert.equal(store.activeTab, 'studio', 'Debe cambiar la pestaña activa a studio');
  assert.equal(store.currentModel.name, 'Modelo Comunitario Traído de la API');
  assert.equal(store.currentModel.dimensions.length, 16.5);
});

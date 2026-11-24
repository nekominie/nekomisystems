import assert from 'node:assert/strict';
import { beforeEach, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/stores/useAuthStore.ts';
      export * from './dickifier/src/utils/communityModel.ts';
      export * from './dickifier/src/utils/modelValidation.ts';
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
  useDickifierStore,
  useAuthStore,
  loadInitialActiveModel,
  createDefaultModel,
  ACTIVE_DRAFT_KEY,
  STORAGE_KEY,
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

afterEach(() => {
  const store = useDickifierStore();
  store.clearAutosaveTimer();
  store.clearCloudSyncTimer();
});

test('persistencia y restauración del borrador activo tras recargar navegador (F5)', async () => {
  const store1 = useDickifierStore();

  // 1. Modificar sliders
  store1.updateDimensions({ length: 19.5, girth: 14.2 });
  assert.equal(store1.isAutosaving, true);

  // 2. Esperar 500 ms a que se resuelva el debounce local (400ms)
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.equal(store1.isAutosaving, false);
  assert.equal(storage.has(ACTIVE_DRAFT_KEY), true);

  const rawDraft = JSON.parse(storage.get(ACTIVE_DRAFT_KEY));
  assert.equal(rawDraft.dimensions.length, 19.5);
  assert.equal(rawDraft.dimensions.girth, 14.2);

  // 3. Simular recarga de página (F5): nueva instancia de Pinia y nuevo store
  setActivePinia(createPinia());
  const store2 = useDickifierStore();

  // 4. Afirmar que el borrador activo restauró las dimensiones modificadas
  assert.equal(store2.currentModel.dimensions.length, 19.5, 'La longitud debe restaurarse a 19.5 tras F5');
  assert.equal(store2.currentModel.dimensions.girth, 14.2, 'El perímetro debe restaurarse a 14.2 tras F5');
  assert.equal(store2.currentModel.id, rawDraft.id, 'El ID del modelo debe coincidir con el borrador persistido');
});

test('restauración por fallback al modelo más reciente de STORAGE_KEY si ACTIVE_DRAFT_KEY no existe', async () => {
  // Simular biblioteca existente en STORAGE_KEY con dos modelos
  const olderModel = createDefaultModel();
  olderModel.name = 'Modelo Antiguo';
  olderModel.updatedAt = '2026-11-20T10:00:00.000Z';
  olderModel.dimensions.length = 15.0;

  const newerModel = createDefaultModel();
  newerModel.name = 'Modelo Más Reciente';
  newerModel.updatedAt = '2026-11-22T15:00:00.000Z';
  newerModel.dimensions.length = 21.0;

  storage.set(STORAGE_KEY, JSON.stringify({ version: 1, models: [olderModel, newerModel] }));
  assert.equal(storage.has(ACTIVE_DRAFT_KEY), false);

  // Al inicializar el store, debe cargar el modelo más reciente (newerModel)
  setActivePinia(createPinia());
  const store = useDickifierStore();

  assert.equal(store.currentModel.name, 'Modelo Más Reciente');
  assert.equal(store.currentModel.dimensions.length, 21.0);
});

test('acciones del store actualizan ACTIVE_DRAFT_KEY (newModel, openSavedModel, setModel)', async () => {
  const store = useDickifierStore();

  // 1. setModel() actualiza ACTIVE_DRAFT_KEY
  const customModel = createDefaultModel();
  customModel.name = 'Modelo Inyectado';
  customModel.dimensions.length = 18.0;
  store.setModel(customModel);

  assert.equal(storage.has(ACTIVE_DRAFT_KEY), true);
  let savedDraft = JSON.parse(storage.get(ACTIVE_DRAFT_KEY));
  assert.equal(savedDraft.name, 'Modelo Inyectado');
  assert.equal(savedDraft.dimensions.length, 18.0);

  // 2. newModel() resetea a modelo por defecto y actualiza ACTIVE_DRAFT_KEY
  store.newModel();
  savedDraft = JSON.parse(storage.get(ACTIVE_DRAFT_KEY));
  assert.equal(savedDraft.name, 'Mi Modelo');
  assert.equal(savedDraft.dimensions.length, 13.5);

  // 3. openSavedModel() actualiza ACTIVE_DRAFT_KEY
  const libraryModel = createDefaultModel();
  libraryModel.name = 'Guardado en Biblioteca';
  libraryModel.dimensions.length = 16.2;
  store.savedModels = [libraryModel];
  store.openSavedModel(libraryModel.id);

  savedDraft = JSON.parse(storage.get(ACTIVE_DRAFT_KEY));
  assert.equal(savedDraft.name, 'Guardado en Biblioteca');
  assert.equal(savedDraft.dimensions.length, 16.2);
});

test('sincronización privada de cuenta: nunca actualiza catálogo global automáticamente y sincroniza workspace privado si está autenticado', async () => {
  const store = useDickifierStore();
  const authStore = useAuthStore();

  let communityUpdateCalled = false;
  let workspaceSyncCalled = false;

  store.updateCommunityModel = async () => {
    communityUpdateCalled = true;
    return true;
  };
  store.syncAccountWorkspace = async () => {
    workspaceSyncCalled = true;
    return true;
  };

  // Caso 1: Usuario no autenticado -> No debe sincronizar ni catálogo ni cuenta privada
  store.updateDimensions({ length: 17.5 });
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(communityUpdateCalled, false);
  assert.equal(workspaceSyncCalled, false);

  // Caso 2: Usuario autenticado -> Sincroniza cuenta privada tras debounce (1500ms), pero NUNCA catálogo global
  authStore.token = 'jwt_test_token';
  authStore.currentUser = { id: 'user-1', username: 'Tester' };

  store.updateDimensions({ length: 20.0 });
  assert.equal(communityUpdateCalled, false);
  assert.equal(workspaceSyncCalled, false); // Antes del debounce

  await new Promise((resolve) => setTimeout(resolve, 1650));
  assert.equal(workspaceSyncCalled, true, 'Debe sincronizar borrador privado con la cuenta');
  assert.equal(communityUpdateCalled, false, 'NUNCA debe actualizar el catálogo global automáticamente');
  store.clearCloudSyncTimer();
});

test('restoreAccountWorkspace: restaura borrador de la nube en navegador limpio aunque el default local sea más reciente', async () => {
  const store = useDickifierStore();
  const authStore = useAuthStore();

  // El navegador limpio inicia con un modelo por defecto creado hace unos segundos
  const defaultLocal = createDefaultModel();
  defaultLocal.updatedAt = new Date().toISOString();
  store.currentModel = defaultLocal;

  // El servidor tiene un borrador guardado de hace 1 hora
  const cloudModel = createDefaultModel();
  cloudModel.name = 'Proyecto en la Nube';
  cloudModel.dimensions.length = 19.2;
  cloudModel.updatedAt = new Date(Date.now() - 3600_000).toISOString();

  authStore.token = 'jwt_test_token';
  authStore.currentUser = { id: 'user-1', username: 'Tester' };
  authStore.cloudWorkspaceDraft = {
    model: cloudModel,
    updatedAt: cloudModel.updatedAt,
  };

  await store.restoreAccountWorkspace(true);
  assert.equal(store.currentModel.name, 'Proyecto en la Nube');
  assert.equal(store.currentModel.dimensions.length, 19.2);
});

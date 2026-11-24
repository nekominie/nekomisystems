import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Vite ya incluye esbuild. Se transpila en memoria sin añadir un test runner.
const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export { DEFAULT_ANATOMY, CATEGORY_CONTROLS } from './dickifier/src/config/anatomy.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { computed } from 'vue';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { useDickifierStore, STORAGE_KEY, normalPercentile, DEFAULT_ANATOMY, CATEGORY_CONTROLS, createPinia, setActivePinia, computed } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

let storage;
beforeEach(() => {
  setActivePinia(createPinia());
  storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  } });
});

test('modelo inicial: UUID, fechas, dimensiones y regla', async () => {
  const store = useDickifierStore();
  assert.match(store.currentModel.id, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
  assert.ok(Number.isFinite(Date.parse(store.currentModel.createdAt)));
  assert.deepEqual(store.currentModel.dimensions, DEFAULT_ANATOMY.dimensions);
  assert.equal(store.showRuler, true);
  assert.equal(store.activeTab, 'studio');
  assert.equal(storage.size, 0);
});

test('volumen y ancho nominal usan circunferencia y unidades correctas', async () => {
  const store = useDickifierStore();
  assert.ok(Math.abs(store.calculatedVolume - 11.5 ** 2 * 13.5 / (4 * Math.PI)) < 1e-9);
  assert.ok(Math.abs(store.condomAdvice.nominalWidthMm - 50.6) < 1e-9);
  assert.match(store.condomAdvice.sizeLabel, /^Estándar/);
});

test('CDF normal: media, una DE, simetría y extremos', async () => {
  assert.equal(normalPercentile(0), 50);
  assert.ok(Math.abs(normalPercentile(1) - 84.1344746) < 0.00001);
  assert.ok(Math.abs(normalPercentile(-1) - 15.8655254) < 0.00001);
  assert.equal(normalPercentile(100), 100);
  assert.equal(normalPercentile(-100), 0);
  const store = useDickifierStore();
  store.updateDimensions({ length: 13.12, girth: 11.66 });
  assert.equal(store.percentileStats.lengthPercentile, 50);
  assert.equal(store.percentileStats.girthPercentile, 50);
});

test('getters conservan reactividad y actualizaciones parciales', async () => {
  const store = useDickifierStore();
  const width = computed(() => store.condomAdvice.nominalWidthMm);
  const percentile = computed(() => store.percentileStats.girthPercentile);
  const previous = percentile.value;
  assert.equal(width.value, 50.6);
  store.updateDimensions({ girth: 14 });
  assert.equal(width.value, 61.6);
  assert.ok(percentile.value > previous);
  assert.equal(store.currentModel.dimensions.length, 13.5);
});

test('tallas: cuatro categorías, cortes y advertencia fuera de catálogo', async () => {
  const store = useDickifierStore();
  for (const [girth, category] of [[11, 'Snug'], [12, 'Estándar'], [13, 'Grande'], [15, 'Extra Grande']]) {
    store.updateDimensions({ girth });
    assert.ok(store.condomAdvice.sizeLabel.startsWith(category));
  }
  store.updateDimensions({ girth: 3 });
  assert.match(store.condomAdvice.notes, /fuera de las bandas/);
  for (const [mm, category] of [[50.49, 'Snug'], [50.51, 'Estándar'], [54.99, 'Estándar'], [55.01, 'Grande'], [61.99, 'Grande'], [62.01, 'Extra Grande']]) {
    store.updateDimensions({ girth: mm / 4.4 });
    assert.ok(store.condomAdvice.sizeLabel.startsWith(category));
  }
});

test('todos los parámetros numéricos se limitan y rechazan NaN', async () => {
  const store = useDickifierStore();
  const actions = { dimensions: 'updateDimensions', curvature: 'updateCurvature', glans: 'updateGlans', foreskin: 'updateForeskin', skin: 'updateSkin' };
  for (const [category, controls] of Object.entries(CATEGORY_CONTROLS)) {
    for (const field of controls) {
      store[actions[category]]({ [field.key]: -1e6 });
      assert.equal(store.currentModel[category][field.key], field.min);
      store[actions[category]]({ [field.key]: 1e6 });
      assert.equal(store.currentModel[category][field.key], field.max);
      store[actions[category]]({ [field.key]: NaN });
      assert.equal(store.currentModel[category][field.key], field.max);
    }
  }
});

test('circuncisión fuerza cobertura cero y valida colores y texturas', async () => {
  const store = useDickifierStore();
  store.updateForeskin({ coverage: 0.8, isCircumcised: true });
  assert.equal(store.currentModel.foreskin.coverage, 0);
  store.updateSkin({ toneHex: 'red', customVeinTexture: 'https://example.com/veins.png' });
  assert.equal(store.currentModel.skin.toneHex, DEFAULT_ANATOMY.skin.toneHex);
  assert.equal(store.currentModel.skin.customVeinTexture, null);
  store.updateSkin({ toneHex: '#112233', customVeinTexture: 'data:image/png;base64,YWJj' });
  assert.equal(store.currentModel.skin.toneHex, '#112233');
  assert.ok(store.currentModel.skin.customVeinTexture);
});

test('reinicio de cada categoría no comparte defaults ni toca otras secciones', async () => {
  const store = useDickifierStore();
  store.updateDimensions({ length: 20 });
  store.updateSkin({ roughness: 0.9 });
  store.resetCategory('skin');
  assert.deepEqual(store.currentModel.skin, DEFAULT_ANATOMY.skin);
  assert.equal(store.currentModel.dimensions.length, 20);
  for (const category of Object.keys(DEFAULT_ANATOMY)) {
    store.resetCategory(category);
    assert.deepEqual(store.currentModel[category], DEFAULT_ANATOMY[category]);
  }
  store.updateDimensions({ length: 18 });
  assert.equal(DEFAULT_ANATOMY.dimensions.length, 13.5);
});

test('nombres y timestamps se actualizan sin escribir en almacenamiento', async () => {
  const store = useDickifierStore();
  store.currentModel.updatedAt = '2000-01-01T00:00:00.000Z';
  const previous = store.currentModel.name;
  store.updateName('Modelo Personalizado');
  assert.notEqual(store.currentModel.name, previous);
  assert.equal(store.currentModel.name, 'Modelo Personalizado');
  assert.notEqual(store.currentModel.updatedAt, '2000-01-01T00:00:00.000Z');
  assert.equal(storage.size, 0);
});

test('guardar, actualizar, cargar y abrir sin compartir referencias', async () => {
  const store = useDickifierStore();
  const id = store.currentModel.id;
  assert.equal(await store.saveToLocalStorage(), true);
  store.updateDimensions({ length: 17 });
  assert.equal(store.savedModels[0].dimensions.length, 13.5);
  await store.saveToLocalStorage();
  assert.equal(store.savedModels.length, 1);
  assert.equal(store.savedModels[0].dimensions.length, 17);
  store.newModel();
  await store.saveToLocalStorage();
  assert.equal(store.savedModels.length, 2);
  store.savedModels = [];
  await store.loadFromLocalStorage();
  assert.equal(store.savedModels.length, 2);
  store.openSavedModel(id);
  assert.equal(store.currentModel.dimensions.length, 17);
  store.updateDimensions({ length: 18 });
  assert.equal(store.savedModels[0].dimensions.length, 17);
  assert.equal(await store.deleteSavedModel(id), true);
  assert.equal(store.savedModels.length, 1);
});

test('carga corrupta, formato desconocido y permisos bloqueados no rompen la sesión', async () => {
  const store = useDickifierStore();
  for (const raw of ['{', '{"version":2,"models":[]}', '{"version":1,"models":[null,{"id":"bad"}]}']) {
    storage.set(STORAGE_KEY, raw);
    await store.loadFromLocalStorage();
    assert.ok(store.storageError);
    assert.equal(storage.get(STORAGE_KEY), raw);
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  await assert.doesNotReject(() => store.loadFromLocalStorage());
  assert.equal(await store.saveToLocalStorage(), false);
  assert.equal(store.currentModel.dimensions.length, 13.5);
});

test('cuota agotada conserva biblioteca en memoria y errores se muestran', async () => {
  const store = useDickifierStore();
  await store.saveToLocalStorage();
  const before = JSON.stringify(store.savedModels);
  globalThis.localStorage.setItem = () => { throw new Error('quota'); };
  store.updateDimensions({ length: 22 });
  assert.equal(await store.saveToLocalStorage(), false);
  assert.equal(JSON.stringify(store.savedModels), before);
  assert.ok(store.storageError);
});

test('datos locales se normalizan y claves desconocidas no se inyectan', async () => {
  const store = useDickifierStore();
  const model = JSON.parse(JSON.stringify(store.currentModel));
  model.dimensions.length = 999;
  model.curvature.degrees = 'invalid';
  model.skin.toneHex = '#bad';
  model.skin.surprise = true;
  storage.set(STORAGE_KEY, JSON.stringify({ version: 1, models: [model, model, null] }));
  await store.loadFromLocalStorage();
  assert.equal(store.savedModels.length, 1);
  assert.equal(store.savedModels[0].dimensions.length, 30);
  assert.equal(store.savedModels[0].curvature.degrees, 0);
  assert.equal(store.savedModels[0].skin.toneHex, DEFAULT_ANATOMY.skin.toneHex);
  assert.equal(store.savedModels[0].skin.surprise, undefined);
});

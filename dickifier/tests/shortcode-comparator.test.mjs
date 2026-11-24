import assert from 'node:assert/strict';
import { beforeEach, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/stores/useComparatorStore.ts';
      export * from './dickifier/src/utils/communityModel.ts';
      export * from './dickifier/src/locales/es.ts';
      export * from './dickifier/src/locales/en.ts';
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
  useComparatorStore,
  createDefaultModel,
  buildModelFromDetail,
  es,
  en,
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
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
});

afterEach(() => {
  const store = useDickifierStore();
  store.clearAutosaveTimer();
});

test('nombre neutral por defecto y eliminación de nombres aleatorios', () => {
  const defaultModel = createDefaultModel();
  assert.equal(defaultModel.name, 'Mi Modelo', 'El modelo inicial debe llamarse "Mi Modelo"');

  const store = useDickifierStore();
  assert.equal(store.currentModel.name, 'Mi Modelo');

  // Comprobar que generateRandomName fue removido
  assert.equal(typeof store.generateRandomName, 'undefined', 'generateRandomName debe haber sido eliminado');

  // Comprobar newModel()
  store.updateName('Nombre Editado');
  assert.equal(store.currentModel.name, 'Nombre Editado');
  store.newModel();
  assert.equal(store.currentModel.name, 'Mi Modelo', 'newModel() debe restaurar "Mi Modelo"');
});

test('buildModelFromDetail conserva shortCode en todas las ramas de reconstrucción', () => {
  // Rama 1: con anatomyPayload directo
  const detailDirect = {
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    shortCode: 'DK-8X2K',
    name: 'Modelo Comunitario Alpha',
    status: 'registered',
    lengthCm: 16.5,
    girthCm: 13.0,
    volumeCm3: 175.2,
    curvatureDirection: 'up',
    curvatureDegrees: 15,
    upvotesCount: 42,
    viewsCount: 120,
    createdAt: '2026-11-20T12:00:00Z',
    updatedAt: '2026-11-20T12:00:00Z',
    anatomyPayload: {
      dimensions: { length: 16.5, girth: 13.0, taperTop: 0, taperTopHeight: 0.1, taperBottom: 0, taperBottomHeight: 0.9 },
      curvature: { direction: 'up', degrees: 15, erectionAngle: 90 },
      glans: { length: 0.18, width: 1.05, coronaFlare: 0.4, coronaSlope: 0.3, frenulum: 0.5, tilt: 0, urethraSpread: 0.2, urethraWidth: 0.3, urethraDepth: 0.2, urethraRidge: 0.3 },
      foreskin: { isCircumcised: true, coverage: 0 },
      skin: { toneHex: '#f1c27d', glansColorHex: '#d88b8b', roughness: 0.4, organicNoise: 0.2, veinIntensity: 0.3, veinBlur: 0.5, customVeinTexture: null },
    },
  };

  const model1 = buildModelFromDetail(detailDirect);
  assert.equal(model1.id, detailDirect.id);
  assert.equal(model1.shortCode, 'DK-8X2K', 'shortCode debe preservarse al construir desde direct parse');
  assert.equal(model1.name, 'Modelo Comunitario Alpha');

  // Rama 2: payload sin estructura completa (rama normalizada)
  const detailPartial = {
    id: 'b7a85f64-5717-4562-b3fc-2c963f66afa7',
    shortCode: 'DK-7R4M',
    name: 'Modelo Parcial',
    status: 'anonymous',
    lengthCm: 14.0,
    girthCm: 12.0,
    volumeCm3: 132.0,
    curvatureDirection: 'straight',
    curvatureDegrees: 0,
    upvotesCount: 5,
    viewsCount: 20,
    createdAt: '2026-11-20T12:00:00Z',
    updatedAt: '2026-11-20T12:00:00Z',
    anatomyPayload: {
      dimensions: { length: 14.0, girth: 12.0 },
    },
  };

  const model2 = buildModelFromDetail(detailPartial);
  assert.equal(model2.id, detailPartial.id);
  assert.equal(model2.shortCode, 'DK-7R4M', 'shortCode debe preservarse en rama normalizada');

  // Rama 3: sin anatomyPayload (rama de fallback métrico)
  const detailFallback = {
    id: 'c8a85f64-5717-4562-b3fc-2c963f66afa8',
    shortCode: 'DK-9P3V',
    name: 'Modelo Fallback',
    status: 'anonymous',
    lengthCm: 15.0,
    girthCm: 12.5,
    volumeCm3: 150.0,
    curvatureDirection: 'left',
    curvatureDegrees: 10,
    upvotesCount: 0,
    viewsCount: 1,
    createdAt: '2026-11-20T12:00:00Z',
    updatedAt: '2026-11-20T12:00:00Z',
    anatomyPayload: null,
  };

  const model3 = buildModelFromDetail(detailFallback);
  assert.equal(model3.id, detailFallback.id);
  assert.equal(model3.shortCode, 'DK-9P3V', 'shortCode debe preservarse en rama de fallback');
});

test('The Comparator importa modelos por ShortCode y preserva identidad', () => {
  const comparator = useComparatorStore();
  assert.equal(comparator.entries.length, 0);

  const importedDetail = {
    id: 'd9a85f64-5717-4562-b3fc-2c963f66afa9',
    shortCode: 'DK-3B8Q',
    name: 'Modelo Importado Catálogo',
    status: 'registered',
    lengthCm: 17.0,
    girthCm: 13.5,
    volumeCm3: 195.0,
    curvatureDirection: 'up',
    curvatureDegrees: 12,
    upvotesCount: 80,
    viewsCount: 250,
    createdAt: '2026-11-20T12:00:00Z',
    updatedAt: '2026-11-20T12:00:00Z',
    anatomyPayload: null,
  };

  const importedModel = buildModelFromDetail(importedDetail);
  const added = comparator.addModel(importedModel);
  assert.equal(added, true, 'Debe añadirse exitosamente al salón');
  assert.equal(comparator.entries.length, 1);
  assert.equal(comparator.entries[0].model.shortCode, 'DK-3B8Q');
  assert.equal(comparator.entries[0].model.name, 'Modelo Importado Catálogo');
});

test('cobertura de traducciones para ShortCode, Comparator y búsqueda comunitaria', () => {
  // Verificamos claves en español
  assert.ok(es.publish.modelTitle, 'es.publish.modelTitle debe existir');
  assert.ok(es.publish.uniqueCode, 'es.publish.uniqueCode debe existir');
  assert.ok(es.publish.copyCode, 'es.publish.copyCode debe existir');
  assert.ok(es.community.searchPlaceholder, 'es.community.searchPlaceholder debe existir');
  assert.ok(es.community.copyShortCode, 'es.community.copyShortCode debe existir');
  assert.ok(es.comparator.importCode, 'es.comparator.importCode debe existir');
  assert.ok(es.comparator.codeNotFound, 'es.comparator.codeNotFound debe existir');
  assert.ok(es.comparator.codeImportSuccess, 'es.comparator.codeImportSuccess debe existir');

  // Verificamos claves en inglés
  assert.ok(en.publish.modelTitle, 'en.publish.modelTitle debe existir');
  assert.ok(en.publish.uniqueCode, 'en.publish.uniqueCode debe existir');
  assert.ok(en.publish.copyCode, 'en.publish.copyCode debe existir');
  assert.ok(en.community.searchPlaceholder, 'en.community.searchPlaceholder debe existir');
  assert.ok(en.community.copyShortCode, 'en.community.copyShortCode debe existir');
  assert.ok(en.comparator.importCode, 'en.comparator.importCode debe existir');
  assert.ok(en.comparator.codeNotFound, 'en.comparator.codeNotFound debe existir');
  assert.ok(en.comparator.codeImportSuccess, 'en.comparator.codeImportSuccess debe existir');
});

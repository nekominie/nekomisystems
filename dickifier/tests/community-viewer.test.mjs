import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/stores/useComparatorStore.ts';
      export * from './dickifier/src/stores/useAuthStore.ts';
      export * from './dickifier/src/stores/useI18nStore.ts';
      export * from './dickifier/src/utils/communityModel.ts';
      export * from './dickifier/src/utils/modelMetrics.ts';
      export * from './dickifier/src/utils/statistics.ts';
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
  useAuthStore,
  useI18nStore,
  buildModelFromDetail,
  cylindricalVolume,
  nominalWidth,
  percentileOf,
  NORMAL_REFERENCES,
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
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
      clear: () => storage.clear(),
    },
  });
});

test('i18n: todas las claves del modal de inspección existen en español e inglés', () => {
  const requiredKeys = [
    'inspect',
    'inspectModel',
    'viewer3D',
    'viewerTitle',
    'cloneToStudio',
    'cloneConfirm',
    'cloneSuccess',
    'specSheet',
    'demographics',
    'height',
    'weight',
    'notSpecified',
    'datePublished',
    'addToComparator',
  ];

  for (const key of requiredKeys) {
    assert.ok(
      typeof es.community[key] === 'string' && es.community[key].length > 0,
      `Clave community.${key} debe existir en español`
    );
    assert.ok(
      typeof en.community[key] === 'string' && en.community[key].length > 0,
      `Clave community.${key} debe existir en inglés`
    );
  }
});

test('buildModelFromDetail: reconstruye correctamente un DickifierModel completo', () => {
  const detail = {
    id: 'comm-1234',
    name: 'Apollo Titan',
    lengthCm: 17.5,
    girthCm: 13.0,
    volumeCm3: 232.2,
    curvatureDirection: 'up',
    curvatureDegrees: 15,
    countryCode: 'ES',
    authorUsername: 'davinci',
    status: 'registered',
    upvotesCount: 42,
    viewsCount: 150,
    createdAt: '2026-11-20T10:00:00Z',
    updatedAt: '2026-11-20T10:00:00Z',
    anatomyPayload: {
      dimensions: { length: 17.5, girth: 13.0 },
      curvature: { direction: 'up', degrees: 15 },
      foreskin: { isCircumcised: false, coverage: 0.8 },
      skin: { veinIntensity: 0.7, toneHex: '#d89b7d', glansColorHex: '#b24c63' },
    },
  };

  const model = buildModelFromDetail(detail);
  assert.equal(model.id, 'comm-1234');
  assert.equal(model.name, 'Apollo Titan');
  assert.equal(model.dimensions.length, 17.5);
  assert.equal(model.dimensions.girth, 13.0);
  assert.equal(model.curvature.direction, 'up');
  assert.equal(model.curvature.degrees, 15);
  assert.equal(model.foreskin.isCircumcised, false);
  assert.equal(model.foreskin.coverage, 0.8);
  assert.equal(model.skin.veinIntensity, 0.7);
  assert.equal(model.skin.toneHex, '#d89b7d');
});

test('Biometría en Inspector: cálculo correcto de percentil, volumen y ancho nominal', () => {
  const length = 16.0;
  const girth = 12.5;

  const lengthP = percentileOf(length, NORMAL_REFERENCES.length);
  const girthP = percentileOf(girth, NORMAL_REFERENCES.girth);
  assert.ok(lengthP > 50, '16 cm debe estar por encima del P50 en longitud');
  assert.ok(girthP > 50, '12.5 cm debe estar por encima del P50 en perímetro');

  const vol = cylindricalVolume({ length, girth });
  assert.ok(vol > 180 && vol < 220, `El volumen calculado (${vol.toFixed(1)}) debe estar dentro del rango esperado`);

  const nomW = nominalWidth(girth);
  assert.ok(nomW >= 53 && nomW <= 57, `El ancho nominal (${nomW.toFixed(1)}) debe rondar los 55mm`);
});

test('Desacoplamiento: inspeccionar un modelo no altera el modelo del Studio del usuario', () => {
  const store = useDickifierStore();
  const comparatorStore = useComparatorStore();

  // Usuario tiene su propio modelo en Studio
  const userOriginalLength = store.currentModel.dimensions.length;
  const userOriginalName = store.currentModel.name;
  store.activeTab = 'community';

  // Se abre e inspecciona un modelo de la comunidad (Apollo Titan)
  const inspectedModel = buildModelFromDetail({
    anatomyPayload: { dimensions: { length: 21.0, girth: 15.0 } },
    id: 'comm-999',
    name: 'Modelo Comunitario Ajeno',
    lengthCm: 21.0,
    girthCm: 15.0,
    volumeCm3: 371.0,
    curvatureDirection: 'straight',
    curvatureDegrees: 0,
    countryCode: 'US',
    authorUsername: 'hercules',
    status: 'registered',
    upvotesCount: 99,
    viewsCount: 300,
    createdAt: '2026-11-20T11:00:00Z',
    updatedAt: '2026-11-20T11:00:00Z',
  });

  // El visor de solo lectura consulta inspectedModel sin llamar a store.setModel
  assert.equal(inspectedModel.dimensions.length, 21.0);
  assert.equal(store.currentModel.dimensions.length, userOriginalLength, 'El modelo del usuario en Studio NO debe alterarse');
  assert.equal(store.currentModel.name, userOriginalName);
  assert.equal(store.activeTab, 'community', 'La pestaña sigue siendo community');

  // Si el usuario lo añade al comparador desde el modal:
  const added = comparatorStore.addModel(inspectedModel);
  assert.equal(added, true);
  assert.equal(comparatorStore.entries.length, 1);
  assert.equal(comparatorStore.entries[0].model.name, 'Modelo Comunitario Ajeno');
  // El modelo del Studio sigue intacto
  assert.equal(store.currentModel.dimensions.length, userOriginalLength);

  // Solo cuando el usuario clona explícitamente a su Studio:
  store.setModel(inspectedModel);
  store.activeTab = 'studio';
  assert.equal(store.currentModel.name, 'Modelo Comunitario Ajeno');
  assert.equal(store.currentModel.dimensions.length, 21.0);
  assert.equal(store.activeTab, 'studio');
});

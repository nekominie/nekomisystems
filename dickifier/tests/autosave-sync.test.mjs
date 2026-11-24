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
  buildModelFromDetail,
  STORAGE_KEY,
  PUBLISHED_SNAPSHOTS_KEY,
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

test('autosave: mutaciones en sliders y nombre activan debounce de 400ms y persisten en storage', async () => {
  const store = useDickifierStore();

  assert.equal(store.isAutosaving, false);
  assert.equal(store.lastSavedAt, null);
  assert.equal(storage.size, 0);

  // 1. Modificar dimensiones
  store.updateDimensions({ length: 18.5 });
  assert.equal(store.isAutosaving, true);
  // Al ser debounced (400ms), inmediatamente storage aún no se ha escrito
  assert.equal(storage.has(STORAGE_KEY), false);

  // 2. Modificar curvatura rápidamente (debounce reiniciado)
  store.updateCurvature({ degrees: 20 });
  assert.equal(store.isAutosaving, true);

  // 3. Modificar piel
  store.updateSkin({ roughness: 0.8 });

  // Esperar a que el temporizador de 400ms se resuelva
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.equal(store.isAutosaving, false);
  assert.ok(store.lastSavedAt instanceof Date);
  assert.equal(storage.has(STORAGE_KEY), true);

  const raw = JSON.parse(storage.get(STORAGE_KEY));
  assert.equal(raw.models.length, 1);
  assert.equal(raw.models[0].dimensions.length, 18.5);
  assert.equal(raw.models[0].curvature.degrees, 20);
  assert.equal(raw.models[0].skin.roughness, 0.8);
});

test('desacoplamiento comunitario: detectar modelo publicado vs borrador local con cambios', () => {
  const store = useDickifierStore();
  const authStore = useAuthStore();

  // Inicialmente no está publicado
  assert.equal(store.isCurrentModelPublished, false);
  assert.equal(store.hasCommunityChanges, false);

  // Simular publicación: se registra snapshot base
  store.recordPublishedSnapshot(store.currentModel);
  assert.equal(store.isCurrentModelPublished, true);
  assert.equal(store.hasCommunityChanges, false);

  // Si modificamos sliders, hay cambios locales sin sobreescribir la comunidad
  store.updateDimensions({ length: 22.0 });
  assert.equal(store.isCurrentModelPublished, true);
  assert.equal(store.hasCommunityChanges, true);

  // Si volvemos al valor inicial, los cambios locales desaparecen
  store.updateDimensions({ length: 13.5 });
  assert.equal(store.hasCommunityChanges, false);

  // Si un autor anónimo tiene editToken, puede editar
  authStore.saveAnonymousToken(store.currentModel.id, 'secret-anon-token-123');
  assert.equal(authStore.canEditCommunityModel(store.currentModel.id), true);
  assert.equal(authStore.getEditToken(store.currentModel.id), 'secret-anon-token-123');
});

test('multidispositivo: buildModelFromDetail reconstruye el modelo íntegro con su ID y geometría', () => {
  const detail = {
    id: '11111111-2222-4333-8444-555555555555',
    name: 'Modelo Multidispositivo',
    status: 'anonymous',
    lengthCm: 16.5,
    girthCm: 12.8,
    volumeCm3: 215.3,
    curvatureDirection: 'up',
    curvatureDegrees: 15,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    upvotesCount: 5,
    viewsCount: 20,
    anatomyPayload: {
      id: '11111111-2222-4333-8444-555555555555',
      name: 'Modelo Multidispositivo',
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
      dimensions: {
        length: 16.5,
        girth: 12.8,
        taperTop: 0.2,
        taperTopHeight: 0.8,
        taperBottom: -0.1,
        taperBottomHeight: 0.1,
      },
      curvature: {
        direction: 'up',
        degrees: 15,
        erectionAngle: 90,
      },
      glans: {
        length: 0.18,
        width: 1.1,
        coronaFlare: 0.3,
        coronaSlope: 0.4,
        frenulum: 0.5,
        urethraRidge: 0.2,
        tilt: 0,
        urethraSpread: 0.3,
        urethraWidth: 0.4,
        urethraDepth: 0.5,
      },
      foreskin: {
        isCircumcised: false,
        coverage: 0.6,
      },
      skin: {
        toneHex: '#e8beac',
        glansColorHex: '#d88b8b',
        roughness: 0.4,
        organicNoise: 0.2,
        veinIntensity: 0.6,
        veinBlur: 0.3,
        customVeinTexture: null,
      },
    },
  };

  const model = buildModelFromDetail(detail);

  assert.equal(model.id, detail.id);
  assert.equal(model.name, 'Modelo Multidispositivo');
  assert.equal(model.dimensions.length, 16.5);
  assert.equal(model.dimensions.girth, 12.8);
  assert.equal(model.curvature.direction, 'up');
  assert.equal(model.curvature.degrees, 15);
  assert.equal(model.foreskin.coverage, 0.6);
});

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/HumanBodyReference.ts';
      export * from './dickifier/src/utils/bodyProfile.ts';
      export { AnatomyBuilder, anatomyGeometryKey } from './dickifier/src/three/AnatomyBuilder.ts';
      export { parseModel } from './dickifier/src/utils/modelValidation.ts';
      export { createDefaultModel, loadInitialActiveModel, useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { useComparatorStore } from './dickifier/src/stores/useComparatorStore.ts';
      export { LocalModelRepository } from './dickifier/src/services/LocalModelRepository.ts';
      export { buildModelFromDetail } from './dickifier/src/utils/communityModel.ts';
      export { thumbnailGenerator } from './dickifier/src/three/ThumbnailGenerator.ts';
      export { fitCameraDistance } from './dickifier/src/three/SceneManager.ts';
      export { es } from './dickifier/src/locales/es.ts';
      export { en } from './dickifier/src/locales/en.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Group, Vector3, Box3, Raycaster } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  }, bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const {
  HumanBodyReference, bodyMeasurements, bodyPlacementMatrix, placeAnatomy, BODY_REFERENCE,
  normalizeBodyProfile, resolveBodyProfile, communityBodyProfile, AnatomyBuilder, anatomyGeometryKey,
  parseModel, createDefaultModel, loadInitialActiveModel, useDickifierStore, useComparatorStore,
  LocalModelRepository, buildModelFromDetail, thumbnailGenerator, fitCameraDistance,
  createPinia, setActivePinia, Group, Vector3, Box3, Raycaster, es, en,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

let storage;
beforeEach(() => {
  setActivePinia(createPinia());
  storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
});
const near = (a, b, tolerance = 0.0001) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

test('referencias por campo: faltantes, cero, texto, NaN e infinitos no se convierten en datos personales', () => {
  assert.deepEqual(resolveBodyProfile(), {
    heightCm: 171, weightKg: 70.8, referenceHeight: true, referenceWeight: true,
  });
  assert.equal(resolveBodyProfile({ heightCm: 190, weightKg: null }).heightCm, 190);
  assert.equal(resolveBodyProfile({ heightCm: 190, weightKg: null }).weightKg, 70.8);
  assert.equal(resolveBodyProfile({ heightCm: null, weightKg: 95 }).heightCm, 171);
  assert.equal(resolveBodyProfile({ heightCm: null, weightKg: 95 }).weightKg, 95);
  for (const bad of [0, -1, NaN, Infinity, '180', '', {}, 10000]) {
    assert.deepEqual(normalizeBodyProfile({ heightCm: bad, weightKg: bad }), { heightCm: null, weightKg: null });
  }
  near(BODY_REFERENCE.weightKg, BODY_REFERENCE.bmi * (BODY_REFERENCE.heightCm / 100) ** 2, 0.1);
  const old = createDefaultModel();
  assert.equal(parseModel(old).bodyProfile, undefined);
  assert.equal(old.bodyProfile, undefined);
});

test('silueta exacta en centímetros, suelo Y=0 y anchura/profundidad sensibles al peso', () => {
  for (const heightCm of [100, 171, 190, 250]) {
    let previousWidth = 0, previousDepth = 0;
    for (const weightKg of [45, 70.8, 110, 180]) {
      const body = new HumanBodyReference({ heightCm, weightKg });
      const box = body.getBounds(), size = box.getSize(new Vector3());
      near(box.min.y, 0);
      near(size.y, heightCm);
      assert.ok(size.x >= previousWidth);
      assert.ok(size.z >= previousDepth);
      previousWidth = size.x; previousDepth = size.z;
      near(box.max.z, bodyMeasurements({ heightCm, weightKg }).anchor.z);
      const anchor = bodyMeasurements({ heightCm, weightKg }).anchor;
      const hit = new Raycaster(new Vector3(0, anchor.y, 1000), new Vector3(0, 0, -1)).intersectObject(body, true)[0];
      assert.ok(hit, 'el anclaje debe tener superficie púbica');
      near(hit.point.z, anchor.z, 0.05);
      assert.equal(body.children.length, 1, 'una sola silueta, no articulaciones translúcidas superpuestas');
      const mesh = body.children[0];
      assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
      assert.equal(mesh.material.map, null);
      assert.ok(mesh.geometry.attributes.position.count / 3 < 30000);
      for (const key of ['position', 'normal']) assert.ok([...mesh.geometry.attributes[key].array].every(Number.isFinite));
      body.dispose();
    }
  }
});

test('anclaje perpendicular, escala unitaria y restauración exacta sin cambiar la malla genital', () => {
  const builder = new AnatomyBuilder(), model = createDefaultModel();
  const anatomy = builder.build(model);
  const positions = anatomy.body.attributes.position.array.slice();
  const key = anatomyGeometryKey(model);
  const group = new Group();
  for (const profile of [undefined, { heightCm: 160, weightKg: 55 }, { heightCm: 200, weightKg: 130 }]) {
    model.bodyProfile = profile;
    const transform = bodyPlacementMatrix(profile);
    near(transform.determinant(), 1);
    const root = new Vector3().applyMatrix4(transform);
    const direction = new Vector3(0, 1, 0).transformDirection(transform);
    near(direction.dot(new Vector3(0, 1, 0)), 0);
    near(direction.z, 1);
    near(root.distanceTo(bodyMeasurements(profile).anchor), 0);
    const end = new Vector3(0, model.dimensions.length, 0).applyMatrix4(transform);
    near(end.distanceTo(root), model.dimensions.length);
    placeAnatomy(group, profile, true);
    near(new Vector3().setFromMatrixPosition(group.matrix).distanceTo(root), 0);
    assert.deepEqual(group.scale.toArray(), [1, 1, 1]);
    placeAnatomy(group, profile, false);
    assert.deepEqual(group.position.toArray(), [0, 0, 0]);
    assert.deepEqual(group.rotation.toArray().slice(0, 3), [0, 0, 0]);
    assert.equal(anatomyGeometryKey(model), key, 'el perfil no obliga a regenerar el genital');
    assert.deepEqual(anatomy.body.attributes.position.array, positions);
  }
  anatomy.body.dispose(); anatomy.foreskin?.dispose();
});

test('reutilización y liberación de recursos al modificar peso o retirar la silueta', () => {
  const body = new HumanBodyReference();
  const first = body.children[0].geometry;
  let freed = 0;
  first.addEventListener('dispose', () => freed++);
  body.updateProfile({ heightCm: 171, weightKg: 70.8 });
  assert.equal(body.children[0].geometry, first);
  body.updateProfile({ heightCm: 171, weightKg: 100 });
  assert.equal(freed, 1);
  const next = body.children[0];
  let geometryFreed = 0, materialFreed = 0;
  next.geometry.addEventListener('dispose', () => geometryFreed++);
  next.material.addEventListener('dispose', () => materialFreed++);
  body.dispose();
  assert.equal(geometryFreed, 1); assert.equal(materialFreed, 1);
});

test('borrador, guardado local y copias conservan el perfil sin publicar ni alterar otros modelos', async () => {
  const studio = useDickifierStore(), comparator = useComparatorStore();
  assert.equal(studio.showBodyContext, false);
  assert.equal(comparator.showBodyContext, false);
  const previousFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('No se permiten llamadas de publicación al editar'); };
  try {
    studio.updateBodyProfile({ heightCm: 182.5 });
    studio.updateBodyProfile({ weightKg: 87.3 });
    assert.deepEqual(loadInitialActiveModel().bodyProfile, { heightCm: 182.5, weightKg: 87.3 });
    const repository = new LocalModelRepository(() => localStorage);
    assert.equal(await repository.save(studio.currentModel), true);
    assert.deepEqual((await repository.getById(studio.currentModel.id)).bodyProfile, { heightCm: 182.5, weightKg: 87.3 });
    comparator.addModel(studio.currentModel);
    studio.updateBodyProfile({ weightKg: 100 });
    assert.equal(comparator.entries[0].model.bodyProfile.weightKg, 87.3);
    studio.updateBodyProfile({ heightCm: null });
    assert.equal(studio.currentModel.bodyProfile.heightCm, null);
    assert.equal(resolveBodyProfile(studio.currentModel.bodyProfile).heightCm, 171);
    assert.equal(studio.currentModel.bodyProfile.weightKg, 100);
  } finally { globalThis.fetch = previousFetch; studio.clearAutosaveTimer(); }
});

test('modelos antiguos y perfiles vaciados no mezclan datos del espectador ni metadatos obsoletos', () => {
  const studio = useDickifierStore();
  studio.updateBodyProfile({ heightCm: 200, weightKg: 140 });
  const old = createDefaultModel();
  const detail = { ...old, anatomyPayload: old, heightCm: 165, weightKg: 65, shortCode: 'DK-BODY' };
  assert.deepEqual(buildModelFromDetail(detail).bodyProfile, { heightCm: 165, weightKg: 65 });
  assert.deepEqual(thumbnailGenerator.reconstructModel(detail).bodyProfile, { heightCm: 165, weightKg: 65 });
  old.bodyProfile = { heightCm: null, weightKg: 80 };
  assert.deepEqual(buildModelFromDetail(detail).bodyProfile, { heightCm: null, weightKg: 80 });
  assert.deepEqual(communityBodyProfile({ heightCm: 190, weightKg: 100 }, old.bodyProfile), old.bodyProfile);
  assert.deepEqual(studio.currentModel.bodyProfile, { heightCm: 200, weightKg: 140 });
});

test('cámara corporal y traducciones incluyen altura completa y detalle a escala', () => {
  const body = new HumanBodyReference({ heightCm: 200, weightKg: 100 });
  const box = body.getBounds(), target = box.getCenter(new Vector3());
  const distance = fitCameraDistance(box, target, new Vector3(0.4, 0.18, 1), 0.5, 45, 1200);
  assert.ok(distance > 250 && distance < 1200);
  assert.deepEqual(Object.keys(es.bodyContext), Object.keys(en.bodyContext));
  for (const key of Object.keys(es.bodyContext)) {
    assert.ok(es.bodyContext[key] && en.bodyContext[key]);
  }
  body.dispose();
});

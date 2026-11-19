import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useComparatorStore.ts';
      export * from './dickifier/src/three/ReferenceObjectsBuilder.ts';
      export * from './dickifier/src/utils/modelMetrics.ts';
      export { fitCameraDistance } from './dickifier/src/three/SceneManager.ts';
      export { createDefaultModel, useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Box3, Vector3, Group } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { useComparatorStore, ReferenceObjectsBuilder, REFERENCE_OBJECTS, disposeReference, createDefaultModel,
  useDickifierStore, cylindricalVolume, nominalWidth, createPinia, setActivePinia, Box3, Vector3, Group, fitCameraDistance } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
beforeEach(() => setActivePinia(createPinia()));

test('dimensiones de las cuatro referencias incluyen todos los detalles y apoyo en el suelo', () => {
  const builder = new ReferenceObjectsBuilder();
  for (const [type, metadata] of Object.entries(REFERENCE_OBJECTS)) {
    const object = builder.create(type);
    const box = new Box3().setFromObject(object);
    const size = box.getSize(new Vector3()).toArray();
    size.forEach((value, index) => assert.ok(Math.abs(value - metadata.size[index]) < 1e-5, `${type} dimensión ${index}: ${value}`));
    assert.ok(Math.abs(box.min.y) < 1e-5);
    assert.equal(object.userData.type, 'referenceObject');
    assert.equal(object.userData.name, metadata.name);
    assert.deepEqual(object.userData.dimensionsCm, [...metadata.size]);
    object.traverse((mesh) => {
      if (mesh.geometry) assert.ok(Array.from(mesh.geometry.attributes.position.array).every(Number.isFinite));
    });
    disposeReference(object);
  }
});

test('materiales de lata y esfera cumplen especificación sin depender de texturas remotas', () => {
  const builder = new ReferenceObjectsBuilder();
  const can = builder.create('can');
  assert.equal(can.children[0].material.metalness, 0.85);
  assert.equal(can.children[0].material.roughness, 0.2);
  const tennis = builder.create('tennis');
  assert.equal(tennis.children[0].material.roughness, 0.95);
  assert.equal(tennis.children[0].material.map, null);
  assert.ok(tennis.children[0].geometry.attributes.color);
  disposeReference(can); disposeReference(tennis);
});

test('sustituir referencia libera geometrías y materiales compartidos exactamente una vez', () => {
  const builder = new ReferenceObjectsBuilder(), parent = new Group();
  const can = builder.addTo(parent, 'can');
  const resources = new Set();
  can.traverse((mesh) => {
    if (mesh.geometry) resources.add(mesh.geometry);
    if (mesh.material) resources.add(mesh.material);
  });
  let disposed = 0;
  resources.forEach((resource) => resource.addEventListener('dispose', () => disposed++));
  const phone = builder.addTo(parent, 'phone');
  assert.equal(disposed, resources.size);
  assert.equal(parent.children.length, 1);
  assert.equal(parent.children[0], phone);
  assert.equal(can.children.length, 0);
  builder.addTo(parent, 'none');
  assert.equal(parent.children.length, 0);
  assert.equal(builder.current, null);
});

test('inicialización una sola vez, límite de ocho y snapshots independientes sin persistencia', () => {
  const store = useComparatorStore();
  const model = createDefaultModel();
  store.initialize(Array.from({ length: 12 }, () => model));
  assert.equal(store.entries.length, 8);
  assert.equal(new Set(store.entries.map((entry) => entry.key)).size, 8);
  assert.equal(store.addModel(model), false);
  model.dimensions.length = 24;
  assert.equal(store.entries[0].model.dimensions.length, 13.5);
  const firstKey = store.entries[0].key;
  store.removeModel(firstKey);
  store.initialize([model]);
  assert.equal(store.entries.length, 7);
  assert.equal(store.addModel(model), true);
  assert.notEqual(store.entries.at(-1).key, firstKey);
});

test('orden descendente por longitud, perímetro y volumen conserva empates por carga', () => {
  const store = useComparatorStore();
  for (const [length, girth] of [[13.5, 11.5], [18, 10], [12, 15], [12, 15]]) {
    const model = createDefaultModel(); model.dimensions.length = length; model.dimensions.girth = girth;
    store.addModel(model);
  }
  const orders = () => store.sortedEntries.map((entry) => entry.order);
  assert.deepEqual(orders(), [1, 2, 3, 4]);
  store.sort = 'length'; assert.deepEqual(orders(), [2, 1, 3, 4]);
  store.sort = 'girth'; assert.deepEqual(orders(), [3, 4, 1, 2]);
  store.sort = 'volume'; assert.deepEqual(orders(), [3, 4, 2, 1]);
  assert.deepEqual(store.entries.map((entry) => entry.order), [1, 2, 3, 4]);
});

test('par Ghost explícito no cambia al ordenar, intercambia duplicados y repara eliminaciones', () => {
  const store = useComparatorStore();
  for (let i = 0; i < 4; i++) store.addModel(createDefaultModel());
  const keys = store.entries.map((entry) => entry.key);
  store.setGhostMember(1, keys[3]);
  assert.deepEqual(store.ghostIds, [keys[0], keys[3]]);
  store.sort = 'volume';
  assert.deepEqual(store.ghostIds, [keys[0], keys[3]]);
  store.setGhostMember(0, keys[3]);
  assert.deepEqual(store.ghostIds, [keys[3], keys[0]]);
  store.removeModel(keys[3]);
  assert.equal(new Set(store.ghostIds).size, 2);
  assert.ok(!store.ghostIds.includes(keys[3]));
  const before = [...store.ghostIds];
  store.setGhostMember(0, 'missing');
  assert.deepEqual(store.ghostIds, before);
  store.toggleVisibility(keys[0]);
  assert.equal(store.entries.find((entry) => entry.key === keys[0]).visible, false);
  assert.deepEqual(store.ghostIds, before);
});

test('salir de Ghost automáticamente cuando solo queda un modelo y no recargar retirados', () => {
  const store = useComparatorStore();
  store.initialize([createDefaultModel(), createDefaultModel()]);
  store.layout = 'ghost';
  store.removeModel(store.entries[0].key);
  assert.equal(store.layout, 'line');
  store.removeModel(store.entries[0].key);
  store.initialize([createDefaultModel()]);
  assert.equal(store.entries.length, 0);
});

test('tabla y store comparten volumen y ancho nominal; copias no alteran Studio', () => {
  const studio = useDickifierStore(), comparator = useComparatorStore();
  comparator.addModel(studio.currentModel);
  const snapshot = comparator.entries[0].model;
  assert.equal(cylindricalVolume(snapshot.dimensions), studio.calculatedVolume);
  assert.equal(nominalWidth(snapshot.dimensions.girth), studio.condomAdvice.nominalWidthMm);
  comparator.entries[0].model.skin.toneHex = '#000000';
  assert.notEqual(studio.currentModel.skin.toneHex, '#000000');
  assert.equal(studio.savedModels.length, 0);
});

test('cámara del salón puede encuadrar ocho modelos sin el límite del Studio', () => {
  const box = new Box3(new Vector3(-115, 0, -8), new Vector3(115, 30, 8));
  const target = box.getCenter(new Vector3()), direction = new Vector3(0, 0.1, 1);
  assert.equal(fitCameraDistance(box, target, direction, 0.5), 60);
  const distance = fitCameraDistance(box, target, direction, 0.5, 45, 1500);
  assert.ok(distance > 500 && distance < 1500);
});

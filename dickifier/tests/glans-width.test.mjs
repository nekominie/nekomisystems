import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export { createDefaultModel, useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { parseModel } from './dickifier/src/utils/modelValidation.ts';
      export { buildModelFromDetail } from './dickifier/src/utils/communityModel.ts';
      export { LocalModelRepository } from './dickifier/src/services/LocalModelRepository.ts';
      export { thumbnailGenerator } from './dickifier/src/three/ThumbnailGenerator.ts';
      export { CATEGORY_CONTROLS } from './dickifier/src/config/anatomy.ts';
      export { getFocusZoneForControl } from './dickifier/src/types/dickifier.ts';
      export { es } from './dickifier/src/locales/es.ts';
      export { en } from './dickifier/src/locales/en.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Vector3 } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { AnatomyBuilder, anatomyGeometryKey, createDefaultModel, useDickifierStore, parseModel,
  buildModelFromDetail, LocalModelRepository, thumbnailGenerator, CATEGORY_CONTROLS,
  getFocusZoneForControl, es, en, createPinia, setActivePinia, Vector3 } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const builder = new AnatomyBuilder(), stride = 49;
const vertex = (geometry, row, j) => new Vector3().fromBufferAttribute(geometry.attributes.position, row * stride + j);
const dispose = result => { result.body.dispose(); result.foreskin?.dispose(); };

test('los anchos X/Y escalan solo su eje local y conservan longitud, punta y tronco proximal', () => {
  const model = createDefaultModel();
  model.foreskin.coverage = 1;
  model.skin.organicNoise = model.skin.veinIntensity = 0;
  const neutral = builder.build(model), key = anatomyGeometryKey(model);
  const start = 1 - model.glans.length, length = model.dimensions.length;
  const referencePoint = t => new Vector3(0, t * length,
    -0.25 * length * model.glans.length * Math.max(0, (t - start) / model.glans.length) ** 2);
  for (const field of ['widthX', 'widthY']) {
    model.glans.widthX = model.glans.widthY = 1;
    model.glans[field] = 1.4;
    const changed = builder.build(model);
    assert.notEqual(anatomyGeometryKey(model), key);
    for (const [before, after] of [[neutral.body, changed.body], [neutral.foreskin, changed.foreskin]]) {
      const rows = before === neutral.body ? 112 : before.attributes.position.count / stride;
      for (let row = 0; row < rows; row++) {
        let t;
        if (before === neutral.body) {
          t = row <= 64 ? start * row / 64 : start + model.glans.length * (1 - (1 - (row - 64) / 48) ** 1.5);
        } else {
          const from = start - 0.075, end = start + model.glans.length * 1.03;
          t = row <= 64 ? from + (end - from) * row / 64 : row === 65 ? end + 0.001 : end - 0.006;
        }
        if (t < start) {
          if (t <= start - 0.06) for (let j = 0; j < stride; j++) assert.deepEqual(vertex(after, row, j), vertex(before, row, j));
          continue;
        }
        const center = referencePoint(t);
        const tangent = referencePoint(t + 0.0001).sub(referencePoint(Math.max(0, t - 0.0001))).normalize();
        const front = new Vector3(1, 0, 0).cross(tangent).normalize();
        for (let j = 0; j < stride; j++) {
          const a = vertex(before, row, j).sub(center), b = vertex(after, row, j).sub(center);
          assert.ok(Math.abs(b.x - a.x * (field === 'widthX' ? 1.4 : 1)) < 2e-6, 'solo ancho lateral');
          assert.ok(Math.abs(b.dot(front) - a.dot(front) * (field === 'widthY' ? 1.4 : 1)) < 2e-6, 'solo grosor dorso–ventral');
          assert.ok(Math.abs(b.dot(tangent) - a.dot(tangent)) < 2e-6, 'sin escalado axial');
        }
      }
    }
    const tip = neutral.body.attributes.position.count - 1;
    assert.deepEqual(new Vector3().fromBufferAttribute(changed.body.attributes.position, tip),
      new Vector3().fromBufferAttribute(neutral.body.attributes.position, tip));
    assert.deepEqual(changed.body.index.array, neutral.body.index.array);
    assert.equal(changed.spine.getLength(), neutral.spine.getLength());
    dispose(changed);
  }
  dispose(neutral);
});

test('modelos anteriores sin ejes nuevos conservan exactamente su geometría', () => {
  const old = createDefaultModel();
  old.glans.width = 1.3; old.foreskin.coverage = 0.7;
  delete old.glans.widthX; delete old.glans.widthY;
  const migrated = parseModel(old);
  assert.equal(migrated.glans.width, 1.3);
  assert.equal(migrated.glans.widthX, 1);
  assert.equal(migrated.glans.widthY, 1);
  const before = builder.build(old), after = builder.build(migrated);
  for (const key of ['body', 'foreskin']) {
    assert.deepEqual(before[key].attributes.position.array, after[key].attributes.position.array);
    assert.deepEqual(before[key].attributes.normal.array, after[key].attributes.normal.array);
  }
  dispose(before); dispose(after);
});

test('validación, guardado, comunidad y miniaturas preservan ambos ejes', async () => {
  const model = createDefaultModel();
  Object.assign(model.glans, { widthX: 1.35, widthY: 0.8 });
  const storage = new Map();
  const repository = new LocalModelRepository(() => ({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  }));
  assert.equal(await repository.save(model), true);
  const restored = await repository.getById(model.id);
  assert.equal(restored.glans.widthX, 1.35);
  assert.equal(restored.glans.widthY, 0.8);
  const summary = { ...model, shortCode: 'DK-AXES', anatomyPayload: model,
    lengthCm: model.dimensions.length, girthCm: model.dimensions.girth };
  for (const reconstructed of [buildModelFromDetail(summary), thumbnailGenerator.reconstructModel(summary)]) {
    assert.equal(reconstructed.glans.widthX, 1.35);
    assert.equal(reconstructed.glans.widthY, 0.8);
  }
  Object.assign(model.glans, { widthX: 100, widthY: -100 });
  assert.equal(parseModel(model).glans.widthX, 1.5);
  assert.equal(parseModel(model).glans.widthY, 0.7);
  const clampedThumbnail = thumbnailGenerator.reconstructModel({ ...summary, anatomyPayload: model });
  assert.equal(clampedThumbnail.glans.widthX, 1.5);
  assert.equal(clampedThumbnail.glans.widthY, 0.7);
  Object.assign(model.glans, { widthX: NaN, widthY: Infinity });
  assert.equal(parseModel(model).glans.widthX, 1);
  assert.equal(parseModel(model).glans.widthY, 1);
});

test('los controles se actualizan independientemente, se traducen y se reinician', () => {
  setActivePinia(createPinia());
  const store = useDickifierStore();
  try {
    store.updateGlans({ widthX: 1.3 });
    assert.equal(store.currentModel.glans.widthY, 1);
    store.updateGlans({ widthY: 0.8 });
    assert.equal(store.currentModel.glans.widthX, 1.3);
    assert.equal(store.currentModel.glans.widthY, 0.8);
    store.resetCategory('glans');
    for (const key of ['widthX', 'widthY']) {
      assert.equal(store.currentModel.glans[key], 1);
      assert.ok(CATEGORY_CONTROLS.glans.some(control => control.key === key));
      assert.equal(getFocusZoneForControl('glans', key), 'glans');
      assert.ok(es.inspector.controls[key]);
      assert.ok(en.inspector.controls[key]);
    }
  } finally {
    store.clearAutosaveTimer();
  }
});

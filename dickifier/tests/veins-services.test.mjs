import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/NormalMapGenerator.ts';
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export * from './dickifier/src/three/Materials.ts';
      export * from './dickifier/src/services/LocalModelRepository.ts';
      export * from './dickifier/src/services/RemoteModelRepository.ts';
      export * from './dickifier/src/services/ModelService.ts';
      export * from './dickifier/src/services/index.ts';
      export * from './dickifier/src/utils/modelValidation.ts';
      export { createDefaultModel, useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Texture, TextureLoader, NoColorSpace, RepeatWrapping } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { normalPixelsFromHeights, gaussianBlurHeights, heightsFromRgba, AnatomyBuilder, anatomyGeometryKey,
  DermalMaterials, LocalModelRepository, RemoteModelRepository, ModelService, STORAGE_KEY, ModelRepositoryError,
  modelService, parseModel, createDefaultModel, useDickifierStore, createPinia, setActivePinia,
  Texture, TextureLoader, NoColorSpace, RepeatWrapping } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const normalUrl = 'data:image/png;base64,YWJj';
const makeStorage = () => {
  const map = new Map();
  return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
};

test('Sobel: mapa plano y fuerza cero generan RGB neutro y vectores unitarios', () => {
  for (const height of [0, 0.4, 1]) {
    const pixels = normalPixelsFromHeights(new Float32Array(64).fill(height), 8, 8, 2, 8);
    for (let p = 0; p < pixels.length; p += 4) assert.deepEqual([...pixels.slice(p, p + 4)], [128, 128, 255, 255]);
  }
  const source = Float32Array.from({ length: 64 }, (_, i) => i / 64);
  const pixels = normalPixelsFromHeights(source, 8, 8, 0, 0);
  assert.deepEqual([...pixels.slice(40, 44)], [128, 128, 255, 255]);
});

test('Sobel respeta rampas X y convención Y hacia arriba de las UV', () => {
  for (const axis of ['x', 'y']) {
    const source = Float32Array.from({ length: 81 }, (_, i) => (axis === 'x' ? i % 9 : Math.floor(i / 9)) / 8);
    const pixels = normalPixelsFromHeights(source, 9, 9, 0, 8);
    const p = (4 * 9 + 4) * 4;
    if (axis === 'x') { assert.ok(pixels[p] < 128); assert.equal(pixels[p + 1], 128); }
    else { assert.equal(pixels[p], 128); assert.ok(pixels[p + 1] > 128); }
    const vector = [pixels[p], pixels[p + 1], pixels[p + 2]].map(value => value / 127.5 - 1);
    assert.ok(Math.abs(Math.hypot(...vector) - 1) < 0.015);
  }
});

test('Gaussian separable conserva constantes, suaviza impulsos y envuelve U', () => {
  const constant = new Float32Array(25 * 9).fill(0.6);
  assert.ok([...gaussianBlurHeights(constant, 25, 9, 5)].every(value => Math.abs(value - 0.6) < 1e-6));
  const impulse = new Float32Array(25 * 9); impulse[4 * 25] = 1;
  const blurred = gaussianBlurHeights(impulse, 25, 9, 3);
  assert.ok(blurred[4 * 25] > 0 && blurred[4 * 25] < 1);
  assert.ok(blurred[4 * 25 + 24] > 0);
  assert.ok(Math.abs(blurred[4 * 25 + 1] - blurred[4 * 25 + 24]) < 1e-6);
  assert.equal(impulse[4 * 25], 1);
});

test('luminancia y límites de resolución se validan sin dependencias DOM', () => {
  assert.deepEqual([...heightsFromRgba(new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 0]), 2, 1)], [1, 0]);
  assert.throws(() => normalPixelsFromHeights(new Float32Array(1), 0, 1), RangeError);
  assert.throws(() => gaussianBlurHeights(new Float32Array(1), 2049, 1, 1), RangeError);
  assert.throws(() => heightsFromRgba(new Uint8ClampedArray(3), 1, 1), RangeError);
});

test('UV: posición y normal coinciden en U=0/1; dorsal centrada y glande limitado al borde neutro', () => {
  const builder = new AnatomyBuilder(), model = createDefaultModel();
  const { body, foreskin } = builder.build(model);
  const p = body.attributes.position, n = body.attributes.normal, uv = body.attributes.uv;
  for (let row = 0; row < 112; row++) {
    const a = row * 49, b = a + 48;
    for (const attribute of [p, n]) for (const method of ['getX', 'getY', 'getZ']) assert.equal(attribute[method](a), attribute[method](b));
    assert.equal(uv.getX(a), 0); assert.equal(uv.getX(b), 1);
  }
  assert.equal(uv.getX(20 * 49 + 24), 0.5);
  assert.ok(p.getZ(20 * 49 + 24) < 0);
  for (let i = 64 * 49; i < 112 * 49; i++) assert.equal(uv.getY(i), 1);
  body.dispose(); foreskin?.dispose();
});

test('normal map personalizado desacopla intensidad/blur del fingerprint geométrico', () => {
  const model = createDefaultModel(); model.skin.customVeinTexture = normalUrl;
  const key = anatomyGeometryKey(model);
  model.skin.veinIntensity = 1; model.skin.veinBlur = 0;
  assert.equal(anatomyGeometryKey(model), key);
  model.skin.customVeinTexture = `${normalUrl}AA`;
  assert.equal(anatomyGeometryKey(model), key);
  model.skin.customVeinTexture = null;
  assert.notEqual(anatomyGeometryKey(model), key);
});

test('repositorio local CRUD conserva clave v1 y devuelve copias independientes', async () => {
  const storage = makeStorage(), repository = new LocalModelRepository(() => storage), model = createDefaultModel();
  assert.deepEqual(await repository.getAll(), []);
  assert.equal(await repository.getById(model.id), null);
  assert.equal(await repository.save(model), true);
  assert.equal(JSON.parse(storage.map.get(STORAGE_KEY)).version, 1);
  const copy = await repository.getById(model.id);
  copy.dimensions.length = 29;
  assert.equal((await repository.getById(model.id)).dimensions.length, 13.5);
  model.name = 'Actualizado'; await repository.save(model);
  assert.equal((await repository.getAll()).length, 1);
  assert.equal(await repository.delete(model.id), true);
  assert.deepEqual(await repository.getAll(), []);
});

test('repositorio recupera modelos válidos sin sobrescribir bibliotecas parcialmente dañadas', async () => {
  const storage = makeStorage(), repository = new LocalModelRepository(() => storage), model = createDefaultModel();
  const raw = JSON.stringify({ version: 1, models: [model, null] });
  storage.map.set(STORAGE_KEY, raw);
  await assert.rejects(() => repository.getAll(), error => error instanceof ModelRepositoryError && error.recoveredModels.length === 1);
  assert.equal(await repository.save(model), false);
  assert.equal(await repository.delete(model.id), false);
  assert.equal(storage.map.get(STORAGE_KEY), raw);
});

test('cuota agotada, JSON corrupto y permisos bloqueados no borran la biblioteca', async () => {
  const storage = makeStorage(), repository = new LocalModelRepository(() => storage), model = createDefaultModel();
  await repository.save(model);
  const original = storage.map.get(STORAGE_KEY);
  storage.setItem = () => { throw new Error('quota'); };
  assert.equal(await repository.save(model), false);
  assert.equal(storage.map.get(STORAGE_KEY), original);
  storage.map.set(STORAGE_KEY, '{');
  await assert.rejects(() => repository.getAll(), ModelRepositoryError);
  const blocked = new LocalModelRepository(() => { throw new Error('blocked'); });
  assert.equal(await blocked.save(model), false);
  await assert.rejects(() => blocked.getAll(), ModelRepositoryError);
});

test('modelos legacy conservan alturas; los nuevos conservan normal, borrador y blur de generación', async () => {
  const legacy = createDefaultModel();
  delete legacy.skin.veinTextureType; delete legacy.skin.veinHeightTexture;
  legacy.skin.customVeinTexture = normalUrl;
  assert.equal(parseModel(legacy).skin.veinTextureType, 'height');
  const storage = makeStorage(), repository = new LocalModelRepository(() => storage);
  const model = createDefaultModel();
  Object.assign(model.skin, { customVeinTexture: normalUrl, veinHeightTexture: normalUrl, veinTextureType: 'normal', veinMapBlur: 6 });
  assert.equal(await repository.save(model), true);
  const reopened = await repository.getById(model.id);
  assert.deepEqual(reopened.skin, model.skin);
});

test('adaptador REST usa endpoints, JSON y 404 sin activarse durante importación', async () => {
  const model = createDefaultModel(), calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/missing%2Fid')) return new Response(null, { status: 404 });
    if (options.method) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(url.endsWith(model.id) ? model : [model]));
  };
  const remote = new RemoteModelRepository('/api/models', request);
  assert.equal(calls.length, 0);
  assert.equal((await remote.getAll()).length, 1);
  assert.equal((await remote.getById(model.id)).id, model.id);
  assert.equal(await remote.getById('missing/id'), null);
  assert.equal(await remote.save(model), true);
  assert.equal(await remote.delete(model.id), true);
  assert.equal(calls[3].options.method, 'POST');
  assert.equal(JSON.parse(calls[3].options.body).id, model.id);
  assert.equal(calls[4].options.method, 'DELETE');
  assert.equal(calls[0].options.credentials, 'same-origin');
});

test('REST rechaza respuestas inválidas y errores de red sin fingir guardados', async () => {
  const remote = new RemoteModelRepository('/api/models', async () => new Response(JSON.stringify([{ id: 'bad' }])));
  await assert.rejects(() => remote.getAll(), ModelRepositoryError);
  const broken = new RemoteModelRepository('/api/models', async () => { throw new Error('offline'); });
  await assert.rejects(() => broken.save(createDefaultModel()), ModelRepositoryError);
  const invalid = new RemoteModelRepository('/api/models', async () => new Response('{'));
  await assert.rejects(() => invalid.getAll());
});

test('ModelService serializa escrituras, captura snapshots y se recupera de fallos', async () => {
  const events = [], models = [];
  const repository = {
    getAll: async () => models, getById: async () => models[0] ?? null,
    save: async model => {
      events.push(`start:${model.name}`);
      await new Promise(resolve => setTimeout(resolve, 4));
      if (model.name === 'fallo') throw new Error('offline');
      models.push(model); events.push(`end:${model.name}`); return true;
    },
    delete: async () => { models.length = 0; events.push('delete'); return true; },
  };
  const service = new ModelService(repository), model = createDefaultModel();
  model.name = 'uno'; const first = service.save(model);
  model.name = 'dos'; const second = service.save(model);
  await Promise.all([first, second]);
  assert.deepEqual(events, ['start:uno', 'end:uno', 'start:dos', 'end:dos']);
  const returned = await service.getAll(); returned[0].name = 'mutado';
  assert.equal((await service.getById(model.id)).name, 'uno');
  model.name = 'fallo';
  await assert.rejects(() => service.save(model));
  assert.equal(await service.delete(model.id), true);
});

test('store ignora cargas antiguas y mantiene indicadores hasta acabar la última operación', async () => {
  setActivePinia(createPinia());
  const store = useDickifierStore(), original = modelService.getAll;
  const resolvers = [];
  modelService.getAll = () => new Promise(resolve => resolvers.push(resolve));
  try {
    const old = store.loadModels(), latest = store.loadModels();
    assert.equal(store.storageBusy, true);
    const newModel = createDefaultModel(); newModel.name = 'nuevo';
    resolvers[1]([newModel]); await latest;
    resolvers[0]([]); await old;
    assert.equal(store.savedModels[0].name, 'nuevo');
    assert.equal(store.modelsLoaded, true); assert.equal(store.storageBusy, false);
  } finally { modelService.getAll = original; }
});

test('material asigna normalMap, actualiza solo normalScale y descarta texturas obsoletas', () => {
  const original = TextureLoader.prototype.load, requests = [];
  TextureLoader.prototype.load = function (_url, onLoad) { requests.push(onLoad); return new Texture(); };
  const materials = new DermalMaterials(), skin = createDefaultModel().skin;
  try {
    Object.assign(skin, { customVeinTexture: 'a', veinTextureType: 'normal' }); materials.update(skin);
    skin.customVeinTexture = 'b'; materials.update(skin);
    const stale = new Texture(), latest = new Texture();
    let staleDisposed = false, latestDisposed = false;
    stale.addEventListener('dispose', () => { staleDisposed = true; });
    latest.addEventListener('dispose', () => { latestDisposed = true; });
    requests[0](stale); assert.equal(staleDisposed, true);
    requests[1](latest);
    assert.equal(materials.body.normalMap, latest);
    assert.equal(materials.foreskin.normalMap, latest);
    assert.equal(latest.colorSpace, NoColorSpace); assert.equal(latest.wrapS, RepeatWrapping);
    const before = materials.body.normalScale.x, version = materials.body.version;
    skin.veinIntensity = 1; skin.veinBlur = 0; materials.update(skin);
    assert.ok(materials.body.normalScale.x > before);
    assert.equal(materials.body.version, version); assert.equal(requests.length, 2);
    skin.customVeinTexture = null; materials.update(skin);
    assert.equal(materials.body.normalMap, null); assert.equal(latestDisposed, true);
    skin.customVeinTexture = 'c'; materials.update(skin);
    materials.dispose();
    const late = new Texture(); let lateDisposed = false;
    late.addEventListener('dispose', () => { lateDisposed = true; }); requests[2](late);
    assert.equal(lateDisposed, true);
  } finally { TextureLoader.prototype.load = original; materials.dispose(); }
});

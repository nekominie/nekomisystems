import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export * from './dickifier/src/utils/modelValidation.ts';
      export { createDefaultModel, useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { DEFAULT_ANATOMY } from './dickifier/src/config/anatomy.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Vector3 } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { AnatomyBuilder, anatomyGeometryKey, parseModel, createDefaultModel, useDickifierStore,
  DEFAULT_ANATOMY, createPinia, setActivePinia, Vector3 } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const builder = new AnatomyBuilder(), stride = 49;
const dispose = result => { result.body.dispose(); result.foreskin?.dispose(); };
function isolated() {
  const model = createDefaultModel();
  model.skin.veinIntensity = 0; model.skin.organicNoise = 0;
  model.foreskin.isCircumcised = true; model.glans.tilt = -30;
  return model;
}
const vertex = (geometry, row, angle) => new Vector3().fromBufferAttribute(geometry.attributes.position, row * stride + angle);

test('origen y tangente basal vertical se mantienen para todo el rango de inclinación y direcciones', () => {
  const model = createDefaultModel(), up = new Vector3(0, 1, 0);
  for (const direction of ['straight', 'up', 'down', 'left', 'right']) for (const angle of [45, 60, 90, 120, 135]) {
    Object.assign(model.curvature, { direction, degrees: 60, erectionAngle: angle });
    const spine = builder.createSpine(model);
    assert.equal(spine.getPointAt(0).length(), 0);
    assert.ok(spine.getTangentAt(0).distanceTo(up) < 1e-8, `${direction}/${angle}`);
    assert.ok(spine.getPointAt(0.02).clone().cross(up).length() < 1e-8);
    assert.ok(Math.abs(spine.getLength() - model.dimensions.length) < 1e-6);
  }
});

test('disco basal completo es horizontal, no se traslada y conserva su huella al variar erección', () => {
  const model = createDefaultModel();
  model.curvature.direction = 'right'; model.curvature.degrees = 60;
  let baseline;
  for (const angle of [45, 60, 75, 90, 105, 120, 135]) {
    model.curvature.erectionAngle = angle;
    const result = builder.build(model), positions = result.body.attributes.position;
    const ring = Array.from(positions.array.slice(0, stride * 3));
    for (let j = 0; j < stride; j++) assert.equal(positions.getY(j), 0);
    if (!baseline) baseline = ring; else assert.deepEqual(ring, baseline);
    const center = positions.count - 2;
    assert.deepEqual([positions.getX(center), positions.getY(center), positions.getZ(center)], [0, 0, 0]);
    assert.ok(Math.abs(result.bounds.min.y) < 1e-8);
    dispose(result);
  }
});

test('la inclinación emerge de la raíz y alcanza el ángulo deseado sin rotación rígida', () => {
  const model = isolated();
  for (const angle of [45, 135]) {
    model.curvature.erectionAngle = angle;
    const spine = builder.createSpine(model);
    const root = spine.getTangentAt(0), tip = spine.getTangentAt(1);
    assert.ok(Math.abs(root.y - 1) < 1e-10);
    assert.ok(Math.abs(tip.y - Math.SQRT1_2) < 1e-6);
    assert.ok(tip.z * (angle === 45 ? 1 : -1) > 0.7);
    assert.ok(Math.abs(spine.getPointAt(0.02).z) < 1e-8);
    assert.ok(Math.abs(spine.getPointAt(0.5).z) > 1);
  }
});

test('la corona desciende proximalmente más en dorso que en cara ventral', () => {
  const model = isolated();
  model.glans.coronaSlope = 0;
  const flat = builder.build(model);
  model.glans.coronaSlope = 1;
  const sloped = builder.build(model);
  const dorsalDrop = vertex(flat.body, 70, 24).y - vertex(sloped.body, 70, 24).y;
  const ventralDrop = vertex(flat.body, 70, 0).y - vertex(sloped.body, 70, 0).y;
  assert.ok(dorsalDrop > 0.5);
  assert.ok(dorsalDrop > ventralDrop * 2.5);
  assert.ok(Math.abs(vertex(sloped.body, 70, 24).y - vertex(sloped.body, 70, 0).y) > 0.4);
  // Perfil cóncavo del surco, seguido de cresta ovoide.
  const neck = Math.abs(vertex(sloped.body, 63, 24).z);
  assert.ok(neck < Math.abs(vertex(sloped.body, 54, 24).z));
  assert.ok(neck < Math.abs(vertex(sloped.body, 68, 24).z));
  dispose(flat); dispose(sloped);
});

test('el frenillo profundiza un surco ventral continuo sin deformar el dorso', () => {
  const model = isolated();
  model.glans.frenulum = 0;
  const zero = builder.build(model);
  model.glans.frenulum = 0.5;
  const half = builder.build(model);
  model.glans.frenulum = 1;
  const full = builder.build(model);
  for (const row of [61, 64, 72, 90]) {
    assert.ok(vertex(half.body, row, 0).z < vertex(zero.body, row, 0).z - 0.002, `surco intermedio: fila ${row}`);
    assert.ok(vertex(full.body, row, 0).z < vertex(half.body, row, 0).z - 0.002, `surco profundo: fila ${row}`);
    assert.ok(vertex(full.body, row, 24).distanceTo(vertex(zero.body, row, 24)) < 1e-7);
  }
  assert.equal(full.body.attributes.position.getY(full.body.attributes.position.count - 1),
    zero.body.attributes.position.getY(zero.body.attributes.position.count - 1));
  dispose(zero); dispose(half); dispose(full);
});

test('tilt antiguo no rota ni deforma la anatomía en ninguna dirección', () => {
  for (const direction of ['straight', 'up', 'right']) {
    const model = isolated();
    model.glans.tilt = -30;
    model.glans.widthX = 1.3; model.glans.widthY = 0.8;
    Object.assign(model.curvature, { direction, degrees: 40, erectionAngle: 75 });
    const neutral = builder.build(model);
    for (const tilt of [-30, -15, -5, 5, 15, 30]) {
      model.glans.tilt = tilt;
      const inclined = builder.build(model);
      for (const attribute of ['position', 'normal']) {
        assert.deepEqual(inclined.body.attributes[attribute].array, neutral.body.attributes[attribute].array,
          `orientación fija: ${direction}/${tilt}/${attribute}`);
      }
      assert.deepEqual(inclined.body.index.array, neutral.body.index.array, 'malla sigue conectada');
      dispose(inclined);
    }
    dispose(neutral);
  }
});

test('ignorar tilt también conserva el cuello, el prepucio y las costuras UV', () => {
  const model = isolated();
  model.glans.tilt = -30;
  model.foreskin.isCircumcised = false;
  model.foreskin.coverage = 1;
  const neutral = builder.build(model);
  for (const tilt of [-15, -5, 5, 30]) {
    model.glans.tilt = tilt;
    const inclined = builder.build(model);
    assert.deepEqual(inclined.body.attributes.position.array, neutral.body.attributes.position.array);
    assert.deepEqual(inclined.foreskin.attributes.position.array, neutral.foreskin.attributes.position.array);
    assert.deepEqual(inclined.foreskin.attributes.normal.array, neutral.foreskin.attributes.normal.array);
    const rows = neutral.foreskin.attributes.position.count / stride;
    for (const geometry of [inclined.body, inclined.foreskin]) {
      for (const name of ['position', 'normal']) assert.ok([...geometry.attributes[name].array].every(Number.isFinite));
      const count = geometry === inclined.body ? 112 : rows;
      for (let row = 0; row < count; row++) {
        assert.deepEqual(vertex(geometry, row, 0), vertex(geometry, row, 48), 'sin abertura en costura UV');
      }
    }
    dispose(inclined);
  }
  dispose(neutral);
});

test('cuerpo esponjoso produce un relieve positivo longitudinal regulable', () => {
  const model = isolated(), radius = model.dimensions.girth / (2 * Math.PI);
  model.glans.urethraRidge = 0;
  const lower = builder.build(model);
  model.glans.urethraRidge = 1;
  const upper = builder.build(model);
  for (const row of [0, 16, 32, 48]) {
    const delta = vertex(upper.body, row, 0).z - vertex(lower.body, row, 0).z;
    assert.ok(Math.abs(delta - radius * 0.12 / 1.04) < 1e-6);
    assert.ok(vertex(upper.body, row, 24).distanceTo(vertex(lower.body, row, 24)) < 1e-7);
  }
  assert.ok(vertex(lower.body, 32, 0).z > Math.abs(vertex(lower.body, 32, 24).z));
  dispose(lower); dispose(upper);
});

test('la piel reproduce la silueta de la corona con una separación fina en toda cobertura', () => {
  for (const coverage of [0.4, 0.7, 1]) for (const flare of [0, 0.5, 1]) {
    const model = isolated(), radius = model.dimensions.girth / (2 * Math.PI);
    model.foreskin.isCircumcised = false;
    model.foreskin.coverage = coverage;
    model.glans.coronaFlare = flare;
    const result = builder.build(model);
    const bodyCrest = Math.max(...Array.from({ length: 48 }, (_, i) => Math.abs(vertex(result.body, 64 + i, 12).x)));
    const skinCrest = Math.max(...Array.from({ length: 65 }, (_, i) => Math.abs(vertex(result.foreskin, i, 12).x)));
    assert.ok(skinCrest > bodyCrest, `corona cubierta: ${coverage}/${flare}`);
    assert.ok(skinCrest - bodyCrest < radius * 0.075, `piel demasiado gruesa: ${coverage}/${flare}`);
    dispose(result);
  }
});

test('el prepucio conserva la inclinación axial de la corona subyacente', () => {
  const model = isolated();
  model.foreskin.isCircumcised = false; model.foreskin.coverage = 0.7;
  model.glans.coronaSlope = 0;
  const flat = builder.build(model);
  model.glans.coronaSlope = 1;
  const sloped = builder.build(model);
  const start = 1 - model.glans.length;
  const from = start - 0.075, end = start + model.glans.length * (0.035 + 0.7 * 0.995);
  for (const row of [24, 32, 40]) {
    const t = from + (end - from) * row / 64;
    const s = (t - start) / model.glans.length;
    // Comparar con el anillo más cercano del cuerpo, no con una copia del perfil matemático.
    const bodyRow = 64 + Math.round(48 * (1 - (1 - s) ** (2 / 3)));
    const bodyDrop = vertex(flat.body, bodyRow, 24).y - vertex(sloped.body, bodyRow, 24).y;
    const skinDrop = vertex(flat.foreskin, row, 24).y - vertex(sloped.foreskin, row, 24).y;
    assert.ok(Math.abs(skinDrop - bodyDrop) < 0.065, `corona desalineada: ${row}`);
  }
  dispose(flat); dispose(sloped);
});

test('el meato comienza en la transición del frenillo y no deforma el dorso', () => {
  const model = isolated();
  model.glans.frenulum = 1; model.glans.urethraDepth = 0;
  const closed = builder.build(model);
  model.glans.urethraDepth = 1;
  const open = builder.build(model);
  assert.equal(vertex(closed.body, 92, 0).z, vertex(open.body, 92, 0).z, 'respeta el frenillo proximal');
  for (const row of [96, 100, 104, 108, 111]) {
    assert.ok(vertex(closed.body, row, 0).z - vertex(open.body, row, 0).z > 0.005, `hendidura continua: ${row}`);
    const s = 1 - (1 - (row - 64) / 48) ** 1.5;
    const dorsalDelta = vertex(open.body, row, 24).sub(vertex(closed.body, row, 24));
    // La depresión apical puede moverse axialmente, pero no talla un surco radial dorsal.
    const radialDirection = new Vector3(0, 0.5 * s, 1).normalize();
    assert.ok(Math.abs(dorsalDelta.dot(radialDirection)) < 1e-6, 'sin surco dorsal');
    assert.equal(vertex(open.body, row, 0).x, vertex(open.body, row, 48).x, 'costura ventral soldada');
  }
  dispose(closed); dispose(open);
});

test('ruido dérmico es determinista, visible en tronco y atenuado en glande', () => {
  for (const custom of [null, 'data:image/png;base64,YWJj']) {
    const model = isolated(); model.skin.customVeinTexture = custom;
    model.skin.organicNoise = 0;
    const plain = builder.build(model), key = anatomyGeometryKey(model);
    model.skin.organicNoise = 1;
    const organic = builder.build(model), repeated = builder.build(model);
    assert.notEqual(anatomyGeometryKey(model), key);
    assert.deepEqual(organic.body.attributes.position.array, repeated.body.attributes.position.array);
    let shaftMax = 0;
    for (let row = 0; row < 64; row++) for (let j = 0; j < stride; j++) shaftMax = Math.max(shaftMax,
      vertex(plain.body, row, j).distanceTo(vertex(organic.body, row, j)));
    let glansMax = 0;
    const totalRows = plain.body.attributes.position.count / stride;
    for (let row = 64; row < totalRows - 1; row++) for (let j = 0; j < stride; j++) glansMax = Math.max(glansMax,
      vertex(plain.body, row, j).distanceTo(vertex(organic.body, row, j)));
    const baseRadius = model.dimensions.girth / (2 * Math.PI);
    assert.ok(shaftMax > 0.01 && shaftMax < baseRadius * 0.08);
    assert.ok(glansMax < shaftMax * 0.4);
    dispose(plain); dispose(organic); dispose(repeated);
  }
});

test('nuevas deformaciones preservan posiciones y normales soldadas en la costura UV', () => {
  const model = createDefaultModel();
  model.glans.coronaSlope = model.glans.frenulum = model.glans.urethraRidge = model.skin.organicNoise = 1;
  const result = builder.build(model);
  for (const geometry of [result.body, result.foreskin]) {
    const p = geometry.attributes.position, n = geometry.attributes.normal;
    const count = geometry === result.body ? 112 : geometry.attributes.position.count / stride;
    for (let row = 0; row < count; row++) for (const attribute of [p, n]) for (const get of ['getX', 'getY', 'getZ']) {
      assert.equal(attribute[get](row * stride), attribute[get](row * stride + 48));
    }
  }
  dispose(result);
});

test('combinaciones extremas permanecen finitas y apoyadas sin elevar la raíz', () => {
  const model = createDefaultModel();
  Object.assign(model.glans, { coronaSlope: 1, frenulum: 1, urethraRidge: 1 });
  model.skin.organicNoise = 1;
  for (const [length, girth] of [[3, 25], [30, 3], [30, 25], [13.5, 11.5]]) for (const angle of [45, 135]) {
    Object.assign(model.dimensions, { length, girth });
    Object.assign(model.curvature, { direction: 'down', degrees: 60, erectionAngle: angle });
    const result = builder.build(model);
    assert.ok(result.bounds.min.y >= -1e-8);
    for (const geometry of [result.body, result.foreskin]) {
      for (const attribute of ['position', 'normal']) assert.ok([...geometry.attributes[attribute].array].every(Number.isFinite));
    }
    dispose(result);
  }
});

test('modelos antiguos reciben nuevos defaults, límites y reinicio por categoría', () => {
  const model = createDefaultModel();
  assert.equal(model.glans.tilt, 0, 'sin inclinación independiente');
  for (const key of ['coronaSlope', 'frenulum', 'urethraRidge']) delete model.glans[key];
  delete model.skin.organicNoise;
  const migrated = parseModel(model);
  assert.equal(migrated.glans.coronaSlope, 0.35);
  assert.equal(migrated.glans.frenulum, 0.4);
  assert.equal(migrated.glans.urethraRidge, 0.45);
  assert.equal(migrated.skin.organicNoise, 0.3);
  setActivePinia(createPinia());
  const store = useDickifierStore();
  store.updateGlans({ coronaSlope: 4, frenulum: -1, urethraRidge: NaN, tilt: 30 });
  assert.equal(store.currentModel.glans.tilt, 0);
  store.updateSkin({ organicNoise: 5 });
  assert.equal(store.currentModel.glans.coronaSlope, 1); assert.equal(store.currentModel.glans.frenulum, 0);
  assert.equal(store.currentModel.glans.urethraRidge, 0.45); assert.equal(store.currentModel.skin.organicNoise, 1);
  store.resetCategory('glans'); store.resetCategory('skin');
  assert.deepEqual(store.currentModel.glans, DEFAULT_ANATOMY.glans);
  assert.deepEqual(store.currentModel.skin, DEFAULT_ANATOMY.skin);
});

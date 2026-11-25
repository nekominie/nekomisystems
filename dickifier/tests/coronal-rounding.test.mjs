import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export { AnatomyBuilder } from './dickifier/src/three/AnatomyBuilder.ts';
      export { createDefaultModel } from './dickifier/src/stores/useDickifierStore.ts';
      export { parseModel } from './dickifier/src/utils/modelValidation.ts';
      export { buildModelFromDetail } from './dickifier/src/utils/communityModel.ts';
      export { thumbnailGenerator } from './dickifier/src/three/ThumbnailGenerator.ts';
      export { CATEGORY_CONTROLS } from './dickifier/src/config/anatomy.ts';
      export { Vector3 } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { AnatomyBuilder, createDefaultModel, parseModel, buildModelFromDetail,
  thumbnailGenerator, CATEGORY_CONTROLS, Vector3 } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const builder = new AnatomyBuilder(), stride = 49;
const vertex = (geometry, row, angle) =>
  new Vector3().fromBufferAttribute(geometry.attributes.position, row * stride + angle);
const dispose = result => { result.body.dispose(); result.foreskin?.dispose(); };
function isolated() {
  const model = createDefaultModel();
  Object.assign(model.skin, { organicNoise: 0, veinIntensity: 0 });
  Object.assign(model.glans, { frenulum: 0, urethraDepth: 0, urethraRidge: 0 });
  return model;
}

test('la extensión máxima no invierte los anillos proximales ni aplasta la corona', () => {
  for (const length of [0.08, 0.2, 0.3]) for (const width of [0.7, 1.08, 1.5]) {
    const model = isolated();
    Object.assign(model.glans, { length, width });
    let referenceThickness;
    for (const coronaSlope of [0, 0.35, 0.7, 1]) {
      model.glans.coronaSlope = coronaSlope;
      const result = builder.build(model);
      // Los meridianos laterales no mezclan el radio con el eje longitudinal.
      for (const angle of [12, 36]) for (let row = 1; row <= 78; row++) {
        assert.ok(vertex(result.body, row, angle).y > vertex(result.body, row - 1, angle).y,
          `pliegue axial: ${length}/${width}/${coronaSlope}/${row}/${angle}`);
      }
      const thickness = vertex(result.body, 76, 12).y - vertex(result.body, 68, 12).y;
      if (coronaSlope === 0) referenceThickness = thickness;
      assert.ok(thickness > referenceThickness * 0.9,
        `corona comprimida: ${length}/${width}/${coronaSlope}`);
      assert.ok(Math.abs(result.spine.getLength() - model.dimensions.length) < 1e-6);
      const tip = result.body.attributes.position.count - 1;
      assert.equal(result.body.attributes.position.getY(tip), model.dimensions.length);
      dispose(result);
    }
  }
});

test('la cresta conserva curvatura gradual y normales exteriores al aumentar la extensión', () => {
  const model = isolated();
  Object.assign(model.glans, { coronaFlare: 1, widthX: 1.3, widthY: 0.8 });
  for (const coronaSlope of [0, 0.5, 1]) {
    model.glans.coronaSlope = coronaSlope;
    const result = builder.build(model);
    const normals = result.body.attributes.normal;
    for (const angle of [6, 12, 18, 24, 30, 36, 42]) {
      for (let row = 69; row <= 79; row++) {
        const n = new Vector3().fromBufferAttribute(normals, row * stride + angle);
        const previous = new Vector3().fromBufferAttribute(normals, (row - 1) * stride + angle);
        const turn = n.angleTo(previous);
        assert.ok(turn < Math.PI / 6, `arista brusca: ${coronaSlope}/${angle}/${row}/${turn}`);
        const theta = angle / 48 * Math.PI * 2 + Math.PI / 2;
        assert.ok(n.x * Math.cos(theta) + n.z * Math.sin(theta) > 0, 'normal invertida en la cresta');
      }
    }
    dispose(result);
  }
});

test('el prepucio usa el mismo redondeo y la misma caída con toda cobertura', () => {
  const model = isolated();
  for (const coverage of [0, 0.55, 1]) for (const coronaSlope of [0, 0.5, 1]) {
    Object.assign(model.foreskin, { coverage, isCircumcised: false });
    Object.assign(model.glans, { coronaSlope, coronaFlare: 1 });
    const result = builder.build(model);
    for (const geometry of [result.body, result.foreskin]) {
      assert.ok([...geometry.attributes.position.array].every(Number.isFinite));
      assert.ok([...geometry.attributes.normal.array].every(Number.isFinite));
      const rows = geometry === result.body ? 112 : geometry.attributes.position.count / stride;
      for (let row = 0; row < rows; row++) {
        assert.deepEqual(vertex(geometry, row, 0), vertex(geometry, row, 48));
      }
    }
    dispose(result);
  }
});

test('tilt legado se ignora al cargar y reconstruir sin eliminar los anchos X/Y', () => {
  assert.ok(!CATEGORY_CONTROLS.glans.some(control => control.key === 'tilt'));
  for (const tilt of [-30, 0, 30]) {
    const old = createDefaultModel();
    Object.assign(old.glans, { tilt, widthX: 1.3, widthY: 0.8, coronaSlope: 1 });
    const summary = { ...old, shortCode: 'DK-ROUND', anatomyPayload: old,
      lengthCm: old.dimensions.length, girthCm: old.dimensions.girth };
    for (const model of [parseModel(old), buildModelFromDetail(summary), thumbnailGenerator.reconstructModel(summary)]) {
      assert.equal(model.glans.tilt, 0);
      assert.equal(model.glans.widthX, 1.3);
      assert.equal(model.glans.widthY, 0.8);
    }
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export * from './dickifier/src/three/Materials.ts';
      export * from './dickifier/src/three/SceneManager.ts';
      export * from './dickifier/src/three/RulerObject.ts';
      export * from './dickifier/src/three/LightingRig.ts';
      export { createDefaultModel } from './dickifier/src/stores/useDickifierStore.ts';
      export { CATEGORY_CONTROLS } from './dickifier/src/config/anatomy.ts';
      export { Vector3, Box3, Color } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const { AnatomyBuilder, DermalMaterials, RulerObject, LightingRig, createDefaultModel,
  CATEGORY_CONTROLS, updateTissueColors, fitCameraDistance, Vector3, Box3, Color } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const builder = new AnatomyBuilder();
function dispose(result) { result.body.dispose(); result.foreskin?.dispose(); }
function verify(geometry) {
  for (const name of ['position', 'normal', 'uv', 'color', 'tissue']) {
    const attribute = geometry.getAttribute(name);
    assert.ok(attribute && attribute.count === geometry.getAttribute('position').count, name);
    assert.ok(Array.from(attribute.array).every(Number.isFinite), `${name} no finito`);
  }
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) {
    assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-4, `normal ${i}`);
  }
  assert.ok(geometry.index);
  assert.ok(!geometry.boundingBox.isEmpty());
}

test('malla principal cerrada, conectada y sin costuras: cada arista tiene dos caras', () => {
  const result = builder.build(createDefaultModel());
  verify(result.body); verify(result.foreskin);
  const edges = new Map();
  const index = result.body.index.array;
  const position = result.body.attributes.position;
  const vertices = new Map();
  const welded = Array.from({ length: position.count }, (_, i) => {
    const key = `${position.getX(i)},${position.getY(i)},${position.getZ(i)}`;
    if (!vertices.has(key)) vertices.set(key, vertices.size);
    return vertices.get(key);
  });
  for (let i = 0; i < index.length; i += 3) {
    for (const [a, b] of [[welded[index[i]], welded[index[i + 1]]], [welded[index[i + 1]], welded[index[i + 2]]], [welded[index[i + 2]], welded[index[i]]]]) {
      const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((count) => count === 2));
  // Característica de Euler de una superficie cerrada sin asas.
  assert.equal(vertices.size - edges.size + index.length / 3, 2);
  const p = result.body.attributes.position;
  const n = result.body.attributes.normal;
  assert.ok(n.getZ(24 * 49) > 0.8, 'normal exterior ventral');
  assert.equal(p.count, 112 * 49 + 2);
  dispose(result);
});

test('longitud en cm y perímetro escalan la geometría sin cambiar topología', () => {
  const model = createDefaultModel();
  model.glans.urethraDepth = 0;
  model.foreskin.isCircumcised = true;
  const initial = builder.build(model);
  assert.ok(Math.abs(initial.spine.getLength() - model.dimensions.length) < 1e-5);
  model.dimensions.length *= 1.5;
  model.dimensions.girth *= 1.4;
  const next = builder.build(model);
  assert.ok(Math.abs(next.spine.getLength() / initial.spine.getLength() - 1.5) < 1e-5);
  assert.ok(Math.abs(next.bounds.max.x / initial.bounds.max.x - 1.4) < 1e-5);
  assert.equal(initial.body.index.count, next.body.index.count);
  // La proyección vertical no es la longitud anatómica de un glande inclinado.
  // Con escala uniforme, la figura completa sí debe conservar sus proporciones.
  model.dimensions.girth *= 1.5 / 1.4;
  const scaled = builder.build(model);
  const originalPositions = initial.body.attributes.position.array;
  const scaledPositions = scaled.body.attributes.position.array;
  for (let i = 0; i < originalPositions.length; i++) {
    assert.ok(Math.abs(scaledPositions[i] - originalPositions[i] * 1.5) < 3e-6, `escala uniforme: ${i}`);
  }
  dispose(scaled);
  dispose(initial); dispose(next);
});

test('spline: direcciones, ángulo de erección y longitud de arco', () => {
  const model = createDefaultModel();
  for (const [direction, axis, sign] of [['left', 'x', -1], ['right', 'x', 1], ['up', 'z', -1], ['down', 'z', 1]]) {
    model.curvature.direction = direction; model.curvature.degrees = 60;
    const curve = builder.createSpine(model);
    assert.ok(curve.points.length >= 5);
    assert.ok(curve.getPoint(1)[axis] * sign > 1);
    assert.ok(Math.abs(curve.getLength() - model.dimensions.length) < 0.02);
  }
  model.curvature.direction = 'straight';
  assert.equal(builder.createSpine(model).getPoint(1).z, 0);
  model.curvature.erectionAngle = 45;
  assert.ok(builder.createSpine(model).getPoint(1).z > 1);
});

test('cada slider geométrico modifica posiciones y los extremos mantienen datos finitos', () => {
  const model = createDefaultModel();
  model.curvature.direction = 'right';
  model.curvature.degrees = 30;
  const base = builder.build(model);
  const baseline = Array.from(base.body.attributes.position.array).join(',');
  for (const category of ['dimensions', 'curvature', 'glans', 'skin']) {
    for (const control of CATEGORY_CONTROLS[category]) {
      if (control.key === 'roughness') continue;
      const changed = structuredClone(model);
      changed[category][control.key] = changed[category][control.key] === control.max ? control.min : control.max;
      const geometry = builder.build(changed);
      verify(geometry.body);
      assert.notEqual(Array.from(geometry.body.attributes.position.array).join(','), baseline, `${category}.${control.key}`);
      dispose(geometry);
    }
  }
  for (const extreme of ['min', 'max']) {
    const changed = structuredClone(model);
    for (const [category, controls] of Object.entries(CATEGORY_CONTROLS)) {
      for (const control of controls) changed[category][control.key] = control[extreme];
    }
    const geometry = builder.build(changed);
    verify(geometry.body); verify(geometry.foreskin);
    dispose(geometry);
  }
  dispose(base);
});

test('prepucio cubre progresivamente y desaparece tras circuncisión', () => {
  const model = createDefaultModel();
  const retracted = builder.build(model);
  model.foreskin.coverage = 1;
  const covered = builder.build(model);
  assert.ok(covered.foreskin.boundingBox.max.y > retracted.foreskin.boundingBox.max.y);
  assert.ok(covered.foreskin.boundingBox.max.y >= covered.body.boundingBox.max.y);
  model.foreskin.isCircumcised = true;
  const circumcised = builder.build(model);
  assert.equal(circumcised.foreskin, null);
  assert.ok(Array.from(circumcised.body.attributes.tissue.array).some((v, i) => i % 2 === 1 && v > 0.1));
  dispose(retracted); dispose(covered); dispose(circumcised);
});

test('colores lineales por vértice cambian sin reconstruir posiciones', () => {
  const model = createDefaultModel();
  const anatomy = builder.build(model);
  const positions = anatomy.body.attributes.position;
  const old = anatomy.body.attributes.color.getX(0);
  model.skin.toneHex = '#112233'; model.skin.glansColorHex = '#996688';
  updateTissueColors(anatomy.body, model.skin);
  assert.equal(anatomy.body.attributes.position, positions);
  assert.notEqual(anatomy.body.attributes.color.getX(0), old);
  assert.ok(Math.abs(anatomy.body.attributes.color.getX(0) - new Color('#112233').r) < 1e-6);
  const last = anatomy.body.attributes.color.count - 1;
  assert.ok(Math.abs(anatomy.body.attributes.color.getX(last) - new Color('#996688').r) < 1e-6);
  dispose(anatomy);
});

test('material físico: hidratación, transmisión, rugosidad, wireframe y liberación', () => {
  const materials = new DermalMaterials();
  assert.equal(materials.body.transmission, 0.05);
  assert.equal(materials.body.thickness, 1.2);
  assert.equal(materials.body.attenuationDistance, 2);
  assert.equal(materials.body.clearcoat, 0.1);
  for (const roughness of [0, 0.5, 1]) {
    materials.update({ ...createDefaultModel().skin, roughness });
    assert.ok(materials.body.roughness >= 0.159 && materials.body.roughness <= 0.941);
    assert.ok(materials.body.clearcoat >= 0 && materials.body.clearcoat <= 0.28);
  }
  materials.setWireframe(true);
  assert.equal(materials.body.wireframe, true);
  assert.equal(materials.foreskin.wireframe, true);
  let disposed = 0;
  for (const object of [materials.body, materials.foreskin, materials.body.bumpMap]) object.addEventListener('dispose', () => disposed++);
  materials.dispose();
  assert.equal(disposed, 3);
});

test('regla con milímetros, posición por bounding box y geometría reutilizada', () => {
  const ruler = new RulerObject();
  const bounds = new Box3(new Vector3(-3, 0, -2), new Vector3(3, 13.5, 2));
  ruler.update(bounds);
  assert.equal(ruler.position.x, -4.6);
  const geometry = ruler.children[0].geometry;
  assert.equal(geometry.attributes.position.count, 2 + (15 * 10 + 1) * 2);
  assert.equal(geometry.attributes.position.getY(4), 0.10000000149011612);
  ruler.update(bounds);
  assert.equal(ruler.children[0].geometry, geometry);
  let disposed = false;
  geometry.addEventListener('dispose', () => { disposed = true; });
  bounds.max.y = 22;
  ruler.update(bounds);
  assert.equal(disposed, true);
  ruler.dispose();
});

test('encuadre se adapta a aspecto y escala; luces usan sombras médicas', () => {
  const bounds = new Box3(new Vector3(-5, 0, -2), new Vector3(5, 20, 2));
  const center = bounds.getCenter(new Vector3());
  const direction = new Vector3(0, 0.02, 1);
  assert.ok(fitCameraDistance(bounds, center, direction, 0.4) > fitCameraDistance(bounds, center, direction, 2));
  const rig = new LightingRig();
  assert.equal(rig.key.castShadow, true);
  assert.equal(rig.getObjectByName('ShadowPlane').receiveShadow, true);
  assert.equal(rig.getObjectByName('ShadowPlane').position.y, 0);
  rig.dispose();
});

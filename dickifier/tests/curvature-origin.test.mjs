import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/types/dickifier.ts';
      export * from './dickifier/src/config/anatomy.ts';
      export * from './dickifier/src/utils/modelValidation.ts';
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export * from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/stores/useComparatorStore.ts';
      export * from './dickifier/src/locales/es.ts';
      export * from './dickifier/src/locales/en.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Vector3 } from 'three';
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
  AnatomyBuilder,
  CATEGORY_CONTROLS,
  DEFAULT_ANATOMY,
  createDefaultModel,
  createPinia,
  en,
  es,
  getFocusZoneForControl,
  normalizeSection,
  parseModel,
  setActivePinia,
  useComparatorStore,
  useDickifierStore,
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

test('curveOrigin: DEFAULT_ANATOMY y CATEGORY_CONTROLS configurados correctamente', () => {
  assert.equal(DEFAULT_ANATOMY.curvature.curveOrigin, 0.1);
  const originCtrl = CATEGORY_CONTROLS.curvature.find((c) => c.key === 'curveOrigin');
  assert.ok(originCtrl, 'El control curveOrigin debe existir en CATEGORY_CONTROLS.curvature');
  assert.equal(originCtrl.min, 0.05);
  assert.equal(originCtrl.max, 0.85);
  assert.equal(originCtrl.step, 0.01);
});

test('curveOrigin: normalizeSection valida, clampea y protege contra valores corruptos', () => {
  const norm1 = normalizeSection('curvature', { curveOrigin: 0.5 }, DEFAULT_ANATOMY.curvature);
  assert.equal(norm1.curveOrigin, 0.5);

  // Clamp inferior (0.05)
  const normLow = normalizeSection('curvature', { curveOrigin: -0.2 }, DEFAULT_ANATOMY.curvature);
  assert.equal(normLow.curveOrigin, 0.05);

  // Clamp superior (0.85)
  const normHigh = normalizeSection('curvature', { curveOrigin: 1.5 }, DEFAULT_ANATOMY.curvature);
  assert.equal(normHigh.curveOrigin, 0.85);

  // Fallback para undefined y NaN
  const normNaN = normalizeSection('curvature', { curveOrigin: NaN }, DEFAULT_ANATOMY.curvature);
  assert.equal(normNaN.curveOrigin, 0.1);

  const normEmpty = normalizeSection('curvature', {}, DEFAULT_ANATOMY.curvature);
  assert.equal(normEmpty.curveOrigin, 0.1);

  // parseModel preserva curveOrigin
  const model = createDefaultModel();
  model.curvature.curveOrigin = 0.42;
  const parsed = parseModel(model);
  assert.equal(parsed.curvature.curveOrigin, 0.42);
});

test('curveOrigin: getFocusZoneForControl mapea curveOrigin a la zona de curvatura', () => {
  assert.equal(getFocusZoneForControl('curvature', 'curveOrigin'), 'curvature');
});

test('AnatomyBuilder: curveOrigin modula el inicio de la desviación de la espina', () => {
  const builder = new AnatomyBuilder();
  const model = createDefaultModel();
  model.dimensions.length = 15;
  model.curvature.direction = 'left';
  model.curvature.degrees = 45;
  model.curvature.erectionAngle = 90;
  model.curvature.curveOrigin = 0.5;

  const spine = builder.createSpine(model);

  // Para t <= 0.5, la espina debe ser prácticamente recta en la vertical Y (X=0, Z=0)
  for (let t = 0; t <= 0.48; t += 0.05) {
    const pt = spine.getPointAt(t);
    assert.ok(
      Math.abs(pt.x) < 1e-3,
      `A t=${t}, pt.x=${pt.x} debe ser aproximadamente 0 antes del curveOrigin (0.5)`
    );
    assert.ok(
      Math.abs(pt.z) < 1e-3,
      `A t=${t}, pt.z=${pt.z} debe ser aproximadamente 0 antes del curveOrigin (0.5)`
    );
    assert.ok(pt.y >= 0, `A t=${t}, pt.y=${pt.y} debe ser positivo`);
  }

  // Para t > 0.7, la desviación hacia la izquierda (X negativo) debe ser apreciable
  const tipPoint = spine.getPointAt(1.0);
  assert.ok(
    tipPoint.x < -0.5,
    `La punta debe desviarse hacia la izquierda (pt.x=${tipPoint.x})`
  );

  // Comparación directa entre origen bajo (0.1) y origen alto (0.7):
  const modelLow = createDefaultModel();
  modelLow.dimensions.length = 15;
  modelLow.curvature.direction = 'right';
  modelLow.curvature.degrees = 50;
  modelLow.curvature.curveOrigin = 0.1;
  const spineLow = builder.createSpine(modelLow);

  const modelHigh = createDefaultModel();
  modelHigh.dimensions.length = 15;
  modelHigh.curvature.direction = 'right';
  modelHigh.curvature.degrees = 50;
  modelHigh.curvature.curveOrigin = 0.7;
  const spineHigh = builder.createSpine(modelHigh);

  // En el punto medio t=0.5, el modelo con origen bajo ya tiene desviación notable
  const midLow = spineLow.getPointAt(0.5);
  // Mientras que el modelo con origen alto (0.7) permanece recto
  const midHigh = spineHigh.getPointAt(0.5);

  assert.ok(midLow.x > 0.2, `midLow.x (${midLow.x}) debe tener desviación a la derecha en t=0.5`);
  assert.ok(Math.abs(midHigh.x) < 1e-3, `midHigh.x (${midHigh.x}) debe ser recto en t=0.5`);
});

test('useComparatorStore: showCurvature inicia en false y toggleCurvature alterna su estado', () => {
  const comp = useComparatorStore();
  assert.equal(comp.showCurvature, false, 'showCurvature debe ser false por defecto (vista recta)');

  comp.toggleCurvature();
  assert.equal(comp.showCurvature, true, 'toggleCurvature debe alternar a true');

  comp.toggleCurvature();
  assert.equal(comp.showCurvature, false, 'toggleCurvature debe alternar a false');
});

test('traducciones: locales en español e inglés contienen claves para curveOrigin y el comparador', () => {
  assert.equal(es.inspector.controls.curveOrigin, 'Origen de la curvatura');
  assert.equal(en.inspector.controls.curveOrigin, 'Curvature origin');

  assert.ok(es.inspector.curveOriginHelp, 'es.inspector.curveOriginHelp debe existir');
  assert.ok(en.inspector.curveOriginHelp, 'en.inspector.curveOriginHelp debe existir');

  assert.equal(es.comparator.curvaturesOff, 'Vista recta (sin ángulos)');
  assert.equal(es.comparator.curvaturesOn, 'Curvaturas activadas');
  assert.ok(es.comparator.enableCurvatureHelp, 'es.comparator.enableCurvatureHelp debe existir');
  assert.ok(es.comparator.disableCurvatureHelp, 'es.comparator.disableCurvatureHelp debe existir');

  assert.equal(en.comparator.curvaturesOff, 'Straight view (no angles)');
  assert.equal(en.comparator.curvaturesOn, 'Curvatures enabled');
  assert.ok(en.comparator.enableCurvatureHelp, 'en.comparator.enableCurvatureHelp debe existir');
  assert.ok(en.comparator.disableCurvatureHelp, 'en.comparator.disableCurvatureHelp debe existir');
});

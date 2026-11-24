import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export { getFocusZoneForControl } from './dickifier/src/types/dickifier.ts';
      export { calculateZoneCamera, PRESET_VIEWS } from './dickifier/src/three/FocusSceneManager.ts';
      export { AnatomyBuilder } from './dickifier/src/three/AnatomyBuilder.ts';
      export { useDickifierStore, createDefaultModel } from './dickifier/src/stores/useDickifierStore.ts';
      export { es } from './dickifier/src/locales/es.ts';
      export { en } from './dickifier/src/locales/en.ts';
      export { createPinia, setActivePinia } from 'pinia';
      export { Vector3, Box3 } from 'three';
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
  getFocusZoneForControl,
  calculateZoneCamera,
  PRESET_VIEWS,
  AnatomyBuilder,
  useDickifierStore,
  createDefaultModel,
  es,
  en,
  createPinia,
  setActivePinia,
  Vector3,
  Box3,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

beforeEach(() => {
  setActivePinia(createPinia());
});

test('mapeo de sliders anatómicos a FocusZone según especificación', () => {
  // Glande / Meato / Frenillo / Corona / Prepucio -> 'glans'
  const glansKeys = [
    'length', 'width', 'coronaFlare', 'coronaSlope',
    'frenulum', 'tilt', 'urethraSpread', 'urethraWidth', 'urethraDepth',
  ];
  for (const key of glansKeys) {
    assert.equal(getFocusZoneForControl('glans', key), 'glans', `glans.${key} debe ser glans`);
  }
  assert.equal(getFocusZoneForControl('foreskin', 'coverage'), 'glans', 'foreskin.coverage debe ser glans');
  assert.equal(getFocusZoneForControl('foreskin', 'isCircumcised'), 'glans', 'foreskin.isCircumcised debe ser glans');

  // Relieve uretral y piel/venas -> 'shaft'
  assert.equal(getFocusZoneForControl('glans', 'urethraRidge'), 'shaft', 'glans.urethraRidge debe ser shaft');
  const skinKeys = ['veinIntensity', 'veinBlur', 'organicNoise', 'roughness', 'toneHex', 'glansColorHex'];
  for (const key of skinKeys) {
    assert.equal(getFocusZoneForControl('skin', key), 'shaft', `skin.${key} debe ser shaft`);
  }

  // Base y conicidad basal -> 'base'
  assert.equal(getFocusZoneForControl('dimensions', 'taperBottom'), 'base', 'dimensions.taperBottom debe ser base');
  assert.equal(getFocusZoneForControl('dimensions', 'taperBottomHeight'), 'base', 'dimensions.taperBottomHeight debe ser base');

  // Curvatura -> 'curvature'
  assert.equal(getFocusZoneForControl('curvature', 'degrees'), 'curvature', 'curvature.degrees debe ser curvature');
  assert.equal(getFocusZoneForControl('curvature', 'erectionAngle'), 'curvature', 'curvature.erectionAngle debe ser curvature');
  assert.equal(getFocusZoneForControl('curvature', 'direction'), 'curvature', 'curvature.direction debe ser curvature');

  // Longitud global y perímetro -> 'full'
  assert.equal(getFocusZoneForControl('dimensions', 'length'), 'full', 'dimensions.length debe ser full');
  assert.equal(getFocusZoneForControl('dimensions', 'girth'), 'full', 'dimensions.girth debe ser full');
});

test('calculateZoneCamera enfoca correctamente cada zona', () => {
  const model = createDefaultModel();
  const builder = new AnatomyBuilder();
  const anatomy = builder.build(model);
  const bounds = anatomy.bounds;

  // 1. Zona Glande: target en la punta apical, distancia ~4-6 cm
  const glansCam = calculateZoneCamera(model, bounds, 'glans', builder);
  const glansDistance = glansCam.position.distanceTo(glansCam.target);
  assert.ok(glansDistance >= 4.0 && glansDistance <= 6.0, `Distancia glande ${glansDistance} fuera de [4, 6] cm`);
  assert.ok(glansCam.target.y > model.dimensions.length * 0.7, 'Target de glande debe estar en el tercio superior');

  // 2. Zona Tronco: target en el punto medio de la espina del cuerpo, distancia media
  const shaftCam = calculateZoneCamera(model, bounds, 'shaft', builder);
  const shaftDistance = shaftCam.position.distanceTo(shaftCam.target);
  assert.ok(shaftDistance >= 7.0 && shaftDistance <= 11.0, `Distancia tronco ${shaftDistance} esperada media (~8.5 cm)`);
  assert.ok(shaftCam.target.y > 1 && shaftCam.target.y < glansCam.target.y, 'Target de tronco debe ser intermedio');

  // 3. Zona Base: target en el plano Y = 0 (o raíz), orientado a la transición
  const baseCam = calculateZoneCamera(model, bounds, 'base', builder);
  assert.ok(Math.abs(baseCam.target.y - 0.5) < 0.1, 'Target de base debe estar cerca de Y = 0');
  assert.ok(baseCam.position.y > baseCam.target.y, 'Cámara de base debe observar en ángulo superior');

  // 4. Zona Curvatura / Full: encuadre completo de la silueta
  const fullCam = calculateZoneCamera(model, bounds, 'full', builder);
  const fullDistance = fullCam.position.distanceTo(fullCam.target);
  const center = bounds.getCenter(new Vector3());
  assert.ok(fullCam.target.distanceTo(center) < 0.5, 'Target de full debe ser el centro del bounding box');
  assert.ok(fullDistance > shaftDistance, 'Encuadre completo debe tener mayor distancia que plano medio de tronco');
});

test('useDickifierStore maneja el estado de interacción, zona y fijación (pin) de la vista flotante', () => {
  const store = useDickifierStore();

  assert.equal(store.activeFocusZone, 'full');
  assert.equal(store.isInteractingSlider, false);
  assert.equal(store.isViewportInView, true);
  assert.equal(store.isFocusPreviewPinned, false);

  store.setFocusZone('glans');
  assert.equal(store.activeFocusZone, 'glans');

  store.setInteractingSlider(true, 'shaft');
  assert.equal(store.isInteractingSlider, true);
  assert.equal(store.activeFocusZone, 'shaft');

  store.setInteractingSlider(false);
  assert.equal(store.isInteractingSlider, false);
  assert.equal(store.activeFocusZone, 'shaft');

  store.setViewportInView(false);
  assert.equal(store.isViewportInView, false);

  store.setFocusPreviewPinned(true);
  assert.equal(store.isFocusPreviewPinned, true);

  store.setFocusPreviewPinned(false);
  assert.equal(store.isFocusPreviewPinned, false);
});

test('PRESET_VIEWS incluye los 6 ángulos de cámara requeridos (incluyendo bottom)', () => {
  assert.deepEqual(PRESET_VIEWS, ['front', 'side', 'back', 'top', 'bottom', 'perspective']);
  assert.equal(PRESET_VIEWS.length, 6);
});

test('i18n: todas las vistas de focus tienen etiqueta en español e inglés', () => {
  for (const view of PRESET_VIEWS) {
    assert.ok(typeof es.focus.views[view] === 'string' && es.focus.views[view].length > 0, `es.focus.views.${view} debe existir`);
    assert.ok(typeof en.focus.views[view] === 'string' && en.focus.views[view].length > 0, `en.focus.views.${view} debe existir`);
  }
  assert.equal(es.focus.views.bottom, 'Abajo');
  assert.equal(en.focus.views.bottom, 'Bottom');
});

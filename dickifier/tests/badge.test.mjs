import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useDickifierStore.ts';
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
  createDefaultModel,
  createPinia,
  setActivePinia,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

beforeEach(() => {
  setActivePinia(createPinia());
});

test('PhalloID: cálculo de expediente biométrico y métricas de credencial', () => {
  const store = useDickifierStore();
  const model = store.currentModel;

  assert.ok(model.id, 'El modelo debe tener un ID');
  const cleanId = model.id.replace(/-/g, '').slice(0, 6).toUpperCase();
  const badgeId = `#DKF-${cleanId}`;
  assert.match(badgeId, /^#DKF-[0-9A-F]{6}$/);

  // Comprobar métricas calculadas
  assert.ok(store.calculatedVolume > 0, 'El volumen calculado debe ser positivo');
  assert.ok(store.condomAdvice.nominalWidthMm > 40, 'El ancho nominal debe ser mayor a 40mm');
  assert.ok(store.percentileStats.lengthPercentile >= 0 && store.percentileStats.lengthPercentile <= 100);
});

test('PhalloID: actualización de curvatura y valores en tiempo real', () => {
  const store = useDickifierStore();
  
  store.updateCurvature({ direction: 'up', degrees: 25 });
  assert.equal(store.currentModel.curvature.direction, 'up');
  assert.equal(store.currentModel.curvature.degrees, 25);

  store.updateDimensions({ length: 17.5, girth: 13.0 });
  assert.equal(store.currentModel.dimensions.length, 17.5);
  assert.equal(store.currentModel.dimensions.girth, 13.0);
  assert.ok(store.calculatedVolume > 200, 'Volumen debe haber aumentado acorde a las dimensiones');
});

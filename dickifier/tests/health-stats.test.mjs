import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const output = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/utils/statistics.ts';
      export * from './dickifier/src/utils/health.ts';
      export { useDickifierStore } from './dickifier/src/stores/useDickifierStore.ts';
      export { createPinia, setActivePinia } from 'pinia';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts',
  },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
});
const { erf, normalPercentile, normalDensity, normalQuantile, percentileOf, gaussianChart,
  NORMAL_REFERENCES, CHART, CONDOM_BANDS, fittingPosition, assessCurvature, useDickifierStore,
  createPinia, setActivePinia } = await import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString('base64')}`);

test('erf: cero, simetría, infinitos y valores de referencia', () => {
  assert.equal(erf(0), 0);
  assert.equal(erf(Infinity), 1);
  assert.equal(erf(-Infinity), -1);
  assert.ok(Math.abs(erf(1) - 0.84270079295) < 1.5e-7);
  assert.ok(Math.abs(erf(2) - 0.99532226502) < 1.5e-7);
  assert.equal(erf(-0.7), -erf(0.7));
  assert.equal(normalPercentile(0), 50);
});

test('CDF monótona, acotada y simétrica', () => {
  let previous = 0;
  for (let z = -9; z <= 9; z += 0.01) {
    const p = normalPercentile(z);
    assert.ok(p >= previous && p >= 0 && p <= 100);
    assert.ok(Math.abs(p + normalPercentile(-z) - 100) < 1e-10);
    previous = p;
  }
  assert.ok(Math.abs(normalPercentile(-1.28155156554) - 10) < 0.00001);
  assert.ok(Math.abs(normalPercentile(1.95996398454) - 97.5) < 0.00001);
});

test('referencias Veale y P10/P50/P90 comparten la CDF del store', () => {
  assert.equal(NORMAL_REFERENCES.length.sample, 692);
  assert.equal(NORMAL_REFERENCES.girth.sample, 381);
  setActivePinia(createPinia());
  const store = useDickifierStore();
  for (const reference of Object.values(NORMAL_REFERENCES)) {
    for (const p of [0.1, 0.5, 0.9]) {
      const x = normalQuantile(p, reference);
      assert.ok(Math.abs(percentileOf(x, reference) - p * 100) < 1e-10);
      if (p === 0.5) assert.ok(Math.abs(x - reference.mean) < 1e-9);
    }
  }
  store.updateDimensions({ length: 14.2, girth: 12.1 });
  assert.equal(store.percentileStats.lengthPercentile, percentileOf(14.2, NORMAL_REFERENCES.length));
  assert.equal(store.percentileStats.girthPercentile, percentileOf(12.1, NORMAL_REFERENCES.girth));
  assert.throws(() => normalQuantile(0, NORMAL_REFERENCES.length), RangeError);
  assert.throws(() => normalQuantile(1, NORMAL_REFERENCES.length), RangeError);
});

test('PDF: pico, unidades y masa dentro de ±4σ', () => {
  const { mean, sd } = NORMAL_REFERENCES.length;
  assert.equal(normalDensity(mean, mean, sd), 1 / (sd * Math.sqrt(2 * Math.PI)));
  assert.ok(Math.abs(normalDensity(mean + sd, mean, sd) - normalDensity(mean - sd, mean, sd)) < 1e-12);
  let mass = 0;
  const step = 8 * sd / 10000;
  for (let i = 0; i < 10000; i++) mass += normalDensity(mean - 4 * sd + (i + 0.5) * step, mean, sd) * step;
  assert.ok(Math.abs(mass - 0.9999366575) < 1e-8);
  assert.throws(() => normalDensity(0, 0, 0), RangeError);
});

function polygonArea(path) {
  const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const points = [];
  for (let i = 0; i < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]]);
  return Math.abs(points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0)) / 2;
}

test('área SVG es proporcional a la probabilidad acumulada visible', () => {
  const reference = NORMAL_REFERENCES.length;
  const complete = gaussianChart(reference, 100);
  for (const p of [0.1, 0.5, 0.9]) {
    const graph = gaussianChart(reference, normalQuantile(p, reference));
    const leftTail = normalPercentile(-4) / 100;
    const expected = (p - leftTail) / (1 - 2 * leftTail);
    assert.ok(Math.abs(polygonArea(graph.area) / polygonArea(complete.area) - expected) < 0.00004);
    assert.ok(!/NaN|Infinity/.test(graph.curve + graph.area));
  }
});

test('pin, curva y ejes permanecen coherentes en media y extremos', () => {
  for (const reference of Object.values(NORMAL_REFERENCES)) {
    const middle = gaussianChart(reference, reference.mean);
    assert.ok(Math.abs(middle.pinX - (CHART.left + CHART.right) / 2) < 1e-10);
    assert.equal(middle.pinY, CHART.top);
    assert.equal(middle.ticks[2].value, reference.mean);
    const below = gaussianChart(reference, 3);
    const above = gaussianChart(reference, 30);
    assert.equal(below.outside, 'below');
    assert.equal(above.outside, 'above');
    assert.equal(below.pinX, CHART.left);
    assert.equal(above.pinX, CHART.right);
    assert.equal(below.area, '');
    assert.ok(above.area.endsWith('Z'));
    assert.equal(below.curve, above.curve);
  }
});

test('espectro conserva huecos, posiciones en mm y extremos fuera de escala', () => {
  assert.equal(CONDOM_BANDS.length, 4);
  assert.equal(fittingPosition(45), 0);
  assert.equal(fittingPosition(58), 50);
  assert.equal(fittingPosition(71), 100);
  assert.equal(fittingPosition(10), 0);
  assert.equal(fittingPosition(100), 100);
  assert.ok(CONDOM_BANDS.every((band, i) => i === 0 || band.min > CONDOM_BANDS[i - 1].max));
});

test('curvatura: franjas sin solapamiento y síntomas prioritarios a cualquier ángulo', () => {
  const curvature = (degrees) => ({ degrees, direction: 'up', erectionAngle: 90 });
  for (const degrees of [0, 15]) assert.match(assessCurvature(curvature(degrees), false).label, /leve/);
  for (const degrees of [15.01, 30]) assert.match(assessCurvature(curvature(degrees), false).label, /Variación/);
  for (const degrees of [30.01, 45]) assert.match(assessCurvature(curvature(degrees), false).label, /pronunciada/);
  assert.equal(assessCurvature(curvature(45.01), false).recommended, true);
  assert.equal(assessCurvature(curvature(0), true).recommended, true);
  assert.equal(assessCurvature({ ...curvature(60), direction: 'straight' }, false).degrees, 0);
});

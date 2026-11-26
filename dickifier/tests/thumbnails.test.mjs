import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/ThumbnailGenerator.ts';
      export * from './dickifier/src/config/anatomy.ts';
      export * from './dickifier/src/utils/countries.ts';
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
  ThumbnailGenerator,
  thumbnailGenerator,
  DEFAULT_ANATOMY,
  getCountryFlagUrl,
  COUNTRIES,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('ThumbnailGenerator singleton e interfaz', () => {
  assert.ok(thumbnailGenerator instanceof ThumbnailGenerator, 'Debe ser una instancia singleton');
  assert.equal(typeof thumbnailGenerator.generateThumbnail, 'function');
  assert.equal(typeof thumbnailGenerator.getCached, 'function');
  assert.equal(typeof thumbnailGenerator.clearCache, 'function');
});

test('ThumbnailGenerator maneja entorno sin WebGL de forma segura', async () => {
  const dummySummary = {
    id: 'test-thumb-1',
    name: 'Obelisco Test',
    status: 'registered',
    lengthCm: 15.0,
    girthCm: 12.0,
    volumeCm3: 170.0,
    curvatureDirection: 'straight',
    curvatureDegrees: 0,
    upvotesCount: 5,
    viewsCount: 20,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // En entorno node/CLI sin DOM ni WebGL, no debe lanzar excepción no controlada
  const result = await thumbnailGenerator.generateThumbnail(dummySummary);
  assert.equal(typeof result, 'string');
});

test('FlagCDN: URLs de banderas reales generadas correctamente', () => {
  assert.equal(getCountryFlagUrl('ES'), 'https://flagcdn.com/24x18/es.png');
  assert.equal(getCountryFlagUrl('mx'), 'https://flagcdn.com/24x18/mx.png');
  assert.equal(getCountryFlagUrl('US'), 'https://flagcdn.com/24x18/us.png');
  assert.equal(getCountryFlagUrl(null), null);
  assert.equal(getCountryFlagUrl(''), null);
  assert.equal(getCountryFlagUrl('INVALID'), null);

  for (const c of COUNTRIES) {
    assert.ok(c.flagUrl, `Cada país debe tener flagUrl definida: ${c.code}`);
    assert.equal(c.flagUrl, `https://flagcdn.com/24x18/${c.code.toLowerCase()}.png`);
  }
});

test('reconstructModel: reconstruye fielmente prepucio, glande, curvatura y piel desde anatomyPayload', () => {
  const summary = {
    id: 'thumb-test-custom',
    shortCode: 'DK-XYZ9',
    name: 'Modelo Personalizado Fiel',
    status: 'registered',
    lengthCm: 16.5,
    girthCm: 13.0,
    volumeCm3: 220.0,
    curvatureDirection: 'up',
    curvatureDegrees: 25,
    upvotesCount: 10,
    viewsCount: 45,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
  };

  const payload = {
    dimensions: {
      length: 16.5,
      girth: 13.0,
      taperTop: 0.15,
      taperTopHeight: 0.8,
      taperBottom: -0.05,
      taperBottomHeight: 0.25,
    },
    curvature: {
      direction: 'up',
      degrees: 25,
      erectionAngle: 75,
      curveOrigin: 0.35,
    },
    glans: {
      length: 0.28,
      width: 1.25,
      coronaFlare: 0.9,
      coronaSlope: 0.55,
      frenulum: 0.7,
      urethraRidge: 0.6,
      tilt: 12,
    },
    foreskin: {
      isCircumcised: true,
      coverage: 0.8,
    },
    skin: {
      toneHex: '#e0ac69',
      glansColorHex: '#b83b5e',
      roughness: 0.42,
      organicNoise: 0.65,
      veinIntensity: 0.85,
      veinBlur: 0.3,
      customVeinTexture: null,
    },
  };

  const reconstructed = thumbnailGenerator.reconstructModel(summary, payload);

  // Prepucio
  assert.equal(reconstructed.foreskin.isCircumcised, true);
  assert.notEqual(reconstructed.foreskin.isCircumcised, DEFAULT_ANATOMY.foreskin.isCircumcised);
  assert.equal(reconstructed.foreskin.coverage, 0.8);
  assert.notEqual(reconstructed.foreskin.coverage, DEFAULT_ANATOMY.foreskin.coverage);

  // Glande
  assert.equal(reconstructed.glans.coronaFlare, 0.9);
  assert.notEqual(reconstructed.glans.coronaFlare, DEFAULT_ANATOMY.glans.coronaFlare);
  assert.equal(reconstructed.glans.coronaSlope, 0.55);
  assert.equal(reconstructed.glans.frenulum, 0.7);
  assert.equal(reconstructed.glans.tilt, 0, 'se acepta el campo antiguo pero no su orientación');

  // Piel
  assert.equal(reconstructed.skin.toneHex, '#e0ac69');
  assert.notEqual(reconstructed.skin.toneHex, DEFAULT_ANATOMY.skin.toneHex);
  assert.equal(reconstructed.skin.glansColorHex, '#b83b5e');
  assert.notEqual(reconstructed.skin.glansColorHex, DEFAULT_ANATOMY.skin.glansColorHex);
  assert.equal(reconstructed.skin.veinIntensity, 0.85);

  // Curvatura
  assert.equal(reconstructed.curvature.direction, 'up');
  assert.equal(reconstructed.curvature.degrees, 25);
  assert.equal(reconstructed.curvature.erectionAngle, 75);
  assert.equal(reconstructed.curvature.curveOrigin, 0.35);

  // Dimensiones
  assert.equal(reconstructed.dimensions.length, 16.5);
  assert.equal(reconstructed.dimensions.girth, 13.0);
  assert.equal(reconstructed.dimensions.taperTop, 0.15);
});

test('reconstructModel: extrae automáticamente anatomyPayload cuando no se pasa como segundo argumento', () => {
  const summaryWithPayload = {
    id: 'thumb-embedded-test',
    shortCode: 'DK-EMB1',
    name: 'Modelo con Payload Embebido',
    status: 'registered',
    lengthCm: 18.0,
    girthCm: 14.0,
    volumeCm3: 280.0,
    curvatureDirection: 'left',
    curvatureDegrees: 18,
    anatomyPayload: {
      dimensions: { length: 18.0, girth: 14.0 },
      foreskin: { isCircumcised: false, coverage: 0.95 },
      skin: { toneHex: '#8d5524', glansColorHex: '#6d214f' },
      glans: { coronaFlare: 0.65 },
    },
    upvotesCount: 2,
    viewsCount: 10,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const reconstructed = thumbnailGenerator.reconstructModel(summaryWithPayload);
  assert.equal(reconstructed.foreskin.isCircumcised, false);
  assert.equal(reconstructed.foreskin.coverage, 0.95);
  assert.equal(reconstructed.skin.toneHex, '#8d5524');
  assert.equal(reconstructed.glans.coronaFlare, 0.65);
});

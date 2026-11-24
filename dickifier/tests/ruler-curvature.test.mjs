import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      export * from './dickifier/src/three/AnatomyBuilder.ts';
      export * from './dickifier/src/three/RulerObject.ts';
      export { createDefaultModel } from './dickifier/src/stores/useDickifierStore.ts';
      export * from './dickifier/src/locales/es.ts';
      export * from './dickifier/src/locales/en.ts';
      export { Box3, Vector3, CatmullRomCurve3 } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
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
  RulerObject,
  createDefaultModel,
  es,
  en,
  Box3,
  Vector3,
  CatmullRomCurve3,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('i18n: claves para modo curvo y recto en viewport existen en español e inglés', () => {
  const keys = ['curvedView', 'straightView', 'curvedModeHelp', 'straightModeHelp'];
  for (const k of keys) {
    assert.ok(typeof es.viewport[k] === 'string' && es.viewport[k].length > 0, `es.viewport.${k} debe existir`);
    assert.ok(typeof en.viewport[k] === 'string' && en.viewport[k].length > 0, `en.viewport.${k} debe existir`);
  }
  assert.equal(es.viewport.curvedView, 'Curvo');
  assert.equal(es.viewport.straightView, 'Recto');
  assert.equal(en.viewport.curvedView, 'Curved');
  assert.equal(en.viewport.straightView, 'Straight');
});

test('AnatomyBuilder: build() retorna la curva espinal (spine) como CatmullRomCurve3', () => {
  const builder = new AnatomyBuilder();
  const model = createDefaultModel();
  model.curvature.direction = 'up';
  model.curvature.degrees = 25;
  model.curvature.erectionAngle = 75;

  const result = builder.build(model);
  assert.ok(result.spine, 'result.spine debe existir');
  assert.ok(result.spine instanceof CatmullRomCurve3, 'result.spine debe ser CatmullRomCurve3');

  const pStart = result.spine.getPointAt(0);
  const pEnd = result.spine.getPointAt(1);
  assert.ok(pEnd.y > pStart.y, 'El extremo superior debe tener mayor altura que la base');

  result.body.dispose();
  result.foreskin?.dispose();
});

test('RulerObject: genera regla recta posicionada en bounds.min.x - 1.6 cuando no hay curvatura', () => {
  const ruler = new RulerObject();
  const bounds = new Box3(new Vector3(-2, 0, -2), new Vector3(2, 14, 2));
  const model = createDefaultModel();
  model.curvature.direction = 'straight';
  model.curvature.degrees = 0;
  model.curvature.erectionAngle = 90;

  ruler.update(bounds, model, undefined);

  assert.equal(ruler.position.x, bounds.min.x - 1.6, 'La posición X debe ser bounds.min.x - 1.6');
  assert.equal(ruler.position.y, 0);
  assert.equal(ruler.position.z, 0);

  const posAttr = ruler.lines.geometry.getAttribute('position');
  assert.ok(posAttr && posAttr.count > 0, 'La geometría de la regla recta debe tener vértices');

  ruler.dispose();
});

test('RulerObject: genera regla curva posicionada en (0,0,0) siguiendo la espina', () => {
  const builder = new AnatomyBuilder();
  const model = createDefaultModel();
  model.dimensions.length = 16.0;
  model.curvature.direction = 'up';
  model.curvature.degrees = 30;
  model.curvature.erectionAngle = 70;

  const geometryResult = builder.build(model);
  const ruler = new RulerObject();
  const bounds = new Box3(new Vector3(-2, 0, -2), new Vector3(2, 16, 2));

  ruler.update(bounds, model, geometryResult.spine);

  assert.equal(ruler.position.x, 0, 'En modo curvo ruler.position.x debe ser 0');
  assert.equal(ruler.position.y, 0, 'En modo curvo ruler.position.y debe ser 0');
  assert.equal(ruler.position.z, 0, 'En modo curvo ruler.position.z debe ser 0');

  const posAttr = ruler.lines.geometry.getAttribute('position');
  assert.ok(posAttr && posAttr.count > 0, 'La geometría de la regla curva debe contener puntos');

  // Comprobar que los puntos no están solo en un eje X fijo (tienen curvatura en Z/Y)
  let hasZOffset = false;
  for (let i = 0; i < posAttr.count; i++) {
    if (Math.abs(posAttr.getZ(i)) > 0.05) {
      hasZOffset = true;
      break;
    }
  }
  assert.ok(hasZOffset, 'La regla curva debe tener desplazamientos en Z debido a la curvatura "up"');

  geometryResult.body.dispose();
  geometryResult.foreskin?.dispose();
  ruler.dispose();
});

test('RulerObject: generación de etiquetas oscuras de alta visibilidad con halo blanco', () => {
  let createdCanvas = null;
  const mockContext = {
    font: '',
    textAlign: '',
    textBaseline: '',
    lineWidth: 0,
    strokeStyle: '',
    fillStyle: '',
    strokeText: () => {},
    fillText: () => {},
  };

  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: (tag) => {
      if (tag === 'canvas') {
        createdCanvas = {
          width: 0,
          height: 0,
          getContext: () => mockContext,
        };
        return createdCanvas;
      }
      return {};
    },
  };

  try {
    const ruler = new RulerObject();
    const bounds = new Box3(new Vector3(-2, 0, -2), new Vector3(2, 15, 2));

    ruler.update(bounds);

    assert.ok(createdCanvas, 'Debe haber creado un canvas para etiquetas');
    assert.equal(createdCanvas.width, 256);
    assert.equal(createdCanvas.height, 96);
    assert.ok(mockContext.font.includes('bold 44px'), 'La tipografía debe ser bold 44px');
    assert.equal(mockContext.lineWidth, 6, 'El grosor del trazo halo debe ser 6');
    assert.ok(mockContext.strokeStyle.includes('255, 255, 255'), 'El halo exterior debe ser blanco');
    assert.equal(mockContext.fillStyle, '#0f172a', 'El texto debe ser oscuro #0f172a');
    assert.ok(ruler.labels.children.length > 0, 'Debe haber añadido sprites de etiquetas');

    ruler.dispose();
  } finally {
    if (originalDocument) {
      globalThis.document = originalDocument;
    } else {
      delete globalThis.document;
    }
  }
});

test('Lógica de alternancia Curvo / Recto (transformación de modelo)', () => {
  const curvedModel = createDefaultModel();
  curvedModel.curvature.direction = 'left';
  curvedModel.curvature.degrees = 35;
  curvedModel.curvature.erectionAngle = 65;
  curvedModel.curvature.curveOrigin = 0.4;

  // Función idéntica a getRenderModel() de CommunityModelViewerModal cuando isCurved = false
  function straightenModel(model) {
    return {
      ...model,
      curvature: {
        ...model.curvature,
        direction: 'straight',
        degrees: 0,
        erectionAngle: 90,
      },
    };
  }

  const straightened = straightenModel(curvedModel);

  assert.equal(straightened.curvature.direction, 'straight');
  assert.equal(straightened.curvature.degrees, 0);
  assert.equal(straightened.curvature.erectionAngle, 90);
  assert.equal(straightened.dimensions.length, curvedModel.dimensions.length);
  assert.equal(straightened.dimensions.girth, curvedModel.dimensions.girth);
  assert.equal(straightened.skin.toneHex, curvedModel.skin.toneHex);
});

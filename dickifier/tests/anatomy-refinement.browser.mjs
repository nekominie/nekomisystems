import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function verifyAnatomyRefinement({ evaluate, send, sleep, until }) {
  await evaluate(`(async () => {
    window.beforeAnatomyRefinement = JSON.stringify(testViewport.store.currentModel);
    testViewport.store.updateCurvature({ direction: 'straight', degrees: 0, erectionAngle: 90 });
    clickLabel('Curvatura'); await nextFrames();
    window.rootFootprint = null;
    for (const angle of [45, 60, 90, 120, 135]) {
      const slider = document.querySelector('#curvature-erectionAngle');
      slider.value = String(angle); slider.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
      const body = testManager.body, p = body.geometry.attributes.position;
      const first = Array.from(p.array.slice(0, 49 * 3));
      if (rootFootprint && JSON.stringify(first) !== rootFootprint) throw new Error('Inclinación cambió huella basal');
      window.rootFootprint = JSON.stringify(first);
      body.updateWorldMatrix(true, false);
      for (let i = 0; i < 49; i++) {
        const world = body.localToWorld(testManager.controls.target.clone().set(p.getX(i), p.getY(i), p.getZ(i)));
        if (Math.abs(world.y) > 1e-7) throw new Error('Base despegada en coordenadas mundiales: ' + angle);
      }
      if (testManager.modelGroup.position.length() !== 0) throw new Error('Gestor elevó modelo');
    }
    testViewport.store.updateCurvature({ erectionAngle: 90 }); await nextFrames();
    clickLabel('Glande'); await nextFrames();
    if (document.querySelector('#glans-tilt')) throw new Error('La inclinación independiente sigue visible');
    for (const key of ['coronaSlope', 'frenulum', 'urethraRidge']) {
      const slider = document.querySelector('#glans-' + key);
      if (!slider || slider.min !== '0' || slider.max !== '1') throw new Error('Falta control ' + key);
      slider.value = '0'; slider.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
      const previous = testManager.body.geometry;
      slider.value = '1'; slider.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
      if (testManager.body.geometry === previous) throw new Error('Control no regenera ' + key);
    }
    testViewport.store.updateGlans({ coronaSlope: 1, frenulum: 0.75, urethraRidge: 0.65 });
    testViewport.store.updateForeskin({ isCircumcised: true });
    await nextFrames();
    document.querySelector('canvas').scrollIntoView({ block: 'center' });
    clickLabel('Frente'); await nextFrames();
  })()`);
  console.log('PASS: raíz mundial Y=0 en 45–135°, extensión coronal máxima y sin control de inclinación');
  for (const [view, file] of [['Frente', 'front'], ['Dorsal', 'dorsal'], ['Lado', 'side']]) {
    await evaluate(`clickLabel(${JSON.stringify(view)})`);
    await sleep(150);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const path = join(tmpdir(), `phallolab-anatomy-refined-${file}.png`);
    await writeFile(path, Buffer.from(shot.data, 'base64'));
    console.log(`Screenshot: ${path}`);
  }
  await evaluate(`(() => {
    const model = testViewport.store.currentModel;
    const targetY = model.dimensions.length * (1 - model.glans.length * 0.55);
    testManager.controls.target.set(0, targetY, 0);
    testManager.camera.position.set(3, targetY + 0.2, 8);
    testManager.controls.update();
  })()`);
  await sleep(150);
  const detail = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const detailPath = join(tmpdir(), 'phallolab-anatomy-refined-detail.png');
  await writeFile(detailPath, Buffer.from(detail.data, 'base64'));
  console.log(`Screenshot: ${detailPath}`);
  await evaluate(`(async () => {
    testViewport.store.updateCurvature({ erectionAngle: 135 }); await nextFrames();
    clickLabel('Lado'); await nextFrames();
  })()`);
  await sleep(150);
  const anchored = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const anchoredPath = join(tmpdir(), 'phallolab-anatomy-anchored-135.png');
  await writeFile(anchoredPath, Buffer.from(anchored.data, 'base64'));
  console.log(`Screenshot: ${anchoredPath}`);
  for (const coverage of [0, 0.55, 1]) {
    await evaluate(`(async () => {
      testViewport.store.updateCurvature({ erectionAngle: 90 });
      testViewport.store.updateForeskin({ isCircumcised: false, coverage: ${coverage} });
      await nextFrames();
      const model = testViewport.store.currentModel;
      const targetY = model.dimensions.length * (1 - model.glans.length * 0.45);
      testManager.controls.target.set(0, targetY, 0);
      testManager.camera.position.set(3.5, targetY + 0.6, 7);
      testManager.controls.update();
      if (!testManager.foreskin?.geometry) throw new Error('Prepucio no generado');
    })()`);
    await sleep(150);
    const covered = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const coveredPath = join(tmpdir(), `phallolab-coronal-contour-${coverage}.png`);
    await writeFile(coveredPath, Buffer.from(covered.data, 'base64'));
    console.log(`Screenshot: ${coveredPath}`);
  }
  console.log('PASS: render anatómico con prepucio retraído, parcial y completo');
  await evaluate(`(async () => {
    clickLabel('Piel'); await nextFrames();
    const noise = document.querySelector('#skin-organicNoise');
    if (!noise || noise.closest('[aria-label="Vascularización y venas"]')) throw new Error('Ruido no está en controles dérmicos');
    const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 8;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#8080ff'; ctx.fillRect(0,0,16,8);
    testViewport.store.updateSkin({ customVeinTexture: canvas.toDataURL(), veinTextureType: 'normal' });
    await nextFrames();
  })()`);
  await until('!!testManager.materials.body.normalMap', 'No cargó normal map de regresión');
  await evaluate(`(async () => {
    const normal = testManager.materials.body.normalMap;
    const noise = document.querySelector('#skin-organicNoise');
    noise.value = '0'; noise.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
    const plain = testManager.body.geometry;
    noise.value = '1'; noise.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
    if (testManager.body.geometry === plain) throw new Error('Normal map bloquea ruido orgánico');
    if (testManager.materials.body.normalMap !== normal) throw new Error('Ruido recargó textura sin necesidad');
    const material = testManager.materials.body;
    if (!material.vertexColors || material.transmission !== 0.05 || material.thickness !== 1.2) throw new Error('Material biológico perdió propiedades');
    testViewport.store.$patch({ currentModel: JSON.parse(beforeAnatomyRefinement) });
    clickLabel('Dimensiones'); await nextFrames(); testManager.resetCamera(); window.scrollTo(0,0);
  })()`);
  console.log('PASS: irregularidad dérmica con normalMap conservado y material físico intacto');
}

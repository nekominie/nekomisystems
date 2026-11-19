import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function verifyVeins({ evaluate, send, sleep, until }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await evaluate(`(async () => {
    clickLabel('Piel'); await nextFrames();
    window.veinsBefore = JSON.stringify(testViewport.store.currentModel.skin);
    window.openVeins = () => {
      const button = document.querySelector('[data-testid="open-vein-studio"]');
      button.focus(); button.click();
    };
    openVeins(); await nextFrames();
    if (!document.querySelector('dialog')?.open) throw new Error('Modal no abierto');
    const canvas = document.querySelector('[data-testid="vein-drawing"]');
    if (canvas.width !== 1024 || canvas.height !== 512) throw new Error('Resolución vascular');
    if (!canvas.closest('dialog').contains(document.activeElement)) throw new Error('Foco no está en diálogo');
    if (canvas.getContext('2d').getImageData(256, 160, 1, 1).data[0] !== 0) throw new Error('Guías pintadas en textura');
    for (const id of ['minimal', 'dorsal', 'branched', 'prominent']) {
      document.querySelector('[data-preset="' + id + '"]').click(); await nextFrames();
      if (document.querySelector('[data-preset="' + id + '"]').getAttribute('aria-pressed') !== 'true') throw new Error('Preset no seleccionado');
    }
    if (JSON.stringify(testViewport.store.currentModel.skin) !== veinsBefore) throw new Error('El borrador alteró el modelo');
    window.originalConfirmForVeins = window.confirm; window.confirm = () => true;
    clickLabel('Cancelar'); await nextFrames(); window.confirm = originalConfirmForVeins;
    if (document.querySelector('dialog')) throw new Error('Cancelación no cierra');
    if (JSON.stringify(testViewport.store.currentModel.skin) !== veinsBefore) throw new Error('Cancelar aplicó borrador');
    openVeins(); await nextFrames();
    document.querySelector('[data-preset="branched"]').click(); await nextFrames();
    window.canvasBeforeStroke = document.querySelector('[data-testid="vein-drawing"]').toDataURL();
  })()`);
  const rect = await evaluate(`(() => { const canvas = document.querySelector('[data-testid="vein-drawing"]'); canvas.scrollIntoView({ block: 'center' }); const r = canvas.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  const start = { x: rect.x + rect.width * 0.12, y: rect.y + rect.height * 0.3 };
  const end = { x: rect.x + rect.width * 0.34, y: rect.y + rect.height * 0.7 };
  async function drawMouse() {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 12; i++) await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', x: start.x + (end.x - start.x) * i / 12, y: start.y + (end.y - start.y) * i / 12, buttons: 1,
    });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left' });
  }
  await drawMouse();
  await evaluate(`(async () => {
    await nextFrames();
    const canvas = document.querySelector('[data-testid="vein-drawing"]');
    window.canvasAfterStroke = canvas.toDataURL();
    if (canvasAfterStroke === canvasBeforeStroke) throw new Error('Ratón no dibujó');
    clickLabel('Deshacer'); await nextFrames();
    if (canvas.toDataURL() !== canvasBeforeStroke) throw new Error('Deshacer dibujo');
    clickLabel('Rehacer'); await nextFrames();
    if (canvas.toDataURL() !== canvasAfterStroke) throw new Error('Rehacer dibujo');
    clickLabel('Goma');
  })()`);
  await drawMouse();
  await evaluate(`(async () => {
    const canvas = document.querySelector('[data-testid="vein-drawing"]');
    if (canvas.toDataURL() === canvasAfterStroke) throw new Error('Goma no borra');
    clickLabel('Difuminar trazos'); await nextFrames();
  })()`);
  await until(`document.querySelector('[data-testid="vein-preview"]').getContext('2d').getImageData(0,0,1,1).data[3] === 255`, 'Preview de normales ausente');
  console.log('PASS: diálogo accesible, presets, cancelar, dibujo, goma, blur e historial');
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const modalShot = join(tmpdir(), 'phallolab-phase5-vein-studio.png');
  await writeFile(modalShot, Buffer.from(image.data, 'base64'));
  console.log(`Screenshot: ${modalShot}`);
  await evaluate(`document.querySelector('[data-testid="apply-veins"]').click()`);
  await until(`!document.querySelector('dialog') && !!testManager.materials.body.normalMap`, 'No se aplicó normal map al material físico');
  await evaluate(`(async () => {
    const normal = testManager.materials.body.normalMap;
    if (normal.image.width !== 1024 || normal.image.height !== 512 || normal.colorSpace !== '') throw new Error('Formato normal map');
    if (testViewport.store.currentModel.skin.veinTextureType !== 'normal' || !testViewport.store.currentModel.skin.veinHeightTexture) throw new Error('Faltan metadatos editables');
    if (testManager.camera.position.z >= 0) throw new Error('No orientó a cara dorsal');
    window.veinGeometry = testManager.body.geometry;
    window.currentVeinNormal = normal;
    const intensity = document.querySelector('#skin-veinIntensity');
    intensity.value = '0'; intensity.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
    if (testManager.materials.body.normalScale.x !== 0) throw new Error('Intensidad cero');
    intensity.value = '1'; intensity.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
    const stronger = testManager.materials.body.normalScale.x;
    const blur = document.querySelector('#skin-veinBlur');
    blur.value = '1'; blur.dispatchEvent(new Event('input', { bubbles: true })); await nextFrames();
    if (testManager.materials.body.normalScale.x >= stronger) throw new Error('Suavizado fino');
    if (testManager.body.geometry !== veinGeometry || testManager.materials.body.normalMap !== currentVeinNormal) throw new Error('Sliders regeneraron malla/textura');
    window.veinNormalDisposed = false;
    normal.addEventListener('dispose', () => { window.veinNormalDisposed = true; });
    document.querySelector('[data-testid="remove-vein-map"]').click(); await nextFrames();
    if (!veinNormalDisposed || testManager.materials.body.normalMap !== null) throw new Error('No retiró/liberó mapa');
    openVeins(); await nextFrames(); document.querySelector('[data-preset="minimal"]').click();
    document.querySelector('[data-testid="apply-veins"]').click();
  })()`);
  await until(`!document.querySelector('dialog') && !!testManager.materials.body.normalMap`, 'No aplicó preset liso');
  await evaluate(`(async () => {
    const canvas = testManager.materials.body.normalMap.image;
    const decoded = document.createElement('canvas'); decoded.width = 1024; decoded.height = 512;
    decoded.getContext('2d').drawImage(canvas,0,0);
    const pixel = [...decoded.getContext('2d').getImageData(512,256,1,1).data];
    if (String(pixel) !== '128,128,255,255') throw new Error('Preset mínimo no es plano');
    window.flatVeinGeometry = testManager.body.geometry;
    openVeins(); await nextFrames(); document.querySelector('[data-preset="prominent"]').click();
    document.querySelector('[data-testid="apply-veins"]').click();
  })()`);
  await until(`!document.querySelector('dialog') && testManager.materials.body.normalMap?.image.complete`, 'No aplicó preset prominente');
  await evaluate(`(async () => {
    if (testManager.body.geometry !== flatVeinGeometry) throw new Error('Cambiar preset reconstruyó malla');
    testViewport.store.updateSkin({ veinIntensity: 0.85, veinBlur: 0.25 }); await nextFrames();
    window.savedVeinHeight = testViewport.store.currentModel.skin.veinHeightTexture;
    window.savedVeinNormal = testViewport.store.currentModel.skin.customVeinTexture;
    window.savedVeinModelId = testViewport.store.currentModel.id;
    if (!await testViewport.store.saveModel()) throw new Error('No guardó dibujo');
    testViewport.store.savedModels = []; await testViewport.store.loadModels();
    testViewport.store.newModel();
    testViewport.store.openSavedModel(savedVeinModelId); await nextFrames();
    if (testViewport.store.currentModel.skin.customVeinTexture !== savedVeinNormal) throw new Error('Persistencia de normal map');
    openVeins(); await new Promise(r => setTimeout(r,150));
    if (document.querySelector('[data-testid="vein-drawing"]').toDataURL() !== savedVeinHeight) throw new Error('No recuperó alturas editables');
    clickLabel('Cancelar'); await nextFrames();
    if (performance.getEntriesByType('resource').some(entry => entry.name.includes('/api/models'))) throw new Error('Backend activado sin permiso');
  })()`);
  console.log('PASS: normalMap RGB real, dorsal, escala sin rebuild, retirar, liso y persistencia editable');
  await evaluate(`document.querySelector('canvas').scrollIntoView({ block: 'center' })`);
  await sleep(150);
  const modelImage = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const modelShot = join(tmpdir(), 'phallolab-phase5-normal-model.png');
  await writeFile(modelShot, Buffer.from(modelImage.data, 'base64'));
  console.log(`Screenshot: ${modelShot}`);
  await evaluate(`testViewport.store.updateSkin({ customVeinTexture: savedVeinHeight, veinTextureType: 'height' })`);
  await until(`testManager.materials.body.normalMap?.isCanvasTexture === true`, 'No convirtió el mapa legacy de alturas');
  await evaluate(`testViewport.store.updateSkin({ customVeinTexture: savedVeinNormal, veinTextureType: 'normal' })`);
  await until(`testManager.materials.body.normalMap && !testManager.materials.body.normalMap.isCanvasTexture
    && testManager.materials.textureSource === savedVeinNormal`, 'No restauró el normal map RGB');
  console.log('PASS: compatibilidad de texturas legacy y cambio de formato sin recargar');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await evaluate(`openVeins()`);
  await until(`!!document.querySelector('dialog') && !document.querySelector('[data-testid="apply-veins"]').disabled`, 'No abrió diseñador móvil');
  await evaluate(`document.querySelector('[data-testid="vein-drawing"]').scrollIntoView({ block: 'center' }); window.beforeTouchVeins = document.querySelector('[data-testid="vein-drawing"]').toDataURL();`);
  const touch = await evaluate(`(() => { const r = document.querySelector('[data-testid="vein-drawing"]').getBoundingClientRect(); return { x: r.x + r.width * 0.25, y: r.y + r.height * 0.4 }; })()`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touch, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touch.x + 24, y: touch.y + 16, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(100);
  assert.equal(await evaluate(`document.querySelector('[data-testid="vein-drawing"]').toDataURL() !== beforeTouchVeins`), true, 'Tacto no dibuja');
  assert.equal(await evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth + 1'), true, 'Modal desborda móvil');
  await evaluate(`(async () => {
    window.confirm = () => true; clickLabel('Cancelar'); await nextFrames(); window.confirm = originalConfirmForVeins;
    clickLabel('Dimensiones'); window.scrollTo(0,0);
  })()`);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  console.log('PASS: dibujo táctil y modal móvil sin desbordamiento');
}

import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function verifyComparator({ evaluate, send, sleep, until }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await evaluate(`(async () => {
    testViewport.store.updateName('Referencia A');
    await testViewport.store.saveToLocalStorage();
    window.comparisonStorageBefore = JSON.stringify(localStorage);
    clickLabel('The Comparator'); await nextFrames(); window.scrollTo(0, 350);
    window.cmpView = document.querySelector('[data-testid="comparator-canvas"]').__vueParentComponent.setupState;
    window.cmpManager = cmpView.manager; window.cmpStore = cmpView.comparator;
    window.setComparisonSelect = (testid, value) => {
      const select = document.querySelector('[data-testid="' + testid + '"]');
      select.value = value; select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (cmpStore.entries.length !== 1) throw new Error('No cargó biblioteca inicial');
    document.querySelector('[data-testid="add-current-model"]').click(); await nextFrames();
    if (cmpStore.entries.length !== 2) throw new Error('No añadió copia');
    clickLabel('Estudio 3D'); await nextFrames();
    testViewport.store.updateName('Referencia B');
    testViewport.store.updateDimensions({ length: 18, girth: 13 });
    testViewport.store.updateCurvature({ direction: 'up', degrees: 40 });
    await nextFrames(); clickLabel('The Comparator'); await nextFrames();
    window.cmpView = document.querySelector('[data-testid="comparator-canvas"]').__vueParentComponent.setupState;
    window.cmpManager = cmpView.manager;
    document.querySelector('[data-testid="add-current-model"]').click(); await nextFrames();
    if (cmpStore.entries.length !== 3 || cmpStore.entries[0].model.dimensions.length !== 13.5) throw new Error('Snapshots no independientes');
    window.scrollTo(0, 500);
  })()`);
  await until('cmpManager.records.size === 3', 'El comparador no generó los tres modelos');
  await evaluate(`window.comparisonGeometries = new Map([...cmpManager.records].map(([key, record]) => [key, record.body.geometry]));`);
  await evaluate(`(async () => {
    setComparisonSelect('comparison-sort', 'length'); await nextFrames();
    if (cmpStore.sortedEntries[0].model.name !== 'Referencia B') throw new Error('Orden de longitud');
    const header = document.querySelector('[data-model-key]');
    if (header.dataset.modelKey !== cmpStore.sortedEntries[0].key) throw new Error('Tabla no sigue orden');
    const spacing = document.querySelector('#comparison-spacing');
    spacing.value = '22'; spacing.dispatchEvent(new Event('input', { bubbles: true }));
    await nextFrames();
    setComparisonSelect('comparison-reference', 'can'); await nextFrames();
  })()`);
  await until('[...cmpManager.records.values()].every(r => !r.root.visible || r.root.position.distanceToSquared(r.target) < 1e-8)', 'La animación de orden no se estabilizó');
  await evaluate(`(() => {
    const positions = cmpStore.sortedEntries.map(e => cmpManager.records.get(e.key).root.position.x);
    if (positions.some((x, i) => i && Math.abs(x - positions[i - 1] - 22) > 1e-5)) throw new Error('Separación incorrecta');
    for (const [key, geometry] of comparisonGeometries) if (cmpManager.records.get(key).body.geometry !== geometry) throw new Error('Rebuild al ordenar o separar');
    if (cmpManager.references.current.userData.referenceType !== 'can') throw new Error('Lata ausente');
  })()`);
  console.log('PASS: biblioteca inicial, snapshots, orden/tabla y separación sin reconstrucción');
  await evaluate(`document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' })`);
  await sleep(200);
  let shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const lineShot = join(tmpdir(), 'phallolab-phase4-line.png');
  await writeFile(lineShot, Buffer.from(shot.data, 'base64'));
  console.log(`Screenshot: ${lineShot}`);
  await evaluate(`(async () => {
    for (const type of ['phone', 'card', 'tennis', 'none', 'can', 'none']) {
      setComparisonSelect('comparison-reference', type); await nextFrames();
      if (type === 'none' ? cmpManager.references.current !== null : cmpManager.references.current.userData.referenceType !== type) throw new Error('Referencia ' + type);
    }
    setComparisonSelect('comparison-layout', 'ghost'); await nextFrames();
    const second = document.querySelector('[data-testid="ghost-slot-1"]');
    second.value = cmpStore.entries[2].key; second.dispatchEvent(new Event('change', { bubbles: true }));
    await nextFrames();
    window.ghostPairBeforeSort = [...cmpStore.ghostIds];
    setComparisonSelect('comparison-sort', 'girth'); await nextFrames();
    if (String(cmpStore.ghostIds) !== String(ghostPairBeforeSort)) throw new Error('Orden cambió par Ghost');
    const visible = [...cmpManager.records.values()].filter(record => record.root.visible);
    if (visible.length !== 2) throw new Error('Ghost no muestra exactamente dos');
    for (const record of visible) {
      if (record.root.position.length() !== 0 || record.root.scale.x !== 1 || record.root.scale.y !== 1) throw new Error('Origen/escala Ghost');
      if (record.body.material.opacity !== 0.5 || record.body.material.depthWrite) throw new Error('Material Ghost');
    }
    const one = cmpManager.records.get(cmpStore.ghostIds[0]), two = cmpManager.records.get(cmpStore.ghostIds[1]);
    if (one.content.position.y !== two.content.position.y) throw new Error('Ghost no usa traslación común');
    if (one.content.position.y !== 0 || two.content.position.y !== 0) throw new Error('Ghost elevó la raíz anclada');
    if (one.ghost.color.getHexString() !== '06b6d4' || two.ghost.color.getHexString() !== 'ec4899') throw new Error('Colores Ghost');
    document.querySelector('[data-testid="ghost-wireframe"]').click(); await nextFrames();
    if (!one.body.material.wireframe || !two.body.material.wireframe) throw new Error('Wireframe Ghost');
    document.querySelector('[data-testid="ghost-wireframe"]').click();
    clickLabel('Vista frontal'); await nextFrames();
    clickLabel('Comparador 3D → 2D'); await nextFrames();
    if (!cmpManager.camera.isOrthographicCamera) throw new Error('Comparador 2D');
    clickLabel('Comparador 2D → 3D'); await nextFrames();
    clickLabel('Regla global'); await nextFrames();
    if (cmpManager.ruler.visible) throw new Error('Regla global');
    clickLabel('Regla global');
  })()`);
  console.log('PASS: cuatro referencias, Ghost alineado, materiales, selección estable, regla y cámaras');
  await evaluate(`document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' })`);
  await sleep(200);
  shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const ghostShot = join(tmpdir(), 'phallolab-phase4-ghost.png');
  await writeFile(ghostShot, Buffer.from(shot.data, 'base64'));
  console.log(`Screenshot: ${ghostShot}`);

  await evaluate(`(async () => {
    const key = cmpStore.ghostIds[0], order = cmpStore.entries.find(e => e.key === key).order;
    document.querySelector('[aria-label="Ocultar copia ' + order + '"]').click(); await nextFrames();
    if (cmpManager.records.get(key).root.visible) throw new Error('Ocultar modelo');
    document.querySelector('[aria-label="Mostrar copia ' + order + '"]').click(); await nextFrames();
    document.querySelector('[aria-label="Enfocar copia ' + order + '"]').click(); await nextFrames();
    const record = cmpManager.records.get(key);
    const center = record.bounds.clone().translate(record.content.position).getCenter(record.target.clone());
    if (cmpManager.controls.target.distanceTo(center) > 1e-5) throw new Error('Enfoque por modelo');
    setComparisonSelect('comparison-layout', 'line'); await nextFrames();
    while (cmpStore.entries.length < 8) { document.querySelector('[data-testid="add-current-model"]').click(); await nextFrames(); }
    if (!document.querySelector('[data-testid="add-current-model"]').disabled || cmpStore.addModel(testViewport.store.currentModel)) throw new Error('Límite de ocho');
    window.scrollTo(0, 500);
    window.eightModelMemory = { ...cmpManager.renderer.info.memory };
    for (const sort of ['volume', 'load', 'girth', 'length', 'load']) { setComparisonSelect('comparison-sort', sort); await nextFrames(); }
    if (cmpManager.renderer.info.memory.geometries > eightModelMemory.geometries + 1) throw new Error('Orden acumula geometrías');
    if (JSON.stringify(localStorage) !== comparisonStorageBefore) throw new Error('Comparar escribió almacenamiento');
  })()`);
  await until('cmpManager.records.size === 8', 'No generó los ocho modelos');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(`setComparisonSelect('comparison-reference', 'phone'); cmpStore.spacing = 30;`);
  await sleep(300);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Tabla o controles desbordan móvil');
  await evaluate(`document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' })`);
  await until('!cmpManager.pending && !cmpManager.needsLayout', 'El salón móvil no reanudó su layout');
  assert.ok(await evaluate('cmpManager.camera.position.distanceTo(cmpManager.controls.target) > 60'), 'Encuadre no supera límite del Studio');
  console.log('PASS: ocultar/enfocar, límite de ocho y salón móvil con encuadre amplio');
  await evaluate(`(async () => {
    const removed = cmpStore.entries[0];
    const record = cmpManager.records.get(removed.key);
    window.removedGeometryDisposed = false;
    record.body.geometry.addEventListener('dispose', () => { window.removedGeometryDisposed = true; });
    document.querySelector('[aria-label="Retirar copia ' + removed.order + '"]').click();
    await nextFrames();
    if (!removedGeometryDisposed || cmpManager.records.has(removed.key)) throw new Error('Retirada sin liberar geometría');
    window.oldComparatorManager = cmpManager;
    window.savedComparisonCount = cmpStore.entries.length;
    clickLabel('Estadísticas Mundiales'); await nextFrames();
    if (!oldComparatorManager.disposed || oldComparatorManager.records.size) throw new Error('Gestor oculto sin liberar');
    clickLabel('The Comparator'); await nextFrames();
    window.cmpView = document.querySelector('[data-testid="comparator-canvas"]').__vueParentComponent.setupState;
    window.cmpManager = cmpView.manager;
    if (cmpStore.entries.length !== savedComparisonCount || cmpManager === oldComparatorManager) throw new Error('Estado de sesión/reentrada');
    document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' });
  })()`);
  await until('cmpManager.records.size === savedComparisonCount', 'No reconstruyó al reentrar');
  const memory = await evaluate('({ geometries: cmpManager.renderer.info.memory.geometries, textures: cmpManager.renderer.info.memory.textures, models: cmpManager.records.size })');
  console.log('PASS: retirada y reentrada con liberación GPU', JSON.stringify(memory));
  await evaluate(`window.comparatorContextExtension = cmpManager.renderer.getContext().getExtension('WEBGL_lose_context');
    window.previousComparatorEnvironment = cmpManager.environmentTarget;
    comparatorContextExtension?.loseContext();`);
  if (await evaluate('!!comparatorContextExtension')) {
    await until('cmpManager.contextLost && !!cmpView.error', 'No notificó pérdida de contexto en comparador');
    await sleep(400);
    await evaluate('comparatorContextExtension.restoreContext()');
    await until('!cmpManager.contextLost && !cmpView.error && cmpManager.environmentTarget !== previousComparatorEnvironment', 'No recuperó entorno GPU del comparador');
    console.log('PASS: recuperación de contexto y regeneración de entorno del comparador');
  }
  await evaluate(`(async () => {
    cmpStore.reference = 'none';
    for (const entry of [...cmpStore.entries]) cmpStore.removeModel(entry.key);
    await nextFrames();
    if (cmpManager.records.size || cmpManager.ruler.visible) throw new Error('Salón vacío conserva recursos o regla');
    clickLabel('Estudio 3D'); await nextFrames(); window.scrollTo(0, 0);
  })()`);
}

import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function verifyBodyContext({ evaluate, send, sleep, until }) {
  const capture = async name => {
    await sleep(250);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const path = join(tmpdir(), `phallolab-body-${name}.png`);
    await writeFile(path, Buffer.from(shot.data, 'base64'));
    console.log(`Screenshot: ${path}`);
  };
  await evaluate(`(async () => {
    window.beforeBodyMode = JSON.stringify(testViewport.store.currentModel);
    window.originalBodyFetch = window.fetch;
    // Nunca escribir en un backend real durante esta prueba.
    window.fetch = async (url, options) => {
      if (String(url).includes('/api/dickifier/')) {
        if (options?.method && options.method !== 'GET') throw new Error('Petición remota no permitida en la prueba');
        if (String(url).includes('/models?')) return new Response(JSON.stringify({ items: [], total: 0, totalPages: 1 }));
        if (String(url).includes('/models/')) return new Response(JSON.stringify(window.bodyCommunityFixture));
        return new Response('{}', { status: 503 });
      }
      return originalBodyFetch(url, options);
    };
    window.bodyGeometryBefore = testManager.body.geometry;
    window.bodyPositionsBefore = Array.from(bodyGeometryBefore.attributes.position.array);
    for (const [key, value] of [['heightCm', 182], ['weightKg', 88]]) {
      const field = document.querySelector('[data-testid="body-' + key + '"]');
      if (!field) throw new Error('Falta campo ' + key);
      field.value = String(value);
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.querySelector('[data-testid="studio-body-toggle"]').click();
    document.querySelector('canvas').scrollIntoView({ block: 'center' });
    await nextFrames();
  })()`);
  await until('testManager.bodyContext && !!testManager.humanBody', 'No se activó la silueta en Studio');
  await evaluate(`(() => {
    if (testManager.humanBody.userData.profile.heightCm !== 182) throw new Error('Estatura incorrecta');
    if (Math.abs(testManager.modelGroup.rotation.x - Math.PI / 2) > 1e-8) throw new Error('No perpendicular');
    if (testManager.body.geometry !== bodyGeometryBefore) throw new Error('Activar cuerpo regeneró genital');
    if (JSON.stringify(Array.from(testManager.body.geometry.attributes.position.array)) !== JSON.stringify(bodyPositionsBefore)) throw new Error('Cambió escala genital');
    if (testManager.camera.position.distanceTo(testManager.controls.target) < 200) throw new Error('Cámara no encuadra cuerpo');
    testManager.setView('front');
  })()`);
  await capture('studio-front');
  await evaluate(`testManager.setView('side')`);
  await capture('studio-side');
  await evaluate(`(async () => {
    document.querySelector('[data-testid="studio-body-detail"]').click();
    await nextFrames();
    if (testManager.camera.position.distanceTo(testManager.controls.target) > 70) throw new Error('No enfocó detalle genital');
    testManager.set2DMode(true); await nextFrames();
    if (!testManager.camera.isOrthographicCamera) throw new Error('No funciona proyección 2D');
    testManager.set2DMode(false);
    const weight = document.querySelector('[data-testid="body-weightKg"]');
    weight.value = ''; weight.dispatchEvent(new Event('change', { bubbles: true })); await nextFrames();
    if (testViewport.store.currentModel.bodyProfile.weightKg !== null) throw new Error('No vació peso');
    if (testManager.humanBody.userData.profile.weightKg !== 70.8) throw new Error('No usó referencia de peso');
    weight.value = '88'; weight.dispatchEvent(new Event('change', { bubbles: true })); await nextFrames();
    testViewport.store.setViewportInView(false); await nextFrames();
    window.bodyFocus = document.querySelector('[data-testid="floating-focus-preview"]').__vueParentComponent.setupState;
    bodyFocus.manager?.setActive(true); await nextFrames();
  })()`);
  await until('bodyFocus.manager?.humanBody && bodyFocus.manager?.bodyContext', 'El inspector flotante no heredó modo corporal');
  await evaluate(`(async () => {
    if (bodyFocus.manager.modelGroup.position.distanceTo(testManager.modelGroup.position) > 1e-6) throw new Error('Inspector flotante desalineado');
    for (let i = 0; i < 3; i++) {
      testViewport.store.showBodyContext = false; await nextFrames();
      if (testManager.modelGroup.position.length() || testManager.modelGroup.rotation.x) throw new Error('No restauró presentación');
      testViewport.store.showBodyContext = true; await nextFrames();
    }
    testViewport.store.clearAutosaveTimer();
    testViewport.store.activeTab = 'comparator'; await nextFrames();
    window.bodyComparatorView = document.querySelector('[data-testid="comparator-canvas"]').__vueParentComponent.setupState;
    window.bodyComparator = bodyComparatorView.manager;
    const store = bodyComparatorView.comparator;
    store.entries = []; store.initialized = true;
    for (const [heightCm, weightKg] of [[160, 55], [195, 110]]) {
      const copy = JSON.parse(JSON.stringify(testViewport.store.currentModel));
      copy.id = crypto.randomUUID(); copy.name = heightCm + ' cm';
      copy.bodyProfile = { heightCm, weightKg };
      store.addModel(copy);
    }
    document.querySelector('[data-testid="comparator-body-toggle"]').click();
    document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' });
    await nextFrames();
  })()`);
  await until('bodyComparator.records.size === 2 && [...bodyComparator.records.values()].every(r => !!r.humanBody)', 'Comparador no mostró ambos cuerpos');
  await until('[...bodyComparator.records.values()].every(r => r.root.position.distanceToSquared(r.target) < 1e-6)', 'Separación corporal no se estabilizó');
  await evaluate(`(() => {
    const records = [...bodyComparator.records.values()].sort((a,b) => a.target.x - b.target.x);
    const [a,b] = records;
    if (a.bounds.max.x + a.target.x >= b.bounds.min.x + b.target.x) throw new Error('Cuerpos solapados en fila');
    if (a.humanBody.userData.profile.heightCm === b.humanBody.userData.profile.heightCm) throw new Error('Perfiles intercambiados');
    bodyComparator.setView('front');
  })()`);
  await capture('comparison-line');
  await evaluate(`(async () => {
    const store = bodyComparatorView.comparator;
    store.layout = 'ghost'; await nextFrames();
    const visible = [...bodyComparator.records.values()].filter(r => r.root.visible);
    if (visible.length !== 2 || visible.some(r => r.root.position.length() > 1e-6)) throw new Error('Ghost corporal desalineado');
    if (visible.some(r => r.humanBody.children[0].material.opacity > 0.2)) throw new Error('Ghost corporal opaco');
    bodyComparator.focusModel(store.entries[0].key); await nextFrames();
    if (bodyComparator.camera.position.distanceTo(bodyComparator.controls.target) > 70) throw new Error('No enfocó genital en comparador');
    bodyComparator.resetCamera();
  })()`);
  await capture('comparison-ghost');
  await evaluate(`(async () => {
    const store = bodyComparatorView.comparator;
    store.layout = 'line';
    while (store.entries.length < 8) {
      const copy = JSON.parse(JSON.stringify(testViewport.store.currentModel));
      copy.id = crypto.randomUUID(); copy.bodyProfile = { heightCm: 250, weightKg: 350 };
      store.addModel(copy);
    }
    await nextFrames();
  })()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  await evaluate(`document.querySelector('[data-testid="comparator-canvas"]').scrollIntoView({ block: 'center' })`);
  await until('bodyComparator.records.size === 8 && !bodyComparator.pending && !bodyComparator.needsLayout', 'No encuadró ocho cuerpos en móvil');
  await evaluate(`(() => {
    if (document.documentElement.scrollWidth > innerWidth) throw new Error('Overflow móvil');
    if (bodyComparator.camera.position.distanceTo(bodyComparator.controls.target) < 1500) throw new Error('Encuadre corporal limitado');
    const box = bodyComparator.bounds, v = bodyComparator.controls.target.clone();
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.set(x,y,z).project(bodyComparator.camera);
      if (Math.abs(v.x) > 1.01 || Math.abs(v.y) > 1.01 || Math.abs(v.z) > 1.01) throw new Error('Cuerpo fuera de encuadre');
    }
  })()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await evaluate(`(async () => {
    const model = JSON.parse(beforeBodyMode);
    model.id = crypto.randomUUID(); model.name = 'Body reference inspection';
    delete model.bodyProfile;
    window.bodyCommunityFixture = {
      ...model, anatomyPayload: model, shortCode: 'DK-BODY',
      lengthCm: model.dimensions.length, girthCm: model.dimensions.girth,
      volumeCm3: 140, curvatureDirection: 'straight', curvatureDegrees: 0,
      heightCm: 165, weightKg: 65, upvotesCount: 0, viewsCount: 0, status: 'anonymous'
    };
    testViewport.store.activeTab = 'community'; await nextFrames();
    window.bodyCommunity = document.querySelector('[aria-label="Repositorio Global Comunitario"]').__vueParentComponent.setupState;
    await bodyCommunity.openModelViewer(bodyCommunityFixture); await nextFrames();
  })()`);
  await until('!!document.querySelector(\'[data-testid="community-body-toggle"]\') && !document.querySelector(\'[data-testid="community-body-toggle"]\').disabled', 'Inspector comunitario no se inicializó');
  await evaluate(`(async () => {
    document.querySelector('[data-testid="community-body-toggle"]').click(); await nextFrames();
    window.inspectedBodyManager = document.querySelector('[aria-label="Inspección 3D del modelo anatómico"]').__vueParentComponent.setupState.manager;
  })()`);
  await until('!!inspectedBodyManager.humanBody', 'No mostró cuerpo en inspector comunitario');
  await evaluate(`(() => {
    const profile = inspectedBodyManager.humanBody.userData.profile;
    if (profile.heightCm !== 165 || profile.weightKg !== 65) throw new Error('Inspector usa datos del espectador');
    inspectedBodyManager.setView('side');
  })()`);
  await capture('community-side');
  await evaluate(`(async () => {
    bodyCommunity.isViewerOpen = false; await nextFrames();
    testViewport.store.setModel(JSON.parse(beforeBodyMode));
    testViewport.store.showBodyContext = false;
    testViewport.store.clearAutosaveTimer();
    window.fetch = originalBodyFetch;
    await nextFrames();
  })()`);
  console.log('PASS: cuerpo local, campos cm/kg, referencias, perpendicularidad, detalle, cámaras, inspector flotante, fila/Ghost, ocho cuerpos en móvil e inspector comunitario');
}

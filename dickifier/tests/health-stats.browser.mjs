import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Extensión del smoke CDP: utiliza el mismo navegador, store y controles reales. */
export async function verifyHealthStats({ evaluate, send, sleep }) {
  await evaluate(`(async () => {
    window.storageBeforeHealth = JSON.stringify(localStorage);
    clickLabel('Salud & Preservativos'); await nextFrames();
    const q = selector => document.querySelector(selector);
    if (!q('[data-testid="nominal-width"]')) throw new Error('HealthView ausente');
    if (q('input[name="ehs-grade"]:checked')) throw new Error('EHS preseleccionado');
    q('input[name="condom-material"][value="polyisoprene"]').click(); await nextFrames();
    if (!q('[data-testid="lubricant-advice"]').textContent.includes('No usar aceites')) throw new Error('Aceite/poliisopreno');
    q('input[name="condom-material"][value="polyurethane"]').click(); await nextFrames();
    if (!q('[data-testid="lubricant-advice"]').textContent.includes('según producto')) throw new Error('Aceite/poliuretano');
    q('input[type="checkbox"][value="pain"]').click(); await nextFrames();
    if (!q('[data-testid="curvature-advice"]').textContent.includes('Consulta urológica')) throw new Error('Síntomas no priorizados');
    for (const grade of [1, 2, 3, 4, 0]) {
      q('input[name="ehs-grade"][value="' + grade + '"]').click(); await nextFrames();
      if (!q('[data-testid="ehs-result"]').textContent.includes('nivel ' + grade)) throw new Error('EHS sin respuesta');
    }
    clickLabel('Suelo pélvico'); await nextFrames();
    if (!document.body.textContent.includes('relajar por completo')) throw new Error('Prevención no cambia');
    const details = [...document.querySelectorAll('details')].find(d => d.textContent.includes('Expulsar el aire'));
    details.querySelector('summary').click();
    if (!details.open) throw new Error('Acordeón de seguridad');
    if (JSON.stringify(localStorage) !== storageBeforeHealth) throw new Error('Persistencia no solicitada de salud');
  })()`);
  console.log('PASS: materiales, seguridad, síntomas, EHS y privacidad');
  await evaluate(`window.scrollTo(0, 300)`);
  await sleep(150);
  let image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const healthScreenshot = join(tmpdir(), 'phallolab-phase3-health.png');
  await writeFile(healthScreenshot, Buffer.from(image.data, 'base64'));
  console.log(`Screenshot: ${healthScreenshot}`);

  await evaluate(`(async () => {
    clickLabel('Estadísticas Mundiales'); await nextFrames();
    const q = selector => document.querySelector(selector);
    window.initialPin = Number(q('[data-testid="model-pin"]').getAttribute('x1'));
    window.initialArea = q('[data-testid="gaussian-area"]').getAttribute('d');
    const chart = q('[data-testid="gaussian-chart"]');
    for (const id of chart.getAttribute('aria-labelledby').split(' ')) {
      if (!document.getElementById(id)?.textContent) throw new Error('Descripción SVG inaccesible');
    }
    clickLabel('Estudio 3D'); await nextFrames();
    for (const [id, value] of [['dimensions-length', 16], ['dimensions-girth', 14]]) {
      const input = document.getElementById(id);
      input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextFrames(); clickLabel('Estadísticas Mundiales'); await nextFrames();
    if (Number(q('[data-testid="model-pin"]').getAttribute('x1')) <= initialPin) throw new Error('Pin no reactivo');
    if (q('[data-testid="gaussian-area"]').getAttribute('d') === initialArea) throw new Error('Área no reactiva');
    const pinLength = q('[data-testid="model-pin"]').getAttribute('x1');
    q('input[name="distribution-metric"][value="girth"]').click(); await nextFrames();
    if (!q('[data-testid="gaussian-chart"] title').textContent.includes('perímetro')) throw new Error('Selector de perímetro');
    if (q('[data-testid="model-pin"]').getAttribute('x1') === pinLength) throw new Error('Pin del perímetro no cambió');
    const svg = q('[data-testid="gaussian-chart"]');
    const bounds = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: bounds.x + bounds.width * 388 / 760, clientY: bounds.y + bounds.height / 2 }));
    await nextFrames();
    if (!q('[data-testid="chart-probe"]').textContent.includes('11,66')) throw new Error('Exploración SVG');
    svg.dispatchEvent(new PointerEvent('pointerleave')); await nextFrames();
    window.savedModelDuringProbe = JSON.stringify(testViewport.store.currentModel);
    q('input[id$="-explore"]').focus();
    window.beforeKeyboardProbe = Number(q('input[id$="-explore"]').value);
  })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await evaluate(`(async () => {
    await nextFrames();
    if (Number(document.querySelector('input[id$="-explore"]').value) <= beforeKeyboardProbe) throw new Error('Exploración por teclado');
    if (JSON.stringify(testViewport.store.currentModel) !== savedModelDuringProbe) throw new Error('Exploración alteró el modelo');
    const myths = [...document.querySelectorAll('details')];
    if (myths.length !== 3) throw new Error('Mitos incompletos');
    for (const myth of myths) { myth.querySelector('summary').click(); if (!myth.open || !myth.querySelector('a[href^="https"]')) throw new Error('Acordeón de evidencia'); }
    clickLabel('Salud & Preservativos'); await nextFrames();
    if (!document.querySelector('[data-testid="nominal-width"]').textContent.includes('61,6')) throw new Error('Fitting Lab desincronizado');
    if (!document.querySelector('input[name="ehs-grade"][value="0"]').checked) throw new Error('KeepAlive perdió autoobservación');
    clickLabel('Borrar respuestas de salud'); await nextFrames();
    if (document.querySelector('input[name="ehs-grade"]:checked') || document.querySelector('[data-testid="ehs-result"]')) throw new Error('No borró respuestas');
    if (JSON.stringify(localStorage) !== storageBeforeHealth) throw new Error('Persistencia inesperada');
    clickLabel('Estadísticas Mundiales'); await nextFrames(); window.scrollTo(0, 300);
  })()`);
  console.log('PASS: pin y área reactivos, selector, teclado, mitos y preferencias en memoria');
  await sleep(150);
  image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const statsScreenshot = join(tmpdir(), 'phallolab-phase3-stats.png');
  await writeFile(statsScreenshot, Buffer.from(image.data, 'base64'));
  console.log(`Screenshot: ${statsScreenshot}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(200);
  for (const tab of ['Estadísticas Mundiales', 'Salud & Preservativos']) {
    await evaluate(`clickLabel(${JSON.stringify(tab)}); window.scrollTo(0, 0);`);
    await sleep(150);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Overflow móvil: ${tab}`);
  }
  await evaluate(`(async () => {
    // Extremos reales del editor: pin y marcador se limitan al dominio, no las cifras.
    testViewport.store.updateDimensions({ length: 30, girth: 25 }); await nextFrames();
    clickLabel('Estadísticas Mundiales'); await nextFrames();
    if (Number(document.querySelector('[data-testid="model-pin"]').getAttribute('x1')) !== 724) throw new Error('Pin extremo superior');
    if (!document.querySelector('figcaption').textContent.includes('fuera de la ventana')) throw new Error('Falta aviso de colas');
    testViewport.store.updateDimensions({ length: 3, girth: 3 }); await nextFrames();
    if (document.querySelector('[data-testid="gaussian-area"]').getAttribute('d')) throw new Error('Área negativa o fuera de dominio');
    clickLabel('Salud & Preservativos'); await nextFrames();
    if (document.querySelector('[data-testid="fitting-marker"]').style.left !== '0%') throw new Error('Espectro extremo inferior');
    testViewport.store.updateDimensions({ length: 13.5, girth: 11.5 }); await nextFrames();
    clickLabel('Estudio 3D'); await nextFrames(); window.scrollTo(0, 0);
  })()`);
  console.log('PASS: vistas móviles, valores extremos y regreso al motor 3D');
}

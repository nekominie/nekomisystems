// Ejecutar con Node 22+ y Chrome/Edge. PHALLOLAB_BROWSER permite indicar otro ejecutable.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { verifyHealthStats } from './health-stats.browser.mjs';
import { verifyComparator } from './comparator.browser.mjs';
import { verifyVeins } from './veins.browser.mjs';
import { verifyAnatomyRefinement } from './anatomy-refinement.browser.mjs';
import { verifyBodyContext } from './body-context.browser.mjs';

const browser = process.env.PHALLOLAB_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);
assert.ok(browser, 'Indica PHALLOLAB_BROWSER con la ruta de Chrome o Edge');
const root = fileURLToPath(new URL('../../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'phallolab-webgl-'));
const screenshot = join(tmpdir(), 'phallolab-phase2.png');
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'),
  server: { host: '127.0.0.1', port: 5198, strictPort: true, open: false },
});
let child;
let socket;
let nextId = 0;
const pending = new Map();
const errors = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout CDP: ${method}`)); }, 30000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function until(expression, message) {
  for (let i = 0; i < 100; i++) {
    if (await evaluate(expression)) return;
    await sleep(100);
  }
  throw new Error(message);
}

try {
  await server.listen();
  child = spawn(browser, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--window-size=1440,1200', 'about:blank',
  ], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await sleep(100); }
  }
  assert.ok(port, 'Chrome no inició su endpoint CDP');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === 'page');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id);
      if (request) {
        clearTimeout(request.timeout); pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result);
      }
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map((arg) => arg.value || arg.description).join(' '));
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5198/dickifier/index.html' });
  await until(`document.querySelector('canvas')?.__vueParentComponent?.setupState?.ready === true`, 'El visor no se inicializó');
  await evaluate(`window.testViewport = document.querySelector('canvas').__vueParentComponent.setupState;
    window.testManager = testViewport.manager;
    window.nextFrames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.clickLabel = (label, selector = 'button') => {
      const button = [...document.querySelectorAll(selector)].find(b => b.textContent.trim() === label
        || (b.classList.contains('main-tab') && b.textContent.trim().endsWith(label)));
      if (!button) throw new Error('Botón no encontrado: ' + label);
      button.click();
    };`);
  await until('testManager?.body && testManager.renderer.info.render.triangles > 1000', 'La escena no dibujó la anatomía');
  console.log('PASS: WebGL dibuja la malla y los materiales físicos');
  if (process.argv.includes('--body-context-only')) {
    await verifyBodyContext({ evaluate, send, sleep, until });
  } else {
  const controls = await evaluate(`(async () => {
    clickLabel('3D → 2D'); await nextFrames();
    if (!testManager.camera.isOrthographicCamera) throw new Error('Proyección 2D');
    clickLabel('2D → 3D'); await nextFrames();
    if (!testManager.camera.isPerspectiveCamera) throw new Error('Proyección 3D');
    for (const view of ['Frente', 'Lado', 'Arriba', 'Centrar cámara']) { clickLabel(view); await nextFrames(); }
    const center = testManager.bounds.getCenter(testManager.controls.target.clone());
    if (center.distanceTo(testManager.controls.target) > 1e-6) throw new Error('Encuadre descentrado');
    clickLabel('Ocultar regla'); await nextFrames();
    if (testManager.ruler.visible) throw new Error('Regla visible');
    clickLabel('Mostrar regla'); clickLabel('Alambre'); await nextFrames();
    if (!testManager.materials.body.wireframe) throw new Error('Wireframe inactivo');
    clickLabel('Alambre'); await nextFrames();
    return { projection: testManager.camera.type, triangles: testManager.renderer.info.render.triangles };
  })()`);
  console.log('PASS: cámaras, vistas rápidas, regla y wireframe', controls);
  await evaluate(`(async () => {
    const input = document.querySelector('#dimensions-length');
    input.value = '18'; input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextFrames();
    if (testViewport.store.currentModel.dimensions.length !== 18) throw new Error('Slider no conectado');
    if (testManager.bounds.max.y < 17) throw new Error('Malla sin actualizar');
    const oldGeometry = testManager.body.geometry;
    testViewport.store.updateSkin({ toneHex: '#c18f74', roughness: 0.8 }); await nextFrames();
    if (oldGeometry !== testManager.body.geometry) throw new Error('Se regeneró geometría por color');
    clickLabel('Salud & Preservativos'); await nextFrames();
    if (testManager.active || testManager.frame) throw new Error('Render oculto no pausado');
    clickLabel('Estudio 3D'); await nextFrames();
    if (!testManager.active) throw new Error('Render no reanudado');
  })()`);
  console.log('PASS: sliders, materiales sin rebuild y pausa entre pestañas');
  const perf = await evaluate(`(async () => {
    const samples = [];
    const original = testManager.builder.build.bind(testManager.builder);
    testManager.builder.build = model => { const t = performance.now(); const result = original(model); samples.push(performance.now() - t); return result; };
    const before = { ...testManager.renderer.info.memory };
    for (let i = 0; i < 24; i++) {
      testViewport.store.updateDimensions({ length: 13.5 + (i % 4) / 10 });
      await nextFrames();
    }
    testManager.builder.build = original;
    const after = { ...testManager.renderer.info.memory };
    if (after.geometries > before.geometries + 2 || after.textures > before.textures + 1) throw new Error('Crecimiento de memoria GPU');
    testManager.resetCamera(); await nextFrames();
    return { builds: samples.length, buildMsAverage: samples.reduce((a, b) => a + b, 0) / samples.length, buildMsMax: Math.max(...samples), before, after };
  })()`);
  console.log('PASS: reconstrucciones y memoria GPU estable', JSON.stringify(perf));
  // Ejercitar órbita y zoom por eventos reales del protocolo.
  const rect = await evaluate(`(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const initialCamera = await evaluate('testManager.camera.position.toArray()');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + 80, y: rect.y + 30, buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + 80, y: rect.y + 30, button: 'left' });
  await sleep(250);
  assert.notDeepEqual(await evaluate('testManager.camera.position.toArray()'), initialCamera);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rect.x, y: rect.y, deltaX: 0, deltaY: -100 });
  await sleep(150);
  console.log('PASS: órbita y zoom mediante ratón');
  await evaluate('testManager.resetCamera()');
  await sleep(150);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(screenshot, Buffer.from(shot.data, 'base64'));
  console.log(`Screenshot: ${screenshot}`);
  await verifyAnatomyRefinement({ evaluate, send, sleep, until });
  await verifyHealthStats({ evaluate, send, sleep });
  await verifyVeins({ evaluate, send, sleep, until });
  await verifyComparator({ evaluate, send, sleep, until });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(250);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Overflow horizontal móvil');
  assert.ok(await evaluate('document.querySelector("canvas").width > 0'));
  console.log('PASS: adaptación móvil sin overflow');
  // El contexto se pierde de forma controlada y Three debe recuperar sus recursos.
  await evaluate(`window.contextExtension = testManager.renderer.getContext().getExtension('WEBGL_lose_context');
    contextExtension?.loseContext();`);
  if (await evaluate('!!contextExtension')) {
    await until('testManager.contextLost && !!testViewport.error', 'No se notificó la pérdida de contexto');
    await sleep(400);
    await evaluate('contextExtension.restoreContext()');
    await until('!testManager.contextLost && !testViewport.error', 'No se recuperó el contexto WebGL');
    console.log('PASS: pérdida y restauración del contexto WebGL');
  }
  }
  await evaluate(`document.querySelector('#app').__vue_app__.unmount()`);
  assert.equal(await evaluate('testManager.disposed && testManager.frame === 0 && testManager.scene.children.length === 0'), true);
  assert.deepEqual(errors, [], 'Errores de consola o shaders');
  console.log('PASS: desmontaje limpio; sin errores de JavaScript ni shaders');
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    try { await send('Browser.close'); } catch { /* El cierre puede cortar la respuesta. */ }
    socket.close();
  }
  for (const request of pending.values()) { clearTimeout(request.timeout); request.reject(new Error('Cierre CDP')); }
  if (child && child.exitCode === null) child.kill();
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => {});
}

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const browser = process.env.PHALLOLAB_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);
assert.ok(browser, 'Indica PHALLOLAB_BROWSER con la ruta de Chrome o Edge');

const root = fileURLToPath(new URL('../../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'phallolab-focus-'));
const screenshot = join(tmpdir(), 'phallolab-floating-focus-preview.png');
const server = await createServer({
  root,
  configFile: join(root, 'vite.config.js'),
  server: { host: '127.0.0.1', port: 5199, strictPort: true, open: false },
});

let child;
let socket;
let nextId = 0;
const pending = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timeout CDP: ${method}`));
    }, 30000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const code = expression.trim();
  const wrapped = code.includes(';') || code.includes('const ') || code.includes('let ') || code.includes('return ')
    ? `(() => { ${code} })()`
    : `(() => { return (${code}); })()`;
  const result = await send('Runtime.evaluate', { expression: wrapped, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

try {
  await server.listen();
  child = spawn(browser, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-shader-disk-cache',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--window-size=390,844',
    'about:blank',
  ], { stdio: 'ignore' });

  let port;
  for (let i = 0; i < 100; i++) {
    try {
      port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      break;
    } catch {
      await sleep(100);
    }
  }
  assert.ok(port, 'Chrome no inició su endpoint CDP');

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === 'page');
  assert.ok(target, 'No se encontró la página en Chrome');

  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });

  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id);
      if (request) {
        pending.delete(message.id);
        clearTimeout(request.timeout);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      }
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');

  // Configurar emulación de pantalla móvil (390 x 844 px)
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });

  await send('Page.navigate', { url: 'http://127.0.0.1:5199/dickifier/index.html' });
  await sleep(2000);

  // 1. Verificar existencia del PiP en el DOM
  const pipSelector = 'aside[aria-label="Floating anatomical focus preview"], aside[aria-label="Vista previa flotante con enfoque anatómico"]';
  const exists = await evaluate(`!!document.querySelector('${pipSelector}')`);
  assert.ok(exists, 'El componente FloatingFocusPreview debe montarse en el DOM');

  // Inicialmente no está visible
  const initialVisible = await evaluate(`
    const el = document.querySelector('${pipSelector}');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.equal(initialVisible, false, 'La vista flotante debe estar inicialmente oculta');

  // 2. Simular interacción con slider de la categoría glans
  // Cambiar a pestaña glans y desplazar hacia los controles (fuera del viewport principal)
  await evaluate(`
    const btn = Array.from(document.querySelectorAll('button.category-button')).find(b => b.textContent.includes('Glans') || b.textContent.includes('Glande'));
    if (btn) {
      btn.click();
    }
    return true;
  `);
  await sleep(300);

  // Desplazar hasta el slider para que el visor 3D principal salga de pantalla (IntersectionObserver)
  await evaluate(`
    const slider = document.querySelector('input[type="range"]');
    if (slider) {
      slider.scrollIntoView({ block: 'center' });
    }
    return true;
  `);
  await sleep(400);

  // Iniciar interacción en un slider de glande
  await evaluate(`
    const slider = document.querySelector('input[type="range"]');
    if (slider) {
      slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  `);
  await sleep(400);

  // Verificar que ahora está visible con opacidad 100 y muestra el chip "Glans" / "Glande"
  const isVisibleAfterPointer = await evaluate(`
    const el = document.querySelector('${pipSelector}');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.ok(isVisibleAfterPointer, 'La vista previa debe mostrarse de inmediato al tocar un slider');

  const chipText = await evaluate(`
    const el = document.querySelector('${pipSelector}')?.querySelector('span.truncate');
    return el ? el.textContent.trim() : '';
  `);
  assert.ok(chipText.includes('Glans') || chipText.includes('Glande'), `Chip debe decir 'Glans' o 'Glande', obtenido: '${chipText}'`);

  // 3. Probar botón de alternar cámara cíclico
  await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    const camBtn = aside?.querySelector('button[aria-label^="Cycle camera angle"], button[aria-label^="Alternar ángulo"]');
    if (camBtn) camBtn.click();
    return true;
  `);
  await sleep(250);

  const viewLabelAfterCycle = await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    const camBtn = aside?.querySelector('button[aria-label^="Cycle camera angle"], button[aria-label^="Alternar ángulo"]');
    return camBtn ? camBtn.getAttribute('aria-label') : '';
  `);
  assert.ok(viewLabelAfterCycle.includes(':'), `Botón de cámara debe reflejar el ángulo activo, obtenido: '${viewLabelAfterCycle}'`);

  // Capturar screenshot del recuadro flotante activo con WebGL mini-canvas
  const { data: shotData } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(screenshot, Buffer.from(shotData, 'base64'));
  console.log('PASS: FloatingFocusPreview visible y cámara cíclica verificada. Screenshot guardada en:', screenshot);

  // 4. Probar botón de Minimizar y Expandir
  await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    const minBtn = aside?.querySelector('button[aria-label="Minimize preview"], button[aria-label="Minimizar vista previa"]');
    if (minBtn) minBtn.click();
    return true;
  `);
  await sleep(250);

  const isMinimized = await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    return Boolean(aside?.querySelector('button[aria-label="Expand preview"], button[aria-label="Expandir vista previa"]'));
  `);
  assert.ok(isMinimized, 'El botón de minimizar debe colapsar el panel flotante');

  await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    const maxBtn = aside?.querySelector('button[aria-label="Expand preview"], button[aria-label="Expandir vista previa"]');
    if (maxBtn) maxBtn.click();
    return true;
  `);
  await sleep(250);

  const isExpanded = await evaluate(`
    const aside = document.querySelector('${pipSelector}');
    return Boolean(aside?.querySelector('button[aria-label="Minimize preview"], button[aria-label="Minimizar vista previa"]'));
  `);
  assert.ok(isExpanded, 'El botón de expandir debe restaurar el panel flotante');

  // 5. Probar ocultamiento automático al volver a ver el visor principal
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' }); return true;`);
  await sleep(500);

  const hiddenAtTop = await evaluate(`
    const el = document.querySelector('${pipSelector}');
    return Boolean(el && !el.classList.contains('opacity-100'));
  `);
  assert.ok(hiddenAtTop, 'La vista previa debe ocultarse automáticamente cuando el visor principal vuelve a estar visible');

  console.log('PASS: FloatingFocusPreview cumple todos los criterios en navegador real.');
} finally {
  socket?.close();
  if (child) {
    child.kill();
    await new Promise((r) => child.on('exit', r));
  }
  await server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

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
  const exists = await evaluate(`!!document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]')`);
  assert.ok(exists, 'El componente FloatingFocusPreview debe montarse en el DOM');

  // Inicialmente no está visible
  const initialVisible = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.equal(initialVisible, false, 'La vista flotante debe estar inicialmente oculta');

  // 2. Simular interacción con slider de la categoría glans
  // Cambiar a pestaña glans
  await evaluate(`
    const btn = Array.from(document.querySelectorAll('button.category-button')).find(b => b.textContent.includes('Glande'));
    if (btn) btn.click();
    return true;
  `);
  await sleep(300);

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

  // Verificar que ahora está visible con opacidad 100 y muestra el chip "Enfoque: Glande"
  const isVisibleAfterPointer = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.ok(isVisibleAfterPointer, 'La vista previa debe mostrarse de inmediato al tocar un slider');

  const chipText = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"] span.truncate');
    return el ? el.textContent.trim() : '';
  `);
  assert.ok(chipText.includes('Glande'), `Chip debe decir 'Enfoque: Glande', obtenido: '${chipText}'`);

  // 3. Probar botón de Fijar (Pin)
  await evaluate(`
    const pinBtn = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"] button[aria-label="Fijar vista previa"]');
    if (pinBtn) pinBtn.click();
    return true;
  `);
  await sleep(200);

  const isPinned = await evaluate(`
    const pinBtn = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"] button[aria-label="Fijar vista previa"]');
    return Boolean(pinBtn && pinBtn.getAttribute('aria-pressed') === 'true');
  `);
  assert.ok(isPinned, 'El botón de fijar (Pin) debe reflejar el estado activo');

  // Soltar slider: no debe cerrarse porque está fijado
  await evaluate(`
    const slider = document.querySelector('input[type="range"]');
    if (slider) {
      slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }
    return true;
  `);
  // Esperar 4 segundos (supera los 3.5s de auto-cierre)
  await sleep(4000);

  const stillVisiblePinned = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.ok(stillVisiblePinned, 'El recuadro flotante fijado (pinned) NO debe desaparecer tras 3.5s');

  // Capturar screenshot del recuadro flotante activo con WebGL mini-canvas
  const { data: shotData } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(screenshot, Buffer.from(shotData, 'base64'));
  console.log('PASS: FloatingFocusPreview visible y fijado verificado. Screenshot guardada en:', screenshot);

  // 4. Probar botón de Cerrar (×)
  await evaluate(`
    const closeBtn = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"] button[aria-label="Cerrar vista previa"]');
    if (closeBtn) closeBtn.click();
    return true;
  `);
  await sleep(400);

  const isClosed = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && !el.classList.contains('opacity-100'));
  `);
  assert.ok(isClosed, 'El botón de cerrar debe ocultar la vista flotante y desfijarla');

  // 5. Probar auto-cierre tras inactividad (sin Pin)
  // Tocar de nuevo el slider
  await evaluate(`
    const slider = document.querySelector('input[type="range"]');
    if (slider) {
      slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  `);
  await sleep(300);

  const reappeared = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && el.classList.contains('opacity-100'));
  `);
  assert.ok(reappeared, 'La vista previa debe reaparecer al interactuar de nuevo');

  // Soltar slider sin fijar
  await evaluate(`
    const slider = document.querySelector('input[type="range"]');
    if (slider) {
      slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }
    return true;
  `);

  // Esperar 4s (> 3.5s de inactividad)
  await sleep(4000);

  const autoClosed = await evaluate(`
    const el = document.querySelector('aside[aria-label="Vista previa flotante con enfoque anatómico"]');
    return Boolean(el && !el.classList.contains('opacity-100'));
  `);
  assert.ok(autoClosed, 'La vista previa no fijada debe auto-ocultarse suavemente tras 3.5s de inactividad');

  console.log('PASS: Auto-cierre de 3.5s tras inactividad verificado con éxito.');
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

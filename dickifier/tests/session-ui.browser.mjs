// Run with Node 22+ and Chrome/Edge; no backend API is contacted.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const browser = process.env.PHALLOLAB_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);
assert.ok(browser, 'Set PHALLOLAB_BROWSER to Chrome/Edge');
const root = fileURLToPath(new URL('../../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'dickifier-session-ui-'));
const server = await createServer({ root, configFile: join(root, 'vite.config.js'),
  server: { host: '127.0.0.1', port: 5199, strictPort: true, open: false } });
let child, socket, nextId = 0;
const pending = new Map();
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 30000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function until(expression) {
  for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); }
  throw new Error(`UI timeout: ${expression}`);
}
try {
  await server.listen();
  child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(100); }
  }
  assert.ok(port, 'Browser CDP did not start');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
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
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.setItem('dickifier_lang', 'en');
    localStorage.setItem('dickifier_jwt', 'old-persisted-token');
    window.apiCalls = []; window.unexpectedApi = [];
    window.mockLoggedIn = false; window.forceVote401 = false;
    const nativeFetch = window.fetch;
    const auth = () => ({ token: 'memory-token-' + apiCalls.length,
      user: { id: 'u1', username: 'TestUser' }, expiresAt: '2030-01-01T00:00:00Z' });
    window.fetch = async (url, init = {}) => {
      const path = String(url);
      if (!path.includes('/api/dickifier/')) return nativeFetch(url, init);
      apiCalls.push({ path, method: init.method || 'GET', credentials: init.credentials });
      const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
      if (path.endsWith('/auth/refresh')) return response(mockLoggedIn ? auth() : {}, mockLoggedIn ? 200 : 401);
      if (path.endsWith('/auth/login') || path.endsWith('/auth/register')) { mockLoggedIn = true; return response(auth()); }
      if (path.endsWith('/auth/logout')) { mockLoggedIn = false; return new Response(null, { status: 204 }); }
      if (path.endsWith('/auth/me')) return response({ user: auth().user, workspaceDraft: null, workspaceDraftUpdatedAt: null, models: [] });
      const summary = { id: 'cloud-model', shortCode: 'DK-TEST', name: 'UI fixture', status: 'registered',
        lengthCm: 16, girthCm: 12, volumeCm3: 180, curvatureDirection: 'straight', curvatureDegrees: 0,
        upvotesCount: 0, viewsCount: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
      if (path.includes('/auth/models?')) return response({ items: [summary], total: 1, page: 1, pageSize: 20, totalPages: 1 });
      if (path.endsWith('/capabilities')) return response({ anonymousPublishingEnabled: false, maxRequestBodyBytes: 8388608, maxTextureCharacters: 3000000 });
      if (path.endsWith('/auth/workspace')) return response({});
      if (path.endsWith('/stats/global')) return response({ totalModels: 1, registeredModels: 1, anonymousModels: 0,
        meanLengthCm: 16, stdDevLengthCm: 0, meanGirthCm: 12, stdDevGirthCm: 0, percentiles: { p50Length: 16, p50Girth: 12 } });
      if (path.includes('/models?')) return response({ items: [summary], total: 1, page: 1, pageSize: 12, totalPages: 1 });
      if (path.endsWith('/view')) return new Response(null, { status: 204 });
      if (path.endsWith('/vote')) {
        if (forceVote401) { forceVote401 = false; return response({}, 401); }
        return response({ upvotesCount: 1 });
      }
      if (path.endsWith('/models/cloud-model')) {
        const { DEFAULT_ANATOMY } = await import('/dickifier/src/config/anatomy.ts');
        return response({ ...summary, anatomyPayload: { ...DEFAULT_ANATOMY, id: summary.id,
          name: summary.name, createdAt: summary.createdAt, updatedAt: summary.updatedAt } });
      }
      unexpectedApi.push(path);
      return response({}, 500);
    };
  ` });
  await send('Page.navigate', { url: 'http://127.0.0.1:5199/dickifier/index.html' });
  await until(`!!document.querySelector('.studio-shell')`);
  await evaluate(`window.appState = document.querySelector('.studio-shell').__vueParentComponent.setupState`);
  await until(`!appState.authStore.isCheckingSession`);
  assert.equal(await evaluate(`localStorage.getItem('dickifier_jwt')`), null);
  await evaluate(`appState.authStore.openPublishModal()`);
  await until(`!!document.querySelector('dialog[open]')`);
  assert.equal(await evaluate(`document.querySelector('button[disabled][class*="min-w-36"]') !== null`), true);
  assert.match(await evaluate(`document.querySelector('dialog').textContent`), /Sign in to publish/);
  await evaluate(`appState.authStore.closePublishModal(); appState.authStore.openAuthModal()`);
  await until(`!!document.querySelector('#auth-password')`);
  assert.equal(await evaluate(`document.querySelector('#auth-password').minLength`), 1);
  await evaluate(`(() => {
    const dialog = document.querySelector('#auth-password').closest('dialog');
    [...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === 'Register Account').click();
  })()`);
  await until(`document.querySelector('#auth-password').minLength === 12`);
  assert.equal(await evaluate(`document.querySelector('#auth-password').maxLength`), 128);
  await evaluate(`(() => {
    const dialog = document.querySelector('#auth-password').closest('dialog');
    [...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === 'Sign In' || button.textContent.trim() === 'Sign in' || button.textContent.trim() === 'Log In' || button.textContent.trim() === 'Login').click();
  })()`);
  await until(`document.querySelector('#auth-password').minLength === 1`);
  await evaluate(`(() => {
    for (const [id,value] of [['auth-username','TestUser'],['auth-password','old']]) {
      const input = document.getElementById(id); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.querySelector('#auth-password').closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await until(`appState.authStore.isAuthenticated && !appState.authStore.isCheckingSession`);
  assert.equal(await evaluate(`localStorage.getItem('dickifier_jwt')`), null);
  assert.equal(await evaluate(`apiCalls.some(call => /\\/models\\/cloud-model$/.test(call.path))`), false);
  await evaluate(`appState.store.activeTab = 'community'`);
  await until(`!!document.querySelector('[data-thumbnail-id]')`);
  await until(`apiCalls.some(call => /\\/models\\/cloud-model$/.test(call.path))`);
  assert.equal(await evaluate(`apiCalls.some(call => call.path.endsWith('/view'))`), false);
  await evaluate(`document.querySelector('[data-thumbnail-id] [role="button"]').click()`);
  await until(`apiCalls.some(call => call.path.endsWith('/view'))`);
  await evaluate(`window.forceVote401 = true; window.refreshBeforeVote = apiCalls.filter(call => call.path.endsWith('/refresh')).length;
    document.querySelector('[data-thumbnail-id] button[title]').click()`);
  await until(`apiCalls.filter(call => call.path.endsWith('/vote')).length === 2`);
  assert.equal(await evaluate(`apiCalls.filter(call => call.path.endsWith('/refresh')).length - refreshBeforeVote`), 1);
  await evaluate(`appState.authStore.logout()`);
  await until(`!appState.authStore.isAuthenticated`);
  assert.equal(await evaluate(`apiCalls.filter(call => call.path.includes('/auth/')).every(call => call.credentials === 'same-origin')`), true);
  assert.deepEqual(await evaluate('unexpectedApi'), []);
  assert.deepEqual(errors, []);
  console.log('PASS: UI login/register, memory-only token, cookie refresh/replay, lite library, lazy thumbnails, explicit view, logout; all APIs mocked.');
} finally {
  socket?.close();
  for (const request of pending.values()) clearTimeout(request.timeout);
  if (child && child.exitCode === null) child.kill();
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

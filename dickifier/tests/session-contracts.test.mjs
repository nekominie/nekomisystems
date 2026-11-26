import assert from 'node:assert/strict';
import { beforeEach, afterEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';

const root = fileURLToPath(new URL('../../', import.meta.url));
const compiled = await build({
  stdin: { contents: `
    export * from './dickifier/src/services/api.ts';
    export * from './dickifier/src/services/communityApi.ts';
    export * from './dickifier/src/stores/useAuthStore.ts';
    export * from './dickifier/src/stores/useDickifierStore.ts';
    export * from './dickifier/src/utils/communityModel.ts';
    export { createPinia, setActivePinia } from 'pinia';
  `, resolveDir: root, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const originalFetch = globalThis.fetch;
const auth = token => ({ token, user: { id: 'u1', username: 'User' }, expiresAt: '2030-01-01T00:00:00Z' });
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
let storage;
let currentSession;
let unsubscribe;
beforeEach(async () => {
  storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  globalThis.fetch = async () => new Response(null, { status: 204 });
  await api.endSession();
  api.setActivePinia(api.createPinia());
  unsubscribe = api.subscribeSession(value => { currentSession = value; });
  // A missing mock must never fall back to an actual API.
  globalThis.fetch = async url => { throw new Error(`Unexpected API request: ${url}`); };
});
afterEach(() => { api.useDickifierStore().clearAutosaveTimer(); unsubscribe(); globalThis.fetch = originalFetch; });

test('noJWTLS: deletes legacy credentials, never reads them as a session, preserves local models', async () => {
  storage.set('dickifier_jwt', 'legacy');
  storage.set('dickifier_user', '{"id":"stale"}');
  storage.set('local-library', 'untouched');
  const store = api.useAuthStore();
  assert.equal(store.token, null);
  assert.equal(storage.has('dickifier_jwt'), false);
  assert.equal(storage.has('dickifier_user'), false);
  globalThis.fetch = async () => json(auth('memory-only'));
  await api.authenticate('login', { username: 'old', password: 'short' });
  assert.equal(store.token, 'memory-only');
  assert.equal([...storage.values()].includes('memory-only'), false);
  assert.equal(storage.get('local-library'), 'untouched');
});

test('refresh is single-flight and uses same-origin cookies', async () => {
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/dickifier/auth/refresh');
    assert.equal(init.credentials, 'same-origin');
    calls++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return json(auth('renewed'));
  };
  const values = await Promise.all(Array.from({ length: 10 }, () => api.refreshSession()));
  assert.equal(calls, 1);
  assert.ok(values.every(value => value.token === 'renewed'));
});

test('401 concurrent requests share one refresh, replay once with the new token', async () => {
  globalThis.fetch = async () => json(auth('old'));
  await api.authenticate('login', { username: 'u', password: 'old' });
  let refreshes = 0, attempts = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh')) {
      refreshes++;
      await new Promise(resolve => setTimeout(resolve, 10));
      return json(auth('new'));
    }
    attempts++;
    assert.equal(init.credentials, 'same-origin');
    return init.headers.get('Authorization') === 'Bearer new' ? json({ ok: true }) : json({}, 401);
  };
  await Promise.all([api.apiRequest('/api/dickifier/auth/me', {}, true), api.apiRequest('/api/dickifier/auth/me', {}, true)]);
  assert.equal(refreshes, 1);
  assert.equal(attempts, 4);
});

test('second 401 ends session without a refresh loop; 403/413/429 are not retried', async () => {
  globalThis.fetch = async () => json(auth('old'));
  await api.authenticate('login', { username: 'u', password: 'old' });
  let calls = 0;
  globalThis.fetch = async url => { calls++; return url.endsWith('/refresh') ? json(auth('new')) : json({}, 401); };
  await assert.rejects(api.apiRequest('/api/dickifier/auth/me', {}, true), error => error.status === 401);
  assert.equal(calls, 3);
  assert.equal(currentSession, null);
  for (const status of [403, 413, 429]) {
    calls = 0;
    globalThis.fetch = async () => { calls++; return json({}, status, { 'Retry-After': '30' }); };
    await assert.rejects(api.apiRequest('/api/dickifier/models'), error => error.status === status);
    assert.equal(calls, 1);
  }
});

test('network failures and forbidden refresh keep the session; logout is server-side', async () => {
  globalThis.fetch = async () => json(auth('keep'));
  await api.authenticate('login', { username: 'u', password: 'old' });
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(api.refreshSession());
  await assert.rejects(api.endSession());
  assert.equal(currentSession.token, 'keep');
  globalThis.fetch = async () => json({}, 403);
  await assert.rejects(api.refreshSession());
  assert.equal(currentSession.token, 'keep');
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/dickifier/auth/logout');
    assert.equal(init.credentials, 'same-origin');
    return new Response(null, { status: 204 });
  };
  await api.endSession();
  assert.equal(currentSession, null);
});

test('register enforces 12..128 while login accepts existing short passwords', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return json(auth('ok')); };
  for (const password of ['short', 'x'.repeat(129)]) await assert.rejects(api.authenticate('register', { username: 'u', password }));
  assert.equal(calls, 0);
  await api.authenticate('register', { username: 'u', password: 'x'.repeat(12) });
  await api.authenticate('login', { username: 'u', password: 'old' });
  assert.equal(calls, 2);
});

test('lite session and paged library never trigger detail downloads or overwrite local library', async () => {
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(url);
    if (url.endsWith('/refresh')) return json(auth('ok'));
    if (url.endsWith('/me')) return json({ user: auth('').user, workspaceDraft: null, workspaceDraftUpdatedAt: null, models: [] });
    if (url.includes('/auth/models?')) return json({ items: [{ id: url.includes('page=2') ? 'm2' : 'm1', anatomyPayload: null }], page: url.includes('page=2') ? 2 : 1, pageSize: 20, total: 21, totalPages: 2 });
    throw new Error('Unexpected download');
  };
  const store = api.useAuthStore();
  await store.checkSession();
  assert.equal(store.userModels.length, 1);
  assert.equal(store.userModels[0].anatomyPayload, null);
  await store.loadUserModels(2);
  assert.equal(store.userModels[0].id, 'm2');
  assert.equal(store.canEditCommunityModel('m1'), true);
  await api.useDickifierStore().syncUserCloudModels();
  assert.equal(requests.length, 4);
  assert.equal(storage.has(api.STORAGE_KEY), false);
});

test('public list accepts absent/null geometry without inventing a model', async () => {
  globalThis.fetch = async () => json({ items: [{ id: 'a', anatomyPayload: null }, { id: 'b' }], total: 2, page: 1, pageSize: 20, totalPages: 1 });
  const page = await api.listModels(new URLSearchParams({ page: '1', pageSize: '20' }));
  assert.equal(page.items.length, 2);
  for (const item of page.items) assert.throws(() => api.buildModelFromDetail(item), /geometry/);
});

test('detail loader bounds concurrency and cache entries, cancels obsolete requests', async () => {
  const loader = new api.DetailLoader(3, 2, 100000);
  let active = 0, max = 0, calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++; active++; max = Math.max(max, active);
    await new Promise(resolve => setTimeout(resolve, 10));
    active--;
    init.signal?.throwIfAborted();
    return json({ id: url.split('/').pop(), anatomyPayload: { dimensions: { length: 15 } } });
  };
  await Promise.all(['a', 'b', 'c', 'd', 'e'].map(id => loader.load(id)));
  assert.equal(max, 3);
  await loader.load('e');
  assert.equal(calls, 5);
  await loader.load('a');
  assert.equal(calls, 6);
  const controller = new AbortController();
  const obsolete = loader.load('obsolete', controller.signal);
  controller.abort();
  await assert.rejects(obsolete, error => error.name === 'AbortError');
  globalThis.fetch = async () => json({ id: 'missing', anatomyPayload: null });
  await assert.rejects(loader.load('missing'), /geometry/);
});

test('capabilities defaults are fail-closed and view writes are explicit, best-effort', async () => {
  assert.equal(api.SAFE_CAPABILITIES.anonymousPublishingEnabled, false);
  assert.equal(api.SAFE_CAPABILITIES.maxRequestBodyBytes, 8388608);
  globalThis.fetch = async () => json(api.SAFE_CAPABILITIES);
  assert.deepEqual(await api.getCapabilities(), api.SAFE_CAPABILITIES);
  let request;
  globalThis.fetch = async (url, init) => { request = [url, init.method]; return json({}, 429); };
  api.recordModelView('x');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(request, ['/api/dickifier/models/x/view', 'POST']);
});

test('UI components compile and expose safe session/publishing/detail controls', async () => {
  for (const name of ['AuthModal', 'PublishModelModal', 'CommunityView', 'ComparatorView', 'ModelIdBadge', 'CommunityModelViewerModal']) {
    const source = await readFile(`${root}/dickifier/src/components/${name}.vue`, 'utf8');
    const { descriptor, errors } = parse(source);
    assert.deepEqual(errors, []);
    compileScript(descriptor, { id: name });
    assert.deepEqual(compileTemplate({ id: name, source: descriptor.template.content, filename: `${name}.vue` }).errors, []);
    assert.equal(/await fetch\(/.test(source), false, `${name} bypasses authenticated transport`);
    assert.equal(/query\.set\('token'/.test(source), false);
  }
  const authUI = await readFile(`${root}/dickifier/src/components/AuthModal.vue`, 'utf8');
  assert.match(authUI, /register' \? 12 : 1/);
  const publishUI = await readFile(`${root}/dickifier/src/components/PublishModelModal.vue`, 'utf8');
  assert.match(publishUI, /:disabled="busy \|\| requiresLogin"/);
  const communityUI = await readFile(`${root}/dickifier/src/components/CommunityView.vue`, 'utf8');
  assert.match(communityUI, /IntersectionObserver/);
  assert.match(communityUI, /revision !== pageRevision/);
  assert.match(communityUI, /recordModelView\(summary.id\)/);
});

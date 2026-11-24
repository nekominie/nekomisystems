import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Mock minimal DOM environment for node testing
if (!globalThis.window) {
  globalThis.window = {
    matchMedia: (query) => ({
      matches: query.includes('dark'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

if (!globalThis.navigator) {
  globalThis.navigator = { language: 'es-ES' };
}

const mockStorage = new Map();
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (key) => mockStorage.get(key) ?? null,
    setItem: (key, val) => mockStorage.set(key, String(val)),
    removeItem: (key) => mockStorage.delete(key),
    clear: () => mockStorage.clear(),
  };
}

const mockClassList = new Set(['dark']);
if (!globalThis.document) {
  globalThis.document = {
    createElement: () => ({ setAttribute: () => {}, style: {} }),
    createElementNS: () => ({ setAttribute: () => {}, style: {} }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    documentElement: {
      classList: {
        add: (cls) => mockClassList.add(cls),
        remove: (cls) => mockClassList.delete(cls),
        toggle: (cls, force) => {
          if (force !== undefined) {
            if (force) mockClassList.add(cls);
            else mockClassList.delete(cls);
            return force;
          }
          if (mockClassList.has(cls)) {
            mockClassList.delete(cls);
            return false;
          }
          mockClassList.add(cls);
          return true;
        },
        contains: (cls) => mockClassList.has(cls),
      },
      style: {},
      lang: 'es',
    },
  };
}

const tempFile = path.join(root, 'dickifier', 'tests', '.temp-theme-bundle.mjs');

await build({
  stdin: {
    contents: `
      export * from './dickifier/src/stores/useThemeStore.ts';
      export * from './dickifier/src/stores/useI18nStore.ts';
      export * from './dickifier/src/three/LightingRig.ts';
      export { es } from './dickifier/src/locales/es.ts';
      export { en } from './dickifier/src/locales/en.ts';
      export { createPinia, setActivePinia } from 'pinia';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  outfile: tempFile,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

let modules;
try {
  modules = await import(`file://${tempFile.replace(/\\/g, '/')}`);
} catch (err) {
  console.error('Import error:', err);
  throw err;
} finally {
  try {
    fs.unlinkSync(tempFile);
  } catch {}
}

const {
  useThemeStore,
  useI18nStore,
  LightingRig,
  createPinia,
  setActivePinia,
} = modules;

beforeEach(() => {
  setActivePinia(createPinia());
  mockStorage.clear();
  mockClassList.clear();
  mockClassList.add('dark');
  document.documentElement.lang = 'es';
});

test('useThemeStore: inicialización y alternancia de temas', () => {
  const themeStore = useThemeStore();
  
  // Por defecto inicializa en 'dark'
  assert.equal(themeStore.theme, 'dark');
  assert.equal(themeStore.isDark, true);
  assert.ok(mockClassList.has('dark'), 'La clase .dark debe estar en el elemento raíz');

  // Alternar a modo claro
  themeStore.toggleTheme();
  assert.equal(themeStore.theme, 'light');
  assert.equal(themeStore.isDark, false);
  assert.equal(mockClassList.has('dark'), false, 'La clase .dark debe haberse eliminado');
  assert.equal(localStorage.getItem('dickifier_theme'), 'light');

  // Alternar de vuelta a modo oscuro
  themeStore.toggleTheme();
  assert.equal(themeStore.theme, 'dark');
  assert.equal(themeStore.isDark, true);
  assert.equal(mockClassList.has('dark'), true);
  assert.equal(localStorage.getItem('dickifier_theme'), 'dark');
});

test('useThemeStore: asignación directa con setTheme', () => {
  const themeStore = useThemeStore();

  themeStore.setTheme('light');
  assert.equal(themeStore.theme, 'light');
  assert.equal(mockClassList.has('dark'), false);
  assert.equal(localStorage.getItem('dickifier_theme'), 'light');

  themeStore.setTheme('dark');
  assert.equal(themeStore.theme, 'dark');
  assert.equal(mockClassList.has('dark'), true);
  assert.equal(localStorage.getItem('dickifier_theme'), 'dark');
});

test('useI18nStore: inicialización, traducción e interpolación de variables', () => {
  const i18nStore = useI18nStore();

  // Por defecto en español
  assert.equal(i18nStore.locale, 'es');
  assert.equal(i18nStore.isSpanish, true);
  assert.equal(i18nStore.isEnglish, false);

  // Traducción en español
  assert.equal(i18nStore.t('nav.studio'), 'Estudio 3D');
  assert.equal(i18nStore.t('nav.health'), 'Salud & Preservativos');
  assert.equal(i18nStore.t('badge.dimensions'), 'Dimensiones');
  assert.equal(i18nStore.t('badge.length'), 'Longitud');

  // Interpolación de variables
  const translatedMsg = i18nStore.t('common.footerSavedIn', { location: 'Local' });
  assert.ok(translatedMsg.includes('Local'), 'Debe contener el valor interpolado');

  // Alternar a inglés
  i18nStore.toggleLocale();
  assert.equal(i18nStore.locale, 'en');
  assert.equal(i18nStore.isEnglish, true);
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(localStorage.getItem('dickifier_lang'), 'en');

  // Traducción en inglés
  assert.equal(i18nStore.t('nav.studio'), '3D Studio');
  assert.equal(i18nStore.t('nav.health'), 'Health & Condoms');
  assert.equal(i18nStore.t('badge.dimensions'), 'Dimensions');
  assert.equal(i18nStore.t('badge.length'), 'Length');
  assert.equal(i18nStore.t('common.save'), 'Save');

  // Helpers de categoría y control
  assert.equal(i18nStore.getCategoryLabel('dimensions'), 'Dimensions');
  assert.equal(i18nStore.getControlLabel('length'), 'Length');

  // Recuperación de arrays y objetos estructurados con tm
  const mythsEn = i18nStore.tm('stats.mythsList');
  assert.ok(Array.isArray(mythsEn), 'tm debe devolver un array para stats.mythsList');
  assert.equal(mythsEn.length, 3);
  assert.ok(mythsEn[0].title.includes('average') || mythsEn[0].title.includes('promedio') || mythsEn[0].title.length > 0);

  i18nStore.setLocale('es');
  const mythsEs = i18nStore.tm('stats.mythsList');
  assert.ok(Array.isArray(mythsEs));
  assert.equal(mythsEs[0].title, '«El promedio es de 18–20 cm»');
});

test('useI18nStore: clave inexistente devuelve ruta o fallback', () => {
  const i18nStore = useI18nStore();
  assert.equal(i18nStore.t('non.existent.key'), 'non.existent.key');
});

test('LightingRig: setTheme ajusta intensidades de luces y opacidad de sombras', () => {
  const rig = new LightingRig();

  // Estado oscuro por defecto (Estudio)
  assert.equal(rig.key.intensity, 3.6);
  assert.equal(rig.rim.intensity, 2.8);
  assert.equal(rig.fill.intensity, 1.15);
  assert.equal(rig.floor.material.opacity, 0.30);

  // Cambiar a modo claro
  rig.setTheme('light');
  assert.equal(rig.key.intensity, 3.1);
  assert.equal(rig.rim.intensity, 2.1);
  assert.equal(rig.fill.intensity, 1.35);
  assert.equal(rig.floor.material.opacity, 0.18);
  assert.equal(rig.key.color.getHexString(), 'ffffff');

  // Revertir a modo oscuro
  rig.setTheme('dark');
  assert.equal(rig.key.intensity, 3.6);
  assert.equal(rig.rim.intensity, 2.8);
  assert.equal(rig.fill.intensity, 1.15);
  assert.equal(rig.floor.material.opacity, 0.30);
  assert.equal(rig.key.color.getHexString(), 'fff3e8');

  rig.dispose();
});

import { ref, computed } from 'vue';
import { defineStore } from 'pinia';
import { es } from '../locales/es';
import { en } from '../locales/en';

export type Locale = 'es' | 'en';

const STORAGE_KEY = 'dickifier_lang';

const messages: Record<Locale, typeof es> = {
  es,
  en: en as typeof es,
};

export const useI18nStore = defineStore('dickifierI18n', () => {
  const locale = ref<Locale>('es');

  function getSystemLanguage(): Locale {
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'es';
    }
    return 'es';
  }

  function applyLanguage(lang: Locale) {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }

  function init() {
    let saved: Locale | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'es' || stored === 'en') {
          saved = stored;
        }
      }
    } catch {
      // ignore
    }

    const initial = saved ?? getSystemLanguage();
    locale.value = initial;
    applyLanguage(initial);
  }

  function setLocale(lang: Locale) {
    locale.value = lang;
    applyLanguage(lang);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, lang);
      }
    } catch {
      // ignore
    }
  }

  function toggleLocale() {
    setLocale(locale.value === 'es' ? 'en' : 'es');
  }

  /**
   * Traduce una clave con notación de puntos (ej. 'nav.studio', 'common.units.cm')
   * y opcionalmente interpola parámetros ({paramName}).
   */
  function t(path: string, params?: Record<string, string | number>): string {
    const keys = path.split('.');
    
    // Buscar en el idioma activo
    let value: unknown = messages[locale.value];
    for (const key of keys) {
      if (value && typeof value === 'object' && key in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[key];
      } else {
        value = undefined;
        break;
      }
    }

    // Fallback a español si no se encontró en el idioma activo
    if (value === undefined && locale.value !== 'es') {
      let fallbackValue: unknown = messages.es;
      for (const key of keys) {
        if (fallbackValue && typeof fallbackValue === 'object' && key in (fallbackValue as Record<string, unknown>)) {
          fallbackValue = (fallbackValue as Record<string, unknown>)[key];
        } else {
          fallbackValue = undefined;
          break;
        }
      }
      value = fallbackValue;
    }

    if (typeof value !== 'string') {
      return path;
    }

    if (!params) {
      return value;
    }

    return value.replace(/\{(\w+)\}/g, (_, key) => {
      return params[key] !== undefined ? String(params[key]) : `{${key}}`;
    });
  }

  /**
   * Obtiene un valor complejo (objeto o array) del diccionario según el idioma activo.
   */
  function tm<T = unknown>(path: string): T | undefined {
    const keys = path.split('.');
    let value: unknown = messages[locale.value];
    for (const key of keys) {
      if (value && typeof value === 'object' && key in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[key];
      } else {
        value = undefined;
        break;
      }
    }

    if (value === undefined && locale.value !== 'es') {
      let fallbackValue: unknown = messages.es;
      for (const key of keys) {
        if (fallbackValue && typeof fallbackValue === 'object' && key in (fallbackValue as Record<string, unknown>)) {
          fallbackValue = (fallbackValue as Record<string, unknown>)[key];
        } else {
          fallbackValue = undefined;
          break;
        }
      }
      value = fallbackValue;
    }

    return value as T;
  }

  // Helper para categorías de anatomía
  function getCategoryLabel(categoryKey: string): string {
    return t(`inspector.categories.${categoryKey}`) || categoryKey;
  }

  // Helper para etiquetas de controles deslizantes
  function getControlLabel(controlKey: string): string {
    return t(`inspector.controls.${controlKey}`) || controlKey;
  }

  const isSpanish = computed(() => locale.value === 'es');
  const isEnglish = computed(() => locale.value === 'en');

  // Inicialización inmediata
  init();

  return {
    locale,
    isSpanish,
    isEnglish,
    setLocale,
    toggleLocale,
    t,
    tm,
    getCategoryLabel,
    getControlLabel,
    init,
  };
});

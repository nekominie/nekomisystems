import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'dickifier_theme';

export const useThemeStore = defineStore('dickifierTheme', () => {
  const theme = ref<ThemeMode>('dark');

  function getSystemPreference(): ThemeMode {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'dark';
  }

  function applyTheme(mode: ThemeMode) {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      if (mode === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      root.style.colorScheme = mode;
    }
  }

  function init() {
    let saved: ThemeMode | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'dark' || stored === 'light') {
          saved = stored;
        }
      }
    } catch {
      // Ignorar restricciones de almacenamiento
    }

    const initial = saved ?? getSystemPreference();
    theme.value = initial;
    applyTheme(initial);

    // Escuchar cambios del sistema solo si el usuario no tiene preferencia guardada
    if (typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (e: MediaQueryListEvent) => {
        try {
          if (!localStorage.getItem(STORAGE_KEY)) {
            const nextMode: ThemeMode = e.matches ? 'dark' : 'light';
            theme.value = nextMode;
            applyTheme(nextMode);
          }
        } catch {
          // ignore
        }
      };
      media.addEventListener?.('change', listener);
    }
  }

  function setTheme(mode: ThemeMode) {
    theme.value = mode;
    applyTheme(mode);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, mode);
      }
    } catch {
      // ignore
    }
  }

  function toggleTheme() {
    setTheme(theme.value === 'dark' ? 'light' : 'dark');
  }

  const isDark = computed(() => theme.value === 'dark');

  // Inicialización automática
  init();

  return {
    theme,
    isDark,
    setTheme,
    toggleTheme,
    init,
  };
});

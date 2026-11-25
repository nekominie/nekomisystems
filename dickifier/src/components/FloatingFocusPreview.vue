<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useThemeStore } from '../stores/useThemeStore';
import { useI18nStore } from '../stores/useI18nStore';
import { FocusSceneManager, type CameraPresetView } from '../three/FocusSceneManager';
import {
  Camera,
  Minimize2,
  Maximize2,
  GripHorizontal,
} from 'lucide-vue-next';

const store = useDickifierStore();
const themeStore = useThemeStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

const {
  currentModel,
  showBodyContext,
  activeFocusZone,
  isInteractingSlider,
  isViewportInView,
  activeTab,
} = storeToRefs(store);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const isVisible = ref(false);
const isMobile = ref(false);
const isMinimized = ref(false);
const isDragging = ref(false);
const position = ref<{ x: number; y: number } | null>(null);
const currentCameraView = ref<CameraPresetView | null>(null);

let manager: FocusSceneManager | null = null;
let startPointerX = 0;
let startPointerY = 0;
let startPanelX = 0;
let startPanelY = 0;

const currentZoneLabel = computed(() => t(`focus.zones.${activeFocusZone.value}`) || activeFocusZone.value);
const currentViewLabel = computed(() => (currentCameraView.value ? t(`focus.views.${currentCameraView.value}`) : ''));

function checkMobile() {
  if (typeof window !== 'undefined') {
    isMobile.value = window.innerWidth < 1280;
  }
}

function ensurePosition() {
  if (typeof window === 'undefined') return;
  const panelWidth = isMinimized.value ? 140 : 210;
  const panelHeight = isMinimized.value ? 48 : 240;
  const maxX = Math.max(0, window.innerWidth - panelWidth - 8);
  const maxY = Math.max(0, window.innerHeight - panelHeight - 8);

  if (!position.value) {
    const defaultX = Math.max(8, window.innerWidth - (isMinimized.value ? 140 : 220) - 16);
    const defaultY = Math.max(8, window.innerHeight - (isMinimized.value ? 60 : 250) - 20);
    position.value = {
      x: Math.max(8, Math.min(maxX, defaultX)),
      y: Math.max(8, Math.min(maxY, defaultY)),
    };
  } else {
    position.value = {
      x: Math.max(8, Math.min(maxX, position.value.x)),
      y: Math.max(8, Math.min(maxY, position.value.y)),
    };
  }
}

function onWindowResize() {
  checkMobile();
  ensurePosition();
}

function showPreview() {
  ensurePosition();
  isVisible.value = true;
  manager?.setActive(true);
}

function hidePreview() {
  isVisible.value = false;
  manager?.setActive(false);
}

function toggleMinimize() {
  isMinimized.value = !isMinimized.value;
  ensurePosition();
  if (!isMinimized.value) {
    showPreview();
  }
}

function cycleCameraAngle() {
  if (manager) {
    currentCameraView.value = manager.cycleView(true);
  }
}

function onGripPointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  ensurePosition();
  if (!position.value) return;

  isDragging.value = true;
  startPointerX = event.clientX;
  startPointerY = event.clientY;
  startPanelX = position.value.x;
  startPanelY = position.value.y;

  const target = event.currentTarget as HTMLElement | null;
  if (target && target.setPointerCapture) {
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  }
}

function onGripPointerMove(event: PointerEvent) {
  if (!isDragging.value || !position.value) return;
  const deltaX = event.clientX - startPointerX;
  const deltaY = event.clientY - startPointerY;
  const newX = startPanelX + deltaX;
  const newY = startPanelY + deltaY;

  const panelWidth = isMinimized.value ? 140 : 210;
  const panelHeight = isMinimized.value ? 48 : 240;
  const maxX = Math.max(0, window.innerWidth - panelWidth - 8);
  const maxY = Math.max(0, window.innerHeight - panelHeight - 8);

  position.value = {
    x: Math.max(8, Math.min(maxX, newX)),
    y: Math.max(8, Math.min(maxY, newY)),
  };
}

function onGripPointerUp(event: PointerEvent) {
  if (!isDragging.value) return;
  isDragging.value = false;
  const target = event.currentTarget as HTMLElement | null;
  if (target && target.releasePointerCapture) {
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  }
}

// Watcher de visibilidad del canvas principal:
// Cuando se pierde de vista el canvas principal (scrolleando hacia abajo en el Estudio),
// se muestra siempre automáticamente. Cuando el canvas vuelve a entrar en vista, desaparece.
watch(
  isViewportInView,
  (inView) => {
    if (inView) {
      hidePreview();
    } else if (activeTab.value === 'studio') {
      showPreview();
    }
  },
  { immediate: true },
);

// Si se cambia de pestaña en la aplicación:
watch(activeTab, (tab) => {
  if (tab !== 'studio') {
    hidePreview();
  } else if (!isViewportInView.value) {
    showPreview();
  }
});

// Si el usuario interactúa con un slider mientras el canvas está fuera de vista:
watch(isInteractingSlider, (interacting) => {
  if (activeTab.value !== 'studio') return;
  if (interacting && !isViewportInView.value) {
    showPreview();
  }
});

// Actualiza la geometría 3D en tiempo real cuando cambia el modelo, sin mover la cámara.
watch(
  currentModel,
  (model) => {
    manager?.updateModel(model);
  },
  { deep: true },
);

watch(() => themeStore.theme, (theme) => manager?.setTheme(theme));
watch(showBodyContext, (enabled) => manager?.setBodyContext(enabled));

onMounted(() => {
  checkMobile();
  ensurePosition();
  window.addEventListener('resize', onWindowResize);

  if (canvasRef.value) {
    try {
      manager = new FocusSceneManager(canvasRef.value);
      manager.setBodyContext(showBodyContext.value);
      manager.setTheme(themeStore.theme);
      manager.updateModel(currentModel.value);
      manager.setFocusZone(activeFocusZone.value, false);

      // Invalida la etiqueta al mover manualmente la cámara
      manager.onManualControl = () => {
        currentCameraView.value = null;
      };

      if (!isViewportInView.value && activeTab.value === 'studio') {
        showPreview();
      } else {
        manager.setActive(false);
      }
    } catch (error) {
      console.warn('No se pudo inicializar FocusSceneManager en el visor flotante:', error);
    }
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', onWindowResize);
  manager?.dispose();
  manager = null;
});
</script>

<template>
  <aside
    data-testid="floating-focus-preview"
    class="fixed z-40 rounded-2xl border border-indigo-500/30 bg-white/95 dark:bg-slate-950/85 backdrop-blur-md shadow-2xl p-2 select-none"
    :class="[
      isMinimized ? 'w-auto' : 'w-48 sm:w-56',
      isVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
      isDragging ? 'transition-none' : 'transition-opacity duration-200'
    ]"
    :style="position ? { transform: `translate3d(${position.x}px, ${position.y}px, 0)`, left: 0, top: 0 } : {}"
    role="region"
    :aria-label="t('focus.tooltip')"
  >
    <!-- Estado Minimizado: Pastilla compacta con Grip -->
    <div v-if="isMinimized" class="flex items-center gap-2 px-1 py-0.5">
      <button
        type="button"
        class="cursor-grab active:cursor-grabbing touch-none select-none p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800/60 inline-flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
        :title="t('focus.dragHandle')"
        :aria-label="t('focus.dragHandle')"
        @pointerdown="onGripPointerDown"
        @pointermove="onGripPointerMove"
        @pointerup="onGripPointerUp"
        @pointercancel="onGripPointerUp"
      >
        <GripHorizontal class="size-4" />
      </button>
      <button
        type="button"
        class="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300"
        :title="t('focus.maximize')"
        @click="toggleMinimize"
      >
        <Camera class="size-3.5 text-indigo-600 dark:text-indigo-400" />
        <span class="truncate font-mono text-[10px] font-semibold max-w-[80px]">{{ currentZoneLabel }}</span>
        <span v-if="currentViewLabel" class="text-[9px] font-mono text-slate-400">({{ currentViewLabel }})</span>
      </button>
      <button
        type="button"
        class="size-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60"
        :title="t('focus.maximize')"
        :aria-label="t('focus.maximize')"
        @click="toggleMinimize"
      >
        <Maximize2 class="size-3.5" />
      </button>
    </div>

    <!-- Estado Expandido: Encabezado con Grip y Controles -->
    <div v-show="!isMinimized">
      <div class="flex items-center justify-between gap-1 pb-2 px-0.5">
        <div class="flex items-center gap-1 min-w-0">
          <!-- Grip Handle para arrastrar libremente -->
          <button
            type="button"
            class="cursor-grab active:cursor-grabbing touch-none select-none p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800/60 inline-flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            :title="t('focus.dragHandle')"
            :aria-label="t('focus.dragHandle')"
            @pointerdown="onGripPointerDown"
            @pointermove="onGripPointerMove"
            @pointerup="onGripPointerUp"
            @pointercancel="onGripPointerUp"
          >
            <GripHorizontal class="size-4" />
          </button>

          <!-- Chip de Enfoque con punto pulsante -->
          <div
            class="flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 min-w-0"
            :title="`${t('focus.title')}: ${currentZoneLabel}`"
          >
            <span class="size-1.5 rounded-full bg-indigo-400 animate-pulse shrink-0" aria-hidden="true"></span>
            <span class="truncate font-mono text-[10px] font-semibold text-indigo-700 dark:text-indigo-200 max-w-[65px] sm:max-w-[75px]">
              {{ currentZoneLabel }}
            </span>
          </div>
        </div>

        <!-- Botones de acción ergonómicos -->
        <div class="flex items-center gap-0.5 shrink-0">
          <!-- Botón Alternar Cámara Cíclico -->
          <button
            type="button"
            class="size-6 inline-flex items-center justify-center rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition"
            :title="currentViewLabel ? `${t('focus.cycleView')}: ${currentViewLabel}` : t('focus.cycleView')"
            :aria-label="currentViewLabel ? `${t('focus.cycleView')}: ${currentViewLabel}` : t('focus.cycleView')"
            @click="cycleCameraAngle"
          >
            <Camera class="size-3.5" />
          </button>

          <!-- Botón Minimizar -->
          <button
            type="button"
            class="size-6 inline-flex items-center justify-center rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition"
            :title="t('focus.minimize')"
            :aria-label="t('focus.minimize')"
            @click="toggleMinimize"
          >
            <Minimize2 class="size-3.5" />
          </button>
        </div>
      </div>

      <!-- Mini WebGL Canvas -->
      <div class="relative w-[180px] h-[180px] sm:w-[200px] sm:h-[200px] mx-auto rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 shadow-inner">
        <canvas
          ref="canvasRef"
          width="200"
          height="200"
          class="block size-full touch-none"
          :aria-label="t('focus.tooltip')"
        ></canvas>
        <span
          v-if="currentViewLabel"
          class="pointer-events-none absolute bottom-1 right-1.5 font-mono text-[9px] text-slate-500 dark:text-slate-400 bg-white/70 dark:bg-slate-900/70 px-1 rounded backdrop-blur-xs transition-opacity duration-150"
        >
          {{ currentViewLabel }}
        </span>
      </div>
    </div>
  </aside>
</template>

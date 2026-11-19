<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { FocusSceneManager } from '../three/FocusSceneManager';
import type { FocusZone } from '../types/dickifier';

const store = useDickifierStore();
const {
  currentModel,
  activeFocusZone,
  isInteractingSlider,
  isViewportInView,
  isFocusPreviewPinned,
  activeTab,
} = storeToRefs(store);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const isVisible = ref(false);
const isMobile = ref(false);
let manager: FocusSceneManager | null = null;
let autoCloseTimer: ReturnType<typeof setTimeout> | null = null;

const ZONE_LABELS: Record<FocusZone, string> = {
  glans: 'Glande',
  shaft: 'Tronco',
  base: 'Base',
  curvature: 'Curvatura',
  full: 'Completo',
};

const currentZoneLabel = computed(() => ZONE_LABELS[activeFocusZone.value] ?? 'Modelo');

function checkMobile() {
  if (typeof window !== 'undefined') {
    isMobile.value = window.innerWidth < 1280;
  }
}

function clearTimer() {
  if (autoCloseTimer) {
    clearTimeout(autoCloseTimer);
    autoCloseTimer = null;
  }
}

function startAutoCloseTimer() {
  clearTimer();
  autoCloseTimer = setTimeout(() => {
    if (!isFocusPreviewPinned.value) {
      hidePreview();
    }
  }, 3500);
}

function showPreview() {
  clearTimer();
  isVisible.value = true;
  manager?.setActive(true);
}

function hidePreview() {
  clearTimer();
  isVisible.value = false;
  manager?.setActive(false);
}

function togglePin() {
  const nextPinned = !isFocusPreviewPinned.value;
  store.setFocusPreviewPinned(nextPinned);
  if (nextPinned) {
    showPreview();
  } else if (!isInteractingSlider.value) {
    startAutoCloseTimer();
  }
}

function closePreview() {
  store.setFocusPreviewPinned(false);
  hidePreview();
}

// Observar cambios en el modelo anatómico para actualización en tiempo real
watch(currentModel, (model) => {
  manager?.updateModel(model);
}, { deep: true });

// Observar cambios de zona para zoom y enfoque dinámico de la cámara
watch(activeFocusZone, (zone) => {
  manager?.setFocusZone(zone, true);
});

// Lógica de visibilidad interactiva
watch(isInteractingSlider, (interacting) => {
  if (interacting) {
    if (isMobile.value || !isViewportInView.value || isFocusPreviewPinned.value) {
      showPreview();
    }
  } else {
    if (isVisible.value && !isFocusPreviewPinned.value) {
      startAutoCloseTimer();
    }
  }
});

watch(isFocusPreviewPinned, (pinned) => {
  if (pinned) {
    showPreview();
  }
});

watch(activeTab, (tab) => {
  if (tab !== 'studio') {
    hidePreview();
  }
});

onMounted(() => {
  checkMobile();
  window.addEventListener('resize', checkMobile);

  if (canvasRef.value) {
    try {
      manager = new FocusSceneManager(canvasRef.value);
      manager.updateModel(currentModel.value);
      manager.setFocusZone(activeFocusZone.value, false);
      manager.setActive(isVisible.value);
    } catch (error) {
      console.warn('No se pudo inicializar FocusSceneManager en el visor flotante:', error);
    }
  }
});

onUnmounted(() => {
  clearTimer();
  window.removeEventListener('resize', checkMobile);
  manager?.dispose();
  manager = null;
});
</script>

<template>
  <aside
    class="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6 w-48 sm:w-52 rounded-2xl border border-indigo-500/30 bg-slate-950/85 backdrop-blur-md shadow-2xl p-2 select-none transition-all duration-300 ease-in-out"
    :class="[
      isVisible ? 'opacity-100 translate-y-0 pointer-events-auto scale-100' : 'opacity-0 translate-y-3 pointer-events-none scale-95'
    ]"
    role="region"
    aria-label="Vista previa flotante con enfoque anatómico"
  >
    <!-- Header -->
    <div class="flex items-center justify-between gap-1.5 pb-2 px-1">
      <!-- Chip de Enfoque con punto pulsante -->
      <div
        class="flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5"
        :title="`Enfoque: ${currentZoneLabel}`"
      >
        <span class="size-1.5 rounded-full bg-indigo-400 animate-pulse" aria-hidden="true"></span>
        <span class="font-mono text-[10px] font-semibold text-indigo-200 truncate max-w-[85px] sm:max-w-[100px]">
          Enfoque: {{ currentZoneLabel }}
        </span>
      </div>

      <!-- Botones de acción -->
      <div class="flex items-center gap-1">
        <!-- Botón Fijar (Pin) -->
        <button
          type="button"
          class="size-6 inline-flex items-center justify-center rounded-lg text-xs transition"
          :class="[
            isFocusPreviewPinned
              ? 'bg-indigo-500/30 text-indigo-300 shadow-sm border border-indigo-400/40'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          ]"
          :title="isFocusPreviewPinned ? 'Desfijar recuadro (auto-cierre activado)' : 'Fijar recuadro en pantalla'"
          :aria-pressed="isFocusPreviewPinned"
          aria-label="Fijar vista previa"
          @click="togglePin"
        >
          <span class="text-[12px]" aria-hidden="true">📌</span>
        </button>

        <!-- Botón Cerrar (×) -->
        <button
          type="button"
          class="size-6 inline-flex items-center justify-center rounded-lg text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition"
          title="Cerrar vista previa"
          aria-label="Cerrar vista previa"
          @click="closePreview"
        >
          <span class="text-sm font-bold leading-none" aria-hidden="true">×</span>
        </button>
      </div>
    </div>

    <!-- Mini WebGL Canvas -->
    <div class="relative w-[180px] h-[180px] mx-auto rounded-xl overflow-hidden bg-slate-950/60 border border-slate-800/80 shadow-inner">
      <canvas
        ref="canvasRef"
        width="180"
        height="180"
        class="block size-[180px] touch-none"
        aria-label="Mini-visor anatómico en tiempo real"
      ></canvas>
    </div>
  </aside>
</template>

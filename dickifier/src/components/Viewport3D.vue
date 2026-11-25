<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useThemeStore } from '../stores/useThemeStore';
import { useI18nStore } from '../stores/useI18nStore';
import { SceneManager } from '../three/SceneManager';
import type { QuickView } from '../three/SceneManager';
import BodyContextInfo from './BodyContextInfo.vue';
import { Box, RotateCcw, Ruler, Grid, Eye, EyeOff } from 'lucide-vue-next';

const store = useDickifierStore();
const themeStore = useThemeStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

const { currentModel, is2DMode, showRuler, showBodyContext, activeTab } = storeToRefs(store);
const container = ref<HTMLDivElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const error = ref('');
const ready = ref(false);
const wireframe = ref(false);
const showToolbar = ref(true);

const views = computed<{ id: QuickView; label: string }[]>(() => [
  { id: 'front', label: t('viewport.views.front') },
  { id: 'back', label: t('viewport.views.back') },
  { id: 'side', label: t('viewport.views.side') },
  { id: 'top', label: t('viewport.views.top') },
]);

let manager: SceneManager | null = null;
let resizeObserver: ResizeObserver | null = null;
let intersectionObserver: IntersectionObserver | null = null;
let intersects = true;

const syncActivity = () => manager?.setActive(activeTab.value === 'studio' && intersects);
const resetCamera = () => manager?.resetCamera();
const setView = (view: QuickView) => manager?.setView(view);
defineExpose({ showDorsal: () => manager?.setView('back') });

watch(currentModel, (model) => manager?.updateModel(model), { deep: true });
watch(is2DMode, (value) => manager?.set2DMode(value));
watch(showRuler, (value) => manager?.toggleRuler(value));
watch(showBodyContext, (value) => manager?.setBodyContext(value));
watch(wireframe, (value) => manager?.setWireframe(value));
watch(activeTab, syncActivity);
watch(() => themeStore.theme, (theme) => manager?.setTheme(theme));

onMounted(() => {
  if (!canvas.value || !container.value) return;
  try {
    manager = new SceneManager(canvas.value, (message) => { error.value = message; });
    manager.setTheme(themeStore.theme);
    manager.resize(container.value.clientWidth, container.value.clientHeight);
    manager.updateModel(currentModel.value);
    manager.setBodyContext(showBodyContext.value);
    manager.set2DMode(is2DMode.value);
    manager.toggleRuler(showRuler.value);
    manager.setWireframe(wireframe.value);
    resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) manager?.resize(entry.contentRect.width, entry.contentRect.height);
    });
    resizeObserver.observe(container.value);
    intersectionObserver = new IntersectionObserver(([entry]) => {
      intersects = entry?.isIntersecting ?? false;
      const inView = intersects && ((entry?.intersectionRatio ?? 0) >= 0.45);
      store.setViewportInView(inView);
      syncActivity();
    }, { threshold: [0, 0.45, 0.8] });
    intersectionObserver.observe(container.value);
    syncActivity();
    ready.value = true;
  } catch {
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    manager?.dispose();
    manager = null;
    error.value = 'No se pudo iniciar WebGL 2. Comprueba la aceleración gráfica y prueba con un navegador actualizado. Los controles anatómicos y los cálculos siguen disponibles.';
  }
});

onUnmounted(() => {
  store.setViewportInView(true);
  resizeObserver?.disconnect();
  intersectionObserver?.disconnect();
  manager?.dispose();
  manager = null;
});
</script>

<template>
  <section class="panel overflow-hidden" aria-label="Visor anatómico 3D interactivo">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
      <span class="font-mono text-[10px] text-slate-500 dark:text-slate-400">
        {{ t('viewport.viewport') }} / {{ is2DMode ? t('viewport.orthographic') : t('viewport.perspective') }}
      </span>
      <span class="font-mono text-[10px] text-emerald-600 dark:text-emerald-300">
        {{ error ? t('viewport.webglError') : t('viewport.continuousAnatomy') }}
      </span>
    </div>
    <div ref="container" class="viewport-grid relative h-[560px] w-full sm:h-[640px]">
      <canvas
        ref="canvas"
        class="absolute inset-0 block size-full touch-none"
        tabindex="0"
        aria-label="Modelo anatómico paramétrico. Arrastra para orbitar; rueda o pellizco para ampliar. Usa la barra para vistas y proyección."
      >
        {{ t('viewport.webglFallback') }}
      </canvas>
      <div v-if="error || !ready" class="absolute inset-0 z-10 grid place-items-center bg-slate-950/85 p-8 text-center">
        <p :role="error ? 'alert' : 'status'" class="max-w-md text-sm leading-7 text-slate-300">
          {{ error || t('viewport.preparing') }}
        </p>
      </div>
      <div class="pointer-events-none absolute inset-x-4 top-4 flex justify-between gap-3 text-[9px] text-slate-500" aria-hidden="true">
        <span class="rounded-md bg-white/70 dark:bg-slate-950/60 px-2 py-1 font-mono border border-slate-200/60 dark:border-slate-800/60">
          {{ t('viewport.unitScale') }}
        </span>
        <span class="rounded-md bg-white/70 dark:bg-slate-950/60 px-2 py-1 font-mono border border-slate-200/60 dark:border-slate-800/60">
          {{ wireframe ? t('viewport.wireframe') : t('viewport.dermalMaterial') }}
        </span>
      </div>
      <div
        v-if="showToolbar"
        class="absolute inset-x-3 bottom-4 z-20 flex flex-wrap justify-center gap-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700/50 bg-white/90 dark:bg-slate-950/85 p-2 backdrop-blur-md shadow-md"
        role="toolbar"
        aria-label="Herramientas del visor"
      >
        <button class="secondary-button gap-1" :disabled="!ready || !!error" :aria-pressed="is2DMode" @click="is2DMode = !is2DMode">
          <Box class="size-3.5" />
          <span>{{ is2DMode ? t('viewport.toggle2Dto3D') : t('viewport.toggle3Dto2D') }}</span>
        </button>
        <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="showBodyContext"
          data-testid="studio-body-toggle" @click="showBodyContext = !showBodyContext">{{ t('bodyContext.toggle') }}</button>
        <button v-if="showBodyContext" class="secondary-button" :disabled="!ready || !!error" data-testid="studio-body-detail"
          @click="manager?.focusAnatomy()">{{ t('bodyContext.detail') }}</button>
        <button class="secondary-button gap-1" :disabled="!ready || !!error" @click="resetCamera">
          <RotateCcw class="size-3.5" />
          <span>{{ showBodyContext ? t('bodyContext.fullBody') : t('viewport.centerCamera') }}</span>
        </button>
        <button v-for="view in views" :key="view.id" class="secondary-button" :disabled="!ready || !!error"
          @click="setView(view.id)">
          {{ view.label }}
        </button>
        <button class="secondary-button gap-1" :disabled="!ready || !!error" :aria-pressed="showRuler" @click="showRuler = !showRuler">
          <Ruler class="size-3.5" />
          <span>{{ t('viewport.ruler') }}</span>
        </button>
        <button class="secondary-button gap-1" :disabled="!ready || !!error" :aria-pressed="wireframe" @click="wireframe = !wireframe">
          <Grid class="size-3.5" />
          <span>{{ t('viewport.mesh') }}</span>
        </button>
        <button
          type="button"
          class="secondary-button !px-2.5 gap-1"
          :title="t('viewport.hideControls')"
          :aria-label="t('viewport.hideControls')"
          @click="showToolbar = false"
        >
          <EyeOff class="size-3.5" />
        </button>
      </div>
      <button
        v-else
        type="button"
        class="secondary-button absolute bottom-4 right-3 z-20 !min-h-9 !px-3 !py-1.5 gap-1.5 text-xs shadow-md backdrop-blur-md bg-white/90 dark:bg-slate-950/85"
        :title="t('viewport.showControls')"
        :aria-label="t('viewport.showControls')"
        @click="showToolbar = true"
      >
        <Eye class="size-3.5 text-indigo-500 dark:text-indigo-400" />
        <span>{{ t('viewport.showControls') }}</span>
      </button>
    </div>
    <BodyContextInfo v-if="showBodyContext" class="border-t border-slate-200 dark:border-slate-800 p-4" :profile="currentModel.bodyProfile" />
    <div class="flex flex-wrap justify-between gap-2 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-[10px] leading-5 text-slate-500">
      <span>Arrastra: orbitar · Rueda / pellizco: zoom · Botón derecho / dos dedos: desplazar</span>
      <span>{{ showBodyContext ? t('bodyContext.rulerNote') : 'Regla vertical: cm y mm · Modelo educativo' }}</span>
    </div>
  </section>
</template>

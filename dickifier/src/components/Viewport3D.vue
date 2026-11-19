<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { SceneManager } from '../three/SceneManager';
import type { QuickView } from '../three/SceneManager';

const store = useDickifierStore();
const { currentModel, is2DMode, showRuler, activeTab } = storeToRefs(store);
const container = ref<HTMLDivElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const error = ref('');
const ready = ref(false);
const wireframe = ref(false);
const views: { id: QuickView; label: string }[] = [
  { id: 'front', label: 'Frente' }, { id: 'back', label: 'Dorsal' }, { id: 'side', label: 'Lado' }, { id: 'top', label: 'Arriba' },
];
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
watch(wireframe, (value) => manager?.setWireframe(value));
watch(activeTab, syncActivity);

onMounted(() => {
  if (!canvas.value || !container.value) return;
  try {
    manager = new SceneManager(canvas.value, (message) => { error.value = message; });
    manager.resize(container.value.clientWidth, container.value.clientHeight);
    manager.updateModel(currentModel.value);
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
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
      <span class="font-mono text-[10px] text-slate-400">VIEWPORT / {{ is2DMode ? 'ORTOGRÁFICO' : 'PERSPECTIVA' }}</span>
      <span class="font-mono text-[10px] text-emerald-300">{{ error ? 'WEBGL NO DISPONIBLE' : 'PHALLOLAB · ANATOMÍA CONTINUA' }}</span>
    </div>
    <div ref="container" class="viewport-grid relative h-[560px] w-full sm:h-[640px]">
      <canvas ref="canvas" class="absolute inset-0 block size-full touch-none"
        tabindex="0" aria-label="Modelo anatómico paramétrico. Arrastra para orbitar; rueda o pellizco para ampliar. Usa la barra para vistas y proyección.">
        Tu navegador debe admitir WebGL 2 para mostrar el modelo. Las medidas están disponibles en el inspector.
      </canvas>
      <div v-if="error || !ready" class="absolute inset-0 z-10 grid place-items-center bg-slate-950/85 p-8 text-center">
        <p :role="error ? 'alert' : 'status'" class="max-w-md text-sm leading-7 text-slate-300">{{ error || 'Preparando estudio 3D…' }}</p>
      </div>
      <div class="pointer-events-none absolute inset-x-4 top-4 flex justify-between gap-3 text-[9px] text-slate-500" aria-hidden="true">
        <span class="rounded-md bg-slate-950/60 px-2 py-1 font-mono">1 UNIDAD = 1 CM</span>
        <span class="rounded-md bg-slate-950/60 px-2 py-1 font-mono">{{ wireframe ? 'TOPOLOGÍA' : 'MATERIAL DÉRMICO' }}</span>
      </div>
      <div class="absolute inset-x-3 bottom-4 z-20 flex flex-wrap justify-center gap-1.5 rounded-xl border border-slate-700/50 bg-slate-950/85 p-2 backdrop-blur-md"
        role="toolbar" aria-label="Herramientas del visor">
        <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="is2DMode" @click="is2DMode = !is2DMode">{{ is2DMode ? '2D → 3D' : '3D → 2D' }}</button>
        <button class="secondary-button" :disabled="!ready || !!error" @click="resetCamera">Centrar cámara</button>
        <button v-for="view in views" :key="view.id" class="secondary-button" :disabled="!ready || !!error"
          @click="setView(view.id)">{{ view.label }}</button>
        <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="showRuler" @click="showRuler = !showRuler">{{ showRuler ? 'Ocultar regla' : 'Mostrar regla' }}</button>
        <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="wireframe" @click="wireframe = !wireframe">Alambre</button>
      </div>
    </div>
    <div class="flex flex-wrap justify-between gap-2 border-t border-slate-800 px-4 py-3 text-[10px] leading-5 text-slate-500">
      <span>Arrastra: orbitar · Rueda / pellizco: zoom · Botón derecho / dos dedos: desplazar</span>
      <span>Regla vertical: cm y mm · Modelo educativo</span>
    </div>
  </section>
</template>

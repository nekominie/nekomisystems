<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useComparatorStore, MAX_COMPARISON_MODELS } from '../stores/useComparatorStore';
import { useDickifierStore } from '../stores/useDickifierStore';
import { ComparatorSceneManager } from '../three/ComparatorSceneManager';
import { REFERENCE_OBJECTS } from '../three/ReferenceObjectsBuilder';
import type { DickifierModel } from '../types/dickifier';
import { cylindricalVolume, nominalWidth } from '../utils/modelMetrics';
import { NORMAL_REFERENCES, percentileOf } from '../utils/statistics';

const studio = useDickifierStore();
const comparator = useComparatorStore();
watch(() => studio.modelsLoaded, (loaded) => { if (loaded) comparator.initialize(studio.savedModels); }, { immediate: true });
const { currentModel, savedModels } = storeToRefs(studio);
const { entries, sortedEntries, layout, sort, spacing, reference, showRuler, is2D, wireframe, ghostIds } = storeToRefs(comparator);
const container = ref<HTMLDivElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const ready = ref(false);
const error = ref('');
const notice = ref('');
let manager: ComparatorSceneManager | null = null;
let resizeObserver: ResizeObserver | null = null;
let intersectionObserver: IntersectionObserver | null = null;

const format = (value: number, digits = 1) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percentile = (value: number) => value < 0.1 ? '<0,1' : value > 99.9 ? '>99,9' : format(value);
const directionLabels = { straight: 'Recta', up: 'Arriba', down: 'Abajo', left: 'Izquierda', right: 'Derecha' };
const selectedReference = computed(() => reference.value === 'none' ? null : REFERENCE_OBJECTS[reference.value]);
const canAdd = computed(() => studio.modelsLoaded && entries.value.length < MAX_COMPARISON_MODELS);
const isRendered = (key: string) => entries.value.find((entry) => entry.key === key)?.visible
  && (layout.value === 'line' || ghostIds.value.includes(key));
const renderedCount = computed(() => entries.value.filter((entry) => isRendered(entry.key)).length);
const ghostPair = computed(() => ghostIds.value.map((key) => entries.value.find((entry) => entry.key === key)).filter((entry) => !!entry));
const metrics: { label: string; value: (model: DickifierModel) => string }[] = [
  { label: 'Longitud (cm)', value: (model) => format(model.dimensions.length) },
  { label: 'Perímetro (cm)', value: (model) => format(model.dimensions.girth) },
  { label: 'Volumen aprox. (cm³)', value: (model) => format(cylindricalVolume(model.dimensions)) },
  { label: 'Curvatura', value: (model) => `${directionLabels[model.curvature.direction]} · ${model.curvature.direction === 'straight' ? 0 : model.curvature.degrees}°` },
  { label: 'Percentil de longitud', value: (model) => `P${percentile(percentileOf(model.dimensions.length, NORMAL_REFERENCES.length))}` },
  { label: 'Percentil de perímetro', value: (model) => `P${percentile(percentileOf(model.dimensions.girth, NORMAL_REFERENCES.girth))}` },
  { label: 'Ancho nominal estimado (mm)', value: (model) => format(nominalWidth(model.dimensions.girth)) },
];

function syncScene() {
  manager?.setModels(sortedEntries.value, {
    layout: layout.value, spacing: spacing.value, ghostIds: ghostIds.value, wireframe: wireframe.value,
  });
}
watch([sortedEntries, layout, spacing, ghostIds, wireframe], syncScene, { deep: true });
watch(reference, (value) => manager?.setReferenceObject(value));
watch(showRuler, (value) => manager?.toggleRuler(value));
watch(is2D, (value) => manager?.set2DMode(value));
const resetCamera = () => manager?.resetCamera();
const setView = (view: 'front' | 'side') => manager?.setView(view);
const focusModel = (key: string) => manager?.focusModel(key);
function addModel(model: DickifierModel) {
  notice.value = comparator.addModel(model) ? 'Copia añadida al salón. No modifica ni guarda el modelo original.' : 'El salón admite hasta ocho modelos. Retira una copia para añadir otra.';
}
function removeModel(key: string) {
  comparator.removeModel(key);
  notice.value = 'Copia retirada del salón. El modelo guardado no se ha eliminado.';
}
function confirmDiscard(): boolean {
  const saved = savedModels.value.find((model) => model.id === currentModel.value.id);
  return !!saved && JSON.stringify(saved) === JSON.stringify(currentModel.value)
    || window.confirm('Hay un modelo del Estudio sin guardar. ¿Descartarlo y continuar?');
}
function openModel(id: string) { if (confirmDiscard()) studio.openSavedModel(id); }
function newModel() { if (confirmDiscard()) { studio.newModel(); studio.activeTab = 'studio'; } }
async function deleteSaved(id: string) {
  if (window.confirm('¿Eliminar este modelo del navegador? Las copias que ya están en el salón se conservarán durante la sesión.')) {
    notice.value = await studio.deleteSavedModel(id) ? 'Modelo eliminado de la biblioteca.' : '';
  }
}

onMounted(() => {
  if (!canvas.value || !container.value) return;
  try {
    manager = new ComparatorSceneManager(canvas.value, (message) => { error.value = message; });
    manager.resize(container.value.clientWidth, container.value.clientHeight);
    manager.set2DMode(is2D.value);
    manager.toggleRuler(showRuler.value);
    manager.setReferenceObject(reference.value);
    syncScene();
    resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) manager?.resize(entry.contentRect.width, entry.contentRect.height);
    });
    resizeObserver.observe(container.value);
    intersectionObserver = new IntersectionObserver(([entry]) => manager?.setActive(entry?.isIntersecting ?? false));
    intersectionObserver.observe(container.value);
    ready.value = true;
  } catch {
    manager?.dispose(); manager = null;
    resizeObserver?.disconnect(); intersectionObserver?.disconnect();
    error.value = 'No se pudo iniciar el comparador WebGL 2. Comprueba la aceleración gráfica o prueba un navegador actualizado. La tabla comparativa sigue disponible.';
  }
});
onUnmounted(() => {
  resizeObserver?.disconnect(); intersectionObserver?.disconnect();
  manager?.dispose(); manager = null;
});
</script>

<template>
  <section class="min-w-0 space-y-5" aria-label="The Comparator 2.0">
    <div class="panel space-y-5 p-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div><p class="eyebrow text-indigo-300">THE COMPARATOR / SALÓN 3D</p><h2 class="mt-2 text-xl font-bold">Una misma escala, distintas anatomías.</h2></div>
        <button class="primary-button disabled:cursor-not-allowed disabled:opacity-40" :disabled="!canAdd" @click="addModel(currentModel)" data-testid="add-current-model">+ Añadir modelo actual del Estudio</button>
      </div>
      <p class="text-xs leading-6 text-slate-400">{{ entries.length }} / 8 copias en sesión · {{ renderedCount }} visibles en este modo. Cada copia es una instantánea: los cambios posteriores del Studio no la alteran.</p>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label class="space-y-2 text-xs text-slate-400"><span>Ordenar modelos</span>
          <select v-model="sort" class="field block w-full" data-testid="comparison-sort">
            <option value="load">Orden de carga</option><option value="length">Longitud · mayor a menor</option>
            <option value="girth">Perímetro · mayor a menor</option><option value="volume">Volumen · mayor a menor</option>
          </select>
        </label>
        <label class="space-y-2 text-xs text-slate-400"><span>Distribución</span>
          <select v-model="layout" class="field block w-full" data-testid="comparison-layout"><option value="line">Modo Línea</option><option value="ghost" :disabled="entries.length < 2">Modo Ghost · Superposición</option></select>
        </label>
        <label class="space-y-2 text-xs text-slate-400"><span>Objeto de referencia cotidiano</span>
          <select v-model="reference" class="field block w-full" data-testid="comparison-reference">
            <option value="none">Ninguno</option><option v-for="(object, key) in REFERENCE_OBJECTS" :key="key" :value="key">{{ object.name }}</option>
          </select>
        </label>
        <label class="space-y-3 text-xs text-slate-400" :class="{ 'opacity-40': layout === 'ghost' }"><span class="flex justify-between gap-2">Separación entre orígenes <output for="comparison-spacing" class="font-mono text-indigo-200">{{ spacing }} cm</output></span>
          <input id="comparison-spacing" v-model.number="spacing" type="range" min="8" max="30" step="1" :disabled="layout === 'ghost'" class="mt-4 block w-full accent-indigo-500" />
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button class="secondary-button" :aria-pressed="showRuler" @click="showRuler = !showRuler">Regla global</button>
        <label v-if="layout === 'ghost'" class="flex items-center gap-2 text-xs text-slate-300"><input v-model="wireframe" type="checkbox" class="accent-indigo-500" data-testid="ghost-wireframe" />Alambre Ghost</label>
        <p class="text-[10px] leading-6 text-slate-500">Sin escalado de las anatomías · 1 unidad = 1 cm · Separaciones pequeñas pueden solapar modelos anchos.</p>
      </div>
      <div v-if="layout === 'ghost'" class="grid gap-4 border-t border-slate-800 pt-4 sm:grid-cols-2">
        <label v-for="slot in [0, 1]" :key="slot" class="space-y-2 text-xs" :class="slot === 0 ? 'text-cyan-300' : 'text-pink-300'">
          <span>Modelo {{ slot + 1 }} · {{ slot === 0 ? 'Cian' : 'Magenta' }}</span>
          <select :value="ghostIds[slot]" class="field block w-full" :data-testid="`ghost-slot-${slot}`" @change="comparator.setGhostMember(slot, ($event.target as HTMLSelectElement).value)">
            <option v-for="entry in entries" :key="entry.key" :value="entry.key">#{{ entry.order }} {{ entry.model.name }}{{ entry.visible ? '' : ' (oculto)' }}</option>
          </select>
        </label>
        <p class="text-xs leading-6 text-slate-400 sm:col-span-2">Superposición con origen anatómico común y opacidad del 50 %. El resto del salón queda fuera de esta vista. La mezcla de transparencias es orientativa, no una medida exacta de volumen compartido.</p>
      </div>
    </div>
    <p v-if="notice" role="status" class="flex items-center justify-between gap-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-xs leading-6 text-indigo-200">{{ notice }}<button class="icon-button" aria-label="Cerrar aviso del comparador" @click="notice = ''">×</button></p>
    <div class="panel overflow-hidden">
      <div class="flex flex-wrap justify-between gap-3 border-b border-slate-800 px-5 py-3 font-mono text-[10px] text-slate-400"><span>{{ layout === 'ghost' ? 'GHOST / CIAN + MAGENTA' : 'SIDE BY SIDE / ESCALA COMPARTIDA' }}</span><span>{{ is2D ? 'ORTOGRÁFICO' : 'PERSPECTIVA' }}</span></div>
      <div ref="container" class="viewport-grid relative h-[560px] min-w-0 sm:h-[640px]">
        <canvas ref="canvas" data-testid="comparator-canvas" class="absolute inset-0 block size-full touch-none" tabindex="0" aria-label="Salón 3D comparativo. Arrastra para orbitar y utiliza la rueda o pellizco para ampliar."></canvas>
        <div v-if="error || !ready" class="absolute inset-0 z-10 grid place-items-center bg-slate-950/85 p-8 text-center"><p :role="error ? 'alert' : 'status'" class="max-w-lg text-sm leading-7 text-slate-300">{{ error || 'Preparando salón 3D…' }}</p></div>
        <div v-else-if="!renderedCount" class="absolute inset-x-5 top-1/4 z-10 mx-auto max-w-md rounded-2xl border border-slate-700 bg-slate-950/90 p-6 text-center">
          <h3 class="text-lg font-semibold">{{ entries.length ? 'No hay modelos visibles en este modo.' : 'Tu salón está listo para empezar.' }}</h3>
          <p class="mt-3 text-xs leading-7 text-slate-400">{{ entries.length ? 'Activa la visibilidad desde la tabla o revisa el par Ghost.' : 'Añade el modelo del Estudio con un clic o elige uno de tu biblioteca local.' }}</p>
          <div class="mt-4 flex flex-wrap justify-center gap-2"><button v-if="canAdd" class="primary-button" @click="addModel(currentModel)">Comparar modelo actual</button><button class="secondary-button" @click="studio.activeTab = 'studio'">Ir al Estudio</button></div>
        </div>
        <div v-if="layout === 'ghost'" class="pointer-events-none absolute inset-x-4 top-4 flex flex-wrap justify-center gap-2">
          <span v-for="(entry, index) in ghostPair" :key="entry.key" class="rounded-lg border border-slate-700 bg-slate-950/85 px-3 py-2 text-[10px]" :class="index === 0 ? 'text-cyan-300' : 'text-pink-300'">#{{ entry.order }} {{ entry.model.name }} · {{ format(entry.model.dimensions.length) }} / {{ format(entry.model.dimensions.girth) }} cm</span>
        </div>
        <div class="absolute inset-x-3 bottom-4 z-20 flex flex-wrap justify-center gap-2 rounded-xl border border-slate-700/50 bg-slate-950/85 p-2 backdrop-blur-md" role="toolbar" aria-label="Cámara del comparador">
          <button class="secondary-button" :disabled="!ready || !!error" @click="resetCamera">Centrar vista</button>
          <button class="secondary-button" :disabled="!ready || !!error" @click="setView('front')">Vista frontal</button>
          <button class="secondary-button" :disabled="!ready || !!error" @click="setView('side')">Vista lateral</button>
          <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="is2D" @click="is2D = !is2D">{{ is2D ? 'Comparador 2D → 3D' : 'Comparador 3D → 2D' }}</button>
        </div>
      </div>
      <p v-if="selectedReference" class="border-t border-slate-800 p-4 text-xs leading-6 text-slate-400">{{ selectedReference.description }} <a :href="selectedReference.source" target="_blank" rel="noopener noreferrer" class="text-indigo-300 underline underline-offset-4">Fuente dimensional ↗</a></p>
      <p class="border-t border-slate-800 px-5 py-3 text-[10px] leading-6 text-slate-500">Objetos estilizados a escala en la escena, no calibrados al tamaño físico de tu pantalla. El zoom y la perspectiva cambian su tamaño aparente.</p>
    </div>

    <details class="panel overflow-hidden" open>
      <summary class="cursor-pointer px-5 py-5 text-sm font-semibold">Métricas comparativas · {{ entries.length }} modelos</summary>
      <p v-if="!entries.length" class="px-5 pb-5 text-xs text-slate-400">Las métricas aparecerán al añadir una copia al salón.</p>
      <div v-else class="max-w-full overflow-x-auto border-t border-slate-800" tabindex="0" role="region" aria-label="Tabla de métricas comparativas">
        <table class="w-full text-left text-xs" data-testid="comparison-table">
          <caption class="sr-only">Modelos en columnas, medidas en centímetros y estimaciones educativas. Puedes desplazarte horizontalmente.</caption>
          <thead><tr class="bg-slate-950/50">
            <th scope="col" class="min-w-40 p-4 text-slate-400">Métrica</th>
            <th v-for="entry in sortedEntries" :key="entry.key" scope="col" class="min-w-52 max-w-64 p-4 font-medium" :data-model-key="entry.key">
              <span class="mr-2 inline-block size-2 rounded-full" :style="{ backgroundColor: entry.model.skin.toneHex }" aria-hidden="true"></span><span class="break-words">#{{ entry.order }} {{ entry.model.name }}</span>
              <span v-if="!isRendered(entry.key)" class="mt-2 block text-[10px] text-slate-500">{{ !entry.visible ? 'Oculto' : 'Fuera del par Ghost' }}</span>
            </th>
          </tr></thead>
          <tbody>
            <tr v-for="metric in metrics" :key="metric.label" class="border-t border-slate-800/70"><th scope="row" class="p-4 font-normal text-slate-400">{{ metric.label }}</th><td v-for="entry in sortedEntries" :key="entry.key" class="p-4 font-mono text-slate-200">{{ metric.value(entry.model) }}</td></tr>
            <tr class="border-t border-slate-800"><th scope="row" class="p-4 font-normal text-slate-400">Acciones del salón</th><td v-for="entry in sortedEntries" :key="entry.key" class="p-3">
              <div class="flex flex-wrap gap-1">
                <button class="secondary-button" :aria-label="`${entry.visible ? 'Ocultar' : 'Mostrar'} copia ${entry.order}`" :aria-pressed="entry.visible" @click="comparator.toggleVisibility(entry.key)">{{ entry.visible ? 'Ocultar' : 'Mostrar' }}</button>
                <button class="secondary-button" :disabled="!isRendered(entry.key) || !ready || !!error" :aria-label="`Enfocar copia ${entry.order}`" @click="focusModel(entry.key)">Enfocar</button>
                <button class="secondary-button text-rose-300" :aria-label="`Retirar copia ${entry.order}`" @click="removeModel(entry.key)">Retirar</button>
              </div>
            </td></tr>
          </tbody>
        </table>
      </div>
      <p class="border-t border-slate-800 p-4 text-[10px] leading-6 text-slate-500">Volumen cilíndrico aproximado. Percentiles bajo el modelo normal de Veale 2015. Ancho nominal orientativo: consulta el tallaje del fabricante. Ninguna cifra es una clasificación de valor o salud.</p>
    </details>

    <details class="panel p-5">
      <summary class="cursor-pointer text-sm font-semibold">Biblioteca · {{ savedModels.length }} guardados en {{ studio.storageLocation }}</summary>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3"><p class="text-xs leading-6 text-slate-400">Añadir crea una copia de sesión. Eliminar guardado sí modifica el almacenamiento de este navegador.</p><button class="secondary-button" @click="newModel">Nuevo en Estudio</button></div>
      <p v-if="!savedModels.length" class="mt-4 text-xs text-slate-500">Todavía no hay modelos guardados. Puedes guardar el actual desde el encabezado.</p>
      <div class="mt-4 grid gap-3 md:grid-cols-2">
        <article v-for="model in savedModels" :key="model.id" class="min-w-0 rounded-xl border border-slate-800 p-4">
          <h3 class="break-words text-sm font-semibold">{{ model.name }}</h3><p class="mt-2 font-mono text-xs text-slate-400">{{ format(model.dimensions.length) }} cm · {{ format(model.dimensions.girth) }} cm de perímetro</p>
          <div class="mt-4 flex flex-wrap gap-2"><button class="secondary-button" :disabled="!canAdd" @click="addModel(model)">Añadir a comparativa</button><button class="secondary-button" @click="openModel(model.id)">Abrir en Estudio</button><button class="secondary-button text-rose-300" :disabled="studio.storageBusy" @click="deleteSaved(model.id)">Eliminar guardado</button></div>
        </article>
      </div>
    </details>
  </section>
</template>

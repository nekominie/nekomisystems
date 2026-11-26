<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useComparatorStore, MAX_COMPARISON_MODELS } from '../stores/useComparatorStore';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useThemeStore } from '../stores/useThemeStore';
import { useI18nStore } from '../stores/useI18nStore';
import { ComparatorSceneManager } from '../three/ComparatorSceneManager';
import { REFERENCE_OBJECTS } from '../three/ReferenceObjectsBuilder';
import BodyContextInfo from './BodyContextInfo.vue';
import { BODY_REFERENCE, resolveBodyProfile } from '../utils/bodyProfile';
import type { DickifierModel } from '../types/dickifier';
import { modelDetails } from '../services/communityApi';
import { useAuthStore } from '../stores/useAuthStore';
import { errorMessage } from '../services/api';
import { buildModelFromDetail } from '../utils/communityModel';
import { cylindricalVolume, nominalWidth } from '../utils/modelMetrics';
import { NORMAL_REFERENCES, percentileOf } from '../utils/statistics';
import { ExternalLink, Download, Activity, Eye, EyeOff } from 'lucide-vue-next';

const studio = useDickifierStore();
const authStore = useAuthStore();
const importingCloud = ref(false);
let cloudController: AbortController | null = null;
let codeController: AbortController | null = null;
async function importCloud(id: string) {
  if (importingCloud.value) return;
  importingCloud.value = true;
  cloudController?.abort();
  cloudController = new AbortController();
  try { await studio.importCloudModel(id, cloudController.signal); }
  catch (error) { notice.value = errorMessage(error); }
  finally { importingCloud.value = false; }
}
async function cloudPage(delta: number) {
  try { await authStore.loadUserModels(authStore.userModelsPage + delta); }
  catch (error) { notice.value = errorMessage(error); }
}
const comparator = useComparatorStore();
const themeStore = useThemeStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

watch(() => studio.modelsLoaded, (loaded) => { if (loaded) comparator.initialize(studio.savedModels); }, { immediate: true });
const { currentModel, savedModels } = storeToRefs(studio);
const { entries, sortedEntries, layout, sort, spacing, reference, showRuler, showBodyContext, is2D, wireframe, ghostIds, showCurvature } = storeToRefs(comparator);
const container = ref<HTMLDivElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const ready = ref(false);
const error = ref('');
const notice = ref('');
const showToolbar = ref(true);
let manager: ComparatorSceneManager | null = null;
let resizeObserver: ResizeObserver | null = null;
let intersectionObserver: IntersectionObserver | null = null;

const format = (value: number, digits = 1) => value.toLocaleString(i18nStore.locale === 'es' ? 'es-ES' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percentile = (value: number) => value < 0.1 ? '<0,1' : value > 99.9 ? '>99,9' : format(value);
const directionLabels = computed<Record<string, string>>(() => ({
  straight: t('badge.directions.straight'),
  up: t('badge.directions.up'),
  down: t('badge.directions.down'),
  left: t('badge.directions.left'),
  right: t('badge.directions.right'),
}));

const selectedReference = computed(() => {
  if (reference.value === 'none') return null;
  const base = REFERENCE_OBJECTS[reference.value];
  if (!base) return null;
  return {
    ...base,
    name: t(`comparator.referencesList.${reference.value}.name`) || base.name,
    description: t(`comparator.referencesList.${reference.value}.description`) || base.description,
  };
});

const canAdd = computed(() => studio.modelsLoaded && entries.value.length < MAX_COMPARISON_MODELS);
const isRendered = (key: string) => entries.value.find((entry) => entry.key === key)?.visible
  && (layout.value === 'line' || ghostIds.value.includes(key));
const renderedCount = computed(() => entries.value.filter((entry) => isRendered(entry.key)).length);
const usesBodyReference = computed(() => entries.value.some(entry => {
  const profile = resolveBodyProfile(entry.model.bodyProfile);
  return profile.referenceHeight || profile.referenceWeight;
}));
const ghostPair = computed(() => ghostIds.value.map((key) => entries.value.find((entry) => entry.key === key)).filter((entry) => !!entry));
const metrics = computed<{ label: string; value: (model: DickifierModel) => string }[]>(() => [
  { label: `${t('badge.length')} (cm)`, value: (model) => format(model.dimensions.length) },
  { label: `${t('badge.girth')} (cm)`, value: (model) => format(model.dimensions.girth) },
  { label: `${t('badge.volume')} aprox. (cm³)`, value: (model) => format(cylindricalVolume(model.dimensions)) },
  { label: t('badge.curvatureAxis'), value: (model) => `${directionLabels.value[model.curvature.direction] || model.curvature.direction} · ${model.curvature.direction === 'straight' ? 0 : model.curvature.degrees}°` },
  { label: t('stats.modelLengthPercentile'), value: (model) => `P${percentile(percentileOf(model.dimensions.length, NORMAL_REFERENCES.length))}` },
  { label: t('stats.modelGirthPercentile'), value: (model) => `P${percentile(percentileOf(model.dimensions.girth, NORMAL_REFERENCES.girth))}` },
  { label: `${t('health.estimatedNominal').split('·')[0].trim()} (mm)`, value: (model) => format(nominalWidth(model.dimensions.girth)) },
]);

function syncScene() {
  manager?.setModels(sortedEntries.value, {
    layout: layout.value, spacing: spacing.value, ghostIds: ghostIds.value, wireframe: wireframe.value,
    showCurvature: showCurvature.value,
    showBodyContext: showBodyContext.value,
  });
}
watch([sortedEntries, layout, spacing, ghostIds, wireframe, showCurvature, showBodyContext], syncScene, { deep: true });
watch(reference, (value) => manager?.setReferenceObject(value));
watch(showRuler, (value) => manager?.toggleRuler(value));
watch(is2D, (value) => manager?.set2DMode(value));
watch(() => themeStore.theme, (theme) => manager?.setTheme(theme));

const resetCamera = () => manager?.resetCamera();
const setView = (view: 'front' | 'back' | 'side') => manager?.setView(view);
const focusModel = (key: string) => manager?.focusModel(key);

const importCode = ref('');
const importingCode = ref(false);

async function importByCode() {
  const raw = importCode.value.trim().toUpperCase();
  if (!raw) return;
  if (!canAdd.value) {
    notice.value = t('comparator.maxModelsReached');
    return;
  }
  const code = raw.startsWith('#') ? raw.slice(1).trim() : raw;
  importingCode.value = true;
  codeController?.abort();
  codeController = new AbortController();
  const signal = codeController.signal;
  try {
    const data = await modelDetails.load(code, signal);
    if (signal.aborted) return;
    const importedModel = buildModelFromDetail(data);
    const added = comparator.addModel(importedModel);
    if (added) {
      notice.value = t('comparator.codeImportSuccess', {
        code: data.shortCode || code,
        name: importedModel.name,
      });
      importCode.value = '';
    } else {
      notice.value = t('comparator.maxModelsReached');
    }
  } catch (err) {
    notice.value = err instanceof Error ? err.message : t('comparator.codeFetchError');
  } finally {
    importingCode.value = false;
  }
}

function addModel(model: DickifierModel) {
  notice.value = comparator.addModel(model)
    ? (i18nStore.locale === 'es' ? 'Copia añadida al salón. No modifica ni guarda el modelo original.' : 'Copy added to salon. Does not modify or save the original model.')
    : (i18nStore.locale === 'es' ? 'El salón admite hasta ocho modelos. Retira una copia para añadir otra.' : 'The salon holds up to 8 models. Remove one to add another.');
}
function removeModel(key: string) {
  comparator.removeModel(key);
  notice.value = i18nStore.locale === 'es' ? 'Copia retirada del salón. El modelo guardado no se ha eliminado.' : 'Copy removed from salon. The saved model was not deleted.';
}
function confirmDiscard(): boolean {
  const saved = savedModels.value.find((model) => model.id === currentModel.value.id);
  return !!saved && JSON.stringify(saved) === JSON.stringify(currentModel.value)
    || window.confirm(i18nStore.locale === 'es' ? 'Hay un modelo del Estudio sin guardar. ¿Descartarlo y continuar?' : 'There is an unsaved Studio model. Discard and proceed?');
}
function openModel(id: string) { if (confirmDiscard()) studio.openSavedModel(id); }
function newModel() { if (confirmDiscard()) { studio.newModel(); studio.activeTab = 'studio'; } }
async function deleteSaved(id: string) {
  if (window.confirm(i18nStore.locale === 'es' ? '¿Eliminar este modelo del navegador? Las copias que ya están en el salón se conservarán durante la sesión.' : 'Delete this model from the browser? Session copies in the salon will be kept.')) {
    notice.value = await studio.deleteSavedModel(id) ? (i18nStore.locale === 'es' ? 'Modelo eliminado de la biblioteca.' : 'Model deleted from library.') : '';
  }
}

onMounted(() => {
  if (!canvas.value || !container.value) return;
  try {
    manager = new ComparatorSceneManager(canvas.value, (message) => { error.value = message; });
    manager.setTheme(themeStore.theme);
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
  cloudController?.abort();
  codeController?.abort();
  resizeObserver?.disconnect(); intersectionObserver?.disconnect();
  manager?.dispose(); manager = null;
});
</script>

<template>
  <section class="min-w-0 space-y-5" aria-label="The Comparator 2.0">
    <section v-if="authStore.isAuthenticated" class="panel space-y-3 p-5" :aria-label="i18nStore.locale === 'es' ? 'Biblioteca en la nube' : 'Cloud library'">
      <h3>{{ i18nStore.locale === 'es' ? 'Mis publicaciones en la nube' : 'My cloud publications' }}</h3>
      <p class="text-xs">{{ i18nStore.locale === 'es' ? 'Importa un modelo para guardarlo en tu biblioteca local.' : 'Import a model to save it in your local library.' }}</p>
      <button v-for="model in authStore.userModels" :key="model.id" class="secondary-button mr-2" :disabled="importingCloud" @click="importCloud(model.id)">{{ model.name }}</button>
      <nav class="flex gap-3" :aria-label="i18nStore.locale === 'es' ? 'Páginas de mi biblioteca' : 'My library pages'">
        <button class="secondary-button" :disabled="authStore.userModelsPage <= 1" @click="cloudPage(-1)">{{ t('common.back') }}</button>
        <span>{{ authStore.userModelsPage }} / {{ Math.max(1, authStore.userModelsTotalPages) }}</span>
        <button class="secondary-button" :disabled="authStore.userModelsPage >= authStore.userModelsTotalPages" @click="cloudPage(1)">{{ i18nStore.locale === 'es' ? 'Siguiente' : 'Next' }}</button>
      </nav>
    </section>
    <div class="panel space-y-5 p-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('comparator.salonEyebrow') }}</p>
          <h2 class="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('comparator.title') }}</h2>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <!-- Formulario rápido de importación por código -->
          <form @submit.prevent="importByCode" class="flex items-center gap-1.5" role="search" aria-label="Importar por código">
            <input
              v-model="importCode"
              type="text"
              maxlength="12"
              class="field py-1 px-2.5 text-xs font-mono uppercase w-28 sm:w-32"
              :placeholder="t('comparator.importCodePlaceholder')"
              :disabled="importingCode || !canAdd"
            />
            <button
              type="submit"
              class="secondary-button text-xs py-1 px-2.5 gap-1"
              :disabled="importingCode || !importCode.trim() || !canAdd"
            >
              <Download class="size-3.5" />
              <span>{{ importingCode ? t('common.loading') : t('comparator.importCode') }}</span>
            </button>
          </form>

          <button class="primary-button disabled:cursor-not-allowed disabled:opacity-40" :disabled="!canAdd" @click="addModel(currentModel)" data-testid="add-current-model">
            + {{ t('comparator.addCurrentModel') }}
          </button>
        </div>
      </div>
      <p class="text-xs leading-6 text-slate-600 dark:text-slate-400">{{ t('comparator.sessionCopies', { count: entries.length, rendered: renderedCount }) }}</p>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label class="space-y-2 text-xs text-slate-700 dark:text-slate-300"><span>{{ t('comparator.sortLabel') }}</span>
          <select v-model="sort" class="field block w-full" data-testid="comparison-sort">
            <option value="load">{{ t('comparator.sortLoad') }}</option>
            <option value="length">{{ t('comparator.sortLength') }}</option>
            <option value="girth">{{ t('comparator.sortGirth') }}</option>
            <option value="volume">{{ t('comparator.sortVolume') }}</option>
          </select>
        </label>
        <label class="space-y-2 text-xs text-slate-700 dark:text-slate-300"><span>{{ t('comparator.layout') }}</span>
          <select v-model="layout" class="field block w-full" data-testid="comparison-layout">
            <option value="line">{{ t('comparator.line') }}</option>
            <option value="ghost" :disabled="entries.length < 2">{{ t('comparator.ghost') }}</option>
          </select>
        </label>
        <label class="space-y-2 text-xs text-slate-700 dark:text-slate-300"><span>{{ t('comparator.references') }}</span>
          <select v-model="reference" class="field block w-full" data-testid="comparison-reference">
            <option value="none">{{ t('comparator.refNone') }}</option>
            <option v-for="(object, key) in REFERENCE_OBJECTS" :key="key" :value="key">{{ t(`comparator.referencesList.${key}.name`) || object.name }}</option>
          </select>
        </label>
        <label class="space-y-3 text-xs text-slate-700 dark:text-slate-300" :class="{ 'opacity-40': layout === 'ghost' }">
          <span class="flex justify-between gap-2">{{ showBodyContext ? t('bodyContext.spacing') : t('comparator.spacingLabel') }} <output for="comparison-spacing" class="font-mono text-indigo-700 dark:text-indigo-200">{{ spacing }} cm</output></span>
          <input id="comparison-spacing" v-model.number="spacing" type="range" min="8" max="30" step="1" :disabled="layout === 'ghost'" class="mt-4 block w-full accent-indigo-500" />
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button class="secondary-button" :aria-pressed="showBodyContext" data-testid="comparator-body-toggle"
          @click="showBodyContext = !showBodyContext">{{ t('bodyContext.toggle') }}</button>
        <button class="secondary-button" :aria-pressed="showRuler" @click="showRuler = !showRuler">{{ t('comparator.globalRuler') }}</button>
        <label v-if="layout === 'ghost'" class="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
          <input v-model="wireframe" type="checkbox" class="accent-indigo-500" data-testid="ghost-wireframe" />{{ t('comparator.ghostWireframe') }}
        </label>
        <p class="text-[10px] leading-6 text-slate-500 dark:text-slate-400">{{ t('comparator.scaleNote') }}</p>
      </div>
      <div v-if="showBodyContext" class="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
        <div v-for="entry in sortedEntries" :key="entry.key" class="flex flex-wrap gap-x-3">
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">#{{ entry.order }} {{ entry.model.name }}</span>
          <BodyContextInfo compact :profile="entry.model.bodyProfile" />
        </div>
        <p class="text-[11px] leading-5 text-slate-500">{{ t('bodyContext.disclaimer') }}</p>
        <p v-if="usesBodyReference" class="text-[11px] leading-5 text-slate-500">
          {{ t('bodyContext.referenceNote') }}
          <a :href="BODY_REFERENCE.heightSource" target="_blank" rel="noopener noreferrer" class="underline">NCD-RisC / OWID</a>
          · <a :href="BODY_REFERENCE.bmiSource" target="_blank" rel="noopener noreferrer" class="underline">NCD-RisC 2016</a>
        </p>
        <p v-if="layout === 'ghost'" class="text-[11px] text-slate-500">{{ t('bodyContext.ghostNote') }}</p>
      </div>
      <div v-if="layout === 'ghost'" class="grid gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 sm:grid-cols-2">
        <label v-for="slot in [0, 1]" :key="slot" class="space-y-2 text-xs" :class="slot === 0 ? 'text-cyan-700 dark:text-cyan-300' : 'text-pink-700 dark:text-pink-300'">
          <span>Modelo {{ slot + 1 }} · {{ slot === 0 ? 'Cian' : 'Magenta' }}</span>
          <select :value="ghostIds[slot]" class="field block w-full" :data-testid="`ghost-slot-${slot}`" @change="comparator.setGhostMember(slot, ($event.target as HTMLSelectElement).value)">
            <option v-for="entry in entries" :key="entry.key" :value="entry.key">#{{ entry.order }} {{ entry.model.name }}{{ entry.visible ? '' : ' (oculto)' }}</option>
          </select>
        </label>
        <p class="text-xs leading-6 text-slate-600 dark:text-slate-400 sm:col-span-2">{{ t('comparator.ghostOverlayNote') }}</p>
      </div>
    </div>
    <p v-if="notice" role="status" class="flex items-center justify-between gap-4 rounded-xl border border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 p-4 text-xs leading-6 text-indigo-900 dark:text-indigo-200">{{ notice }}<button class="icon-button" aria-label="Cerrar aviso del comparador" @click="notice = ''">×</button></p>
    <div class="panel overflow-hidden">
      <div class="flex flex-wrap justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3 font-mono text-[10px] text-slate-500 dark:text-slate-400">
        <span>{{ layout === 'ghost' ? 'GHOST / CIAN + MAGENTA' : 'SIDE BY SIDE / ESCALA COMPARTIDA' }}</span>
        <span>{{ is2D ? t('viewport.orthographic') : t('viewport.perspective') }}</span>
      </div>
      <div ref="container" class="viewport-grid relative h-[560px] min-w-0 sm:h-[640px]">
        <canvas ref="canvas" data-testid="comparator-canvas" class="absolute inset-0 block size-full touch-none" tabindex="0" aria-label="Salón 3D comparativo. Arrastra para orbitar y utiliza la rueda o pellizco para ampliar."></canvas>
        <div v-if="error || !ready" class="absolute inset-0 z-10 grid place-items-center bg-slate-950/85 p-8 text-center"><p :role="error ? 'alert' : 'status'" class="max-w-lg text-sm leading-7 text-slate-300">{{ error || t('viewport.preparing') }}</p></div>
        <div v-else-if="!renderedCount" class="absolute inset-x-5 top-1/4 z-10 mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-950/90 p-6 text-center shadow-lg">
          <h3 class="text-lg font-semibold text-slate-900 dark:text-slate-100">{{ entries.length ? t('comparator.noVisibleModels') : t('comparator.readyToStart') }}</h3>
          <p class="mt-3 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ entries.length ? t('comparator.noVisibleModelsHelp') : t('comparator.readyToStartHelp') }}</p>
          <div class="mt-4 flex flex-wrap justify-center gap-2"><button v-if="canAdd" class="primary-button" @click="addModel(currentModel)">{{ t('comparator.compareCurrent') }}</button><button class="secondary-button" @click="studio.activeTab = 'studio'">{{ t('comparator.goToStudio') }}</button></div>
        </div>
        <div v-if="layout === 'ghost'" class="pointer-events-none absolute inset-x-4 top-4 flex flex-wrap justify-center gap-2">
          <span v-for="(entry, index) in ghostPair" :key="entry.key" class="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-950/85 px-3 py-2 text-[10px]" :class="index === 0 ? 'text-cyan-700 dark:text-cyan-300' : 'text-pink-700 dark:text-pink-300'">#{{ entry.order }} {{ entry.model.name }} · {{ format(entry.model.dimensions.length) }} / {{ format(entry.model.dimensions.girth) }} cm</span>
        </div>
        <div v-if="showToolbar" class="absolute inset-x-3 bottom-4 z-20 flex flex-wrap justify-center gap-2 rounded-xl border border-slate-300/80 dark:border-slate-700/50 bg-white/90 dark:bg-slate-950/85 p-2 backdrop-blur-md shadow-md" role="toolbar" aria-label="Cámara del comparador">
          <button class="secondary-button" :disabled="!ready || !!error" @click="resetCamera">{{ t('comparator.centerView') }}</button>
          <button class="secondary-button" :disabled="!ready || !!error" @click="setView('front')">{{ t('comparator.frontView') }}</button>
          <button class="secondary-button" :disabled="!ready || !!error" @click="setView('back')">{{ t('comparator.dorsalView') }}</button>
          <button class="secondary-button" :disabled="!ready || !!error" @click="setView('side')">{{ t('comparator.sideView') }}</button>
          <button class="secondary-button" :disabled="!ready || !!error" :aria-pressed="is2D" @click="is2D = !is2D">{{ is2D ? t('comparator.toggle2D3D') : t('comparator.toggle3D2D') }}</button>
          <button
            class="secondary-button gap-1.5"
            :disabled="!ready || !!error"
            :aria-pressed="showCurvature"
            @click="comparator.toggleCurvature()"
            :title="showCurvature ? t('comparator.disableCurvatureHelp') : t('comparator.enableCurvatureHelp')"
          >
            <Activity class="size-3.5" />
            <span>{{ showCurvature ? t('comparator.curvaturesOn') : t('comparator.curvaturesOff') }}</span>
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
      <p v-if="selectedReference" class="border-t border-slate-200 dark:border-slate-800 p-4 text-xs leading-6 text-slate-600 dark:text-slate-400">
        {{ selectedReference.description }}
        <a :href="selectedReference.source" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center gap-1 ml-1">
          <span>{{ t('comparator.referenceSource') }}</span>
          <ExternalLink class="size-3" />
        </a>
      </p>
      <p class="border-t border-slate-200 dark:border-slate-800 px-5 py-3 text-[10px] leading-6 text-slate-500 dark:text-slate-400">{{ t('comparator.referenceNotice') }}</p>
    </div>

    <details class="panel overflow-hidden" open>
      <summary class="cursor-pointer px-5 py-5 text-sm font-semibold text-slate-900 dark:text-slate-100">{{ t('comparator.metricsTitle', { count: entries.length }) }}</summary>
      <p v-if="!entries.length" class="px-5 pb-5 text-xs text-slate-600 dark:text-slate-400">{{ t('comparator.metricsEmpty') }}</p>
      <div v-else class="max-w-full overflow-x-auto border-t border-slate-200 dark:border-slate-800" tabindex="0" role="region" aria-label="Tabla de métricas comparativas">
        <table class="w-full text-left text-xs" data-testid="comparison-table">
          <caption class="sr-only">Modelos en columnas, medidas en centímetros y estimaciones educativas. Puedes desplazarte horizontalmente.</caption>
          <thead><tr class="bg-slate-50 dark:bg-slate-950/50">
            <th scope="col" class="min-w-40 p-4 text-slate-600 dark:text-slate-400 font-semibold">{{ t('comparator.metricHeader') }}</th>
            <th v-for="entry in sortedEntries" :key="entry.key" scope="col" class="min-w-52 max-w-64 p-4 font-semibold text-slate-800 dark:text-slate-200" :data-model-key="entry.key">
              <span class="mr-2 inline-block size-2 rounded-full" :style="{ backgroundColor: entry.model.skin.toneHex }" aria-hidden="true"></span><span class="break-words">#{{ entry.order }} {{ entry.model.name }}</span>
              <span v-if="!isRendered(entry.key)" class="mt-2 block text-[10px] text-slate-500 dark:text-slate-400 font-normal">{{ !entry.visible ? t('comparator.hide') : 'Fuera del par Ghost' }}</span>
            </th>
          </tr></thead>
          <tbody>
            <tr v-for="metric in metrics" :key="metric.label" class="border-t border-slate-200 dark:border-slate-800/70"><th scope="row" class="p-4 font-normal text-slate-600 dark:text-slate-400">{{ metric.label }}</th><td v-for="entry in sortedEntries" :key="entry.key" class="p-4 font-mono font-medium text-slate-800 dark:text-slate-200">{{ metric.value(entry.model) }}</td></tr>
            <tr class="border-t border-slate-200 dark:border-slate-800"><th scope="row" class="p-4 font-normal text-slate-600 dark:text-slate-400">{{ t('comparator.actionsHeader') }}</th><td v-for="entry in sortedEntries" :key="entry.key" class="p-3">
              <div class="flex flex-wrap gap-1">
                <button class="secondary-button" :aria-label="`${entry.visible ? t('comparator.hide') : t('comparator.show')} ${entry.order}`" :aria-pressed="entry.visible" @click="comparator.toggleVisibility(entry.key)">{{ entry.visible ? t('comparator.hide') : t('comparator.show') }}</button>
                <button class="secondary-button" :disabled="!isRendered(entry.key) || !ready || !!error" :aria-label="`${t('comparator.focus')} ${entry.order}`" @click="focusModel(entry.key)">{{ t('comparator.focus') }}</button>
                <button class="secondary-button text-rose-600 dark:text-rose-300" :aria-label="`${t('comparator.remove')} ${entry.order}`" @click="removeModel(entry.key)">{{ t('comparator.remove') }}</button>
              </div>
            </td></tr>
          </tbody>
        </table>
      </div>
      <p class="border-t border-slate-200 dark:border-slate-800 p-4 text-[10px] leading-6 text-slate-500 dark:text-slate-400">{{ t('comparator.metricsDisclaimer') }}</p>
    </details>

    <details class="panel p-5">
      <summary class="cursor-pointer text-sm font-semibold text-slate-900 dark:text-slate-100">{{ t('comparator.libraryTitle', { count: savedModels.length, location: studio.storageLocation }) }}</summary>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3"><p class="text-xs leading-6 text-slate-600 dark:text-slate-400">{{ t('comparator.libraryHelp') }}</p><button class="secondary-button" @click="newModel">{{ t('comparator.newInStudio') }}</button></div>
      <p v-if="!savedModels.length" class="mt-4 text-xs text-slate-500 dark:text-slate-400">{{ t('comparator.libraryEmpty') }}</p>
      <div class="mt-4 grid gap-3 md:grid-cols-2">
        <article v-for="model in savedModels" :key="model.id" class="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
          <h3 class="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{{ model.name }}</h3><p class="mt-2 font-mono text-xs text-slate-600 dark:text-slate-400">{{ format(model.dimensions.length) }} cm · {{ format(model.dimensions.girth) }} cm de perímetro</p>
          <div class="mt-4 flex flex-wrap gap-2"><button class="secondary-button" :disabled="!canAdd" @click="addModel(model)">{{ t('comparator.addToCompare') }}</button><button class="secondary-button" @click="openModel(model.id)">{{ t('comparator.openInStudio') }}</button><button class="secondary-button text-rose-600 dark:text-rose-300" :disabled="studio.storageBusy" @click="deleteSaved(model.id)">{{ t('comparator.deleteSaved') }}</button></div>
        </article>
      </div>
    </details>
  </section>
</template>

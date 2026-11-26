<script setup lang="ts">
import { apiRequest, errorMessage } from '../services/api';
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { useThemeStore } from '../stores/useThemeStore';
import { useI18nStore } from '../stores/useI18nStore';
import { useAuthStore } from '../stores/useAuthStore';
import { SceneManager, type QuickView } from '../three/SceneManager';
import { getCountryFlagUrl, getCountryName } from '../utils/countries';
import { cylindricalVolume, nominalWidth } from '../utils/modelMetrics';
import { NORMAL_REFERENCES, percentileOf } from '../utils/statistics';
import { CONDOM_BANDS } from '../utils/health';
import { communityBodyProfile } from '../utils/bodyProfile';
import BodyContextInfo from './BodyContextInfo.vue';
import type { DickifierModel, CommunityModelSummary } from '../types/dickifier';
import {
  X,
  BadgeCheck,
  User,
  Eye,
  EyeOff,
  ThumbsUp,
  Box,
  RotateCcw,
  Ruler,
  Grid,
  Scale,
  Copy,
  Check,
  FileText,
  Activity,
} from 'lucide-vue-next';

const props = defineProps<{
  model: DickifierModel | null;
  summary: CommunityModelSummary | null;
  isOpen: boolean;
}>();

const emit = defineEmits<{
  close: [];
  vote: [id: string];
  addToComparator: [model: DickifierModel];
  cloneToStudio: [model: DickifierModel];
}>();

const themeStore = useThemeStore();
const i18nStore = useI18nStore();
const authStore = useAuthStore();
const { t } = i18nStore;

const containerRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const error = ref('');
const ready = ref(false);

const is2DMode = ref(false);
const showRuler = ref(true);
const showBodyContext = ref(false);
const inspectedProfile = computed(() => communityBodyProfile(props.summary ?? {}, props.model?.bodyProfile));
const wireframe = ref(false);
const isCurved = ref(true); // Curvo por defecto
const showToolbar = ref(true);
const isVoting = ref(false);
const localUpvotes = ref<number | null>(null);
const copiedCode = ref(false);

function getRenderModel(): DickifierModel | null {
  if (!props.model) return null;
  if (isCurved.value) return { ...props.model, bodyProfile: inspectedProfile.value };
  return {
    ...props.model,
    bodyProfile: inspectedProfile.value,
    curvature: {
      ...props.model.curvature,
      direction: 'straight',
      degrees: 0,
      erectionAngle: 90,
    },
  };
}

function updateSceneModel() {
  const target = getRenderModel();
  if (target && manager) {
    manager.updateModel(target);
  }
}

watch(isCurved, updateSceneModel);
watch(inspectedProfile, updateSceneModel);

async function copyShortCode() {
  const code = props.model?.shortCode || props.summary?.shortCode;
  if (!code) return;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
      copiedCode.value = true;
      setTimeout(() => {
        copiedCode.value = false;
      }, 2500);
    }
  } catch (err) {
    console.error('Failed to copy shortcode:', err);
  }
}

// Pestaña en móvil (< 1024px)
const mobileTab = ref<'3d' | 'spec'>('3d');

let manager: SceneManager | null = null;
let resizeObserver: ResizeObserver | null = null;
let initRafId: number | null = null;

function cancelInitRaf() {
  if (initRafId !== null) {
    cancelAnimationFrame(initRafId);
    initRafId = null;
  }
}

const quickViews = computed<{ id: QuickView; label: string }[]>(() => [
  { id: 'front', label: t('viewport.views.front') },
  { id: 'side', label: t('viewport.views.side') },
  { id: 'back', label: t('viewport.views.back') },
  { id: 'top', label: t('viewport.views.top') },
]);

// Cálculos Biométricos
const lengthCm = computed(() => props.model?.dimensions.length ?? props.summary?.lengthCm ?? 0);
const girthCm = computed(() => props.model?.dimensions.girth ?? props.summary?.girthCm ?? 0);
const formattedLength = computed(() => lengthCm.value.toFixed(1));
const formattedGirth = computed(() => girthCm.value.toFixed(1));

const calculatedVol = computed(() => {
  if (props.model) return cylindricalVolume(props.model.dimensions);
  if (props.summary) return props.summary.volumeCm3;
  return 0;
});
const formattedVolume = computed(() => calculatedVol.value.toFixed(1));

const lengthPercentile = computed(() =>
  percentileOf(lengthCm.value, NORMAL_REFERENCES.length).toFixed(1)
);
const girthPercentile = computed(() =>
  percentileOf(girthCm.value, NORMAL_REFERENCES.girth).toFixed(1)
);

const nominalWidthMm = computed(() => nominalWidth(girthCm.value));
const formattedNominal = computed(() => nominalWidthMm.value.toFixed(0));

const condomSizeLabel = computed(() => {
  const cuts = CONDOM_BANDS.slice(1).map((band, index) => (CONDOM_BANDS[index]!.max + band.min) / 2);
  const w = nominalWidthMm.value;
  if (w < cuts[0]!) return 'Snug / Ceñido (47-49mm)';
  if (w < cuts[1]!) return 'Estándar (52-54mm)';
  if (w < cuts[2]!) return 'Grande / XL (56-60mm)';
  return 'Extra Grande / XXL (64-69mm)';
});

const curvatureText = computed(() => {
  const direction = props.model?.curvature.direction ?? props.summary?.curvatureDirection ?? 'straight';
  const degrees = props.model?.curvature.degrees ?? props.summary?.curvatureDegrees ?? 0;
  if (degrees === 0 || direction === 'straight') return t('badge.straight');
  const dirName = t(`badge.directions.${direction}`) || direction;
  return t('badge.curvatureTowards', { degrees, direction: dirName });
});

const countryName = computed(() => {
  if (!props.summary?.countryCode) return '';
  return getCountryName(props.summary.countryCode, i18nStore.locale);
});

const formattedDate = computed(() => {
  if (!props.summary?.createdAt) return '';
  try {
    return new Date(props.summary.createdAt).toLocaleDateString(
      i18nStore.locale === 'es' ? 'es-ES' : 'en-US',
      { day: '2-digit', month: 'short', year: 'numeric' }
    );
  } catch {
    return props.summary.createdAt;
  }
});

const displayedUpvotes = computed(() =>
  localUpvotes.value !== null ? localUpvotes.value : (props.summary?.upvotesCount ?? 0)
);

function init3D(attempt = 0) {
  cancelInitRaf();
  if (!props.isOpen || !props.model || !canvasRef.value || !containerRef.value) return;

  const width = containerRef.value.clientWidth;
  const height = containerRef.value.clientHeight;

  // Si las dimensiones aún son 0 (esperar montaje o renderizado de Teleport)
  if (width <= 0 || height <= 0) {
    if (attempt < 30) {
      initRafId = requestAnimationFrame(() => {
        init3D(attempt + 1);
      });
      return;
    }
  }

  try {
    if (manager) {
      manager.dispose();
      manager = null;
    }

    manager = new SceneManager(canvasRef.value, (msg) => {
      error.value = msg;
    });

    manager.setTheme(themeStore.theme);
    const finalWidth = width > 0 ? width : (containerRef.value.clientWidth || 400);
    const finalHeight = height > 0 ? height : (containerRef.value.clientHeight || 400);
    manager.resize(finalWidth, finalHeight);
    const target = getRenderModel();
    if (target) manager.updateModel(target);
    manager.setBodyContext(showBodyContext.value);
    manager.set2DMode(is2DMode.value);
    manager.toggleRuler(showRuler.value);
    manager.setWireframe(wireframe.value);
    manager.setActive(true);
    manager.resetCamera();

    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = new ResizeObserver(([entry]) => {
      if (entry && manager) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          manager.resize(w, h);
        }
      }
    });
    resizeObserver.observe(containerRef.value);

    ready.value = true;
    error.value = '';
  } catch (err) {
    console.warn('Error al inicializar SceneManager en el visor comunitario:', err);
    error.value = t('viewport.webglUnavailable');
  }
}

function destroy3D() {
  cancelInitRaf();
  resizeObserver?.disconnect();
  resizeObserver = null;
  manager?.dispose();
  manager = null;
  ready.value = false;
  error.value = '';
}

// Watcher unificado a prueba de condiciones de carrera
watch(
  [() => props.isOpen, () => props.model],
  async ([open, model]) => {
    if (!open) {
      document.body.style.overflow = '';
      destroy3D();
      return;
    }

    localUpvotes.value = props.summary?.upvotesCount ?? null;
    document.body.style.overflow = 'hidden';
    mobileTab.value = '3d';
    isCurved.value = true;

    if (open && model) {
      await nextTick();
      if (!manager) {
        init3D();
      } else {
        updateSceneModel();
      }
    }
  },
  { immediate: true }
);

watch(
  () => props.model,
  (newModel) => {
    if (newModel && manager) {
      updateSceneModel();
    }
  },
  { deep: true }
);

watch(mobileTab, (tab) => {
  if (tab === '3d' && manager && containerRef.value) {
    nextTick(() => {
      requestAnimationFrame(() => {
        if (containerRef.value && manager) {
          const w = containerRef.value.clientWidth;
          const h = containerRef.value.clientHeight;
          if (w > 0 && h > 0) {
            manager.resize(w, h);
            manager.resetCamera();
          }
        }
      });
    });
  }
});

watch(is2DMode, (v) => manager?.set2DMode(v));
watch(showRuler, (v) => manager?.toggleRuler(v));
watch(showBodyContext, (v) => manager?.setBodyContext(v));
watch(wireframe, (v) => manager?.setWireframe(v));
watch(() => themeStore.theme, (theme) => manager?.setTheme(theme));

function resetCamera() {
  manager?.resetCamera();
}

function setView(view: QuickView) {
  manager?.setView(view);
}

async function handleVote() {
  if (!props.summary || authStore.hasVoted(props.summary.id) || isVoting.value) return;
  const modelId = props.summary.id;
  isVoting.value = true;
  try {
    const res = await apiRequest(`/api/dickifier/models/${props.summary.id}/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });
    if (res.ok) {
      const data = await res.json();
      authStore.markVoted(modelId);
      if (!props.isOpen || props.summary?.id !== modelId) return;
      localUpvotes.value = data.upvotesCount;
      emit('vote', modelId);
    }
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    isVoting.value = false;
  }
}

function handleAddToComparator() {
  if (props.model) {
    emit('addToComparator', { ...props.model, bodyProfile: inspectedProfile.value });
  }
}

function handleCloneToStudio() {
  if (!props.model) return;
  const confirmed = window.confirm(t('community.cloneConfirm'));
  if (confirmed) {
    emit('cloneToStudio', { ...props.model, bodyProfile: inspectedProfile.value });
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.isOpen) {
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  document.body.style.overflow = '';
  destroy3D();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      :aria-label="t('community.viewerTitle')"
      @click.self="emit('close')"
    >
      <div
        class="w-full max-w-6xl h-[94vh] sm:h-[90vh] rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100"
      >
        <!-- BARRA SUPERIOR (Encabezado con Badges y Acciones) -->
        <header class="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 shrink-0">
          <!-- Identidad del Modelo -->
          <div class="flex items-center gap-2.5 min-w-0">
            <h2 class="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate tracking-tight" :title="model?.name || summary?.name">
              {{ model?.name || summary?.name || 'Modelo' }}
            </h2>

            <!-- Badge de Código Único Corto -->
            <div
              v-if="model?.shortCode || summary?.shortCode"
              class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-400/30 px-2 py-0.5 text-xs text-indigo-700 dark:text-indigo-300 shrink-0 font-mono"
            >
              <span class="font-bold">#{{ model?.shortCode || summary?.shortCode }}</span>
              <button
                type="button"
                class="hover:text-indigo-900 dark:hover:text-white transition p-0.5 cursor-pointer"
                :title="t('community.copyShortCode')"
                @click.stop="copyShortCode"
              >
                <Check v-if="copiedCode" class="size-3 text-emerald-600 dark:text-emerald-400" />
                <Copy v-else class="size-3" />
              </button>
            </div>

            <!-- Badge de Autoría -->
            <span
              v-if="summary?.status === 'registered' && summary?.authorUsername"
              class="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-400/30 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 shrink-0"
            >
              <BadgeCheck class="size-3.5 text-indigo-600 dark:text-indigo-400" />
              <span class="truncate max-w-[100px] sm:max-w-none">@{{ summary.authorUsername }}</span>
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700/60 shrink-0"
            >
              <User class="size-3.5 text-slate-400" />
              <span>{{ t('community.anonymousAuthor') }}</span>
            </span>

            <!-- Bandera de País Real FlagCDN -->
            <div
              v-if="summary?.countryCode"
              class="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 border border-slate-200 dark:border-slate-800 shadow-xs shrink-0"
              :title="countryName"
            >
              <img
                v-if="getCountryFlagUrl(summary.countryCode)"
                :src="getCountryFlagUrl(summary.countryCode)!"
                :alt="summary.countryCode"
                class="h-3.5 w-auto rounded-xs object-cover"
                loading="lazy"
              />
              <span class="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{{ summary.countryCode }}</span>
            </div>
          </div>

          <!-- Métricas de Interacción y Botón Cerrar -->
          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <!-- Vistas -->
            <span class="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono" :title="t('community.views')">
              <Eye class="size-3.5 text-slate-400" />
              <span>{{ summary?.viewsCount ?? 0 }}</span>
            </span>

            <!-- Botón de Votar (Thumbs Up) -->
            <button
              v-if="summary"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
              :class="authStore.hasVoted(summary.id)
                ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'"
              :disabled="authStore.hasVoted(summary.id) || isVoting"
              :title="authStore.hasVoted(summary.id) ? t('community.alreadyLiked') : t('community.likeThis')"
              @click="handleVote"
            >
              <ThumbsUp
                class="size-3.5 transition-transform"
                :class="{
                  'fill-current text-indigo-600 dark:text-indigo-400': authStore.hasVoted(summary.id),
                  'group-hover:scale-110': !authStore.hasVoted(summary.id),
                }"
              />
              <span class="font-mono">{{ displayedUpvotes }}</span>
            </button>

            <!-- Botón de Cerrar Modal -->
            <button
              type="button"
              class="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              :aria-label="t('common.close')"
              @click="emit('close')"
            >
              <X class="size-5" />
            </button>
          </div>
        </header>

        <!-- SUB-HEADER MÓVIL: SELECTOR SEGMENTADO [ Visor 3D ] / [ Ficha Técnica ] -->
        <div class="flex lg:hidden items-center justify-center px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 shrink-0">
          <div class="inline-flex rounded-xl bg-slate-200/90 dark:bg-slate-800/90 p-1 w-full max-w-xs text-xs font-medium shadow-inner">
            <button
              type="button"
              class="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all"
              :class="mobileTab === '3d'
                ? 'bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
              @click="mobileTab = '3d'"
            >
              <Box class="size-4" />
              <span>{{ t('community.viewer3D') }}</span>
            </button>
            <button
              type="button"
              class="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all"
              :class="mobileTab === 'spec'
                ? 'bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
              @click="mobileTab = 'spec'"
            >
              <FileText class="size-4" />
              <span>{{ t('community.specSheet') }}</span>
            </button>
          </div>
        </div>

        <!-- ÁREA PRINCIPAL: GRID DE 2 COLUMNAS (3D Viewport ~68% + Ficha Biométrica ~32%) -->
        <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_380px] overflow-hidden">
          <!-- COLUMNA IZQUIERDA: VIEWPORT 3D DE INSPECCIÓN (PROTAGONISTA) -->
          <div
            ref="containerRef"
            class="relative size-full min-h-[380px] lg:min-h-0 bg-slate-100 dark:bg-slate-950/80 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center overflow-hidden"
            :class="mobileTab === '3d' ? 'flex' : 'hidden lg:flex'"
          >
            <canvas
              ref="canvasRef"
              class="absolute inset-0 block size-full touch-none"
              tabindex="0"
              aria-label="Inspección 3D del modelo anatómico"
            ></canvas>

            <!-- Overlay de carga o error WebGL -->
            <div
              v-if="error || !ready"
              class="absolute inset-0 z-10 grid place-items-center bg-slate-950/85 backdrop-blur-xs p-6 text-center"
            >
              <div class="flex flex-col items-center gap-3">
                <div v-if="!error" class="size-8 rounded-full border-2 border-indigo-500/30 border-t-indigo-500 animate-spin"></div>
                <Box v-else class="size-8 text-rose-400" />
                <p :role="error ? 'alert' : 'status'" class="text-xs sm:text-sm text-slate-300 max-w-sm font-medium">
                  {{ error || t('viewport.preparing') }}
                </p>
              </div>
            </div>

            <!-- Badge Superior Flotante: Indicador de Solo Lectura -->
            <div class="pointer-events-none absolute inset-x-3 sm:inset-x-4 top-3 flex justify-between items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-mono z-10" aria-hidden="true">
              <span class="rounded-md bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 border border-slate-200 dark:border-slate-800 backdrop-blur-xs shadow-xs">
                {{ is2DMode ? t('viewport.orthographic') : t('viewport.perspective') }} · {{ t('viewport.unitScale') }}
              </span>
              <span class="rounded-md bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 border border-slate-200 dark:border-slate-800 backdrop-blur-xs text-indigo-600 dark:text-indigo-400 font-semibold shadow-xs">
                PHALLOLAB · INSPECTOR 3D
              </span>
            </div>

            <!-- BOTONERA FLOTANTE DE HERRAMIENTAS 3D -->
            <div
              v-if="showToolbar"
              class="absolute inset-x-2 sm:inset-x-3 bottom-2 sm:bottom-3 z-20 flex flex-wrap justify-center items-center gap-1 sm:gap-1.5 rounded-xl border border-slate-300/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 p-1 sm:p-1.5 backdrop-blur-md shadow-md text-xs select-none"
              role="toolbar"
              aria-label="Herramientas de inspección 3D"
            >
              <!-- Alternar Proyección 2D / 3D -->
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
                :disabled="!ready || !!error"
                :aria-pressed="is2DMode"
                @click="is2DMode = !is2DMode"
              >
                <Box class="size-3.5" />
                <span>{{ is2DMode ? t('viewport.toggle2Dto3D') : t('viewport.toggle3Dto2D') }}</span>
              </button>

              <!-- Alternar Curvo / Recto -->
              <button type="button" class="secondary-button !py-1 !px-2 text-xs"
                :disabled="!ready || !!error" :aria-pressed="showBodyContext" data-testid="community-body-toggle"
                @click="showBodyContext = !showBodyContext">{{ t('bodyContext.toggle') }}</button>
              <button v-if="showBodyContext" type="button" class="secondary-button !py-1 !px-2 text-xs"
                :disabled="!ready || !!error" data-testid="community-body-detail"
                @click="manager?.focusAnatomy()">{{ t('bodyContext.detail') }}</button>
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
                :disabled="!ready || !!error"
                :aria-pressed="isCurved"
                @click="isCurved = !isCurved"
                :title="isCurved ? t('viewport.straightModeHelp') : t('viewport.curvedModeHelp')"
              >
                <Activity class="size-3.5" />
                <span>{{ isCurved ? t('viewport.curvedView') : t('viewport.straightView') }}</span>
              </button>

              <!-- Centrar Cámara -->
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
                :disabled="!ready || !!error"
                :title="t('viewport.centerCamera')"
                @click="resetCamera"
              >
                <RotateCcw class="size-3.5" />
                <span class="hidden sm:inline">{{ showBodyContext ? t('bodyContext.fullBody') : t('viewport.centerCamera') }}</span>
              </button>

              <!-- Vistas Rápidas -->
              <div class="flex items-center gap-1 border-x border-slate-200 dark:border-slate-800 px-1">
                <button
                  v-for="view in quickViews"
                  :key="view.id"
                  type="button"
                  class="secondary-button !py-1 !px-1.5 text-xs"
                  :disabled="!ready || !!error"
                  @click="setView(view.id)"
                >
                  {{ view.label }}
                </button>
              </div>

              <!-- Regla Médica Milimétrica -->
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
                :disabled="!ready || !!error"
                :aria-pressed="showRuler"
                @click="showRuler = !showRuler"
              >
                <Ruler class="size-3.5" />
                <span>{{ t('viewport.ruler') }}</span>
              </button>

              <!-- Wireframe -->
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
                :disabled="!ready || !!error"
                :aria-pressed="wireframe"
                @click="wireframe = !wireframe"
              >
                <Grid class="size-3.5" />
                <span>{{ t('viewport.mesh') }}</span>
              </button>

              <!-- Ocultar controles -->
              <button
                type="button"
                class="secondary-button !py-1 !px-2 gap-1 text-xs"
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
              class="secondary-button absolute bottom-2 sm:bottom-3 right-2 sm:right-3 z-20 !min-h-8 !px-2.5 !py-1 gap-1.5 text-xs shadow-md backdrop-blur-md bg-white/90 dark:bg-slate-950/90"
              :title="t('viewport.showControls')"
              :aria-label="t('viewport.showControls')"
              @click="showToolbar = true"
            >
              <Eye class="size-3.5 text-indigo-500 dark:text-indigo-400" />
              <span>{{ t('viewport.showControls') }}</span>
            </button>
          </div>

          <!-- COLUMNA DERECHA: FICHA BIOMÉTRICA DE LECTURA (Scroll independiente) -->
          <div
            class="size-full overflow-y-auto p-5 space-y-4 bg-white/70 dark:bg-slate-950/40"
            :class="mobileTab === 'spec' ? 'block' : 'hidden lg:block'"
          >
            <div>
              <span class="block text-[10px] font-mono font-bold tracking-wider text-indigo-600 dark:text-indigo-400 uppercase">
                EXPEDIENTE BIOMÉTRICO
              </span>
              <h3 class="text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {{ t('community.specSheet') }}
              </h3>
            </div>

            <!-- Rejilla de Métricas Principales -->
            <div class="grid grid-cols-2 gap-2.5">
              <!-- Longitud & Percentil -->
              <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
                <span class="block text-[10px] text-slate-500 font-mono">{{ t('badge.length') }}</span>
                <p class="font-mono text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {{ formattedLength }} <span class="text-xs font-normal text-slate-400">cm</span>
                </p>
                <span class="block text-[10px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                  P{{ lengthPercentile }} poblacional
                </span>
              </div>

              <!-- Perímetro / Grosor -->
              <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
                <span class="block text-[10px] text-slate-500 font-mono">{{ t('badge.girth') }}</span>
                <p class="font-mono text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {{ formattedGirth }} <span class="text-xs font-normal text-slate-400">cm</span>
                </p>
                <span class="block text-[10px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                  P{{ girthPercentile }} poblacional
                </span>
              </div>

              <!-- Volumen Cilíndrico Estimado -->
              <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
                <span class="block text-[10px] text-slate-500 font-mono">{{ t('badge.volume') }}</span>
                <p class="font-mono text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {{ formattedVolume }} <span class="text-xs font-normal text-slate-400">cm³</span>
                </p>
                <span class="block text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                  Aprox. cilíndrico
                </span>
              </div>

              <!-- Talla de Preservativo Orientativa -->
              <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
                <span class="block text-[10px] text-slate-500 font-mono">{{ t('badge.condom') }}</span>
                <p class="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {{ formattedNominal }} <span class="text-xs font-normal text-slate-400">mm</span>
                </p>
                <span class="block text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 truncate" :title="condomSizeLabel">
                  {{ condomSizeLabel.split(' ')[0] }}
                </span>
              </div>
            </div>

            <!-- Curvatura -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
              <span class="block text-[10px] text-slate-500 font-mono">{{ t('badge.curvatureAxis') }}</span>
              <p class="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 mt-1">
                {{ curvatureText }}
              </p>
            </div>

            <!-- Datos Demográficos (si existen) -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2">
              <span class="block text-[10px] text-slate-500 font-mono uppercase">{{ t('community.demographics') }}</span>
              <div class="grid grid-cols-2 gap-2 text-xs font-mono">
                <div>
                  <span class="text-slate-400 text-[10px] block">{{ t('community.height') }}</span>
                  <span class="font-semibold text-slate-800 dark:text-slate-200">
                    {{ inspectedProfile.heightCm ? `${inspectedProfile.heightCm} cm` : t('community.notSpecified') }}
                  </span>
                </div>
                <div>
                  <span class="text-slate-400 text-[10px] block">{{ t('community.weight') }}</span>
                  <span class="font-semibold text-slate-800 dark:text-slate-200">
                    {{ inspectedProfile.weightKg ? `${inspectedProfile.weightKg} kg` : t('community.notSpecified') }}
                  </span>
                </div>
              </div>
              <div class="pt-1 border-t border-slate-200 dark:border-slate-800">
                <span class="text-slate-400 text-[10px] block">{{ t('community.country') }}</span>
                <span class="font-semibold text-xs text-slate-800 dark:text-slate-200">
                  {{ countryName ? `${countryName} (${summary?.countryCode})` : t('community.notSpecified') }}
                </span>
              </div>
            </div>

            <!-- Características Anatómicas -->
            <BodyContextInfo v-if="showBodyContext" :profile="inspectedProfile" />
            <div v-if="model" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2 text-xs">
              <span class="block text-[10px] text-slate-500 font-mono uppercase">MORFOLOGÍA ANATÓMICA</span>
              <div class="space-y-1 font-mono text-[11px]">
                <div class="flex justify-between">
                  <span class="text-slate-400">{{ t('inspector.categories.foreskin') }}:</span>
                  <span class="font-semibold text-slate-800 dark:text-slate-200">
                    {{ model.foreskin.isCircumcised ? t('badge.circumcised') : `${t('badge.intact')} (${(model.foreskin.coverage * 100).toFixed(0)}%)` }}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-400">{{ t('badge.veinRelief') }}:</span>
                  <span class="font-semibold text-slate-800 dark:text-slate-200">
                    {{ model.skin.veinIntensity > 0.6 ? t('badge.veinsDense') : model.skin.veinIntensity > 0.2 ? t('badge.veinsSubtle') : t('badge.veinsNone') }}
                  </span>
                </div>
              </div>

              <!-- Muestras de color -->
              <div class="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono">
                <div class="flex items-center gap-1.5">
                  <span class="size-3.5 rounded-full border border-slate-300 dark:border-slate-700" :style="{ backgroundColor: model.skin.toneHex }" aria-hidden="true"></span>
                  <span class="text-slate-500 text-[10px]">Piel</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <span class="size-3.5 rounded-full border border-slate-300 dark:border-slate-700" :style="{ backgroundColor: model.skin.glansColorHex }" aria-hidden="true"></span>
                  <span class="text-slate-500 text-[10px]">Glande</span>
                </div>
              </div>
            </div>

            <!-- Fecha de Publicación -->
            <div v-if="formattedDate" class="pt-1 text-[10px] font-mono text-slate-400 dark:text-slate-500">
              {{ t('community.datePublished') }}: {{ formattedDate }}
            </div>
          </div>
        </div>

        <!-- BARRA INFERIOR DE ACCIONES -->
        <footer class="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/50 shrink-0">
          <div class="flex flex-wrap items-center gap-2">
            <!-- Botón Añadir a The Comparator -->
            <button
              type="button"
              class="primary-button text-xs gap-1.5"
              @click="handleAddToComparator"
            >
              <Scale class="size-4" />
              <span>{{ t('community.addToComparator') }}</span>
            </button>

            <!-- Botón Importar Copia a mi Studio -->
            <button
              type="button"
              class="secondary-button text-xs gap-1.5"
              @click="handleCloneToStudio"
            >
              <Copy class="size-4 text-slate-500 dark:text-slate-400" />
              <span>{{ t('community.cloneToStudio') }}</span>
            </button>
          </div>

          <button
            type="button"
            class="secondary-button text-xs px-4"
            @click="emit('close')"
          >
            {{ t('common.close') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

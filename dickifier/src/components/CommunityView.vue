<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useComparatorStore } from '../stores/useComparatorStore';
import { useAuthStore } from '../stores/useAuthStore';
import { COUNTRIES, getCountryFlagUrl, getCountryName } from '../utils/countries';
import { buildModelFromDetail } from '../utils/communityModel';
import { apiRequest, errorMessage } from '../services/api';
import { listModels, modelDetails, recordModelView } from '../services/communityApi';
import { thumbnailGenerator } from '../three/ThumbnailGenerator';
import { useI18nStore } from '../stores/useI18nStore';
import CommunityModelViewerModal from './CommunityModelViewerModal.vue';
import type {
  CommunityModelSummary,
  CommunityModelDetail,
  CommunityPagedResult,
  GlobalStatsData,
  DickifierModel,
} from '../types/dickifier';
import {
  RotateCw,
  Globe,
  BadgeCheck,
  User,
  ThumbsUp,
  Eye,
  Scale,
  ChevronLeft,
  ChevronRight,
  Plus,
  Box,
  Search,
  X,
} from 'lucide-vue-next';

const store = useDickifierStore();
const comparatorStore = useComparatorStore();
const authStore = useAuthStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

// Filtros y Paginación
const filter = ref<'all' | 'registered' | 'anonymous'>('all');
const sortBy = ref<'recent' | 'votes' | 'length' | 'girth' | 'volume'>('recent');
const selectedCountry = ref<string>('');
const searchQuery = ref('');
const currentPage = ref(1);
const pageSize = ref(12);
let listController: AbortController | null = null;
let detailController: AbortController | null = null;
let pageRevision = 0;
let inspectionRevision = 0;
let thumbnailObserver: IntersectionObserver | null = null;
const thumbnailErrors = ref<Record<string, boolean>>({});
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

// Estado de datos
const models = ref<CommunityModelSummary[]>([]);
const totalCount = ref(0);
const totalPages = ref(1);
const globalStats = ref<GlobalStatsData | null>(null);

// Thumbnails en memoria
const thumbnails = ref<Record<string, string>>({});
const loadingThumbs = ref<Record<string, boolean>>({});

const loadingModels = ref(false);
const loadingStats = ref(false);
const error = ref('');
const loadingModelId = ref<string | null>(null);
const votingIds = ref<Set<string>>(new Set());

function formatCurvature(direction: string, degrees: number): string {
  if (degrees === 0 || direction === 'straight') return t('badge.straight');
  const dirName = t(`badge.directions.${direction}`) || direction;
  return t('badge.curvatureTowards', { degrees, direction: dirName });
}

// Carga de Estadísticas Globales
async function fetchGlobalStats() {
  loadingStats.value = true;
  try {
    const res = await apiRequest('/api/dickifier/stats/global');
    if (res.ok) {
      globalStats.value = await res.json();
    }
  } catch (err) {
    console.error('Error al cargar estadísticas globales:', err);
  } finally {
    loadingStats.value = false;
  }
}

// Generación de Thumbnails asíncrona
async function loadThumbnailForModel(model: CommunityModelSummary, revision: number, signal: AbortSignal) {
  if (thumbnails.value[model.id] || loadingThumbs.value[model.id]) return;
  loadingThumbs.value[model.id] = true;
  try {
    const detail = await modelDetails.load(model.id, signal, model.updatedAt);
    if (revision !== pageRevision || signal.aborted) return;
    const url = await thumbnailGenerator.generateThumbnail(detail, detail.anatomyPayload);
    if (revision !== pageRevision || signal.aborted) return;
    if (url) thumbnails.value[model.id] = url;
    else thumbnailErrors.value[model.id] = true;
  } catch {
    if (revision === pageRevision && !signal.aborted) thumbnailErrors.value[model.id] = true;
  } finally {
    if (revision === pageRevision) loadingThumbs.value[model.id] = false;
  }
}

async function loadAllThumbnails(revision: number, signal: AbortSignal) {
  await nextTick();
  if (revision !== pageRevision || signal.aborted) return;
  thumbnailObserver?.disconnect();
  if (typeof IntersectionObserver === 'undefined') return;
  thumbnailObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      thumbnailObserver?.unobserve(entry.target);
      const model = models.value.find(model => model.id === (entry.target as HTMLElement).dataset.thumbnailId);
      if (model) void loadThumbnailForModel(model, revision, signal);
    }
  }, { rootMargin: '100px' });
  document.querySelectorAll('[data-thumbnail-id]').forEach(element => thumbnailObserver?.observe(element));
}

// Carga de Modelos Paginados
async function fetchModels(clearThumbs = false) {
  const revision = ++pageRevision;
  listController?.abort();
  listController = new AbortController();
  const signal = listController.signal;
  thumbnailObserver?.disconnect();
  thumbnails.value = {};
  loadingThumbs.value = {};
  thumbnailErrors.value = {};
  if (clearThumbs) {
    thumbnailGenerator.clearCache();
    thumbnails.value = {};
  }
  loadingModels.value = true;
  error.value = '';

  const params = new URLSearchParams({
    page: currentPage.value.toString(),
    pageSize: pageSize.value.toString(),
    filter: filter.value,
    sortBy: sortBy.value,
  });

  if (selectedCountry.value) {
    params.set('country', selectedCountry.value);
  }

  if (searchQuery.value.trim()) {
    params.set('search', searchQuery.value.trim());
  }

  try {
    const data = await listModels(params, signal);
    if (revision !== pageRevision || signal.aborted) return;
    models.value = data.items;
    totalCount.value = data.total;
    totalPages.value = Math.max(1, data.totalPages);
    loadingModels.value = false;
    void loadAllThumbnails(revision, signal);
  } catch (err) {
    if (revision === pageRevision && !signal.aborted) error.value = errorMessage(err);
  } finally {
    if (revision === pageRevision) loadingModels.value = false;
  }
}

// Votar por un modelo con ThumbsUp
async function voteModel(model: CommunityModelSummary) {
  if (authStore.hasVoted(model.id) || votingIds.value.has(model.id)) return;
  votingIds.value.add(model.id);

  try {
    const res = await apiRequest(`/api/dickifier/models/${encodeURIComponent(model.id)}/vote`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      model.upvotesCount = data.upvotesCount;
      authStore.markVoted(model.id);
    }
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    votingIds.value.delete(model.id);
  }
}

// Estado del Visor Modal 3D Comunitario (Solo Lectura)
const isViewerOpen = ref(false);
const viewingModel = ref<DickifierModel | null>(null);
const viewingSummary = ref<CommunityModelSummary | null>(null);

// Descargar el modelo anatómico completo desde la API
async function fetchModelDetail(id: string): Promise<DickifierModel | null> {
  const revision = ++inspectionRevision;
  detailController?.abort();
  detailController = new AbortController();
  const signal = detailController.signal;
  loadingModelId.value = id;
  try {
    const summary = models.value.find(model => model.id === id);
    const detail = await modelDetails.load(id, signal, summary?.updatedAt);
    if (revision !== inspectionRevision || signal.aborted) return null;
    return buildModelFromDetail(detail);
  } catch (err) {
    if (revision === inspectionRevision && !signal.aborted) error.value = errorMessage(err);
    return null;
  } finally {
    if (revision === inspectionRevision) loadingModelId.value = null;
  }
}

async function openModelViewer(summary: CommunityModelSummary) {
  viewingSummary.value = summary;
  viewingModel.value = null;
  isViewerOpen.value = true;
  const fullModel = await fetchModelDetail(summary.id);
  if (!isViewerOpen.value || viewingSummary.value?.id !== summary.id) return;
  if (fullModel) {
    viewingModel.value = fullModel;
    recordModelView(summary.id);
  } else if (loadingModelId.value === null) isViewerOpen.value = false;
}

function closeViewer() {
  isViewerOpen.value = false;
  detailController?.abort();
  inspectionRevision++;
  loadingModelId.value = null;
}

// Importar copia a mi Studio (después de confirmación en modal)
function handleCloneToStudio(model: DickifierModel) {
  store.setModel(model);
  isViewerOpen.value = false;
  store.activeTab = 'studio';
}

// Enviar desde Modal a The Comparator
function handleAddModalToComparator(model: DickifierModel) {
  const added = comparatorStore.addModel(model);
  if (!added) {
    alert(i18nStore.locale === 'es' ? 'Se ha alcanzado el límite máximo de modelos en The Comparator (8). Retira uno para agregar este.' : 'Maximum model limit in The Comparator reached (8). Remove one to add this one.');
  }
  isViewerOpen.value = false;
  store.activeTab = 'comparator';
}

function handleModalVote(id: string) {
  const target = models.value.find(m => m.id === id);
  if (target) {
    target.upvotesCount++;
  }
}

// Enviar directamente a The Comparator desde la tarjeta
async function compareModel(summary: CommunityModelSummary) {
  const fullModel = await fetchModelDetail(summary.id);
  if (fullModel) {
    const added = comparatorStore.addModel(fullModel);
    if (!added) {
      alert(i18nStore.locale === 'es' ? 'Se ha alcanzado el límite máximo de modelos en The Comparator (8). Retira uno para agregar este.' : 'Maximum model limit in The Comparator reached (8). Remove one to add this one.');
    }
    store.activeTab = 'comparator';
  }
}

function changePage(delta: number) {
  const next = currentPage.value + delta;
  if (next >= 1 && next <= totalPages.value) {
    currentPage.value = next;
    fetchModels();
  }
}

// Reaccionar a cambios en filtros
watch([filter, sortBy, selectedCountry], () => {
  currentPage.value = 1;
  fetchModels();
});

watch(searchQuery, () => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    currentPage.value = 1;
    fetchModels();
  }, 350);
});

onMounted(() => {
  thumbnailGenerator.clearCache();
  fetchGlobalStats();
  fetchModels();
});

onUnmounted(() => {
  pageRevision++;
  inspectionRevision++;
  listController?.abort();
  detailController?.abort();
  thumbnailObserver?.disconnect();
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
});

defineExpose({
  fetchModels,
  fetchGlobalStats,
});
</script>

<template>
  <div class="space-y-6" aria-label="Repositorio Global Comunitario">
    <!-- Banner de Estadísticas Globales de la Comunidad -->
    <section class="panel p-5 sm:p-6" aria-label="Estadísticas comunitarias">
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <span class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('community.bannerEyebrow') }}</span>
          <h2 class="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 sm:text-xl">
            {{ t('community.bannerTitle') }}
          </h2>
          <p class="text-xs text-slate-600 dark:text-slate-400">
            {{ t('community.bannerSubtitle') }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="secondary-button text-xs gap-2"
            :disabled="loadingStats"
            @click="fetchGlobalStats"
          >
            <RotateCw class="size-3.5" :class="{ 'animate-spin': loadingStats }" />
            <span>{{ loadingStats ? t('community.calculating') : t('community.refreshMetrics') }}</span>
          </button>
        </div>
      </div>

      <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <article class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-500 dark:text-slate-400">{{ t('community.contributedModels') }}</span>
          <p class="mt-1 font-mono text-2xl font-bold text-indigo-700 dark:text-indigo-300">
            {{ globalStats ? globalStats.totalModels : '…' }}
          </p>
          <span class="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">
            {{ globalStats ? t('community.breakdownModels', { registered: globalStats.registeredModels, anonymous: globalStats.anonymousModels }) : t('community.sampleLoading') }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-500 dark:text-slate-400">{{ t('community.meanLength') }}</span>
          <p class="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-300">
            {{ globalStats ? globalStats.meanLengthCm.toFixed(1) : '…' }} <span class="text-xs font-normal text-slate-500">cm</span>
          </p>
          <span class="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">
            {{ globalStats ? t('community.stdDev', { val: globalStats.stdDevLengthCm.toFixed(1) }) : t('common.loading') }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-500 dark:text-slate-400">{{ t('community.meanGirth') }}</span>
          <p class="mt-1 font-mono text-2xl font-bold text-sky-600 dark:text-sky-300">
            {{ globalStats ? globalStats.meanGirthCm.toFixed(1) : '…' }} <span class="text-xs font-normal text-slate-500">cm</span>
          </p>
          <span class="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">
            {{ globalStats ? t('community.stdDev', { val: globalStats.stdDevGirthCm.toFixed(1) }) : t('common.loading') }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-500 dark:text-slate-400">{{ t('community.medianP50') }}</span>
          <p class="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-300">
            {{ globalStats ? `${globalStats.percentiles.p50Length.toFixed(1)} × ${globalStats.percentiles.p50Girth.toFixed(1)}` : '…' }}
          </p>
          <span class="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{{ t('community.medianP50Subtitle') }}</span>
        </article>
      </div>
    </section>

    <!-- Barra de Filtros, Búsqueda y Ordenamiento -->
    <div class="panel flex flex-wrap items-center justify-between gap-4 p-4">
      <!-- Buscador por nombre o código corto -->
      <div class="relative w-full sm:w-64 md:w-72">
        <label for="community-search" class="sr-only">{{ t('community.searchPlaceholder') }}</label>
        <Search class="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400 pointer-events-none" />
        <input
          id="community-search"
          v-model="searchQuery"
          type="search"
          class="field w-full pl-8 pr-7 py-1.5 text-xs"
          :placeholder="t('community.searchPlaceholder')"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          @click="searchQuery = ''"
        >
          <X class="size-3" />
        </button>
      </div>

      <!-- Filtro por tipo de cuenta -->
      <div class="flex flex-wrap items-center gap-1.5" role="radiogroup" :aria-label="t('community.filterAuthor')">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'all' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
          @click="filter = 'all'"
        >
          <Globe class="size-3.5" />
          <span>{{ t('community.filterAll', { count: totalCount }) }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'registered' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
          @click="filter = 'registered'"
        >
          <BadgeCheck class="size-3.5 text-indigo-500 dark:text-indigo-300" />
          <span>{{ t('community.verified') }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'anonymous' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
          @click="filter = 'anonymous'"
        >
          <User class="size-3.5" />
          <span>{{ t('community.anonymous') }}</span>
        </button>
      </div>

      <!-- Selectores de Orden y País -->
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <label for="sort-select" class="text-xs text-slate-600 dark:text-slate-400">{{ t('community.sortBy') }}</label>
          <select
            id="sort-select"
            v-model="sortBy"
            class="field py-1.5 text-xs"
          >
            <option value="recent">{{ t('community.sortRecent') }}</option>
            <option value="votes">{{ t('community.sortVotes') }}</option>
            <option value="length">{{ t('community.sortLength') }}</option>
            <option value="girth">{{ t('community.sortGirth') }}</option>
            <option value="volume">{{ t('community.sortVolume') }}</option>
          </select>
        </div>

        <div class="flex items-center gap-2">
          <label for="country-filter" class="text-xs text-slate-600 dark:text-slate-400">{{ t('community.country') }}</label>
          <select
            id="country-filter"
            v-model="selectedCountry"
            class="field py-1.5 text-xs max-w-44"
          >
            <option value="">{{ t('community.allCountries') }}</option>
            <option v-for="c in COUNTRIES" :key="c.code" :value="c.code">
              {{ c.name }} ({{ c.code }})
            </option>
          </select>
        </div>

        <button
          type="button"
          class="primary-button text-xs py-1.5 gap-1.5"
          @click="authStore.openPublishModal"
        >
          <Plus class="size-3.5" />
          <span>{{ t('community.publishModel') }}</span>
        </button>
      </div>
    </div>

    <!-- Alerta de Error -->
    <p v-if="error" role="alert" class="rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-xs text-rose-800 dark:text-rose-300">
      {{ error }}
      <button class="ml-2 underline font-semibold" @click="fetchModels">{{ t('common.retry') }}</button>
    </p>

    <!-- Estado de Carga -->
    <div v-if="loadingModels" class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <div v-for="i in 8" :key="i" class="panel animate-pulse p-4 space-y-3">
        <div class="h-48 w-full rounded-xl bg-slate-200 dark:bg-slate-800/60"></div>
        <div class="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800"></div>
        <div class="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800/40"></div>
        <div class="h-8 rounded bg-slate-200 dark:bg-slate-800/40"></div>
      </div>
    </div>

    <!-- Estado Vacío -->
    <div
      v-else-if="models.length === 0"
      class="panel p-12 text-center space-y-4"
    >
      <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-indigo-600 dark:text-indigo-400">
        <Globe class="size-7" />
      </div>
      <div>
        <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">{{ t('community.emptyTitle') }}</h3>
        <p class="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {{ t('community.emptySubtitle') }}
        </p>
      </div>
      <div class="flex justify-center gap-3">
        <button
          v-if="selectedCountry || filter !== 'all' || searchQuery"
          type="button"
          class="secondary-button text-xs"
          @click="selectedCountry = ''; filter = 'all'; searchQuery = ''"
        >
          {{ t('community.clearFilters') }}
        </button>
        <button
          type="button"
          class="primary-button text-xs gap-1.5"
          @click="authStore.openPublishModal"
        >
          <Plus class="size-3.5" />
          <span>{{ t('community.publishCurrent') }}</span>
        </button>
      </div>
    </div>

    <!-- Grid de Tarjetas de Modelos Rediseñadas (Hero 3D Protagonista) -->
    <div v-else class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <article
        v-for="model in models"
        :key="model.id"
        :data-thumbnail-id="model.id"
        class="panel p-3.5 flex flex-col justify-between transition-all duration-200 hover:border-indigo-500/40 hover:shadow-lg hover:shadow-indigo-500/5 group"
      >
        <!-- SECCIÓN HERO SUPERIOR: PREVIEW 3D (~65% de la tarjeta) -->
        <div
          class="relative w-full h-[200px] sm:h-[210px] rounded-xl overflow-hidden bg-gradient-to-b from-slate-100 via-slate-200/50 to-slate-100 dark:from-slate-950 dark:via-slate-900/90 dark:to-slate-900/60 border border-slate-200 dark:border-slate-800/80 flex items-center justify-center shadow-inner cursor-pointer"
          role="button"
          tabindex="0"
          :aria-label="t('community.inspectModel', { name: model.name })"
          @click="openModelViewer(model)"
          @keydown.enter.prevent="openModelViewer(model)"
          @keydown.space.prevent="openModelViewer(model)"
        >
          <!-- Badges flotantes superiores -->
          <div class="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2 z-10 pointer-events-none">
            <!-- Badge de Autoría (Izquierda) -->
            <span
              v-if="model.status === 'registered' && model.authorUsername"
              class="inline-flex items-center gap-1 rounded-full bg-white/90 dark:bg-slate-950/80 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30 shadow-sm"
            >
              <BadgeCheck class="size-3 text-indigo-600 dark:text-indigo-400" />
              <span class="truncate max-w-[110px]">@{{ model.authorUsername }}</span>
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 rounded-full bg-white/90 dark:bg-slate-950/80 backdrop-blur-md px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-400 border border-slate-200 dark:border-slate-700/60 shadow-sm"
            >
              <User class="size-3 text-slate-500 dark:text-slate-400" />
              <span>{{ t('community.anonymousAuthor') }}</span>
            </span>

            <!-- Lado Derecho: Badge de Código Corto + Bandera -->
            <div class="flex items-center gap-1.5">
              <span
                v-if="model.shortCode"
                class="inline-flex items-center rounded-md bg-white/90 dark:bg-slate-950/80 backdrop-blur-md px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shadow-sm"
              >
                #{{ model.shortCode }}
              </span>

              <!-- Bandera de País Real FlagCDN -->
              <div
                v-if="model.countryCode"
                class="inline-flex items-center gap-1 rounded-full bg-white/90 dark:bg-slate-950/80 backdrop-blur-md px-2 py-0.5 border border-slate-200 dark:border-slate-700/60 shadow-sm"
                :title="getCountryName(model.countryCode)"
              >
                <img
                  v-if="getCountryFlagUrl(model.countryCode)"
                  :src="getCountryFlagUrl(model.countryCode)!"
                  :alt="model.countryCode"
                  class="h-3 w-auto rounded-xs shadow-xs object-cover"
                  loading="lazy"
                />
                <span class="font-mono text-[10px] text-slate-800 dark:text-slate-300 font-semibold">{{ model.countryCode }}</span>
              </div>
            </div>
          </div>

          <!-- Imagen Snapshot 3D del Modelo Generada en WebP -->
          <div class="size-full flex items-center justify-center p-2">
            <img
              v-if="thumbnails[model.id]"
              :src="thumbnails[model.id]"
              :alt="`Visualización 3D de ${model.name}`"
              class="max-w-full max-h-full object-contain filter drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)] transition-transform duration-300 group-hover:scale-105"
            />
            <div
              v-else
              class="flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-700 animate-pulse"
            >
              <Box class="size-8 text-slate-400 dark:text-slate-700" />
              <span class="font-mono text-[9px] text-slate-500 dark:text-slate-600 tracking-wider">{{ thumbnailErrors[model.id] ? (i18nStore.locale === 'es' ? 'Vista previa no disponible' : 'Preview unavailable') : t('community.rendering3D') }}</span>
            </div>
          </div>
        </div>

        <!-- SECCIÓN INFERIOR: METADATOS DISCRETOS Y ACCIONES -->
        <div class="mt-3.5 space-y-2.5">
          <!-- Nombre del Modelo -->
          <div>
            <h3 class="font-bold text-sm text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-200 transition-colors" :title="model.name">
              {{ model.name }}
            </h3>

            <!-- Tira Horizontal Discreta de Métricas -->
            <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-400">
              <span class="text-slate-900 dark:text-slate-200 font-semibold">{{ model.lengthCm.toFixed(1) }} cm</span>
              <span class="text-slate-400 dark:text-slate-600">·</span>
              <span class="text-slate-900 dark:text-slate-200 font-semibold">{{ model.girthCm.toFixed(1) }} cm</span>
              <span class="text-slate-400 dark:text-slate-600">·</span>
              <span class="text-indigo-700 dark:text-indigo-300 font-medium">{{ formatCurvature(model.curvatureDirection, model.curvatureDegrees) }}</span>
            </div>

            <!-- Estatura / Peso opcional -->
            <div v-if="model.heightCm || model.weightKg" class="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
              <span v-if="model.heightCm">{{ model.heightCm }} cm alt.</span>
              <span v-if="model.heightCm && model.weightKg"> · </span>
              <span v-if="model.weightKg">{{ model.weightKg }} kg</span>
            </div>
          </div>

          <!-- Barra de Interacción: Thumbs Up y Visitas -->
          <div class="flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-2.5 text-xs">
            <span class="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400" :title="t('community.views')">
              <Eye class="size-3.5 text-slate-400 dark:text-slate-500" />
              <span class="font-mono">{{ model.viewsCount }}</span>
            </span>

            <!-- Botón Thumbs Up de Me Gusta -->
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition"
              :class="authStore.hasVoted(model.id)
                ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700/60'"
              :disabled="votingIds.has(model.id) || authStore.hasVoted(model.id)"
              :title="authStore.hasVoted(model.id) ? t('community.alreadyLiked') : t('community.likeThis')"
              @click="voteModel(model)"
            >
              <ThumbsUp
                class="size-3.5 transition-transform"
                :class="{
                  'fill-current text-indigo-600 dark:text-indigo-400': authStore.hasVoted(model.id),
                  'group-hover:scale-110': !authStore.hasVoted(model.id),
                }"
              />
              <span class="font-mono">{{ model.upvotesCount }}</span>
            </button>
          </div>

          <!-- Botones de Acción -->
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              class="primary-button text-[11px] py-1.5 px-2 gap-1.5"
              :disabled="loadingModelId === model.id"
              @click="openModelViewer(model)"
            >
              <Eye class="size-3" />
              <span>{{ loadingModelId === model.id ? t('common.loading') : t('community.inspect') }}</span>
            </button>
            <button
              type="button"
              class="secondary-button text-[11px] py-1.5 px-2 gap-1.5"
              :disabled="loadingModelId === model.id"
              @click="compareModel(model)"
            >
              <Scale class="size-3" />
              <span>{{ t('community.compareInSalon') }}</span>
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Paginación con Iconos Chevron -->
    <nav
      v-if="totalPages > 1"
      class="panel flex items-center justify-between p-4 text-xs"
      aria-label="Paginación de modelos"
    >
      <button
        type="button"
        class="secondary-button text-xs gap-1.5"
        :disabled="currentPage <= 1 || loadingModels"
        @click="changePage(-1)"
      >
        <ChevronLeft class="size-3.5" />
        <span>{{ t('common.back') }}</span>
      </button>

      <span class="text-slate-600 dark:text-slate-400 font-mono">
        {{ t('community.page', { current: currentPage, total: totalPages }) }}
        <span class="hidden sm:inline text-slate-500 ml-2">({{ totalCount }} {{ i18nStore.locale === 'es' ? 'modelos en total' : 'models in total' }})</span>
      </span>

      <button
        type="button"
        class="secondary-button text-xs gap-1.5"
        :disabled="currentPage >= totalPages || loadingModels"
        @click="changePage(1)"
      >
        <span>{{ i18nStore.locale === 'es' ? 'Siguiente' : 'Next' }}</span>
        <ChevronRight class="size-3.5" />
      </button>
    </nav>

    <!-- Modal de Inspección 3D Comunitario (Solo Lectura) -->
    <CommunityModelViewerModal
      :is-open="isViewerOpen"
      :model="viewingModel"
      :summary="viewingSummary"
      @close="closeViewer"
      @vote="handleModalVote"
      @add-to-comparator="handleAddModalToComparator"
      @clone-to-studio="handleCloneToStudio"
    />
  </div>
</template>

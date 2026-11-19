<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useComparatorStore } from '../stores/useComparatorStore';
import { useAuthStore } from '../stores/useAuthStore';
import { COUNTRIES, getCountryFlag, getCountryName } from '../utils/countries';
import { DEFAULT_ANATOMY } from '../config/anatomy';
import { normalizeSection, parseModel } from '../utils/modelValidation';
import type {
  CommunityModelSummary,
  CommunityModelDetail,
  CommunityPagedResult,
  GlobalStatsData,
  DickifierModel,
} from '../types/dickifier';

const store = useDickifierStore();
const comparatorStore = useComparatorStore();
const authStore = useAuthStore();

// Filtros y Paginación
const filter = ref<'all' | 'registered' | 'anonymous'>('all');
const sortBy = ref<'recent' | 'votes' | 'length' | 'girth' | 'volume'>('recent');
const selectedCountry = ref<string>('');
const currentPage = ref(1);
const pageSize = ref(12);

// Estado de datos
const models = ref<CommunityModelSummary[]>([]);
const totalCount = ref(0);
const totalPages = ref(1);
const globalStats = ref<GlobalStatsData | null>(null);

const loadingModels = ref(false);
const loadingStats = ref(false);
const error = ref('');
const loadingModelId = ref<string | null>(null);
const votingIds = ref<Set<string>>(new Set());

// Etiquetas de curvatura
const curvatureLabels: Record<string, string> = {
  straight: 'Recto',
  up: 'Hacia arriba',
  down: 'Hacia abajo',
  left: 'Hacia la izq.',
  right: 'Hacia la der.',
};

function formatCurvature(direction: string, degrees: number): string {
  if (degrees === 0 || direction === 'straight') return 'Recto';
  return `${curvatureLabels[direction] || direction} (${degrees}°)`;
}

// Carga de Estadísticas Globales
async function fetchGlobalStats() {
  loadingStats.value = true;
  try {
    const res = await fetch('/api/dickifier/stats/global');
    if (res.ok) {
      globalStats.value = await res.json();
    }
  } catch (err) {
    console.error('Error al cargar estadísticas globales:', err);
  } finally {
    loadingStats.value = false;
  }
}

// Carga de Modelos Paginados
async function fetchModels() {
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

  try {
    const res = await fetch(`/api/dickifier/models?${params.toString()}`);
    if (!res.ok) {
      throw new Error('No se pudo cargar el listado del repositorio comunitario.');
    }
    const data: CommunityPagedResult<CommunityModelSummary> = await res.json();
    models.value = data.items;
    totalCount.value = data.total;
    totalPages.value = Math.max(1, data.totalPages);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Error desconocido al cargar modelos.';
  } finally {
    loadingModels.value = false;
  }
}

// Votar por un modelo
async function voteModel(model: CommunityModelSummary) {
  if (authStore.hasVoted(model.id) || votingIds.value.has(model.id)) return;
  votingIds.value.add(model.id);

  const headers: Record<string, string> = {
    'X-Voter-Fingerprint': authStore.voterFingerprint,
  };
  if (authStore.token) {
    headers['Authorization'] = `Bearer ${authStore.token}`;
  }

  try {
    const res = await fetch(`/api/dickifier/models/${model.id}/vote`, {
      method: 'POST',
      headers,
    });
    if (res.ok) {
      const data = await res.json();
      model.upvotesCount = data.upvotesCount;
      authStore.markVoted(model.id);
    }
  } catch (err) {
    console.error('Error al votar:', err);
  } finally {
    votingIds.value.delete(model.id);
  }
}

// Construcción segura del modelo Three.js desde JSONB
function buildModelFromDetail(detail: CommunityModelDetail): DickifierModel {
  const payload = detail.anatomyPayload as any;
  if (payload && typeof payload === 'object') {
    const direct = parseModel(payload);
    if (direct) {
      direct.id = detail.id;
      direct.name = detail.name;
      return direct;
    }
    return {
      id: detail.id,
      name: detail.name,
      createdAt: detail.createdAt,
      updatedAt: detail.updatedAt,
      dimensions: normalizeSection(
        'dimensions',
        payload.dimensions ?? { length: detail.lengthCm, girth: detail.girthCm },
        DEFAULT_ANATOMY.dimensions
      ),
      curvature: normalizeSection(
        'curvature',
        payload.curvature ?? { direction: detail.curvatureDirection, degrees: detail.curvatureDegrees },
        DEFAULT_ANATOMY.curvature
      ),
      glans: normalizeSection('glans', payload.glans, DEFAULT_ANATOMY.glans),
      foreskin: normalizeSection('foreskin', payload.foreskin, DEFAULT_ANATOMY.foreskin),
      skin: normalizeSection('skin', payload.skin, DEFAULT_ANATOMY.skin),
    };
  }

  return {
    id: detail.id,
    name: detail.name,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    dimensions: {
      ...DEFAULT_ANATOMY.dimensions,
      length: detail.lengthCm,
      girth: detail.girthCm,
    },
    curvature: {
      ...DEFAULT_ANATOMY.curvature,
      direction: detail.curvatureDirection,
      degrees: detail.curvatureDegrees,
    },
    glans: { ...DEFAULT_ANATOMY.glans },
    foreskin: { ...DEFAULT_ANATOMY.foreskin },
    skin: { ...DEFAULT_ANATOMY.skin },
  };
}

// Obtener modelo con detalle
async function fetchModelDetail(id: string): Promise<DickifierModel | null> {
  loadingModelId.value = id;
  try {
    const res = await fetch(`/api/dickifier/models/${id}`);
    if (!res.ok) throw new Error('Error al descargar el modelo anatómico.');
    const detail: CommunityModelDetail = await res.json();
    return buildModelFromDetail(detail);
  } catch (err) {
    alert(err instanceof Error ? err.message : 'No se pudo cargar el modelo.');
    return null;
  } finally {
    loadingModelId.value = null;
  }
}

// Abrir en Studio 3D
async function openInStudio(summary: CommunityModelSummary) {
  const fullModel = await fetchModelDetail(summary.id);
  if (fullModel) {
    store.setModel(fullModel);
  }
}

// Enviar a The Comparator
async function compareModel(summary: CommunityModelSummary) {
  const fullModel = await fetchModelDetail(summary.id);
  if (fullModel) {
    const added = comparatorStore.addModel(fullModel);
    if (!added) {
      alert('Se ha alcanzado el límite máximo de modelos en The Comparator (8). Retira uno para agregar este.');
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

onMounted(() => {
  fetchGlobalStats();
  fetchModels();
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
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <span class="eyebrow text-indigo-300">DATA LAKE / CONTRIBUCIONES ANÓNIMAS</span>
          <h2 class="mt-1 text-lg font-bold text-slate-100 sm:text-xl">
            Estadísticas Globales de la Comunidad
          </h2>
          <p class="text-xs text-slate-400">
            Métricas biométricas agregadas calculadas en tiempo real sobre la base de datos de PhalloLab.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="secondary-button text-xs gap-1.5"
            :disabled="loadingStats"
            @click="fetchGlobalStats"
          >
            <span>🔄</span> {{ loadingStats ? 'Calculando…' : 'Actualizar métricas' }}
          </button>
        </div>
      </div>

      <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <article class="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-400">Modelos Aportados</span>
          <p class="mt-1 font-mono text-2xl font-bold text-indigo-300">
            {{ globalStats ? globalStats.totalModels : '…' }}
          </p>
          <span class="mt-1 block text-[10px] text-slate-500">
            {{ globalStats ? `${globalStats.registeredModels} registrados · ${globalStats.anonymousModels} anónimos` : 'Cargando muestra' }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-400">Longitud Media (Cm)</span>
          <p class="mt-1 font-mono text-2xl font-bold text-emerald-300">
            {{ globalStats ? globalStats.meanLengthCm.toFixed(1) : '…' }} <span class="text-xs font-normal text-slate-400">cm</span>
          </p>
          <span class="mt-1 block text-[10px] text-slate-500">
            {{ globalStats ? `Desv. est: ±${globalStats.stdDevLengthCm.toFixed(1)} cm` : 'Cargando' }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-400">Grosor Medio (Cm)</span>
          <p class="mt-1 font-mono text-2xl font-bold text-sky-300">
            {{ globalStats ? globalStats.meanGirthCm.toFixed(1) : '…' }} <span class="text-xs font-normal text-slate-400">cm</span>
          </p>
          <span class="mt-1 block text-[10px] text-slate-500">
            {{ globalStats ? `Desv. est: ±${globalStats.stdDevGirthCm.toFixed(1)} cm` : 'Cargando' }}
          </span>
        </article>

        <article class="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <span class="block text-[11px] text-slate-400">Mediana (P50)</span>
          <p class="mt-1 font-mono text-2xl font-bold text-amber-300">
            {{ globalStats ? `${globalStats.percentiles.p50Length.toFixed(1)} × ${globalStats.percentiles.p50Girth.toFixed(1)}` : '…' }}
          </p>
          <span class="mt-1 block text-[10px] text-slate-500">Longitud × Grosor P50</span>
        </article>
      </div>
    </section>

    <!-- Barra de Filtros, Búsqueda y Ordenamiento -->
    <div class="panel flex flex-wrap items-center justify-between gap-4 p-4">
      <!-- Filtro por tipo de cuenta -->
      <div class="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Filtrar por autoría">
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'"
          @click="filter = 'all'"
        >
          Todos ({{ totalCount }})
        </button>
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'registered' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'"
          @click="filter = 'registered'"
        >
          ✓ Verificados
        </button>
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="filter === 'anonymous' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'"
          @click="filter = 'anonymous'"
        >
          👤 Anónimos
        </button>
      </div>

      <!-- Selectores de Orden y País -->
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <label for="sort-select" class="text-xs text-slate-400">Ordenar por:</label>
          <select
            id="sort-select"
            v-model="sortBy"
            class="field py-1.5 text-xs"
          >
            <option value="recent">Más recientes</option>
            <option value="votes">Más votados</option>
            <option value="length">Mayor longitud</option>
            <option value="girth">Mayor grosor</option>
            <option value="volume">Mayor volumen</option>
          </select>
        </div>

        <div class="flex items-center gap-2">
          <label for="country-filter" class="text-xs text-slate-400">País:</label>
          <select
            id="country-filter"
            v-model="selectedCountry"
            class="field py-1.5 text-xs max-w-44"
          >
            <option value="">Todos los países</option>
            <option v-for="c in COUNTRIES" :key="c.code" :value="c.code">
              {{ c.flag }} {{ c.name }}
            </option>
          </select>
        </div>

        <button
          type="button"
          class="primary-button text-xs py-1.5"
          @click="authStore.openPublishModal"
        >
          + Publicar modelo
        </button>
      </div>
    </div>

    <!-- Alerta de Error -->
    <p v-if="error" role="alert" class="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
      {{ error }}
      <button class="ml-2 underline font-semibold" @click="fetchModels">Reintentar</button>
    </p>

    <!-- Estado de Carga -->
    <div v-if="loadingModels" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <div v-for="i in 8" :key="i" class="panel animate-pulse p-5 space-y-4">
        <div class="h-4 w-3/4 rounded bg-slate-800"></div>
        <div class="h-3 w-1/2 rounded bg-slate-800/60"></div>
        <div class="grid grid-cols-2 gap-2 pt-2">
          <div class="h-10 rounded bg-slate-800/40"></div>
          <div class="h-10 rounded bg-slate-800/40"></div>
        </div>
        <div class="h-8 rounded bg-slate-800/40"></div>
      </div>
    </div>

    <!-- Estado Vacío -->
    <div
      v-else-if="models.length === 0"
      class="panel p-12 text-center space-y-4"
    >
      <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-slate-700 bg-slate-900 text-2xl">
        🌐
      </div>
      <div>
        <h3 class="text-base font-bold text-slate-200">No se encontraron modelos con los filtros seleccionados</h3>
        <p class="mt-1 text-xs text-slate-400 max-w-md mx-auto">
          Sé el primero en aportar una configuración anatómica desde esta región o con estos parámetros.
        </p>
      </div>
      <div class="flex justify-center gap-3">
        <button
          v-if="selectedCountry || filter !== 'all'"
          type="button"
          class="secondary-button text-xs"
          @click="selectedCountry = ''; filter = 'all'"
        >
          Limpiar filtros
        </button>
        <button
          type="button"
          class="primary-button text-xs"
          @click="authStore.openPublishModal"
        >
          Publicar mi modelo actual
        </button>
      </div>
    </div>

    <!-- Grid de Tarjetas de Modelos -->
    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <article
        v-for="model in models"
        :key="model.id"
        class="panel p-5 flex flex-col justify-between transition hover:border-slate-700"
      >
        <div class="space-y-3">
          <!-- Cabecera de la tarjeta: Nombre y País -->
          <div class="flex items-start justify-between gap-2">
            <h3 class="font-bold text-sm text-slate-100 truncate" :title="model.name">
              {{ model.name }}
            </h3>
            <span
              v-if="model.countryCode"
              class="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300 font-mono"
              :title="getCountryName(model.countryCode)"
            >
              {{ getCountryFlag(model.countryCode) }} {{ model.countryCode }}
            </span>
          </div>

          <!-- Badge de Autoría -->
          <div>
            <span
              v-if="model.status === 'registered' && model.authorUsername"
              class="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 border border-indigo-400/25 px-2 py-0.5 text-[11px] font-medium text-indigo-300"
            >
              ✓ @{{ model.authorUsername }}
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400"
            >
              👤 Anónimo
            </span>
          </div>

          <!-- Métricas Fisiológicas -->
          <div class="grid grid-cols-2 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-center">
            <div>
              <span class="block text-[10px] text-slate-500">Longitud</span>
              <span class="font-mono text-sm font-semibold text-slate-100">{{ model.lengthCm.toFixed(1) }} cm</span>
            </div>
            <div>
              <span class="block text-[10px] text-slate-500">Perímetro</span>
              <span class="font-mono text-sm font-semibold text-slate-100">{{ model.girthCm.toFixed(1) }} cm</span>
            </div>
            <div class="border-t border-slate-900 pt-1.5">
              <span class="block text-[10px] text-slate-500">Volumen</span>
              <span class="font-mono text-xs font-medium text-indigo-300">{{ model.volumeCm3.toFixed(1) }} cm³</span>
            </div>
            <div class="border-t border-slate-900 pt-1.5">
              <span class="block text-[10px] text-slate-500">Curvatura</span>
              <span class="font-mono text-[11px] text-slate-300 truncate" :title="formatCurvature(model.curvatureDirection, model.curvatureDegrees)">
                {{ formatCurvature(model.curvatureDirection, model.curvatureDegrees) }}
              </span>
            </div>
          </div>

          <!-- Datos de Estatura / Peso si existen -->
          <div v-if="model.heightCm || model.weightKg" class="flex items-center justify-between px-1 text-[10px] text-slate-500">
            <span v-if="model.heightCm">Estatura: {{ model.heightCm }} cm</span>
            <span v-if="model.weightKg">Peso: {{ model.weightKg }} kg</span>
          </div>
        </div>

        <!-- Acciones y Votos -->
        <div class="mt-4 pt-3 border-t border-slate-800/80 space-y-2.5">
          <div class="flex items-center justify-between text-xs">
            <span class="text-[11px] text-slate-500" title="Visitas">
              👁 {{ model.viewsCount }}
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition"
              :class="authStore.hasVoted(model.id)
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/60'"
              :disabled="votingIds.has(model.id) || authStore.hasVoted(model.id)"
              @click="voteModel(model)"
            >
              <span>▲</span>
              <span>{{ model.upvotesCount }}</span>
              <span v-if="authStore.hasVoted(model.id)" class="text-[10px] text-indigo-400">✓ Votado</span>
            </button>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="primary-button text-[11px] py-1.5 px-2"
              :disabled="loadingModelId === model.id"
              @click="openInStudio(model)"
            >
              {{ loadingModelId === model.id ? 'Cargando…' : 'Abrir en 3D' }}
            </button>
            <button
              type="button"
              class="secondary-button text-[11px] py-1.5 px-2"
              :disabled="loadingModelId === model.id"
              @click="compareModel(model)"
            >
              Comparar ⚖️
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Paginación -->
    <nav
      v-if="totalPages > 1"
      class="panel flex items-center justify-between p-4 text-xs"
      aria-label="Paginación de modelos"
    >
      <button
        type="button"
        class="secondary-button text-xs"
        :disabled="currentPage <= 1 || loadingModels"
        @click="changePage(-1)"
      >
        ← Anterior
      </button>

      <span class="text-slate-400 font-mono">
        Página <strong class="text-slate-200">{{ currentPage }}</strong> de <strong class="text-slate-200">{{ totalPages }}</strong>
        <span class="hidden sm:inline text-slate-500 ml-2">({{ totalCount }} modelos en total)</span>
      </span>

      <button
        type="button"
        class="secondary-button text-xs"
        :disabled="currentPage >= totalPages || loadingModels"
        @click="changePage(1)"
      >
        Siguiente →
      </button>
    </nav>
  </div>
</template>

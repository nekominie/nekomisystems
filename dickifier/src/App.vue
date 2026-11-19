<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import AnatomyInspector from './components/AnatomyInspector.vue';
import Viewport3D from './components/Viewport3D.vue';
import FloatingFocusPreview from './components/FloatingFocusPreview.vue';
import HealthView from './components/HealthView.vue';
import StatsView from './components/StatsView.vue';
import ComparatorView from './components/ComparatorView.vue';
import CommunityView from './components/CommunityView.vue';
import AuthModal from './components/AuthModal.vue';
import PublishModelModal from './components/PublishModelModal.vue';
import { useDickifierStore } from './stores/useDickifierStore';
import { useAuthStore } from './stores/useAuthStore';
import type { StudioTab } from './types/dickifier';

const store = useDickifierStore();
const authStore = useAuthStore();

void store.loadModels();

const { currentModel, activeTab, calculatedVolume, condomAdvice, savedModels, storageError, storageBusy, modelsLoaded, storageLocation } = storeToRefs(store);
const notice = ref('');
const viewport = ref<InstanceType<typeof Viewport3D> | null>(null);

const tabs: { id: StudioTab; label: string; index: string }[] = [
  { id: 'studio', label: 'Estudio 3D', index: '01' },
  { id: 'health', label: 'Salud & Preservativos', index: '02' },
  { id: 'stats', label: 'Estadísticas Mundiales', index: '03' },
  { id: 'comparator', label: 'The Comparator', index: '04' },
  { id: 'community', label: 'Repositorio Global', index: '05' },
];

const format = (value: number, digits = 1) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const metrics = computed(() => [
  { label: 'Longitud', value: format(currentModel.value.dimensions.length), unit: 'cm', caption: 'Medida longitudinal' },
  { label: 'Perímetro', value: format(currentModel.value.dimensions.girth), unit: 'cm', caption: 'Circunferencia del cuerpo' },
  { label: 'Volumen aprox.', value: format(calculatedVolume.value), unit: 'cm³', caption: 'Aproximación cilíndrica' },
  { label: 'Ancho nominal', value: format(condomAdvice.value.nominalWidthMm), unit: 'mm', caption: 'Estimación orientativa' },
]);

const savedSnapshot = computed(() => savedModels.value.find((model) => model.id === currentModel.value.id));
const hasUnsavedChanges = computed(() => !savedSnapshot.value || JSON.stringify(savedSnapshot.value) !== JSON.stringify(currentModel.value));

async function saveModel() {
  notice.value = await store.saveModel() ? `Copia del modelo guardada en ${storageLocation.value}.` : '';
}

onMounted(() => {
  authStore.checkSession();
});
</script>

<template>
  <div class="studio-shell">
    <a href="#main-content" class="skip-link">Saltar al contenido</a>
    <header class="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md">
      <div class="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-5 px-4 py-5 sm:px-7">
        <a href="./index.html" class="flex items-center gap-3" aria-label="Dickifier Studio, inicio">
          <span class="grid size-10 place-items-center rounded-xl border border-indigo-400/30 bg-indigo-500/15 text-xl" aria-hidden="true">🔬</span>
          <span><span class="block text-lg font-extrabold tracking-tight">Dickifier <span class="text-indigo-300">Studio</span></span>
            <span class="eyebrow">PHALLOLAB / ANATOMÍA & BIENESTAR</span></span>
        </a>

        <!-- Controles centrales de modelo y acciones -->
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <label class="sr-only" for="model-name">Nombre del modelo</label>
          <input id="model-name" :value="currentModel.name" maxlength="80" class="field w-40 sm:w-52" placeholder="Nombre del modelo"
            @input="store.updateName(($event.target as HTMLInputElement).value)" />
          <button class="icon-button" aria-label="Generar nombre aleatorio" title="Generar nombre aleatorio" @click="store.generateRandomName()">🎲</button>
          <button class="secondary-button" :disabled="storageBusy || !modelsLoaded" @click="saveModel">{{ storageBusy ? 'Sincronizando…' : 'Guardar' }}</button>
          <button class="primary-button text-xs gap-1.5" @click="authStore.openPublishModal">
            <span>🌐</span> Publicar en Comunidad
          </button>
        </div>

        <!-- Auth / Cuenta en cabecera -->
        <div class="flex items-center gap-3">
          <div v-if="authStore.isAuthenticated" class="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs">
            <span class="size-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true"></span>
            <span class="font-medium text-indigo-200">@{{ authStore.currentUser?.username }}</span>
            <button class="text-[11px] text-slate-400 hover:text-slate-100 underline ml-1" title="Cerrar sesión" @click="authStore.logout()">
              Salir
            </button>
          </div>
          <button v-else type="button" class="secondary-button text-xs" @click="authStore.openAuthModal">
            Iniciar Sesión
          </button>

          <a href="../index.html" class="text-xs text-slate-400 transition hover:text-white hidden sm:inline">← NekomiSystems</a>
        </div>
      </div>

      <nav class="mx-auto flex max-w-[1680px] gap-1 overflow-x-auto px-4 sm:px-7" aria-label="Secciones principales">
        <button v-for="tab in tabs" :key="tab.id" class="main-tab" :aria-current="activeTab === tab.id ? 'page' : undefined"
          @click="activeTab = tab.id">
          <span class="mr-2 font-mono text-[10px] opacity-50">{{ tab.index }}</span>{{ tab.label }}
        </button>
      </nav>
    </header>

    <main id="main-content" class="mx-auto max-w-[1680px] space-y-6 px-4 py-7 sm:px-7">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow text-indigo-300">TU CUERPO, SIN MITOS.</p>
          <h1 class="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {{
              activeTab === 'studio' ? 'Un espacio para explorar.' :
              activeTab === 'health' ? 'El ajuste importa.' :
              activeTab === 'stats' ? 'Datos, no expectativas.' :
              activeTab === 'comparator' ? 'Tu salón de modelos.' :
              'El pulso de la comunidad.'
            }}
          </h1>
          <p class="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            {{
              activeTab === 'studio' ? 'Ajusta, comprende y conoce. Cada anatomía tiene su propia historia.' :
              activeTab === 'health' ? 'Una primera orientación para elegir con información y cuidarte mejor.' :
              activeTab === 'stats' ? 'Una referencia estadística no define tu salud, tu valor ni tu satisfacción.' :
              activeTab === 'comparator' ? 'Compara copias a escala compartida. Explora formas y proporciones, sin convertirlas en una clasificación.' :
              'Explora modelos anatómicos compartidos por la comunidad, estadísticas biométricas agregadas y diversidad real sin tabúes.'
            }}
          </p>
        </div>
        <div class="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-400">
          <span class="size-1.5 rounded-full bg-emerald-400" aria-hidden="true"></span>
          {{ storageLocation }} · {{ hasUnsavedChanges ? 'Cambios sin guardar' : 'Modelo guardado' }}
        </div>
      </div>

      <p v-if="storageError" role="alert" class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">{{ storageError }}</p>
      <p v-if="notice" role="status" class="flex items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-sm text-indigo-200">
        {{ notice }}<button class="icon-button" aria-label="Cerrar aviso" @click="notice = ''">×</button>
      </p>

      <section class="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Mediciones en tiempo real">
        <article v-for="(metric, index) in metrics" :key="metric.label" class="panel p-4 sm:p-5">
          <div class="flex items-center justify-between"><h2 class="text-xs text-slate-400">{{ metric.label }}</h2><span class="font-mono text-[10px] text-slate-600">0{{ index + 1 }}</span></div>
          <p class="mt-3 font-mono text-xl font-medium tracking-tight sm:text-2xl" :class="index === 3 ? 'text-emerald-300' : 'text-slate-100'">{{ metric.value }} <span class="text-xs font-normal text-slate-500">{{ metric.unit }}</span></p>
          <p class="mt-2 text-[10px] text-slate-500 sm:text-xs">{{ metric.caption }}</p>
        </article>
      </section>

      <div v-show="activeTab === 'studio'" class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Viewport3D ref="viewport" />
        <AnatomyInspector @veins-applied="viewport?.showDorsal()" />
      </div>

      <FloatingFocusPreview v-if="activeTab === 'studio'" />

      <KeepAlive :max="2">
        <HealthView v-if="activeTab === 'health'" />
        <StatsView v-else-if="activeTab === 'stats'" />
      </KeepAlive>

      <ComparatorView v-if="activeTab === 'comparator'" />

      <CommunityView v-if="activeTab === 'community'" />

      <!-- Modales de Autenticación y Publicación -->
      <AuthModal />
      <PublishModelModal />

      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-5 text-[10px] leading-5 text-slate-500">
        <p>PHALLOLAB <span class="mx-2 text-slate-700">/</span> Educación, anatomía y diversidad. No sustituye una consulta médica.</p>
        <p>Guardado explícito en {{ storageLocation }} · Repositorio Comunitario Conectado</p>
      </footer>
    </main>
  </div>
</template>

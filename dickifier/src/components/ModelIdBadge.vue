<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useI18nStore } from '../stores/useI18nStore';
import {
  IdCard,
  Eye,
  ChevronDown,
  X,
  Barcode,
  ShieldCheck,
  Smartphone,
  Copy,
  Check,
} from 'lucide-vue-next';

const store = useDickifierStore();
const authStore = useAuthStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

const {
  currentModel,
  calculatedVolume,
  condomAdvice,
  percentileStats,
  savedModels,
  storageLocation,
  isAutosaving,
} = storeToRefs(store);

const isCardOpen = ref(false);
const badgeRef = ref<HTMLElement | null>(null);
const isGeneratingDeviceLink = ref(false);
const copiedContinueLink = ref(false);

const savedSnapshot = computed(() =>
  savedModels.value.find((m) => m.id === currentModel.value.id)
);
const hasUnsavedChanges = computed(
  () =>
    !savedSnapshot.value ||
    JSON.stringify(savedSnapshot.value) !== JSON.stringify(currentModel.value)
);

const modelIdShort = computed(() => {
  if (currentModel.value.shortCode) {
    return `#${currentModel.value.shortCode}`;
  }
  const cleanId = currentModel.value.id.replace(/-/g, '').slice(0, 6).toUpperCase();
  return `#DKF-${cleanId}`;
});

const formattedLength = computed(() => currentModel.value.dimensions.length.toFixed(1));
const formattedGirth = computed(() => currentModel.value.dimensions.girth.toFixed(1));
const formattedVolume = computed(() => calculatedVolume.value.toFixed(1));
const formattedNominal = computed(() => condomAdvice.value.nominalWidthMm.toFixed(0));

const curvatureText = computed(() => {
  const { direction, degrees } = currentModel.value.curvature;
  if (degrees === 0 || direction === 'straight') return t('badge.straight');
  const dirName = t(`badge.directions.${direction}`) || direction;
  return t('badge.curvatureTowards', { degrees, direction: dirName });
});

const formattedDate = computed(() => {
  try {
    return new Date(currentModel.value.updatedAt).toLocaleDateString(
      i18nStore.locale === 'es' ? 'es-ES' : 'en-US',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    );
  } catch {
    return t('badge.currentSession');
  }
});

function toggleCard() {
  isCardOpen.value = !isCardOpen.value;
}

function closeCard() {
  isCardOpen.value = false;
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isCardOpen.value) {
    closeCard();
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback para móviles / HTTP / pérdida de foco tras async fetch
    }
  }
  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      document.body.removeChild(textarea);
    }
    return copied;
  }
  return false;
}

async function copyContinueOnOtherDeviceLink() {
  if (isGeneratingDeviceLink.value) return;
  isGeneratingDeviceLink.value = true;

  try {
    let targetId = currentModel.value.id;
    let token = authStore.getEditToken(targetId);

    if (authStore.isAuthenticated) {
      await store.syncAccountWorkspace();
    } else if (!token) {
      // Si el usuario es anónimo y el modelo aún no tiene editToken,
      // lo registramos en la nube para obtener su token de edición.
      const payload = {
        name: currentModel.value.name.trim() || 'Modelo sin nombre',
        lengthCm: Number(currentModel.value.dimensions.length.toFixed(1)),
        girthCm: Number(currentModel.value.dimensions.girth.toFixed(1)),
        curvatureDirection: currentModel.value.curvature.direction,
        curvatureDegrees: currentModel.value.curvature.degrees,
        anatomyPayload: currentModel.value,
      };

      const res = await fetch('/api/dickifier/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        targetId = data.id;
        token = data.editToken;
        if (token) {
          authStore.saveAnonymousToken(data.id, token);
        }
        store.currentModel.id = data.id;
        store.recordPublishedSnapshot(store.currentModel);
        await store.saveModel();
      }
    }

    const baseUrl = typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
    const query = new URLSearchParams();
    query.set('model', targetId);
    if (token) {
      query.set('token', token);
    }
    const fullLink = `${baseUrl}?${query.toString()}`;

    const ok = await copyTextToClipboard(fullLink);
    if (ok) {
      copiedContinueLink.value = true;
      setTimeout(() => {
        copiedContinueLink.value = false;
      }, 3000);
    }
  } catch (err) {
    console.error('Error al generar enlace multidispositivo:', err);
  } finally {
    isGeneratingDeviceLink.value = false;
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div ref="badgeRef" class="relative rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/40 backdrop-blur-sm">
    <!-- MICRO-BARRA COMPACTA (Always Visible Strip) -->
    <div class="flex flex-col gap-2 px-3 py-2.5 sm:px-5 md:flex-row md:items-center md:justify-between md:gap-3">
      <!-- Fila Superior en móvil (Identidad + Botón Ficha); en desktop se integra en línea -->
      <div class="flex items-center justify-between gap-2 w-full md:w-auto md:contents">
        <!-- Extremo Izquierdo: Identidad y Estado -->
        <div class="flex items-center gap-2 min-w-0 flex-1 md:flex-initial">
          <div class="grid size-6 place-items-center rounded-md bg-indigo-500/15 border border-indigo-400/25 text-indigo-500 dark:text-indigo-300 shrink-0">
            <IdCard class="size-3.5" />
          </div>

          <span class="font-bold text-xs text-slate-800 dark:text-slate-200 truncate md:max-w-48 lg:max-w-60" :title="currentModel.name">
            {{ currentModel.name }}
          </span>

          <!-- Chip de Estado -->
          <span
            class="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-mono border shrink-0"
            :class="isAutosaving
              ? 'bg-indigo-500/10 border-indigo-500/25 text-indigo-600 dark:text-indigo-300'
              : hasUnsavedChanges
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-300'
                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300'"
          >
            <span
              class="size-1.5 rounded-full"
              :class="isAutosaving ? 'bg-indigo-500 animate-pulse' : hasUnsavedChanges ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'"
              aria-hidden="true"
            ></span>
            <span>{{ isAutosaving ? t('common.savingLocally') : hasUnsavedChanges ? t('common.draft') : t('common.saved') }}</span>
          </span>
        </div>

        <!-- Extremo Derecho: Botón Desplegable Ficha Técnica -->
        <div class="shrink-0 md:order-last">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition border border-transparent"
            :class="isCardOpen
              ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 !border-indigo-400/30'
              : 'text-indigo-600 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'"
            aria-haspopup="dialog"
            :aria-expanded="isCardOpen"
            @click.stop="toggleCard"
          >
            <Eye class="size-3.5" />
            <span>{{ t('badge.viewCard') }}</span>
            <ChevronDown class="size-3 transition-transform duration-200" :class="{ 'rotate-180': isCardOpen }" />
          </button>
        </div>
      </div>

      <!-- Zona Central: Micro-Pills Métricas (Fila limpia en móvil, centrada en desktop) -->
      <div class="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar text-nowrap">
        <div class="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 shadow-sm">
          <span class="text-slate-400 font-semibold">{{ t('badge.length')[0] }}:</span>
          <span>{{ formattedLength }} <span class="text-[10px] text-slate-400">cm</span></span>
        </div>

        <div class="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 shadow-sm">
          <span class="text-slate-400 font-semibold">{{ t('badge.girth')[0] }}:</span>
          <span>{{ formattedGirth }} <span class="text-[10px] text-slate-400">cm</span></span>
        </div>

        <div class="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 shadow-sm">
          <span class="text-slate-400 font-semibold">Vol:</span>
          <span>{{ formattedVolume }} <span class="text-[10px] text-slate-400">cm³</span></span>
        </div>

        <div class="inline-flex items-center gap-1 rounded-md border border-emerald-500/20 dark:border-slate-800 bg-emerald-50/50 dark:bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300/90 shadow-sm">
          <span class="text-slate-400 font-semibold">{{ t('badge.condom') }}:</span>
          <span>{{ formattedNominal }} <span class="text-[10px] text-slate-400">mm</span></span>
        </div>
      </div>

      <!-- Extremo Derecho: Botón Desplegable Ficha Técnica -->
      <div class="shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition"
          :class="isCardOpen
            ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border border-indigo-400/30'
            : 'text-indigo-600 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'"
          aria-haspopup="dialog"
          :aria-expanded="isCardOpen"
          @click.stop="toggleCard"
        >
          <Eye class="size-3.5" />
          <span class="hidden sm:inline">{{ t('badge.viewCard') }}</span>
          <ChevronDown class="size-3 transition-transform duration-200" :class="{ 'rotate-180': isCardOpen }" />
        </button>
      </div>
    </div>

    <!-- MODAL / CREDENCIAL DIGITAL (Clinical ID Card) -->
    <Teleport to="body">
      <Transition
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="opacity-0 scale-95"
        enter-to-class="opacity-100 scale-100"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="opacity-100 scale-100"
        leave-to-class="opacity-0 scale-95"
      >
        <div
          v-if="isCardOpen"
          class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Credencial Biométrica PhalloID"
          @click.self="closeCard"
        >
          <!-- Tarjeta de la Ficha Técnica centrada con sombra elevada -->
          <div class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-indigo-500/40 bg-white dark:bg-gradient-to-br dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 shadow-2xl p-6 text-slate-900 dark:text-slate-100 max-h-[90vh] overflow-y-auto">
            <!-- Cabecera de la Credencial -->
        <div class="flex items-start justify-between border-b border-slate-200 dark:border-slate-800/80 pb-3">
          <div>
            <div class="flex items-center gap-1.5">
              <span class="size-2 rounded-full bg-indigo-500 animate-pulse" aria-hidden="true"></span>
              <span class="font-mono text-[9px] font-bold tracking-[0.18em] text-indigo-600 dark:text-indigo-300 uppercase">
                {{ t('badge.clinicalId') }}
              </span>
            </div>
            <p class="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
              EXPEDIENTE: <strong class="text-indigo-600 dark:text-indigo-200">{{ modelIdShort }}</strong>
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 transition"
            :aria-label="t('common.close')"
            @click="closeCard"
          >
            <X class="size-4" />
          </button>
        </div>

        <!-- Cuerpo de la Credencial -->
        <div class="py-3.5 space-y-3">
          <div>
            <span class="block text-[10px] text-slate-400 dark:text-slate-500 uppercase font-mono tracking-wider">{{ t('nav.modelName') }}</span>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
              {{ currentModel.name }}
            </h3>
            <span class="block text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">
              Calibración: {{ formattedDate }}
            </span>
          </div>

          <!-- Rejilla de 4 Bloques Biométricos -->
          <div class="grid grid-cols-2 gap-2.5 pt-1">
            <!-- Bloque 1: Longitud & Percentil -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/70 p-2.5">
              <span class="block text-[10px] text-slate-500">{{ t('badge.length') }}</span>
              <p class="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {{ formattedLength }} <span class="text-[10px] font-normal text-slate-400">cm</span>
              </p>
              <span class="block text-[10px] text-indigo-600 dark:text-indigo-300 font-mono mt-0.5">
                P{{ percentileStats.lengthPercentile.toFixed(1) }} poblacional
              </span>
            </div>

            <!-- Bloque 2: Perímetro & Grosor -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/70 p-2.5">
              <span class="block text-[10px] text-slate-500">{{ t('badge.girth') }}</span>
              <p class="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {{ formattedGirth }} <span class="text-[10px] font-normal text-slate-400">cm</span>
              </p>
              <span class="block text-[10px] text-indigo-600 dark:text-indigo-300 font-mono mt-0.5">
                P{{ percentileStats.girthPercentile.toFixed(1) }} poblacional
              </span>
            </div>

            <!-- Bloque 3: Curvatura -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/70 p-2.5">
              <span class="block text-[10px] text-slate-500">{{ t('badge.curvatureAxis') }}</span>
              <p class="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5 truncate" :title="curvatureText">
                {{ curvatureText }}
              </p>
              <span class="block text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">
                Vol: {{ formattedVolume }} cm³
              </span>
            </div>

            <!-- Bloque 4: Preservativo sugerido -->
            <div class="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/70 p-2.5">
              <span class="block text-[10px] text-slate-500">{{ t('badge.condom') }}</span>
              <p class="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-300 mt-0.5">
                {{ formattedNominal }} <span class="text-[10px] font-normal text-slate-400">mm</span>
              </p>
              <span class="block text-[10px] text-emerald-600 dark:text-emerald-400/90 font-mono mt-0.5 truncate" :title="condomAdvice.sizeLabel">
                {{ condomAdvice.sizeLabel.split(' ')[0] }}
              </span>
            </div>
          </div>
        </div>

        <!-- Opción Multidispositivo: Continuar en otro dispositivo -->
        <div class="border-t border-slate-200 dark:border-slate-800/80 pt-3 pb-1">
          <button
            type="button"
            class="w-full flex items-center justify-between gap-2 rounded-xl border border-indigo-500/25 bg-indigo-50/60 dark:bg-indigo-500/10 hover:bg-indigo-100/70 dark:hover:bg-indigo-500/15 p-2.5 text-xs text-indigo-700 dark:text-indigo-300 transition text-left"
            :title="t('badge.continueOnDevice')"
            :disabled="isGeneratingDeviceLink"
            @click="copyContinueOnOtherDeviceLink"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="size-7 rounded-lg bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
                <Smartphone class="size-4 text-indigo-600 dark:text-indigo-300" />
              </div>
              <div class="min-w-0">
                <span class="block font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {{ t('badge.continueOnDevice') }}
                </span>
                <span class="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {{ t('badge.continueOnDeviceSubtitle') }}
                </span>
              </div>
            </div>
            <div class="shrink-0 flex items-center gap-1 font-mono text-[10px]">
              <span v-if="copiedContinueLink" class="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <Check class="size-3.5" />
                {{ t('common.copied') }}
              </span>
              <Copy v-else class="size-3.5 text-indigo-500 dark:text-indigo-400" />
            </div>
          </button>
        </div>

        <!-- Pie de la Credencial: Código de Barras y Seguridad -->
        <div class="flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-3 text-[10px] text-slate-500">
          <div class="flex items-center gap-2">
            <Barcode class="h-5 w-20 text-slate-400 dark:text-slate-500/70" />
            <span class="font-mono text-[9px] text-slate-500 dark:text-slate-600 tracking-wider">{{ t('badge.verified') }}</span>
          </div>

          <div class="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
            <ShieldCheck class="size-3 text-indigo-500 dark:text-indigo-400" />
            <span>{{ storageLocation }}</span>
          </div>
        </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
/* Ocultar barra de scroll en las pastillas métricas */
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>

<script setup lang="ts">
import { ref, watch, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useAuthStore } from '../stores/useAuthStore';
import { useDickifierStore } from '../stores/useDickifierStore';
import { COUNTRIES } from '../utils/countries';
import type { CreateModelResponse } from '../types/dickifier';

const emit = defineEmits<{ published: [id: string]; viewCommunity: [] }>();

const authStore = useAuthStore();
const store = useDickifierStore();

const dialog = ref<HTMLDialogElement | null>(null);

// Formulario de investigación demográfica opcional
const selectedCountry = ref('');
const heightCm = ref<number | ''>('');
const weightKg = ref<number | ''>('');

const busy = ref(false);
const error = ref('');
const publishedResult = ref<{ id: string; isAnonymous: boolean; editToken?: string } | null>(null);

const lengthFormatted = computed(() => store.currentModel.dimensions.length.toFixed(1));
const girthFormatted = computed(() => store.currentModel.dimensions.girth.toFixed(1));
const volumeFormatted = computed(() => store.calculatedVolume.toFixed(1));

let previousOverflow = '';

function resetModal() {
  selectedCountry.value = '';
  heightCm.value = '';
  weightKg.value = '';
  error.value = '';
  publishedResult.value = null;
  busy.value = false;
}

function close() {
  authStore.closePublishModal();
}

function openAuth() {
  authStore.closePublishModal();
  authStore.openAuthModal();
}

async function publishModel() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';

  const model = store.currentModel;

  const payload = {
    name: model.name.trim() || 'Modelo sin nombre',
    lengthCm: Number(model.dimensions.length.toFixed(1)),
    girthCm: Number(model.dimensions.girth.toFixed(1)),
    curvatureDirection: model.curvature.direction,
    curvatureDegrees: model.curvature.degrees,
    countryCode: selectedCountry.value ? selectedCountry.value.toUpperCase() : null,
    heightCm: typeof heightCm.value === 'number' && heightCm.value > 0 ? Number(heightCm.value.toFixed(1)) : null,
    weightKg: typeof weightKg.value === 'number' && weightKg.value > 0 ? Number(weightKg.value.toFixed(1)) : null,
    anatomyPayload: model,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (authStore.token) {
    headers['Authorization'] = `Bearer ${authStore.token}`;
  }

  try {
    const res = await fetch('/api/dickifier/models', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data: CreateModelResponse = await res.json();
    if (!res.ok) {
      const errData = data as unknown as { message?: string };
      throw new Error(errData?.message || 'Error al publicar el modelo.');
    }

    if (data.editToken) {
      authStore.saveAnonymousToken(data.id, data.editToken);
    }

    publishedResult.value = {
      id: data.id,
      isAnonymous: !authStore.isAuthenticated,
      editToken: data.editToken || undefined,
    };

    emit('published', data.id);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo conectar con el servidor para publicar.';
  } finally {
    busy.value = false;
  }
}

function goToCommunity() {
  store.activeTab = 'community';
  close();
  emit('viewCommunity');
}

watch(
  () => authStore.isPublishModalOpen,
  (open) => {
    if (open) {
      resetModal();
      document.body.style.overflow = 'hidden';
      nextTick(() => {
        dialog.value?.showModal();
      });
    } else {
      dialog.value?.close();
      document.body.style.overflow = previousOverflow;
    }
  }
);

onMounted(() => {
  previousOverflow = document.body.style.overflow;
  if (authStore.isPublishModalOpen) {
    document.body.style.overflow = 'hidden';
    dialog.value?.showModal();
  }
});

onUnmounted(() => {
  document.body.style.overflow = previousOverflow;
});
</script>

<template>
  <Teleport to="body">
    <dialog
      v-if="authStore.isPublishModalOpen"
      ref="dialog"
      class="m-auto max-h-[94dvh] w-[min(560px,96vw)] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
      aria-labelledby="publish-modal-title"
      @cancel.prevent="close"
      @click.self="close"
    >
      <div class="space-y-5 p-5 sm:p-7">
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="eyebrow text-indigo-300">REPOSITORIO GLOBAL / COMUNIDAD</p>
            <h2 id="publish-modal-title" class="mt-1 text-xl font-bold tracking-tight">
              Publicar en el Repositorio Global
            </h2>
            <p class="mt-1 text-xs text-slate-400">
              Contribuye a la biblioteca anatómica comunitaria y a la investigación estadística global.
            </p>
          </div>
          <button class="icon-button" aria-label="Cerrar ventana" @click="close">×</button>
        </header>

        <!-- Pantalla de Éxito tras publicar -->
        <div v-if="publishedResult" class="space-y-4 py-3">
          <div class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-200">
            <div class="flex items-center gap-3">
              <span class="text-2xl">🎉</span>
              <div>
                <h3 class="text-sm font-bold text-emerald-300">¡Modelo publicado con éxito!</h3>
                <p class="text-xs text-emerald-400/90 mt-0.5">
                  Tu modelo ya forma parte de las estadísticas globales de PhalloLab.
                </p>
              </div>
            </div>
            <div v-if="publishedResult.isAnonymous" class="mt-3 border-t border-emerald-500/20 pt-2 text-[11px] leading-relaxed text-emerald-300/80">
              🔑 Hemos guardado tu <strong>clave secreta de autor anónimo</strong> en este navegador. Podrás editarlo o retirarlo en cualquier momento desde aquí.
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button type="button" class="secondary-button" @click="close">
              Permanecer aquí
            </button>
            <button type="button" class="primary-button" @click="goToCommunity">
              Ver en Repositorio Comunitario →
            </button>
          </div>
        </div>

        <!-- Formulario de publicación -->
        <div v-else class="space-y-5">
          <!-- Alerta de Error -->
          <p v-if="error" role="alert" class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 leading-5">
            {{ error }}
          </p>

          <!-- Tarjeta Resumen del Modelo -->
          <div class="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-300">{{ store.currentModel.name }}</span>
              <span class="font-mono text-[10px] text-indigo-400 uppercase tracking-wider">3D Mesh Activo</span>
            </div>
            <div class="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 text-center">
              <div>
                <span class="block text-[10px] text-slate-400">Longitud</span>
                <span class="font-mono text-sm font-semibold text-slate-100">{{ lengthFormatted }} cm</span>
              </div>
              <div>
                <span class="block text-[10px] text-slate-400">Grosor</span>
                <span class="font-mono text-sm font-semibold text-slate-100">{{ girthFormatted }} cm</span>
              </div>
              <div>
                <span class="block text-[10px] text-slate-400">Volumen</span>
                <span class="font-mono text-sm font-semibold text-slate-100">{{ volumeFormatted }} cm³</span>
              </div>
            </div>
          </div>

          <!-- Identidad de Autoría -->
          <div class="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <h3 class="text-xs font-semibold text-slate-200 mb-2">Identidad de publicación</h3>
            <div v-if="authStore.isAuthenticated" class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <span class="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-300 border border-indigo-400/30">
                  ✓ Verificado @{{ authStore.currentUser?.username }}
                </span>
                <span class="text-[11px] text-slate-400">Se asociará a tu perfil</span>
              </div>
              <button type="button" class="text-[11px] text-slate-400 hover:text-slate-200 underline" @click="authStore.logout()">
                Cambiar
              </button>
            </div>
            <div v-else class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300 border border-slate-700">
                  👤 Modo Anónimo
                </span>
                <button type="button" class="text-xs font-medium text-indigo-300 hover:text-indigo-200 underline" @click="openAuth">
                  ¿Tienes cuenta? Inicia sesión
                </button>
              </div>
              <p class="text-[11px] text-slate-400 leading-relaxed">
                Se generará una clave de edición local para este dispositivo. No necesitas correo ni registro.
              </p>
            </div>
          </div>

          <!-- Campos Demográficos Opcionales -->
          <div class="space-y-3 rounded-xl border border-slate-800/80 bg-slate-900/30 p-4">
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-semibold text-slate-200">Datos demográficos de investigación</h3>
              <span class="rounded bg-indigo-500/10 px-2 py-0.5 text-[10px] text-indigo-300 border border-indigo-500/20">
                100% Opcional
              </span>
            </div>
            <p class="text-[11px] leading-4 text-slate-400">
              Estos datos permiten calcular correlaciones estadísticas anónimas (ej. estatura vs longitud) y diversidad geográfica sin comprometer tu identidad.
            </p>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div>
                <label for="pub-country" class="mb-1 block text-[11px] text-slate-300">
                  País / Región
                </label>
                <select
                  id="pub-country"
                  v-model="selectedCountry"
                  class="field w-full"
                >
                  <option value="">Sin especificar</option>
                  <option v-for="c in COUNTRIES" :key="c.code" :value="c.code">
                    {{ c.flag }} {{ c.name }}
                  </option>
                </select>
              </div>

              <div>
                <label for="pub-height" class="mb-1 block text-[11px] text-slate-300">
                  Estatura (cm)
                </label>
                <input
                  id="pub-height"
                  v-model.number="heightCm"
                  type="number"
                  min="100"
                  max="250"
                  step="0.5"
                  class="field w-full"
                  placeholder="Ej. 175.5"
                />
              </div>

              <div>
                <label for="pub-weight" class="mb-1 block text-[11px] text-slate-300">
                  Peso corporal (kg)
                </label>
                <input
                  id="pub-weight"
                  v-model.number="weightKg"
                  type="number"
                  min="35"
                  max="280"
                  step="0.5"
                  class="field w-full"
                  placeholder="Ej. 72.0"
                />
              </div>
            </div>
          </div>

          <!-- Footer con botones -->
          <footer class="flex items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <button type="button" class="secondary-button" :disabled="busy" @click="close">
              Cancelar
            </button>
            <button type="button" class="primary-button min-w-36" :disabled="busy" @click="publishModel">
              {{ busy ? 'Publicando…' : 'Publicar Modelo 🌐' }}
            </button>
          </footer>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

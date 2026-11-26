<script setup lang="ts">
import { ref, watch, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useAuthStore } from '../stores/useAuthStore';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useI18nStore } from '../stores/useI18nStore';
import { COUNTRIES, getCountryFlagUrl } from '../utils/countries';
import type { CreateModelResponse } from '../types/dickifier';
import { apiRequest, apiMessage, errorMessage, ApiError } from '../services/api';
import { getCapabilities, SAFE_CAPABILITIES } from '../services/communityApi';
import { normalizeBodyProfile } from '../utils/bodyProfile';
import { X, CheckCircle2, KeyRound, BadgeCheck, User, Globe, ArrowRight, Copy, Check } from 'lucide-vue-next';

const emit = defineEmits<{ published: [id: string]; viewCommunity: [] }>();

const authStore = useAuthStore();
const store = useDickifierStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

const dialog = ref<HTMLDialogElement | null>(null);

// Título explícito del modelo para publicar
const modelTitle = ref('');
const copiedCode = ref(false);

// Formulario de investigación demográfica opcional
const selectedCountry = ref('');
const heightCm = ref<number | ''>('');
const weightKg = ref<number | ''>('');

const busy = ref(false);
const error = ref('');
const capabilities = ref({ ...SAFE_CAPABILITIES });
const requiresLogin = computed(() => !authStore.isAuthenticated && !capabilities.value.anonymousPublishingEnabled);
async function loadCapabilities() {
  try { capabilities.value = await getCapabilities(); }
  catch (err) { capabilities.value = { ...SAFE_CAPABILITIES }; error.value = errorMessage(err); }
}
const publishedResult = ref<{ id: string; shortCode: string; isAnonymous: boolean; editToken?: string } | null>(null);

const lengthFormatted = computed(() => store.currentModel.dimensions.length.toFixed(1));
const girthFormatted = computed(() => store.currentModel.dimensions.girth.toFixed(1));
const volumeFormatted = computed(() => store.calculatedVolume.toFixed(1));

let previousOverflow = '';

function resetModal() {
  modelTitle.value = store.currentModel.name || 'Mi Modelo';
  copiedCode.value = false;
  selectedCountry.value = '';
  heightCm.value = store.currentModel.bodyProfile?.heightCm ?? '';
  weightKg.value = store.currentModel.bodyProfile?.weightKg ?? '';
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

async function copyShortCode() {
  if (!publishedResult.value?.shortCode) return;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(publishedResult.value.shortCode);
      copiedCode.value = true;
      setTimeout(() => {
        copiedCode.value = false;
      }, 2500);
    }
  } catch (err) {
    console.error('Failed to copy shortcode:', err);
  }
}

async function publishModel() {
  if (busy.value) return;
  if (requiresLogin.value) { error.value = apiMessage('login'); return; }

  const cleanTitle = modelTitle.value.trim();
  if (cleanTitle.length < 2) {
    error.value = t('publish.titleTooShort');
    return;
  }

  busy.value = true;
  error.value = '';

  store.currentModel.name = cleanTitle;
  const model = store.currentModel;
  const bodyProfile = normalizeBodyProfile({ heightCm: heightCm.value, weightKg: weightKg.value });
  store.updateBodyProfile(bodyProfile);

  const payload = {
    name: cleanTitle,
    lengthCm: Number(model.dimensions.length.toFixed(1)),
    girthCm: Number(model.dimensions.girth.toFixed(1)),
    curvatureDirection: model.curvature.direction,
    curvatureDegrees: model.curvature.degrees,
    countryCode: selectedCountry.value ? selectedCountry.value.toUpperCase() : null,
    heightCm: bodyProfile.heightCm,
    weightKg: bodyProfile.weightKg,
    anatomyPayload: model,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const body = JSON.stringify(payload);
    if (new TextEncoder().encode(body).byteLength > capabilities.value.maxRequestBodyBytes
      || [model.skin.customVeinTexture, model.skin.veinHeightTexture].some(value => value && value.length > capabilities.value.maxTextureCharacters)) throw new ApiError(413);
    const res = await apiRequest('/api/dickifier/models', {
      method: 'POST',
      headers,
      body,
    });

    const data: CreateModelResponse = await res.json();
    if (!res.ok) {
      const errData = data as unknown as { message?: string };
      throw new Error(errData?.message || 'Error al publicar el modelo.');
    }

    if (data.editToken) {
      authStore.saveAnonymousToken(data.id, data.editToken);
    } else if (authStore.isAuthenticated) {
      authStore.addUserModel({
        id: data.id,
        shortCode: data.shortCode,
        name: data.name,
        status: data.status as 'registered' | 'anonymous',
        userId: data.userId,
        lengthCm: data.lengthCm,
        girthCm: data.girthCm,
        volumeCm3: data.volumeCm3,
        curvatureDirection: model.curvature.direction,
        curvatureDegrees: model.curvature.degrees,
        countryCode: selectedCountry.value ? selectedCountry.value.toUpperCase() : null,
        upvotesCount: 0,
        viewsCount: 0,
        createdAt: data.createdAt,
        updatedAt: data.createdAt,
      });
    }

    // Actualizar el ID y shortCode del modelo activo para que coincida con la base de datos comunitaria
    store.currentModel.id = data.id;
    store.currentModel.shortCode = data.shortCode;
    store.recordPublishedSnapshot(store.currentModel);
    await store.saveModel();

    publishedResult.value = {
      id: data.id,
      shortCode: data.shortCode,
      isAnonymous: !authStore.isAuthenticated,
      editToken: data.editToken || undefined,
    };

    emit('published', data.id);
  } catch (err) {
    error.value = errorMessage(err);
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
      void loadCapabilities();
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
    void loadCapabilities();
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
      class="m-auto max-h-[94dvh] w-[min(560px,96vw)] overflow-y-auto rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-0 text-slate-800 dark:text-slate-100 shadow-2xl backdrop:bg-black/75"
      aria-labelledby="publish-modal-title"
      @cancel.prevent="close"
      @click.self="close"
    >
      <div class="space-y-5 p-5 sm:p-7">
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="eyebrow text-indigo-600 dark:text-indigo-300">REPOSITORIO GLOBAL / COMUNIDAD</p>
            <h2 id="publish-modal-title" class="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {{ t('publish.title') }}
            </h2>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {{ t('publish.subtitle') }}
            </p>
          </div>
          <button class="icon-button" :aria-label="t('common.close')" @click="close">
            <X class="size-4" />
          </button>
        </header>

        <!-- Pantalla de Éxito tras publicar -->
        <div v-if="publishedResult" class="space-y-4 py-3">
          <div class="rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-4 text-emerald-900 dark:text-emerald-200">
            <div class="flex items-center gap-3">
              <CheckCircle2 class="size-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h3 class="text-sm font-bold text-emerald-950 dark:text-emerald-300">{{ t('publish.successTitle') }}</h3>
                <p class="text-xs text-emerald-700 dark:text-emerald-400/90 mt-0.5">
                  {{ t('publish.successMessage') }}
                </p>
              </div>
            </div>

            <!-- Código Corto Único -->
            <div class="mt-4 rounded-xl border border-emerald-500/30 bg-white/80 dark:bg-slate-900/80 p-3.5 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">{{ t('publish.uniqueCode') }}</span>
                <div class="flex items-center gap-2">
                  <span class="inline-flex items-center gap-1 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-500/40 px-2.5 py-1 font-mono text-sm font-bold text-indigo-700 dark:text-indigo-300 shadow-xs">
                    #{{ publishedResult.shortCode }}
                  </span>
                  <button
                    type="button"
                    class="secondary-button text-xs py-1 px-2.5 gap-1.5"
                    @click="copyShortCode"
                  >
                    <Check v-if="copiedCode" class="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <Copy v-else class="size-3.5" />
                    <span>{{ copiedCode ? t('publish.codeCopied') : t('publish.copyCode') }}</span>
                  </button>
                </div>
              </div>
              <p class="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {{ t('publish.uniqueCodeDesc') }}
              </p>
            </div>

            <div v-if="publishedResult.isAnonymous" class="mt-3 border-t border-emerald-500/20 pt-2 text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-300/80 flex items-center gap-1.5">
              <KeyRound class="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{{ t('publish.tokenAlert') }}</span>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button type="button" class="secondary-button" @click="close">
              Permanecer aquí
            </button>
            <button type="button" class="primary-button gap-1.5" @click="goToCommunity">
              <span>{{ t('publish.viewInCommunity') }}</span>
              <ArrowRight class="size-3.5" />
            </button>
          </div>
        </div>

        <!-- Formulario de publicación -->
        <div v-else class="space-y-5">
          <p v-if="requiresLogin" role="status" class="rounded-lg border border-indigo-400/30 p-3 text-xs">
            {{ apiMessage('login') }}
            <button type="button" class="ml-2 underline" @click="openAuth">{{ t('auth.loginButton') }}</button>
          </p>
          <!-- Alerta de Error -->
          <p v-if="error" role="alert" class="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 leading-5">
            {{ error }}
          </p>

          <!-- Campo Título / Nombre del Modelo -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label for="pub-model-title" class="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {{ t('publish.modelTitle') }} <span class="text-rose-500">*</span>
              </label>
              <span class="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {{ modelTitle.length }}/80
              </span>
            </div>
            <input
              id="pub-model-title"
              v-model="modelTitle"
              type="text"
              maxlength="80"
              class="field w-full text-sm font-medium"
              :placeholder="t('publish.modelTitlePlaceholder')"
              required
            />
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              {{ t('publish.modelTitleHint') }}
            </p>
          </div>

          <!-- Tarjeta Resumen del Modelo -->
          <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">{{ modelTitle || store.currentModel.name }}</span>
              <span class="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 uppercase tracking-wider font-semibold">3D Mesh Activo</span>
            </div>
            <div class="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 dark:border-slate-800/80 pt-3 text-center">
              <div>
                <span class="block text-[10px] text-slate-500 dark:text-slate-400">Longitud</span>
                <span class="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{{ lengthFormatted }} cm</span>
              </div>
              <div>
                <span class="block text-[10px] text-slate-500 dark:text-slate-400">Grosor</span>
                <span class="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{{ girthFormatted }} cm</span>
              </div>
              <div>
                <span class="block text-[10px] text-slate-500 dark:text-slate-400">Volumen</span>
                <span class="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{{ volumeFormatted }} cm³</span>
              </div>
            </div>
          </div>

          <!-- Identidad de Autoría -->
          <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <h3 class="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">Identidad de publicación</h3>
            <div v-if="authStore.isAuthenticated" class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <span class="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/10 dark:bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-400/30">
                  <BadgeCheck class="size-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>@{{ authStore.currentUser?.username }}</span>
                </span>
                <span class="text-[11px] text-slate-600 dark:text-slate-400">Se asociará a tu perfil</span>
              </div>
              <button type="button" class="text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 underline" @click="authStore.logout()">
                Cambiar
              </button>
            </div>
            <div v-else class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  <User class="size-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Modo Anónimo</span>
                </span>
                <button type="button" class="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:text-indigo-800 dark:hover:text-indigo-200 underline" @click="openAuth">
                  ¿Tienes cuenta? Inicia sesión
                </button>
              </div>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {{ requiresLogin ? apiMessage('login') : (i18nStore.locale === 'es' ? 'Se guardará una clave de edición local en este navegador.' : 'An editing key will be saved locally in this browser.') }}
              </p>
            </div>
          </div>

          <!-- Campos Demográficos Opcionales -->
          <div class="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/30 p-4">
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-semibold text-slate-800 dark:text-slate-200">Datos demográficos de investigación</h3>
              <span class="rounded bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 text-[10px] text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/20">
                100% Opcional
              </span>
            </div>
            <p class="text-[11px] leading-4 text-slate-600 dark:text-slate-400">
              Estos datos permiten calcular correlaciones estadísticas anónimas (ej. estatura vs longitud) y diversidad geográfica sin comprometer tu identidad.
            </p>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div>
                <label for="pub-country" class="mb-1 block text-[11px] text-slate-700 dark:text-slate-300">
                  País / Región
                </label>
                <div class="relative flex items-center">
                  <select
                    id="pub-country"
                    v-model="selectedCountry"
                    class="field w-full"
                    :class="{ 'pl-9': selectedCountry }"
                  >
                    <option value="">Sin especificar</option>
                    <option v-for="c in COUNTRIES" :key="c.code" :value="c.code">
                      {{ c.name }} ({{ c.code }})
                    </option>
                  </select>
                  <img
                    v-if="selectedCountry && getCountryFlagUrl(selectedCountry)"
                    :src="getCountryFlagUrl(selectedCountry)!"
                    :alt="selectedCountry"
                    class="absolute left-2.5 pointer-events-none h-3.5 w-auto rounded-xs shadow-xs"
                  />
                </div>
              </div>

              <div>
                <label for="pub-height" class="mb-1 block text-[11px] text-slate-700 dark:text-slate-300">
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
                <label for="pub-weight" class="mb-1 block text-[11px] text-slate-700 dark:text-slate-300">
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
          <footer class="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" class="secondary-button" :disabled="busy" @click="close">
              Cancelar
            </button>
            <button type="button" class="primary-button min-w-36 gap-1.5" :disabled="busy || requiresLogin" @click="publishModel">
              <Globe class="size-3.5" />
              <span>{{ busy ? 'Publicando…' : 'Publicar Modelo' }}</span>
            </button>
          </footer>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { apiRequest } from './services/api';
import { recordModelView } from './services/communityApi';
import { computed, ref, onMounted, onUnmounted, watch } from 'vue';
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
import ModelIdBadge from './components/ModelIdBadge.vue';
import { useDickifierStore } from './stores/useDickifierStore';
import { useAuthStore } from './stores/useAuthStore';
import { useThemeStore } from './stores/useThemeStore';
import { useI18nStore } from './stores/useI18nStore';
import { buildModelFromDetail } from './utils/communityModel';
import type { StudioTab } from './types/dickifier';
import {
  Microscope,
  Sliders,
  HeartPulse,
  BarChart3,
  Scale,
  Globe2,
  Globe,
  User,
  X,
  ArrowLeft,
  LogOut,
  Settings,
  Languages,
  Sun,
  Moon,
  CloudUpload,
  CloudCheck,
  CloudSync,
  CheckCircle2,
} from 'lucide-vue-next';

const store = useDickifierStore();
const authStore = useAuthStore();
const themeStore = useThemeStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

void store.loadModels();

const {
  currentModel,
  activeTab,
  storageError,
  storageBusy,
  modelsLoaded,
  storageLocation,
  isAutosaving,
  isCloudSyncing,
  isCurrentModelPublished,
  hasCommunityChanges,
} = storeToRefs(store);

const notice = ref('');
const isSyncingCommunity = ref(false);
const viewport = ref<InstanceType<typeof Viewport3D> | null>(null);
const isSettingsOpen = ref(false);
const isLogoutConfirmOpen = ref(false);
const settingsRef = ref<HTMLElement | null>(null);

function handleSettingsKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (isLogoutConfirmOpen.value) {
      isLogoutConfirmOpen.value = false;
    } else if (isSettingsOpen.value) {
      isSettingsOpen.value = false;
    }
  }
}

async function confirmLogout() {
  await authStore.logout();
  isLogoutConfirmOpen.value = false;
}

function handleSettingsClickOutside(e: MouseEvent) {
  if (isSettingsOpen.value && settingsRef.value && !settingsRef.value.contains(e.target as Node)) {
    isSettingsOpen.value = false;
  }
}

const canEditThisCommunityModel = computed(() =>
  authStore.canEditCommunityModel(currentModel.value.id)
);

const tabs = computed<{ id: StudioTab; label: string; icon: any }[]>(() => [
  { id: 'studio', label: t('nav.studio'), icon: Sliders },
  { id: 'health', label: t('nav.health'), icon: HeartPulse },
  { id: 'stats', label: t('nav.stats'), icon: BarChart3 },
  { id: 'comparator', label: t('nav.comparator'), icon: Scale },
  { id: 'community', label: t('nav.community'), icon: Globe2 },
]);

async function handleSyncCommunity() {
  if (isSyncingCommunity.value || isCloudSyncing.value) return;
  store.clearCloudSyncTimer();
  isSyncingCommunity.value = true;
  try {
    await store.updateCommunityModel();
    notice.value = t('publish.updatedNotice');
  } catch (err) {
    notice.value = err instanceof Error ? err.message : 'Error al actualizar el modelo en la comunidad.';
  } finally {
    isSyncingCommunity.value = false;
  }
}

watch(
  () => !authStore.isCheckingSession && authStore.currentUser?.id,
  async (isAuth) => {
    if (isAuth && !authStore.isCheckingSession) {
      await store.restoreAccountWorkspace(true);
      await store.syncUserCloudModels();
    }
  }
);

onMounted(async () => {
  document.addEventListener('keydown', handleSettingsKeydown);
  document.addEventListener('click', handleSettingsClickOutside);

  await authStore.checkSession();
  // Public model links do not accept editing credentials.
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const modelId = params.get('model');
    if (params.has('token')) {
      params.delete('token');
      window.history.replaceState({}, document.title, window.location.pathname + (params.size ? '?' + params : ''));
    }

    if (modelId) {
      try {
        const res = await apiRequest(`/api/dickifier/models/${encodeURIComponent(modelId)}`);
        if (res.ok) {
          const detail = await res.json();
          const loadedModel = buildModelFromDetail(detail);
          recordModelView(modelId);
          store.setModel(loadedModel);
          await store.saveModel();
          store.recordPublishedSnapshot(loadedModel);
          notice.value = t('publish.loadedFromDeviceNotice', { name: loadedModel.name });
        }
      } catch (err) {
        console.warn('No se pudo cargar el modelo desde el enlace:', err);
      } finally {
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    }
  }
});

onUnmounted(() => {
  document.removeEventListener('keydown', handleSettingsKeydown);
  document.removeEventListener('click', handleSettingsClickOutside);
});
</script>

<template>
  <div class="studio-shell">
    <p v-if="authStore.sessionError" role="status" class="panel p-3 text-sm">{{ authStore.sessionError }}</p>
    <a href="#main-content" class="skip-link">{{ t('common.skipLink') }}</a>
    <header class="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/80 backdrop-blur-md">
      <div class="mx-auto flex max-w-[1680px] items-center justify-between gap-2 sm:gap-4 px-3 py-3 sm:px-7">
        <!-- Identidad de Marca -->
        <a href="./index.html" class="flex items-center gap-2.5 sm:gap-3 min-w-0" aria-label="Dickifier Studio, inicio">
          <span class="grid size-9 place-items-center rounded-xl border border-indigo-400/30 bg-indigo-500/15 shrink-0" aria-hidden="true">
            <Microscope class="size-4.5 text-indigo-600 dark:text-indigo-400" />
          </span>
          <span class="min-w-0">
            <span class="block text-base sm:text-lg font-extrabold tracking-tight truncate">Dickifier <span class="text-indigo-600 dark:text-indigo-400">Studio</span></span>
            <span class="hidden sm:block text-[9px] font-semibold tracking-[0.16em] text-slate-400 dark:text-slate-500 uppercase truncate">PHALLOLAB / ANATOMÍA & BIENESTAR</span>
          </span>
        </a>

        <!-- Zona Derecha: Cuenta + Ajustes (Engrane Popup) -->
        <div class="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <!-- Usuario / Autenticación -->
          <div v-if="authStore.isAuthenticated" class="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-xs min-w-0">
            <span class="size-2 rounded-full bg-emerald-400 animate-pulse shrink-0" aria-hidden="true"></span>
            <span class="font-medium text-indigo-700 dark:text-indigo-200 truncate max-w-[88px] sm:max-w-[160px]">@{{ authStore.currentUser?.username }}</span>
            <button type="button" class="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 ml-0.5 shrink-0 inline-flex items-center" :title="t('nav.logout')" :aria-label="t('nav.logout')" @click="isLogoutConfirmOpen = true">
              <LogOut class="size-3.5" />
            </button>
          </div>
          <button v-else type="button" class="secondary-button !min-h-9 !py-1.5 !px-3 text-xs gap-1.5 shrink-0" @click="authStore.openAuthModal">
            <User class="size-3.5 text-indigo-500" />
            <span class="hidden sm:inline">{{ t('nav.login') }}</span>
          </button>

          <!-- Botón de Engrane + Popup de Configuración (Idioma y Tema) -->
          <div ref="settingsRef" class="relative shrink-0">
            <button
              type="button"
              class="icon-button !size-9"
              :class="{ 'border-indigo-400 text-indigo-600 dark:text-indigo-300 bg-indigo-500/10': isSettingsOpen }"
              :title="t('common.settings')"
              :aria-label="t('common.settings')"
              aria-haspopup="menu"
              :aria-expanded="isSettingsOpen"
              @click.stop="isSettingsOpen = !isSettingsOpen"
            >
              <Settings class="size-4 transition-transform duration-300" :class="{ 'rotate-45': isSettingsOpen }" />
            </button>

            <Transition
              enter-active-class="transition duration-150 ease-out"
              enter-from-class="opacity-0 scale-95 translate-y-1"
              enter-to-class="opacity-100 scale-100 translate-y-0"
              leave-active-class="transition duration-100 ease-in"
              leave-from-class="opacity-100 scale-100 translate-y-0"
              leave-to-class="opacity-0 scale-95 translate-y-1"
            >
              <div
                v-if="isSettingsOpen"
                class="absolute right-0 top-full mt-2 w-60 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-2 z-[95] space-y-1"
                role="menu"
                :aria-label="t('common.settings')"
              >
                <!-- Opción 1: Idioma -->
                <button
                  type="button"
                  class="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
                  role="menuitem"
                  @click="i18nStore.toggleLocale()"
                >
                  <span class="flex items-center gap-2.5">
                    <Languages class="size-4 text-indigo-500 dark:text-indigo-400" />
                    <span>{{ t('common.language') }}</span>
                  </span>
                  <span class="rounded-md bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                    {{ i18nStore.locale.toUpperCase() }}
                  </span>
                </button>

                <!-- Opción 2: Tema -->
                <button
                  type="button"
                  class="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
                  role="menuitem"
                  @click="themeStore.toggleTheme()"
                >
                  <span class="flex items-center gap-2.5">
                    <Sun v-if="themeStore.isDark" class="size-4 text-amber-400" />
                    <Moon v-else class="size-4 text-indigo-500" />
                    <span>{{ t('common.theme') }}</span>
                  </span>
                  <span class="text-[11px] text-slate-500 dark:text-slate-400">
                    {{ themeStore.isDark ? t('common.themeDark') : t('common.themeLight') }}
                  </span>
                </button>

                <div class="border-t border-slate-200 dark:border-slate-800 my-1"></div>

                <!-- Enlace discreto a NekomiSystems -->
                <a
                  href="../index.html"
                  class="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white transition"
                  role="menuitem"
                >
                  <ArrowLeft class="size-3.5" />
                  <span>NekomiSystems</span>
                </a>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- Fila de Navegación Tipo Portal / Dock Segmentado -->
      <div class="border-t border-slate-200/60 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/40">
        <nav class="mx-auto flex max-w-[1680px] items-center gap-2 overflow-x-auto px-4 py-2 sm:px-7 no-scrollbar" aria-label="Secciones principales">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            class="group inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all select-none whitespace-nowrap shrink-0 border"
            :class="activeTab === tab.id
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/25 border-indigo-500 dark:bg-indigo-500/20 dark:text-indigo-200 dark:border-indigo-400/40'
              : 'bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'"
            :aria-current="activeTab === tab.id ? 'page' : undefined"
            @click="activeTab = tab.id"
          >
            <component
              :is="tab.icon"
              class="size-4 transition-transform group-hover:scale-110"
              :class="activeTab === tab.id ? 'text-white dark:text-indigo-300' : 'text-slate-400 dark:text-slate-500 group-hover:text-indigo-500'"
            />
            <span>{{ tab.label }}</span>
          </button>
        </nav>
      </div>
    </header>

    <main id="main-content" class="mx-auto max-w-[1680px] space-y-4 px-4 py-4 sm:px-7 sm:py-5 pb-64 sm:pb-48 xl:pb-12">
      <p v-if="storageError" role="alert" class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300 dark:text-amber-200">{{ storageError }}</p>
      <p v-if="notice" role="status" class="flex items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-sm text-indigo-700 dark:text-indigo-200">
        {{ notice }}<button class="icon-button" :aria-label="t('common.close')" @click="notice = ''"><X class="size-4" /></button>
      </p>

      <div v-show="activeTab === 'studio'" class="space-y-4">
        <!-- BARRA DE ACCIÓN Y CONTEXTO DEL MODELO (Centrada y conectada con el 3D) -->
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 backdrop-blur-md p-3 sm:px-5">
          <!-- Izquierda: Edición de Nombre y Micro-indicador de Autoguardado -->
          <div class="flex items-center gap-2.5 min-w-0 flex-1 max-w-lg">
            <div class="relative flex-1 min-w-[140px]">
              <label class="sr-only" for="model-name">{{ t('nav.modelName') }}</label>
              <input
                id="model-name"
                :value="currentModel.name"
                maxlength="80"
                class="field w-full !py-1.5 !px-3 font-semibold text-xs sm:text-sm bg-transparent border-slate-300 dark:border-slate-700/80 focus:border-indigo-500"
                :placeholder="t('nav.modelName')"
                @input="store.updateName(($event.target as HTMLInputElement).value)"
              />
            </div>

            <!-- Estado de guardado local / sincronización de cuenta privada -->
            <div
              class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-lg border select-none shrink-0"
              :class="(isCloudSyncing || isAutosaving || storageBusy)
                ? 'text-indigo-600 dark:text-indigo-300 bg-indigo-500/10 border-indigo-400/30'
                : 'text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800/80'"
              :title="authStore.isAuthenticated
                ? ((isCloudSyncing || isAutosaving) ? t('common.syncingAccount') : t('common.syncedToAccount'))
                : ((isAutosaving || storageBusy) ? t('common.savingLocally') : `${t('common.savedInBrowser')} (${storageLocation})`)"
            >
              <CloudUpload v-if="isCloudSyncing || isAutosaving || storageBusy" class="size-3 animate-pulse text-indigo-500" />
              <CloudCheck v-else class="size-3 text-emerald-500 dark:text-emerald-400" />
              <span>
                {{ authStore.isAuthenticated
                  ? ((isCloudSyncing || isAutosaving) ? t('common.syncingAccount') : t('common.syncedToAccount'))
                  : ((isAutosaving || storageBusy) ? t('common.savingLocally') : t('common.savedInBrowser')) }}
              </span>
            </div>
          </div>

          <!-- Derecha: Botón de Publicar / Actualizar en Comunidad -->
          <div class="flex items-center gap-2 shrink-0">
            <button
              v-if="!isCurrentModelPublished || !canEditThisCommunityModel"
              class="primary-button !min-h-9 !py-1.5 !px-3.5 text-xs gap-1.5 shadow-sm"
              @click="authStore.openPublishModal"
            >
              <Globe class="size-3.5" />
              <span>{{ t('publish.publishToCommunity') }}</span>
            </button>

            <button
              v-else-if="hasCommunityChanges"
              class="primary-button !min-h-9 !py-1.5 !px-3.5 text-xs gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-md"
              :disabled="isSyncingCommunity || isCloudSyncing"
              @click="handleSyncCommunity"
            >
              <CloudSync class="size-3.5 text-white" :class="{ 'animate-spin': isSyncingCommunity || isCloudSyncing }" />
              <span>{{ (isSyncingCommunity || isCloudSyncing) ? t('publish.updatingInCommunity') : t('publish.updateInCommunity') }}</span>
            </button>

            <button
              v-else
              class="secondary-button !min-h-9 !py-1.5 !px-3.5 text-xs gap-1.5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10"
              @click="authStore.openPublishModal"
            >
              <CheckCircle2 class="size-3.5 text-emerald-500" />
              <span>{{ t('publish.publishedInCommunity') }}</span>
            </button>
          </div>
        </div>

        <!-- PhalloID Micro-Barra Compacta con Métricas y Botón de Ficha Técnica -->
        <ModelIdBadge />

        <!-- Grid Principal 3D + Inspector Anatómico -->
        <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Viewport3D ref="viewport" />
          <AnatomyInspector @veins-applied="viewport?.showDorsal()" />
        </div>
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

      <!-- Modal de Confirmación de Cierre de Sesión -->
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
            v-if="isLogoutConfirmOpen"
            class="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            :aria-label="t('nav.logoutConfirmTitle')"
            @click.self="isLogoutConfirmOpen = false"
          >
            <div class="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 text-slate-900 dark:text-slate-100 space-y-4">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <span class="grid size-9 place-items-center rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-600 dark:text-rose-400 shrink-0">
                    <LogOut class="size-4.5" />
                  </span>
                  <h3 class="text-base font-bold">{{ t('nav.logoutConfirmTitle') }}</h3>
                </div>
                <button
                  type="button"
                  class="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  :aria-label="t('common.close')"
                  @click="isLogoutConfirmOpen = false"
                >
                  <X class="size-4" />
                </button>
              </div>

              <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {{ t('nav.logoutConfirmMessage', { username: authStore.currentUser?.username ?? '' }) }}
              </p>

              <div class="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  class="secondary-button !min-h-9 !py-1.5 !px-3.5 text-xs"
                  @click="isLogoutConfirmOpen = false"
                >
                  {{ t('common.cancel') }}
                </button>
                <button
                  type="button"
                  class="primary-button !min-h-9 !py-1.5 !px-3.5 text-xs gap-1.5 bg-rose-600 hover:bg-rose-500 border-rose-500 dark:bg-rose-600 dark:hover:bg-rose-500 dark:border-rose-500 text-white"
                  @click="confirmLogout"
                >
                  <LogOut class="size-3.5" />
                  <span>{{ t('nav.logoutConfirmAction') }}</span>
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>

      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-5 text-[10px] leading-5 text-slate-500">
        <p>{{ t('common.footerDisclaim') }}</p>
        <p>{{ t('common.footerSavedIn', { location: storageLocation }) }}</p>
      </footer>
    </main>
  </div>
</template>

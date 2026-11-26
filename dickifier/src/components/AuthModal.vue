<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { useAuthStore } from '../stores/useAuthStore';
import { useI18nStore } from '../stores/useI18nStore';
import { apiMessage, errorMessage } from '../services/api';
import { X, ShieldCheck } from 'lucide-vue-next';

const authStore = useAuthStore();
const i18nStore = useI18nStore();
const { t } = i18nStore;

const dialog = ref<HTMLDialogElement | null>(null);

const activeTab = ref<'login' | 'register'>('login');
const username = ref('');
const password = ref('');
const email = ref('');

const busy = ref(false);
const error = ref('');
const successMessage = ref('');

let previousOverflow = '';

function resetForm() {
  username.value = '';
  password.value = '';
  email.value = '';
  error.value = '';
  successMessage.value = '';
}

function switchTab(tab: 'login' | 'register') {
  activeTab.value = tab;
  error.value = '';
  successMessage.value = '';
}

function close() {
  authStore.closeAuthModal();
}

async function handleSubmit() {
  if (busy.value) return;
  error.value = '';
  successMessage.value = '';

  const cleanUser = username.value.trim();
  if (!cleanUser) {
    error.value = t('auth.username');
    return;
  }
  if (!password.value || (activeTab.value === 'register' && (password.value.length < 12 || password.value.length > 128))) {
    error.value = activeTab.value === 'register' ? apiMessage('password') : t('auth.password');
    return;
  }

  busy.value = true;
  try {
    if (activeTab.value === 'login') {
      await authStore.login(cleanUser, password.value);
      resetForm();
    } else {
      await authStore.register(cleanUser, password.value, email.value);
      resetForm();
    }
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    busy.value = false;
  }
}

watch(
  () => authStore.isAuthModalOpen,
  (open) => {
    if (open) {
      resetForm();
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
  if (authStore.isAuthModalOpen) {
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
      v-if="authStore.isAuthModalOpen"
      ref="dialog"
      class="m-auto max-h-[94dvh] w-[min(480px,94vw)] overflow-y-auto rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-0 text-slate-800 dark:text-slate-100 shadow-2xl backdrop:bg-black/75"
      aria-labelledby="auth-modal-title"
      @cancel.prevent="close"
      @click.self="close"
    >
      <div class="space-y-5 p-5 sm:p-7">
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="eyebrow text-indigo-600 dark:text-indigo-300">PHALLOLAB / COMUNIDAD</p>
            <h2 id="auth-modal-title" class="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {{ activeTab === 'login' ? t('auth.loginTitle') : t('auth.registerTitle') }}
            </h2>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {{ activeTab === 'login' ? 'Ingresa con tu seudónimo para gestionar tus modelos.' : 'Un seudónimo libre para compartir y organizar tus creaciones.' }}
            </p>
          </div>
          <button class="icon-button" :aria-label="t('common.close')" @click="close">
            <X class="size-4" />
          </button>
        </header>

        <!-- Pestañas Login / Registro -->
        <div class="flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 p-1">
          <button
            type="button"
            class="flex-1 rounded-md py-2 text-xs font-semibold transition"
            :class="activeTab === 'login' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
            @click="switchTab('login')"
          >
            {{ t('auth.loginTitle') }}
          </button>
          <button
            type="button"
            class="flex-1 rounded-md py-2 text-xs font-semibold transition"
            :class="activeTab === 'register' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'"
            @click="switchTab('register')"
          >
            {{ t('auth.registerButton') }}
          </button>
        </div>

        <!-- Alertas -->
        <p v-if="error" role="alert" class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300 leading-5">
          {{ error }}
        </p>
        <p v-if="successMessage" role="status" class="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-300 leading-5">
          {{ successMessage }}
        </p>

        <!-- Formulario -->
        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div>
            <label for="auth-username" class="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {{ t('auth.username') }} <span class="text-indigo-500 dark:text-indigo-400">*</span>
            </label>
            <input
              id="auth-username"
              v-model="username"
              type="text"
              maxlength="50"
              required
              class="field w-full"
              :placeholder="t('auth.usernamePlaceholder')"
              autocomplete="username"
            />
          </div>

          <div>
            <label for="auth-password" class="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {{ t('auth.password') }} <span class="text-indigo-500 dark:text-indigo-400">*</span>
            </label>
            <input
              id="auth-password"
              v-model="password"
              type="password"
              :minlength="activeTab === 'register' ? 12 : 1"
              :maxlength="activeTab === 'register' ? 128 : undefined"
              required
              class="field w-full"
              placeholder="••••••••"
              :autocomplete="activeTab === 'register' ? 'new-password' : 'current-password'"
            />
            <p v-if="activeTab === 'register'" class="mt-1 text-xs text-slate-500">{{ apiMessage('password') }}</p>
          </div>

          <div v-if="activeTab === 'register'">
            <label for="auth-email" class="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {{ t('auth.email') }}
            </label>
            <input
              id="auth-email"
              v-model="email"
              type="email"
              class="field w-full"
              :placeholder="t('auth.emailPlaceholder')"
              autocomplete="email"
            />
          </div>

          <div class="rounded-xl border border-indigo-400/20 bg-indigo-500/5 p-3 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
            <div class="flex items-start gap-2">
              <ShieldCheck class="size-4 text-indigo-500 dark:text-indigo-400 shrink-0 mt-0.5" />
              <p>{{ t('auth.note') }}</p>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="secondary-button text-xs" @click="close">
              {{ t('common.cancel') }}
            </button>
            <button type="submit" class="primary-button text-xs" :disabled="busy">
              {{ busy ? t('common.loading') : (activeTab === 'login' ? t('auth.loginButton') : t('auth.registerButton')) }}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  </Teleport>
</template>

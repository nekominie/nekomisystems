<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { useAuthStore } from '../stores/useAuthStore';

const authStore = useAuthStore();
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
    error.value = 'Debes ingresar un nombre de usuario / seudónimo.';
    return;
  }
  if (!password.value || password.value.length < 6) {
    error.value = 'La contraseña debe tener al menos 6 caracteres.';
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
    error.value = err instanceof Error ? err.message : 'Error al procesar la solicitud.';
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
      class="m-auto max-h-[94dvh] w-[min(480px,94vw)] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
      aria-labelledby="auth-modal-title"
      @cancel.prevent="close"
      @click.self="close"
    >
      <div class="space-y-5 p-5 sm:p-7">
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="eyebrow text-indigo-300">PHALLOLAB / COMUNIDAD</p>
            <h2 id="auth-modal-title" class="mt-1 text-xl font-bold tracking-tight">
              {{ activeTab === 'login' ? 'Iniciar Sesión' : 'Crear Cuenta Seudónima' }}
            </h2>
            <p class="mt-1 text-xs text-slate-400">
              {{ activeTab === 'login' ? 'Ingresa con tu seudónimo para gestionar tus modelos.' : 'Un seudónimo libre para compartir y organizar tus creaciones.' }}
            </p>
          </div>
          <button class="icon-button" aria-label="Cerrar ventana" @click="close">×</button>
        </header>

        <!-- Pestañas Login / Registro -->
        <div class="flex rounded-lg border border-slate-800 bg-slate-900/80 p-1">
          <button
            type="button"
            class="flex-1 rounded-md py-2 text-xs font-semibold transition"
            :class="activeTab === 'login' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'"
            @click="switchTab('login')"
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            class="flex-1 rounded-md py-2 text-xs font-semibold transition"
            :class="activeTab === 'register' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'"
            @click="switchTab('register')"
          >
            Crear Cuenta
          </button>
        </div>

        <!-- Alertas -->
        <p v-if="error" role="alert" class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 leading-5">
          {{ error }}
        </p>
        <p v-if="successMessage" role="status" class="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 leading-5">
          {{ successMessage }}
        </p>

        <!-- Formulario -->
        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div>
            <label for="auth-username" class="mb-1.5 block text-xs font-medium text-slate-300">
              Seudónimo / Usuario <span class="text-indigo-400">*</span>
            </label>
            <input
              id="auth-username"
              v-model="username"
              type="text"
              maxlength="50"
              required
              class="field w-full"
              placeholder="Ej. ViajeroEstelar, NeoAnatomist"
              autocomplete="username"
            />
          </div>

          <div>
            <label for="auth-password" class="mb-1.5 block text-xs font-medium text-slate-300">
              Contraseña <span class="text-indigo-400">*</span>
            </label>
            <input
              id="auth-password"
              v-model="password"
              type="password"
              minlength="6"
              required
              class="field w-full"
              placeholder="Mínimo 6 caracteres"
              autocomplete="current-password"
            />
          </div>

          <div v-if="activeTab === 'register'">
            <label for="auth-email" class="mb-1.5 block text-xs font-medium text-slate-300">
              Correo Electrónico <span class="text-slate-500 font-normal">(100% Opcional)</span>
            </label>
            <input
              id="auth-email"
              v-model="email"
              type="email"
              maxlength="255"
              class="field w-full"
              placeholder="tucorreo@ejemplo.com (opcional)"
              autocomplete="email"
            />
            <p class="mt-1.5 text-[11px] leading-4 text-slate-400">
              🛡️ <strong>Privacidad total:</strong> Solo se usará si olvidas tu contraseña para recuperarla. No es público ni se asocia a tus modelos compartidos.
            </p>
          </div>

          <footer class="flex items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <button type="button" class="secondary-button" :disabled="busy" @click="close">
              Cancelar
            </button>
            <button type="submit" class="primary-button min-w-32" :disabled="busy">
              {{ busy ? 'Procesando…' : activeTab === 'login' ? 'Entrar' : 'Registrar seudónimo' }}
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  </Teleport>
</template>

import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { AuthUser } from '../types/dickifier';

const JWT_STORAGE_KEY = 'dickifier_jwt';
const USER_STORAGE_KEY = 'dickifier_user';
const EDIT_TOKENS_KEY = 'dickifier_edit_tokens';
const VOTED_MODELS_KEY = 'dickifier_voted_models';
const VOTER_FP_KEY = 'dickifier_voter_fp';

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function loadEditTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(EDIT_TOKENS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function loadVotedModels(): string[] {
  try {
    const raw = localStorage.getItem(VOTED_MODELS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function getOrCreateVoterFingerprint(): string {
  try {
    let fp = localStorage.getItem(VOTER_FP_KEY);
    if (!fp) {
      fp = `browser-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VOTER_FP_KEY, fp);
    }
    return fp;
  } catch {
    return 'browser-fallback-fp';
  }
}

export const useAuthStore = defineStore('dickifier-auth', () => {
  const token = ref<string | null>(localStorage.getItem(JWT_STORAGE_KEY));
  const currentUser = ref<AuthUser | null>(loadStoredUser());
  const anonymousTokens = ref<Record<string, string>>(loadEditTokens());
  const votedModelIds = ref<string[]>(loadVotedModels());
  const voterFingerprint = ref<string>(getOrCreateVoterFingerprint());

  const isAuthModalOpen = ref(false);
  const isPublishModalOpen = ref(false);
  const isCheckingSession = ref(false);

  const isAuthenticated = computed(() => !!token.value);

  function hasEditToken(modelId: string): boolean {
    return !!anonymousTokens.value[modelId];
  }

  function getEditToken(modelId: string): string | undefined {
    return anonymousTokens.value[modelId];
  }

  function hasVoted(modelId: string): boolean {
    return votedModelIds.value.includes(modelId);
  }

  function saveAnonymousToken(modelId: string, editToken: string) {
    anonymousTokens.value[modelId] = editToken;
    try {
      localStorage.setItem(EDIT_TOKENS_KEY, JSON.stringify(anonymousTokens.value));
    } catch {
      // ignore local storage errors
    }
  }

  function markVoted(modelId: string) {
    if (!votedModelIds.value.includes(modelId)) {
      votedModelIds.value.push(modelId);
      try {
        localStorage.setItem(VOTED_MODELS_KEY, JSON.stringify(votedModelIds.value));
      } catch {
        // ignore
      }
    }
  }

  async function login(username: string, password: string): Promise<void> {
    const res = await fetch('/api/dickifier/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || 'Error al iniciar sesión.');
    }

    token.value = data.token;
    currentUser.value = data.user;

    localStorage.setItem(JWT_STORAGE_KEY, data.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
    isAuthModalOpen.value = false;
  }

  async function register(username: string, password: string, email?: string): Promise<void> {
    const res = await fetch('/api/dickifier/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        email: email?.trim() || null,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || 'Error al registrar la cuenta.');
    }

    token.value = data.token;
    currentUser.value = data.user;

    localStorage.setItem(JWT_STORAGE_KEY, data.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
    isAuthModalOpen.value = false;
  }

  function logout() {
    token.value = null;
    currentUser.value = null;
    localStorage.removeItem(JWT_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  }

  async function checkSession(): Promise<void> {
    if (!token.value) {
      currentUser.value = null;
      return;
    }

    isCheckingSession.value = true;
    try {
      const res = await fetch('/api/dickifier/auth/me', {
        headers: {
          Authorization: `Bearer ${token.value}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        currentUser.value = data.user;
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
      } else if (res.status === 401 || res.status === 403) {
        logout();
      }
    } catch {
      // En caso de fallo de red, se mantiene el usuario en caché local si existe
    } finally {
      isCheckingSession.value = false;
    }
  }

  function openAuthModal() {
    isAuthModalOpen.value = true;
  }

  function closeAuthModal() {
    isAuthModalOpen.value = false;
  }

  function openPublishModal() {
    isPublishModalOpen.value = true;
  }

  function closePublishModal() {
    isPublishModalOpen.value = false;
  }

  return {
    token,
    currentUser,
    anonymousTokens,
    votedModelIds,
    voterFingerprint,
    isAuthModalOpen,
    isPublishModalOpen,
    isCheckingSession,
    isAuthenticated,
    hasEditToken,
    getEditToken,
    hasVoted,
    saveAnonymousToken,
    markVoted,
    login,
    register,
    logout,
    checkSession,
    openAuthModal,
    closeAuthModal,
    openPublishModal,
    closePublishModal,
  };
});

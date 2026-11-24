import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { AuthUser, CommunityModelSummary } from '../types/dickifier';

const JWT_STORAGE_KEY = 'dickifier_jwt';
const USER_STORAGE_KEY = 'dickifier_user';
const EDIT_TOKENS_KEY = 'dickifier_edit_tokens';
const VOTED_MODELS_KEY = 'dickifier_voted_models';
const VOTER_FP_KEY = 'dickifier_voter_fp';

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadStoredUser(): AuthUser | null {
  try {
    const storage = getStorage();
    const raw = storage ? storage.getItem(USER_STORAGE_KEY) : null;
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function loadEditTokens(): Record<string, string> {
  try {
    const storage = getStorage();
    const raw = storage ? storage.getItem(EDIT_TOKENS_KEY) : null;
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function loadVotedModels(): string[] {
  try {
    const storage = getStorage();
    const raw = storage ? storage.getItem(VOTED_MODELS_KEY) : null;
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function getOrCreateVoterFingerprint(): string {
  try {
    const storage = getStorage();
    let fp = storage ? storage.getItem(VOTER_FP_KEY) : null;
    if (!fp) {
      fp = `browser-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return fp;
  } catch {
    return 'browser-fallback-fp';
  }
}

export const useAuthStore = defineStore('dickifier-auth', () => {
  const token = ref<string | null>(getStorage()?.getItem(JWT_STORAGE_KEY) ?? null);
  const currentUser = ref<AuthUser | null>(loadStoredUser());
  const userModels = ref<CommunityModelSummary[]>([]);
  const cloudWorkspaceDraft = ref<{ model: unknown; updatedAt: string | null } | null>(null);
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

  function canEditCommunityModel(modelId: string): boolean {
    if (!modelId) return false;
    if (hasEditToken(modelId)) return true;
    if (isAuthenticated.value && userModels.value.some((m) => m.id === modelId)) {
      return true;
    }
    return false;
  }

  function addUserModel(model: CommunityModelSummary) {
    if (!userModels.value.some((m) => m.id === model.id)) {
      userModels.value.push(model);
    }
  }

  function hasVoted(modelId: string): boolean {
    return votedModelIds.value.includes(modelId);
  }

  function saveAnonymousToken(modelId: string, editToken: string) {
    anonymousTokens.value[modelId] = editToken;
    try {
      getStorage()?.setItem(EDIT_TOKENS_KEY, JSON.stringify(anonymousTokens.value));
    } catch {
      // ignore local storage errors
    }
  }

  function markVoted(modelId: string) {
    if (!votedModelIds.value.includes(modelId)) {
      votedModelIds.value.push(modelId);
      try {
        const storage = getStorage();
        storage?.setItem(VOTED_MODELS_KEY, JSON.stringify(votedModelIds.value));
        storage?.setItem(VOTER_FP_KEY, voterFingerprint.value);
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

    const storage = getStorage();
    storage?.setItem(JWT_STORAGE_KEY, data.token);
    storage?.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
    await checkSession();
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

    const storage = getStorage();
    storage?.setItem(JWT_STORAGE_KEY, data.token);
    storage?.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
    await checkSession();
    isAuthModalOpen.value = false;
  }

  function logout() {
    token.value = null;
    currentUser.value = null;
    userModels.value = [];
    cloudWorkspaceDraft.value = null;
    const storage = getStorage();
    storage?.removeItem(JWT_STORAGE_KEY);
    storage?.removeItem(USER_STORAGE_KEY);
  }

  async function checkSession(): Promise<void> {
    if (!token.value) {
      currentUser.value = null;
      userModels.value = [];
      cloudWorkspaceDraft.value = null;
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
        userModels.value = (data.models as CommunityModelSummary[]) || [];
        cloudWorkspaceDraft.value = data.workspaceDraft
          ? { model: data.workspaceDraft, updatedAt: data.workspaceDraftUpdatedAt ?? null }
          : null;
        getStorage()?.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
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
    userModels,
    cloudWorkspaceDraft,
    anonymousTokens,
    votedModelIds,
    voterFingerprint,
    isAuthModalOpen,
    isPublishModalOpen,
    isCheckingSession,
    isAuthenticated,
    hasEditToken,
    getEditToken,
    canEditCommunityModel,
    addUserModel,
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

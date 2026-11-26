import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { apiRequest, authenticate, refreshSession, endSession, subscribeSession, errorMessage } from '../services/api';
import type { AuthUser, CommunityModelSummary, CommunityPagedResult } from '../types/dickifier';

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
  const token = ref<string | null>(null);
  const expiresAt = ref<string | null>(null);
  const sessionError = ref('');
  const userModelsPage = ref(1);
  const userModelsTotalPages = ref(1);
  let modelsRevision = 0;
  const ownedModelIds = new Set<string>();
  const currentUser = ref<AuthUser | null>(null);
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
    if (isAuthenticated.value && (ownedModelIds.has(modelId) || userModels.value.some((m) => m.id === modelId))) {
      return true;
    }
    return false;
  }

  function addUserModel(model: CommunityModelSummary) {
    ownedModelIds.add(model.id);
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

  subscribeSession((value) => {
    const changedUser = currentUser.value?.id !== value?.user.id;
    token.value = value?.token ?? null;
    expiresAt.value = value?.expiresAt ?? null;
    currentUser.value = value?.user ?? null;
    if (!value || changedUser) {
      ownedModelIds.clear();
      modelsRevision++;
      userModels.value = [];
      userModelsPage.value = 1;
      userModelsTotalPages.value = 1;
      cloudWorkspaceDraft.value = null;
    }
  });

  async function login(username: string, password: string): Promise<void> {
    await authenticate('login', { username, password });
    await checkSession();
    isAuthModalOpen.value = false;
  }

  async function register(username: string, password: string, email?: string): Promise<void> {
    await authenticate('register', { username, password, email: email?.trim() || null });
    await checkSession();
    isAuthModalOpen.value = false;
  }

  async function logout(): Promise<void> {
    sessionError.value = '';
    try { await endSession(); }
    catch (error) { sessionError.value = errorMessage(error); }
  }

  async function loadUserModels(page = 1): Promise<void> {
    if (!token.value) return;
    const requestRevision = ++modelsRevision;
    const res = await apiRequest('/api/dickifier/auth/models?page=' + page + '&pageSize=20', {}, true);
    const data: CommunityPagedResult<CommunityModelSummary> = await res.json();
    if (requestRevision !== modelsRevision) return;
    userModels.value = data.items;
    data.items.forEach(model => ownedModelIds.add(model.id));
    userModelsPage.value = data.page;
    userModelsTotalPages.value = data.totalPages;
  }

  async function checkSession(): Promise<void> {
    isCheckingSession.value = true;
    sessionError.value = '';
    try {
      if (!token.value) await refreshSession();
      const userId = currentUser.value?.id;
      const res = await apiRequest('/api/dickifier/auth/me', {}, true);
      const data = await res.json();
      if (currentUser.value?.id !== userId || !token.value) return;
      currentUser.value = data.user;
      cloudWorkspaceDraft.value = data.workspaceDraft
        ? { model: data.workspaceDraft, updatedAt: data.workspaceDraftUpdatedAt ?? null }
        : null;
      await loadUserModels();
    } catch (error) {
      sessionError.value = errorMessage(error);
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
    expiresAt,
    sessionError,
    userModelsPage,
    userModelsTotalPages,
    loadUserModels,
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

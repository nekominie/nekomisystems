import { defineStore } from 'pinia';
import { DEFAULT_ANATOMY } from '../config/anatomy';
import { NORMAL_REFERENCES, percentileOf } from '../utils/statistics';
import { CONDOM_BANDS } from '../utils/health';
import { cylindricalVolume, nominalWidth } from '../utils/modelMetrics';
export { normalPercentile } from '../utils/statistics';
import { normalizeSection, cloneModelData as clone, parseModel, isRecord } from '../utils/modelValidation';
import { modelService, ModelRepositoryError } from '../services';
import { useAuthStore } from './useAuthStore';
import { buildModelFromDetail } from '../utils/communityModel';
import { normalizeBodyProfile } from '../utils/bodyProfile';
import type { BodyProfile } from '../types/dickifier';
export { STORAGE_KEY } from '../services/LocalModelRepository';
import { STORAGE_KEY } from '../services/LocalModelRepository';
import type {
  AnatomyCategory, AnatomyCurvature, AnatomyDimensions, AnatomyForeskin,
  AnatomyGlans, AnatomySkin, CondomRecommendation, DickifierModel,
  FocusZone, PercentileResult, StudioTab,
} from '../types/dickifier';

function uuid(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // UUID v4 para contextos HTTP sin randomUUID.
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createDefaultModel(): DickifierModel {
  const now = new Date().toISOString();
  return { id: uuid(), name: 'Mi Modelo', createdAt: now, updatedAt: now, ...clone(DEFAULT_ANATOMY) };
}

export const PUBLISHED_SNAPSHOTS_KEY = 'dickifier_published_snapshots';
export const ACTIVE_DRAFT_KEY = 'nekomisystems:dickifier:active_draft_v1';

function getLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // ignore security errors
  }
  return null;
}

export function loadInitialActiveModel(): DickifierModel {
  const storage = getLocalStorage();
  if (!storage) return createDefaultModel();
  try {
    const rawDraft = storage.getItem(ACTIVE_DRAFT_KEY);
    if (rawDraft) {
      const parsed = parseModel(JSON.parse(rawDraft));
      if (parsed) return parsed;
    }
    const rawRepo = storage.getItem(STORAGE_KEY);
    if (rawRepo) {
      const data: unknown = JSON.parse(rawRepo);
      const list = Array.isArray(data)
        ? data
        : isRecord(data) && Array.isArray(data.models)
          ? data.models
          : [];
      if (list.length > 0) {
        const sorted = [...list].sort((a, b) => {
          const tA = isRecord(a) && typeof a.updatedAt === 'string' ? Date.parse(a.updatedAt) : 0;
          const tB = isRecord(b) && typeof b.updatedAt === 'string' ? Date.parse(b.updatedAt) : 0;
          return tB - tA;
        });
        for (const item of sorted) {
          const parsedRecent = parseModel(item);
          if (parsedRecent) return parsedRecent;
        }
      }
    }
  } catch {
    // ignore
  }
  return createDefaultModel();
}

function isUneditedDefaultModel(model: DickifierModel): boolean {
  if (model.name !== 'Mi Modelo') return false;
  return (
    JSON.stringify(model.dimensions) === JSON.stringify(DEFAULT_ANATOMY.dimensions) &&
    JSON.stringify(model.curvature) === JSON.stringify(DEFAULT_ANATOMY.curvature) &&
    JSON.stringify(model.glans) === JSON.stringify(DEFAULT_ANATOMY.glans) &&
    JSON.stringify(model.foreskin) === JSON.stringify(DEFAULT_ANATOMY.foreskin) &&
    JSON.stringify(model.skin) === JSON.stringify(DEFAULT_ANATOMY.skin)
    && !model.bodyProfile?.heightCm && !model.bodyProfile?.weightKg
  );
}

function persistActiveDraft(model: DickifierModel) {
  try {
    const storage = getLocalStorage();
    storage?.setItem(ACTIVE_DRAFT_KEY, JSON.stringify(model));
  } catch {
    // ignore
  }
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;

function loadPublishedSnapshots(): Record<string, string> {
  try {
    const storage = getLocalStorage();
    const raw = storage ? storage.getItem(PUBLISHED_SNAPSHOTS_KEY) : null;
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export const useDickifierStore = defineStore('dickifier', {
  state: () => ({
    currentModel: loadInitialActiveModel(),
    activeTab: 'studio' as StudioTab,
    is2DMode: false,
    showRuler: true,
    showBodyContext: false,
    savedModels: [] as DickifierModel[],
    storageError: '',
    storagePending: 0,
    modelsLoaded: false,
    repositoryRevision: 0,
    activeFocusZone: 'full' as FocusZone,
    isInteractingSlider: false,
    isViewportInView: true,
    isFocusPreviewPinned: false,
    isAutosaving: false,
    isCloudSyncing: false,
    lastSavedAt: null as Date | null,
    publishedSnapshots: loadPublishedSnapshots() as Record<string, string>,
  }),
  getters: {
    storageBusy: (state): boolean => state.storagePending > 0,
    storageLocation: (): string => modelService.locationLabel,
    calculatedVolume: (state): number => cylindricalVolume(state.currentModel.dimensions),
    condomAdvice: (state): CondomRecommendation => {
      const nominalWidthMm = nominalWidth(state.currentModel.dimensions.girth);
      // Cortes en puntos medios entre bandas: 49–52, 54–56 y 60–64 mm.
      const cuts = CONDOM_BANDS.slice(1).map((band, index) => (CONDOM_BANDS[index]!.max + band.min) / 2);
      const sizeLabel: CondomRecommendation['sizeLabel'] = nominalWidthMm < cuts[0]!
        ? 'Snug / Ceñido (47-49mm)' : nominalWidthMm < cuts[1]!
          ? 'Estándar (52-54mm)' : nominalWidthMm < cuts[2]!
            ? 'Grande / XL (56-60mm)' : 'Extra Grande / XXL (64-69mm)';
      const outside = nominalWidthMm < CONDOM_BANDS[0].min || nominalWidthMm > CONDOM_BANDS[3].max;
      return {
        nominalWidthMm, sizeLabel,
        notes: `${outside ? 'El resultado está fuera de las bandas de este catálogo; la categoría mostrada es solo la más cercana. ' : ''}Estimación orientativa con un factor fijo de 0.88, no una regla clínica validada. Consulta la tabla del fabricante y comprueba también longitud y material. El preservativo debe quedar firme, sin dolor ni deslizamiento.`,
      };
    },
    percentileStats: (state): PercentileResult => ({
      lengthPercentile: percentileOf(state.currentModel.dimensions.length, NORMAL_REFERENCES.length),
      girthPercentile: percentileOf(state.currentModel.dimensions.girth, NORMAL_REFERENCES.girth),
    }),
    isCurrentModelPublished: (state): boolean => {
      const id = state.currentModel.id;
      if (state.publishedSnapshots[id]) return true;
      try {
        const auth = useAuthStore();
        return auth.canEditCommunityModel(id);
      } catch {
        return false;
      }
    },
    hasCommunityChanges: (state): boolean => {
      const id = state.currentModel.id;
      const snapshotStr = state.publishedSnapshots[id];
      if (!snapshotStr) return false;
      try {
        const snap = JSON.parse(snapshotStr);
        return (
          snap.name !== state.currentModel.name ||
          JSON.stringify(snap.dimensions) !== JSON.stringify(state.currentModel.dimensions) ||
          JSON.stringify(snap.curvature) !== JSON.stringify(state.currentModel.curvature) ||
          JSON.stringify(snap.glans) !== JSON.stringify(state.currentModel.glans) ||
          JSON.stringify(snap.foreskin) !== JSON.stringify(state.currentModel.foreskin) ||
          JSON.stringify(snap.skin) !== JSON.stringify(state.currentModel.skin) ||
          JSON.stringify(snap.bodyProfile) !== JSON.stringify(state.currentModel.bodyProfile)
        );
      } catch {
        return true;
      }
    },
  },
  actions: {
    updateBodyProfile(partial: Partial<BodyProfile>) {
      this.currentModel.bodyProfile = normalizeBodyProfile({ ...this.currentModel.bodyProfile, ...partial });
      // Guardado local habitual; no iniciar publicación ni sincronización remota.
      this.currentModel.updatedAt = new Date().toISOString();
      persistActiveDraft(this.currentModel);
      this.triggerAutosave();
    },
    updateDimensions(partial: Partial<AnatomyDimensions>) {
      this.currentModel.dimensions = normalizeSection('dimensions', partial, this.currentModel.dimensions);
      this.touch();
    },
    updateCurvature(partial: Partial<AnatomyCurvature>) {
      this.currentModel.curvature = normalizeSection('curvature', partial, this.currentModel.curvature);
      this.touch();
    },
    updateGlans(partial: Partial<AnatomyGlans>) {
      this.currentModel.glans = normalizeSection('glans', partial, this.currentModel.glans);
      this.touch();
    },
    updateForeskin(partial: Partial<AnatomyForeskin>) {
      this.currentModel.foreskin = normalizeSection('foreskin', partial, this.currentModel.foreskin);
      this.touch();
    },
    updateSkin(partial: Partial<AnatomySkin>) {
      this.currentModel.skin = normalizeSection('skin', partial, this.currentModel.skin);
      this.touch();
    },
    setFocusZone(zone: FocusZone) {
      this.activeFocusZone = zone;
    },
    setInteractingSlider(interacting: boolean, zone?: FocusZone) {
      this.isInteractingSlider = interacting;
      if (zone) this.activeFocusZone = zone;
    },
    setViewportInView(inView: boolean) {
      this.isViewportInView = inView;
    },
    setFocusPreviewPinned(pinned: boolean) {
      this.isFocusPreviewPinned = pinned;
    },
    triggerAutosave() {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      this.isAutosaving = true;
      autosaveTimer = setTimeout(async () => {
        await this.saveModel();
        this.isAutosaving = false;
        this.lastSavedAt = new Date();
      }, 400);
    },
    clearAutosaveTimer() {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      this.clearCloudSyncTimer();
      this.isAutosaving = false;
    },
    triggerCloudSync() {
      if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
      const authStore = useAuthStore();
      // Si no hay sesión iniciada, todo permanece 100% local
      if (!authStore.isAuthenticated) return;

      // Sincronización automática privada con la cuenta del usuario (sin tocar catálogo público)
      cloudSyncTimer = setTimeout(async () => {
        try {
          await this.syncAccountWorkspace();
        } catch (err) {
          console.warn('Error en sincronización privada de cuenta:', err);
        }
      }, 1500);
    },
    async syncAccountWorkspace(): Promise<boolean> {
      const authStore = useAuthStore();
      if (!authStore.isAuthenticated || !authStore.token) return false;

      this.isCloudSyncing = true;
      try {
        const res = await fetch('/api/dickifier/auth/workspace', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authStore.token}`,
          },
          body: JSON.stringify({
            modelPayload: this.currentModel,
            updatedAt: this.currentModel.updatedAt,
          }),
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        this.isCloudSyncing = false;
      }
    },
    async restoreAccountWorkspace(forceFromLogin = false): Promise<void> {
      const authStore = useAuthStore();
      if (!authStore.isAuthenticated) return;

      const storage = getLocalStorage();
      const rawLocalDraft = storage ? storage.getItem(ACTIVE_DRAFT_KEY) : null;
      const isLocalDefault = isUneditedDefaultModel(this.currentModel);
      const hasRealLocalDraft = !!rawLocalDraft && !isLocalDefault;

      const cloudDraft = authStore.cloudWorkspaceDraft;
      if (cloudDraft && cloudDraft.model) {
        const parsedCloud = parseModel(cloudDraft.model);
        if (parsedCloud) {
          const cloudTime = Date.parse(cloudDraft.updatedAt || parsedCloud.updatedAt || '') || 0;
          const localTime = Date.parse(this.currentModel.updatedAt || '') || 0;
          const TOLERANCE_MS = 2000;

          if (!hasRealLocalDraft || cloudTime + TOLERANCE_MS >= localTime || (forceFromLogin && isLocalDefault)) {
            this.setModel(parsedCloud);
            await this.saveModel();
            return;
          }
        }
      }

      if (hasRealLocalDraft) {
        await this.syncAccountWorkspace();
      }
    },
    clearCloudSyncTimer() {
      if (cloudSyncTimer) {
        clearTimeout(cloudSyncTimer);
        cloudSyncTimer = null;
      }
    },
    recordPublishedSnapshot(model: DickifierModel) {
      this.publishedSnapshots[model.id] = JSON.stringify(model);
      try {
        const storage = getLocalStorage();
        storage?.setItem(PUBLISHED_SNAPSHOTS_KEY, JSON.stringify(this.publishedSnapshots));
      } catch {
        // ignore
      }
    },
    touch() {
      this.currentModel.updatedAt = new Date().toISOString();
      this.triggerAutosave();
      this.triggerCloudSync();
    },
    updateName(name: string) {
      this.currentModel.name = name.slice(0, 80);
      this.touch();
    },
    resetCategory(category: AnatomyCategory) {
      // Cada rama conserva su tipo concreto y crea una copia independiente.
      switch (category) {
        case 'dimensions': this.updateDimensions(DEFAULT_ANATOMY.dimensions); break;
        case 'curvature': this.updateCurvature(DEFAULT_ANATOMY.curvature); break;
        case 'glans': this.updateGlans(DEFAULT_ANATOMY.glans); break;
        case 'foreskin': this.updateForeskin(DEFAULT_ANATOMY.foreskin); break;
        case 'skin': this.updateSkin(DEFAULT_ANATOMY.skin); break;
      }
    },
    async saveModel(): Promise<boolean> {
      const cleanName = this.currentModel.name.trim() || 'Modelo sin nombre';
      if (this.currentModel.name !== cleanName) {
        this.currentModel.name = cleanName;
      }
      const snapshot = clone(this.currentModel);
      persistActiveDraft(snapshot);
      const revision = ++this.repositoryRevision;
      this.storagePending++;
      this.storageError = '';
      try {
        if (!await modelService.save(snapshot)) throw new Error('save');
        const models = await modelService.getAll();
        if (revision === this.repositoryRevision) this.savedModels = models;
        this.lastSavedAt = new Date();
        return true;
      } catch {
        if (revision === this.repositoryRevision) this.storageError = 'No se pudo guardar. Revisa permisos, cuota o conexión y la integridad de la biblioteca. El modelo sigue disponible en esta sesión.';
        return false;
      } finally { this.storagePending--; }
    },
    async updateCommunityModel(): Promise<boolean> {
      const authStore = useAuthStore();
      const model = this.currentModel;
      const id = model.id;

      if (!authStore.canEditCommunityModel(id)) {
        throw new Error('No tienes permisos de autor para actualizar este modelo en la comunidad.');
      }

      this.isCloudSyncing = true;
      try {
        const payload = {
          name: model.name.trim() || 'Modelo sin nombre',
          lengthCm: Number(model.dimensions.length.toFixed(1)),
          girthCm: Number(model.dimensions.girth.toFixed(1)),
          curvatureDirection: model.curvature.direction,
          curvatureDegrees: model.curvature.degrees,
          ...(model.bodyProfile ? normalizeBodyProfile(model.bodyProfile) : {}),
          anatomyPayload: model,
          editToken: authStore.getEditToken(id),
        };

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (authStore.token) {
          headers['Authorization'] = `Bearer ${authStore.token}`;
        }
        const editToken = authStore.getEditToken(id);
        if (editToken) {
          headers['X-Edit-Token'] = editToken;
        }

        const res = await fetch(`/api/dickifier/models/${id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.message || 'Error al actualizar el modelo en la comunidad.');
        }

        this.recordPublishedSnapshot(model);
        return true;
      } finally {
        this.isCloudSyncing = false;
      }
    },
    async syncUserCloudModels(): Promise<void> {
      const authStore = useAuthStore();
      if (!authStore.isAuthenticated || !authStore.userModels.length) return;

      for (const cloudModel of authStore.userModels) {
        const existing = this.savedModels.find((m) => m.id === cloudModel.id);
        if (!existing) {
          try {
            const res = await fetch(`/api/dickifier/models/${cloudModel.id}`);
            if (res.ok) {
              const detail = await res.json();
              const fullModel = buildModelFromDetail(detail);
              await modelService.save(fullModel);
              this.recordPublishedSnapshot(fullModel);
            }
          } catch {
            // ignore network error
          }
        } else {
          this.recordPublishedSnapshot(existing);
        }
      }
      await this.loadModels();
    },
    async loadModels(): Promise<void> {
      const revision = ++this.repositoryRevision;
      this.storagePending++;
      this.storageError = '';
      try {
        const models = await modelService.getAll();
        if (revision === this.repositoryRevision) this.savedModels = models;
      } catch (error) {
        if (revision === this.repositoryRevision) {
          if (error instanceof ModelRepositoryError && error.recoveredModels) this.savedModels = clone(error.recoveredModels);
          this.storageError = error instanceof ModelRepositoryError ? error.message : 'No se pudieron cargar los modelos. Los datos existentes no se han sobrescrito.';
        }
      } finally { this.storagePending--; this.modelsLoaded = true; }
    },
    // Alias heredados: todas las operaciones de persistencia devuelven Promise.
    saveToLocalStorage(): Promise<boolean> { return this.saveModel(); },
    loadFromLocalStorage(): Promise<void> { return this.loadModels(); },
    openSavedModel(id: string) {
      const model = this.savedModels.find((item) => item.id === id);
      if (model) {
        this.clearAutosaveTimer();
        this.currentModel = clone(model);
        this.activeTab = 'studio';
        persistActiveDraft(this.currentModel);
      }
    },
    setModel(model: DickifierModel) {
      this.clearAutosaveTimer();
      this.currentModel = clone(model);
      this.activeTab = 'studio';
      persistActiveDraft(this.currentModel);
    },
    newModel() {
      this.clearAutosaveTimer();
      this.currentModel = createDefaultModel();
      persistActiveDraft(this.currentModel);
    },
    async deleteSavedModel(id: string): Promise<boolean> {
      const revision = ++this.repositoryRevision;
      this.storagePending++;
      this.storageError = '';
      try {
        if (!await modelService.delete(id)) throw new Error('delete');
        const models = await modelService.getAll();
        if (revision === this.repositoryRevision) this.savedModels = models;
        return true;
      } catch {
        if (revision === this.repositoryRevision) this.storageError = 'No se pudo eliminar el modelo. La biblioteca en memoria se ha conservado.';
        return false;
      } finally { this.storagePending--; }
    },
  },
});

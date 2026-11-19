import { defineStore } from 'pinia';
import { DEFAULT_ANATOMY } from '../config/anatomy';
import { NORMAL_REFERENCES, percentileOf } from '../utils/statistics';
import { CONDOM_BANDS } from '../utils/health';
import { cylindricalVolume, nominalWidth } from '../utils/modelMetrics';
export { normalPercentile } from '../utils/statistics';
import { normalizeSection, cloneModelData as clone } from '../utils/modelValidation';
import { modelService, ModelRepositoryError } from '../services';
export { STORAGE_KEY } from '../services/LocalModelRepository';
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
  return { id: uuid(), name: 'El Obelisco', createdAt: now, updatedAt: now, ...clone(DEFAULT_ANATOMY) };
}

export const useDickifierStore = defineStore('dickifier', {
  state: () => ({
    currentModel: createDefaultModel(),
    activeTab: 'studio' as StudioTab,
    is2DMode: false,
    showRuler: true,
    savedModels: [] as DickifierModel[],
    storageError: '',
    storagePending: 0,
    modelsLoaded: false,
    repositoryRevision: 0,
    activeFocusZone: 'full' as FocusZone,
    isInteractingSlider: false,
    isViewportInView: true,
    isFocusPreviewPinned: false,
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
  },
  actions: {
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
    touch() { this.currentModel.updatedAt = new Date().toISOString(); },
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
    generateRandomName(): string {
      // Guiños al prototipo: Obelisco, Soldado, Titán, Chilito y Terreneitor.
      const names = ['El Obelisco', 'El Soldado', 'El Titán', 'El Chilito', 'El Terreneitor', 'El Aspersor', 'El Manubrio', 'El Cíclope', 'El Pajarito', 'El Willy'];
      const traits = ['Cósmico', 'Valiente', 'Galáctico', 'Sereno', 'Legendario', 'de Bolsillo', 'del Futuro', 'Explorador'];
      let name = `${names[Math.floor(Math.random() * names.length)]} ${traits[Math.floor(Math.random() * traits.length)]}`;
      if (name === this.currentModel.name) name = `${name} II`;
      this.updateName(name);
      return name;
    },
    async saveModel(): Promise<boolean> {
      this.updateName(this.currentModel.name.trim() || 'Modelo sin nombre');
      const snapshot = clone(this.currentModel);
      const revision = ++this.repositoryRevision;
      this.storagePending++;
      this.storageError = '';
      try {
        if (!await modelService.save(snapshot)) throw new Error('save');
        const models = await modelService.getAll();
        if (revision === this.repositoryRevision) this.savedModels = models;
        return true;
      } catch {
        if (revision === this.repositoryRevision) this.storageError = 'No se pudo guardar. Revisa permisos, cuota o conexión y la integridad de la biblioteca. El modelo sigue disponible en esta sesión.';
        return false;
      } finally { this.storagePending--; }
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
      if (model) { this.currentModel = clone(model); this.activeTab = 'studio'; }
    },
    setModel(model: DickifierModel) {
      this.currentModel = clone(model);
      this.activeTab = 'studio';
    },
    newModel() { this.currentModel = createDefaultModel(); this.generateRandomName(); },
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

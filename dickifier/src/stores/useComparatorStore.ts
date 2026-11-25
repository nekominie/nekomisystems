import { defineStore } from 'pinia';
import type { DickifierModel } from '../types/dickifier';
import type { ReferenceType } from '../three/ReferenceObjectsBuilder';
import { cylindricalVolume } from '../utils/modelMetrics';

export const MAX_COMPARISON_MODELS = 8;
export type ComparisonLayout = 'line' | 'ghost';
export type ComparisonSort = 'load' | 'length' | 'girth' | 'volume';
export interface ComparisonEntry {
  key: string;
  model: DickifierModel;
  visible: boolean;
  order: number;
}

export function sortedComparisons(entries: ComparisonEntry[], sort: ComparisonSort): ComparisonEntry[] {
  const value = (entry: ComparisonEntry) => sort === 'volume' ? cylindricalVolume(entry.model.dimensions)
    : sort === 'load' ? 0 : entry.model.dimensions[sort];
  return [...entries].sort((a, b) => value(b) - value(a) || a.order - b.order);
}

export const useComparatorStore = defineStore('dickifier-comparator', {
  state: () => ({
    entries: [] as ComparisonEntry[],
    initialized: false,
    nextOrder: 1,
    layout: 'line' as ComparisonLayout,
    sort: 'load' as ComparisonSort,
    spacing: 12,
    reference: 'none' as ReferenceType,
    showRuler: true,
    showBodyContext: false,
    is2D: false,
    wireframe: false,
    showCurvature: false,
    ghostIds: [] as string[],
  }),
  getters: {
    sortedEntries: (state): ComparisonEntry[] => sortedComparisons(state.entries, state.sort),
  },
  actions: {
    initialize(saved: DickifierModel[]) {
      if (this.initialized) return;
      this.initialized = true;
      saved.slice(0, MAX_COMPARISON_MODELS).forEach((model) => this.addModel(model));
    },
    addModel(model: DickifierModel): boolean {
      if (this.entries.length >= MAX_COMPARISON_MODELS) return false;
      this.entries.push({
        key: `comparison-${this.nextOrder}`, model: JSON.parse(JSON.stringify(model)) as DickifierModel,
        visible: true, order: this.nextOrder++,
      });
      this.repairGhostPair();
      return true;
    },
    removeModel(key: string) {
      this.entries = this.entries.filter((entry) => entry.key !== key);
      this.repairGhostPair();
      if (this.entries.length < 2) this.layout = 'line';
    },
    toggleVisibility(key: string) {
      const entry = this.entries.find((item) => item.key === key);
      if (entry) entry.visible = !entry.visible;
    },
    repairGhostPair() {
      const keys = this.entries.map((entry) => entry.key);
      const pair = [...new Set(this.ghostIds.filter((id) => keys.includes(id)))];
      for (const key of keys) if (pair.length < 2 && !pair.includes(key)) pair.push(key);
      this.ghostIds = pair.slice(0, 2);
    },
    setGhostMember(slot: number, key: string) {
      if (![0, 1].includes(slot) || !this.entries.some((entry) => entry.key === key)) return;
      const pair = [...this.ghostIds];
      const other = 1 - slot;
      if (pair[other] === key) pair[other] = pair[slot]!;
      pair[slot] = key;
      this.ghostIds = pair;
      this.repairGhostPair();
    },
    toggleCurvature() {
      this.showCurvature = !this.showCurvature;
    },
  },
});

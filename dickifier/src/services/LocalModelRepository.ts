import type { DickifierModel } from '../types/dickifier';
import { cloneModelData, isRecord, parseModel } from '../utils/modelValidation';
import type { IModelRepository } from './types';
import { ModelRepositoryError } from './types';

export const STORAGE_KEY = 'nekomisystems:dickifier:models:v1';

export class LocalModelRepository implements IModelRepository {
  /** El proveedor se evalúa al operar, no al importar: soporta SSR y permisos bloqueados. */
  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {}

  private read(): DickifierModel[] {
    try {
      const raw = this.storage().getItem(STORAGE_KEY);
      if (!raw) return [];
      const data: unknown = JSON.parse(raw);
      if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.models) || data.models.length > 500) {
        throw new ModelRepositoryError('El formato de la biblioteca local no es compatible. No se ha sobrescrito.');
      }
      const models = data.models.map(parseModel).filter((model): model is DickifierModel => model !== null);
      const unique = Array.from(new Map(models.map((model) => [model.id, model])).values());
      if (models.length !== data.models.length) {
        throw new ModelRepositoryError('Se recuperaron los modelos válidos, pero la biblioteca contiene datos dañados. No se sobrescribirá hasta corregirla.', unique);
      }
      return unique;
    } catch (error) {
      if (error instanceof ModelRepositoryError) throw error;
      throw new ModelRepositoryError('No se pudo leer la biblioteca local. Revisa los permisos o los datos del navegador. No se ha sobrescrito.');
    }
  }

  async getAll(): Promise<DickifierModel[]> { return cloneModelData(this.read()); }
  async getById(id: string): Promise<DickifierModel | null> { return cloneModelData(this.read().find((model) => model.id === id) ?? null); }
  async save(model: DickifierModel): Promise<boolean> {
    try {
      const parsed = parseModel(model);
      if (!parsed) return false;
      const models = this.read().filter((item) => item.id !== parsed.id);
      if (models.length >= 500) return false;
      this.storage().setItem(STORAGE_KEY, JSON.stringify({ version: 1, models: [...models, parsed] }));
      return true;
    } catch { return false; }
  }
  async delete(id: string): Promise<boolean> {
    try {
      const models = this.read().filter((model) => model.id !== id);
      this.storage().setItem(STORAGE_KEY, JSON.stringify({ version: 1, models }));
      return true;
    } catch { return false; }
  }
}

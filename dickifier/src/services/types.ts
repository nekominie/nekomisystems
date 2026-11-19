import type { DickifierModel } from '../types/dickifier';

export interface IModelRepository {
  getAll(): Promise<DickifierModel[]>;
  getById(id: string): Promise<DickifierModel | null>;
  save(model: DickifierModel): Promise<boolean>;
  delete(id: string): Promise<boolean>;
}

/** Recuperar datos válidos no autoriza a sobrescribir el archivo local dañado. */
export class ModelRepositoryError extends Error {
  constructor(message: string, readonly recoveredModels?: DickifierModel[]) { super(message); this.name = 'ModelRepositoryError'; }
}

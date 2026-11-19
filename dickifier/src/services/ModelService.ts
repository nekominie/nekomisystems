import type { DickifierModel } from '../types/dickifier';
import { cloneModelData } from '../utils/modelValidation';
import type { IModelRepository } from './types';

/** Serializa escrituras para que un backend asíncrono no pierda actualizaciones locales. */
export class ModelService implements IModelRepository {
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private readonly repository: IModelRepository, readonly locationLabel = 'este navegador') {}
  private write(operation: () => Promise<boolean>): Promise<boolean> {
    const result = this.writes.catch(() => {}).then(operation);
    this.writes = result;
    return result;
  }
  async getAll(): Promise<DickifierModel[]> { await this.writes.catch(() => {}); return cloneModelData(await this.repository.getAll()); }
  async getById(id: string): Promise<DickifierModel | null> { await this.writes.catch(() => {}); return cloneModelData(await this.repository.getById(id)); }
  async save(model: DickifierModel): Promise<boolean> {
    const snapshot = cloneModelData(model);
    return this.write(() => this.repository.save(snapshot));
  }
  delete(id: string): Promise<boolean> { return this.write(() => this.repository.delete(id)); }
}

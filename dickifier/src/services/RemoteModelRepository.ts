import type { DickifierModel } from '../types/dickifier';
import { parseModel } from '../utils/modelValidation';
import type { IModelRepository } from './types';
import { ModelRepositoryError } from './types';

/** Adaptador REST inactivo por defecto. El backend será responsable de autenticación y PostgreSQL. */
export class RemoteModelRepository implements IModelRepository {
  constructor(private readonly endpoint = '/api/models', private readonly request: typeof fetch = (...args) => fetch(...args)) {}

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      const response = await this.request(`${this.endpoint.replace(/\/$/, '')}${path}`, {
        credentials: 'same-origin', ...init, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok && response.status !== 404) throw new Error('http');
      return response;
    } catch { throw new ModelRepositoryError('No se pudo completar la petición al repositorio remoto.'); }
  }
  async getAll(): Promise<DickifierModel[]> {
    const response = await this.call('');
    if (response.status === 404) throw new ModelRepositoryError('El servicio de modelos aún no está disponible.');
    const data: unknown = await response.json();
    if (!Array.isArray(data) || data.length > 500) throw new ModelRepositoryError('La respuesta del servidor no es una biblioteca válida.');
    const models = data.map(parseModel);
    if (models.some((model) => model === null)) throw new ModelRepositoryError('El servidor devolvió modelos no válidos.');
    return models as DickifierModel[];
  }
  async getById(id: string): Promise<DickifierModel | null> {
    const response = await this.call(`/${encodeURIComponent(id)}`);
    if (response.status === 404) return null;
    const model = parseModel(await response.json());
    if (!model) throw new ModelRepositoryError('El servidor devolvió un modelo no válido.');
    return model;
  }
  async save(model: DickifierModel): Promise<boolean> {
    const parsed = parseModel(model);
    if (!parsed) return false;
    return (await this.call('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) })).ok;
  }
  async delete(id: string): Promise<boolean> { return (await this.call(`/${encodeURIComponent(id)}`, { method: 'DELETE' })).ok; }
}

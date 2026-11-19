import { LocalModelRepository } from './LocalModelRepository';
import { RemoteModelRepository } from './RemoteModelRepository';
import { ModelService } from './ModelService';

// Único punto de selección. Activar solamente cuando exista el backend y su autenticación.
const USE_REMOTE_MODELS = false;
export const modelService = new ModelService(
  USE_REMOTE_MODELS ? new RemoteModelRepository() : new LocalModelRepository(),
  USE_REMOTE_MODELS ? 'el servidor' : 'este navegador',
);
export type { IModelRepository } from './types';
export { ModelRepositoryError } from './types';

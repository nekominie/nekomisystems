import type { CommunityModelDetail, CommunityModelSummary, CommunityPagedResult } from '../types/dickifier';
import { apiRequest, apiMessage } from './api';

export interface Capabilities {
  anonymousPublishingEnabled: boolean;
  maxRequestBodyBytes: number;
  maxTextureCharacters: number;
}
export const SAFE_CAPABILITIES: Capabilities = {
  anonymousPublishingEnabled: false, maxRequestBodyBytes: 8388608, maxTextureCharacters: 3000000,
};
export async function getCapabilities(): Promise<Capabilities> {
  const value = await (await apiRequest('/api/dickifier/capabilities')).json();
  if (typeof value.anonymousPublishingEnabled !== 'boolean'
    || !Number.isSafeInteger(value.maxRequestBodyBytes) || value.maxRequestBodyBytes <= 0
    || !Number.isSafeInteger(value.maxTextureCharacters) || value.maxTextureCharacters <= 0) {
    throw new Error(apiMessage('request'));
  }
  return value;
}

export async function listModels(query: URLSearchParams, signal?: AbortSignal): Promise<CommunityPagedResult<CommunityModelSummary>> {
  return (await apiRequest(`/api/dickifier/models?${query}`, { signal })).json();
}

export class DetailLoader {
  private active = 0;
  private queue: (() => void)[] = [];
  private cache = new Map<string, { detail: CommunityModelDetail; size: number }>();
  private cacheSize = 0;
  constructor(private concurrency = 3, private maxEntries = 12, private maxCharacters = 12000000) {}

  async load(id: string, signal?: AbortSignal, updatedAt = ''): Promise<CommunityModelDetail> {
    const key = `${id}:${updatedAt}`;
    signal?.throwIfAborted();
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached.detail;
    }
    await new Promise<void>(resolve => {
      const enter = () => { this.active++; resolve(); };
      if (this.active < this.concurrency) enter();
      else this.queue.push(enter);
    });
    try {
      signal?.throwIfAborted();
      const detail: CommunityModelDetail = await (await apiRequest(`/api/dickifier/models/${encodeURIComponent(id)}`, { signal })).json();
      signal?.throwIfAborted();
      if (!detail.anatomyPayload || typeof detail.anatomyPayload !== 'object') throw new Error(apiMessage('geometry'));
      const size = JSON.stringify(detail).length;
      if (size <= this.maxCharacters) {
        const previous = this.cache.get(key);
        if (previous) this.cacheSize -= previous.size;
        this.cache.set(key, { detail, size });
        this.cacheSize += size;
        while (this.cache.size > this.maxEntries || this.cacheSize > this.maxCharacters) {
          const oldest = this.cache.keys().next().value!;
          this.cacheSize -= this.cache.get(oldest)!.size;
          this.cache.delete(oldest);
        }
      }
      return detail;
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}
export const modelDetails = new DetailLoader();
export function recordModelView(id: string) {
  void apiRequest(`/api/dickifier/models/${encodeURIComponent(id)}/view`, { method: 'POST' }).catch(() => {});
}

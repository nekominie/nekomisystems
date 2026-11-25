import { CATEGORY_CONTROLS, DEFAULT_ANATOMY } from '../config/anatomy';
import type { AnatomySections } from '../config/anatomy';
import type { AnatomyCategory, DickifierModel } from '../types/dickifier';
import { normalizeBodyProfile } from './bodyProfile';

export const cloneModelData = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isRasterDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 3_000_000
  && /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=\s]+$/i.test(value);

export function normalizeSection<K extends AnatomyCategory>(category: K, input: unknown, fallback: AnatomySections[K]): AnatomySections[K] {
  const result = { ...fallback };
  const writable = result as unknown as Record<string, unknown>;
  // Campo conservado para leer modelos anteriores, nunca para orientarlos.
  if (category === 'glans') writable.tilt = 0;
  if (!isRecord(input)) return result;
  for (const field of CATEGORY_CONTROLS[category]) {
    const value = input[field.key];
    if (typeof value === 'number' && Number.isFinite(value)) writable[field.key] = Math.max(field.min, Math.min(field.max, value));
  }
  if (category === 'curvature' && ['straight', 'up', 'down', 'left', 'right'].includes(String(input.direction))) writable.direction = input.direction;
  if (category === 'foreskin') {
    if (typeof input.isCircumcised === 'boolean') writable.isCircumcised = input.isCircumcised;
    if (writable.isCircumcised) writable.coverage = 0;
  }
  if (category === 'skin') {
    for (const key of ['toneHex', 'glansColorHex']) {
      if (typeof input[key] === 'string' && /^#[\da-f]{6}$/i.test(input[key])) writable[key] = input[key];
    }
    for (const key of ['customVeinTexture', 'veinHeightTexture']) {
      if (input[key] === null || isRasterDataUrl(input[key])) writable[key] = input[key];
    }
    if (input.veinTextureType === 'normal' || input.veinTextureType === 'height') writable.veinTextureType = input.veinTextureType;
    else if (isRasterDataUrl(input.customVeinTexture)) writable.veinTextureType = 'height';
    if (typeof input.veinMapBlur === 'number' && Number.isFinite(input.veinMapBlur)) writable.veinMapBlur = Math.max(0, Math.min(8, input.veinMapBlur));
  }
  return result;
}

export function parseModel(value: unknown): DickifierModel | null {
  if (!isRecord(value) || typeof value.id !== 'string'
    || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value.id)
    || typeof value.name !== 'string' || !value.name.trim()
    || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))
    || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))
    || !Object.keys(DEFAULT_ANATOMY).every((key) => isRecord(value[key]))) return null;
  return {
    id: value.id, name: value.name.trim().slice(0, 80),
    ...(typeof value.shortCode === 'string' && value.shortCode ? { shortCode: value.shortCode } : {}),
    createdAt: new Date(value.createdAt).toISOString(), updatedAt: new Date(value.updatedAt).toISOString(),
    ...(value.bodyProfile !== undefined ? { bodyProfile: normalizeBodyProfile(value.bodyProfile) } : {}),
    dimensions: normalizeSection('dimensions', value.dimensions, DEFAULT_ANATOMY.dimensions),
    curvature: normalizeSection('curvature', value.curvature, DEFAULT_ANATOMY.curvature),
    glans: normalizeSection('glans', value.glans, DEFAULT_ANATOMY.glans),
    foreskin: normalizeSection('foreskin', value.foreskin, DEFAULT_ANATOMY.foreskin),
    skin: normalizeSection('skin', value.skin, DEFAULT_ANATOMY.skin),
  };
}

import { DEFAULT_ANATOMY } from '../config/anatomy';
import type { CommunityModelDetail, DickifierModel } from '../types/dickifier';
import { normalizeSection, parseModel } from './modelValidation';

export function buildModelFromDetail(detail: CommunityModelDetail): DickifierModel {
  const payload = detail.anatomyPayload as Partial<DickifierModel> | undefined;
  if (payload && typeof payload === 'object') {
    const direct = parseModel(payload);
    if (direct) {
      direct.id = detail.id;
      direct.shortCode = detail.shortCode;
      direct.name = detail.name;
      return direct;
    }
    return {
      id: detail.id,
      shortCode: detail.shortCode,
      name: detail.name,
      createdAt: detail.createdAt,
      updatedAt: detail.updatedAt,
      dimensions: normalizeSection(
        'dimensions',
        payload.dimensions ?? { length: detail.lengthCm, girth: detail.girthCm },
        DEFAULT_ANATOMY.dimensions
      ),
      curvature: normalizeSection(
        'curvature',
        payload.curvature ?? { direction: detail.curvatureDirection, degrees: detail.curvatureDegrees },
        DEFAULT_ANATOMY.curvature
      ),
      glans: normalizeSection('glans', payload.glans, DEFAULT_ANATOMY.glans),
      foreskin: normalizeSection('foreskin', payload.foreskin, DEFAULT_ANATOMY.foreskin),
      skin: normalizeSection('skin', payload.skin, DEFAULT_ANATOMY.skin),
    };
  }

  return {
    id: detail.id,
    shortCode: detail.shortCode,
    name: detail.name,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    dimensions: {
      ...DEFAULT_ANATOMY.dimensions,
      length: detail.lengthCm,
      girth: detail.girthCm,
    },
    curvature: {
      ...DEFAULT_ANATOMY.curvature,
      direction: detail.curvatureDirection,
      degrees: detail.curvatureDegrees,
    },
    glans: { ...DEFAULT_ANATOMY.glans },
    foreskin: { ...DEFAULT_ANATOMY.foreskin },
    skin: { ...DEFAULT_ANATOMY.skin },
  };
}

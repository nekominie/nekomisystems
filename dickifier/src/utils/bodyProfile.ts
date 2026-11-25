import type { BodyProfile } from '../types/dickifier';

export const BODY_LIMITS = { heightCm: { min: 100, max: 250 }, weightKg: { min: 25, max: 350 } } as const;
export const BODY_REFERENCE = {
  // NCD-RisC, cohorte masculina de 1996, resumida por Our World in Data.
  heightCm: 171,
  // Referencia DERIVADA: 24.2 (IMC masculino mundial de 2014) × 1.71² ≈ 70.8.
  // No es la media medida del peso individual ni un objetivo clínico.
  weightKg: 70.8,
  bmi: 24.2,
  heightSource: 'https://ourworldindata.org/human-height',
  bmiSource: 'https://pubmed.ncbi.nlm.nih.gov/27115820/',
} as const;

export function normalizeBodyProfile(input: unknown): BodyProfile {
  const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const read = (key: keyof BodyProfile): number | null => {
    const value = raw[key], limit = BODY_LIMITS[key];
    return typeof value === 'number' && Number.isFinite(value) && value >= limit.min && value <= limit.max
      ? Math.round(value * 10) / 10 : null;
  };
  return { heightCm: read('heightCm'), weightKg: read('weightKg') };
}

export function resolveBodyProfile(input?: BodyProfile | null) {
  const profile = normalizeBodyProfile(input);
  return {
    heightCm: profile.heightCm ?? BODY_REFERENCE.heightCm,
    weightKg: profile.weightKg ?? BODY_REFERENCE.weightKg,
    referenceHeight: profile.heightCm === null,
    referenceWeight: profile.weightKg === null,
  };
}

/** Un perfil explícito (también vacío) conserva las ediciones; los modelos antiguos usan sus metadatos. */
export function communityBodyProfile(detail: { heightCm?: number | null; weightKg?: number | null }, payload?: unknown): BodyProfile {
  const stored = normalizeBodyProfile(payload);
  const provided = normalizeBodyProfile(detail);
  return {
    heightCm: payload && typeof payload === 'object' && 'heightCm' in payload ? stored.heightCm : provided.heightCm,
    weightKg: payload && typeof payload === 'object' && 'weightKg' in payload ? stored.weightKg : provided.weightKg,
  };
}

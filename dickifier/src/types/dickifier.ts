export interface AnatomyDimensions {
  /** Longitud en centímetros. */
  length: number;
  /** Circunferencia en centímetros, no diámetro. */
  girth: number;
  /** Variación coronal normalizada entre -1 y 1. */
  taperTop: number;
  /** Altura relativa de inicio, entre 0.01 y 1. */
  taperTopHeight: number;
  /** Variación basal normalizada entre -1 y 1. */
  taperBottom: number;
  /** Altura relativa de fin, entre 0.01 y 1. */
  taperBottomHeight: number;
}

export interface AnatomyCurvature {
  direction: 'straight' | 'up' | 'down' | 'left' | 'right';
  /** Grados entre 0 y 60. */
  degrees: number;
  /** Ángulo respecto al cuerpo entre 45 y 135 grados. */
  erectionAngle: number;
}

export interface AnatomyGlans {
  /** Proporción de la longitud total (0.08–0.3). */
  length: number;
  /** Multiplicador del diámetro del cuerpo (0.7–1.5). */
  width: number;
  /** Prominencia relativa del reborde (0–1). */
  coronaFlare: number;
  /** Inclinación en grados (-30–30). */
  tilt: number;
  /** Apertura normalizada del meato (0–1). */
  urethraSpread: number;
  /** Anchura normalizada del meato (0–1). */
  urethraWidth: number;
  /** Profundidad normalizada del meato (0–1). */
  urethraDepth: number;
}

export interface AnatomyForeskin {
  isCircumcised: boolean;
  /** 0 = retraído; 1 = cobertura completa. */
  coverage: number;
}

export interface AnatomySkin {
  toneHex: string;
  glansColorHex: string;
  /** Rugosidad dérmica entre 0 y 1. */
  roughness: number;
  /** Relieve venoso entre 0 y 1. */
  veinIntensity: number;
  /** Difuminado normalizado entre 0 y 1. */
  veinBlur: number;
  /** Normal map RGB (o mapa de alturas antiguo) como data URL raster local. */
  customVeinTexture: string | null;
  /** Ausente en modelos antiguos: interpretar la textura como alturas. */
  veinTextureType?: 'normal' | 'height';
  /** Alturas originales para reabrir el dibujo; opcional por compatibilidad. */
  veinHeightTexture?: string | null;
  /** Radio de generación del normal map, independiente del suavizado fino del material. */
  veinMapBlur?: number;
}

export interface DickifierModel {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  dimensions: AnatomyDimensions;
  curvature: AnatomyCurvature;
  glans: AnatomyGlans;
  foreskin: AnatomyForeskin;
  skin: AnatomySkin;
}

export interface CondomRecommendation {
  nominalWidthMm: number;
  sizeLabel:
    | 'Snug / Ceñido (47-49mm)'
    | 'Estándar (52-54mm)'
    | 'Grande / XL (56-60mm)'
    | 'Extra Grande / XXL (64-69mm)';
  notes: string;
}

export interface PercentileResult {
  /** Percentiles entre 0 y 100 bajo una aproximación normal. */
  lengthPercentile: number;
  girthPercentile: number;
}

export type StudioTab = 'studio' | 'health' | 'stats' | 'comparator';
export type AnatomyCategory = 'dimensions' | 'curvature' | 'glans' | 'foreskin' | 'skin';

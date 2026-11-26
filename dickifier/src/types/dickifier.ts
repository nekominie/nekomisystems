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
  /** Fracción de la longitud (0.05 a 0.85) donde se inicia la desviación/curvatura. */
  curveOrigin: number;
}

export interface AnatomyGlans {
  /** Proporción de la longitud total (0.08–0.3). */
  length: number;
  /** Multiplicador del diámetro del cuerpo (0.7–1.5). */
  width: number;
  /** Escala lateral local sobre el ancho general (0.7–1.5; 1 conserva el modelo). */
  widthX: number;
  /** Escala dorso–ventral local sobre el ancho general (0.7–1.5), no longitud axial. */
  widthY: number;
  /** Prominencia relativa del reborde (0–1). */
  coronaFlare: number;
  /** Extensión proximal y caída de la corona (0–1). */
  coronaSlope: number;
  /** Profundidad del surco ventral del frenillo (0–1). */
  frenulum: number;
  /** Relieve longitudinal del cuerpo esponjoso ventral (0–1). */
  urethraRidge: number;
  /** Campo legado: se admite al leer, se normaliza a 0 y no orienta la malla. */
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
  /** Amplitud de las micro-ondulaciones geométricas dérmicas (0–1). */
  organicNoise: number;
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

export interface BodyProfile {
  heightCm: number | null;
  weightKg: number | null;
}

export interface DickifierModel {
  id: string;
  shortCode?: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Datos opcionales del cuerpo; los reemplazos visuales nunca se guardan como datos personales. */
  bodyProfile?: BodyProfile;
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

export type StudioTab = 'studio' | 'health' | 'stats' | 'comparator' | 'community';
export type AnatomyCategory = 'dimensions' | 'curvature' | 'glans' | 'foreskin' | 'skin';
export type FocusZone = 'glans' | 'shaft' | 'base' | 'curvature' | 'full';

export function getFocusZoneForControl(category: AnatomyCategory, key: string): FocusZone {
  if (key === 'taperBottom' || key === 'taperBottomHeight') return 'base';
  if (key === 'degrees' || key === 'erectionAngle' || key === 'direction' || key === 'curveOrigin') return 'curvature';
  if (['veinIntensity', 'veinBlur', 'organicNoise', 'roughness', 'urethraRidge', 'toneHex', 'glansColorHex'].includes(key)) {
    return 'shaft';
  }
  if (category === 'dimensions' && (key === 'length' || key === 'girth')) return 'full';
  if (category === 'glans' || category === 'foreskin') return 'glans';
  if (['length', 'width', 'widthX', 'widthY', 'coronaFlare', 'coronaSlope', 'frenulum', 'tilt', 'urethraSpread', 'urethraWidth', 'urethraDepth', 'coverage', 'isCircumcised'].includes(key)) {
    return 'glans';
  }
  return 'full';
}

export interface AuthUser {
  id: string;
  username: string;
  email?: string | null;
  createdAt?: string;
}

export interface CommunityModelSummary {
  id: string;
  shortCode: string;
  name: string;
  status: 'registered' | 'anonymous' | 'flagged';
  userId?: string | null;
  authorUsername?: string | null;
  lengthCm: number;
  girthCm: number;
  volumeCm3: number;
  curvatureDirection: 'straight' | 'up' | 'down' | 'left' | 'right';
  curvatureDegrees: number;
  countryCode?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  anatomyPayload?: DickifierModel | Record<string, unknown> | null;
  upvotesCount: number;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityModelDetail extends CommunityModelSummary {
  anatomyPayload: DickifierModel | Record<string, unknown>;
}

export interface CommunityPagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface GlobalStatsData {
  totalModels: number;
  registeredModels: number;
  anonymousModels: number;
  meanLengthCm: number;
  stdDevLengthCm: number;
  meanGirthCm: number;
  stdDevGirthCm: number;
  percentiles: {
    p10Length: number;
    p25Length: number;
    p50Length: number;
    p75Length: number;
    p90Length: number;
    p10Girth: number;
    p25Girth: number;
    p50Girth: number;
    p75Girth: number;
    p90Girth: number;
  };
  curvatureDistribution: Record<string, number>;
}

export interface CountryMetric {
  countryCode: string;
  count: number;
  meanLength: number;
  meanGirth: number;
}

export interface DemographicStatsData {
  byCountry: CountryMetric[];
  correlations: {
    heightLengthCorrelation: number;
    weightGirthCorrelation: number;
    heightSampleSize: number;
    weightSampleSize: number;
  };
}

export interface CreateModelResponse {
  id: string;
  shortCode: string;
  name: string;
  status: 'registered' | 'anonymous';
  userId?: string | null;
  lengthCm: number;
  girthCm: number;
  volumeCm3: number;
  createdAt: string;
  editToken?: string;
}


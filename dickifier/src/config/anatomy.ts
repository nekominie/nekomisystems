import type { AnatomyCategory, DickifierModel } from '../types/dickifier';

export type AnatomySections = Pick<DickifierModel, AnatomyCategory>;

export const DEFAULT_ANATOMY: AnatomySections = {
  dimensions: { length: 13.5, girth: 11.5, taperTop: 0.08, taperTopHeight: 0.75, taperBottom: 0.04, taperBottomHeight: 0.2 },
  curvature: { direction: 'straight', degrees: 0, erectionAngle: 90, curveOrigin: 0.1 },
  glans: { length: 0.2, width: 1.08, widthX: 1, widthY: 1, coronaFlare: 0.25, coronaSlope: 0.35, frenulum: 0.4, urethraRidge: 0.45, tilt: 0, urethraSpread: 0.15, urethraWidth: 0.15, urethraDepth: 0.2 },
  foreskin: { isCircumcised: false, coverage: 0 },
  skin: { toneHex: '#d59e72', glansColorHex: '#bf7c88', roughness: 0.55, organicNoise: 0.3, veinIntensity: 0.3, veinBlur: 0.5, customVeinTexture: null, veinTextureType: 'normal', veinHeightTexture: null, veinMapBlur: 2 },
};

export interface SkinTonePreset {
  id: string;
  labelEs: string;
  labelEn: string;
  toneHex: string;
  glansColorHex: string;
}

export const SKIN_TONE_PRESETS: readonly SkinTonePreset[] = [
  { id: 'porcelain', labelEs: 'Claro rosado', labelEn: 'Fair cool', toneHex: '#f1c6b8', glansColorHex: '#dc8d99' },
  { id: 'ivory',     labelEs: 'Claro cálido', labelEn: 'Light warm', toneHex: '#e6b898', glansColorHex: '#cf828d' },
  { id: 'honey',     labelEs: 'Dorado medio', labelEn: 'Medium honey', toneHex: '#d59e72', glansColorHex: '#bf7c88' },
  { id: 'olive',     labelEs: 'Oliva / Bronceado', labelEn: 'Olive tan', toneHex: '#be845b', glansColorHex: '#a56774' },
  { id: 'caramel',   labelEs: 'Moreno cálido', labelEn: 'Warm brown', toneHex: '#9c6442', glansColorHex: '#8d5360' },
  { id: 'chestnut',  labelEs: 'Castaño profundo', labelEn: 'Deep chestnut', toneHex: '#73452d', glansColorHex: '#6c3e48' },
  { id: 'ebony',     labelEs: 'Oscuro intenso', labelEn: 'Deep dark', toneHex: '#4a2b1c', glansColorHex: '#512d36' },
];

export interface SliderControl {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const control = (key: string, label: string, min = 0, max = 1, step = 0.01, unit = ''): SliderControl =>
  ({ key, label, min, max, step, unit });

/** Límites del editor, no intervalos diagnósticos ni juicios de normalidad. */
export const CATEGORY_CONTROLS: Record<AnatomyCategory, SliderControl[]> = {
  dimensions: [
    control('length', 'Longitud', 3, 30, 0.1, 'cm'),
    control('girth', 'Perímetro', 3, 25, 0.1, 'cm'),
    control('taperTop', 'Conicidad coronal', -1),
    control('taperTopHeight', 'Inicio de conicidad superior', 0.01),
    control('taperBottom', 'Conicidad de la base', -1),
    control('taperBottomHeight', 'Fin de conicidad basal', 0.01),
  ],
  curvature: [
    control('degrees', 'Curvatura', 0, 60, 1, '°'),
    control('curveOrigin', 'Origen de curvatura', 0.05, 0.85, 0.01),
    control('erectionAngle', 'Ángulo de erección', 45, 135, 1, '°'),
  ],
  glans: [
    control('length', 'Longitud relativa', 0.08, 0.3),
    control('width', 'Ancho relativo', 0.7, 1.5),
    control('widthX', 'Ancho X (lateral)', 0.7, 1.5, 0.01, '×'),
    control('widthY', 'Ancho Y (dorso–ventral)', 0.7, 1.5, 0.01, '×'),
    control('coronaFlare', 'Reborde coronal'),
    control('coronaSlope', 'Extensión coronal al cuerpo'),
    control('frenulum', 'Frenillo ventral'),
    control('urethraRidge', 'Relieve uretral ventral'),
    control('urethraSpread', 'Apertura del meato'),
    control('urethraWidth', 'Ancho del meato'),
    control('urethraDepth', 'Profundidad del meato'),
  ],
  foreskin: [control('coverage', 'Cobertura prepucial')],
  skin: [
    control('roughness', 'Rugosidad dérmica'),
    control('organicNoise', 'Irregularidad dérmica'),
    control('veinIntensity', 'Relieve de venas'),
    control('veinBlur', 'Difuminado de venas'),
  ],
};

export const CATEGORY_LABELS: Record<AnatomyCategory, string> = {
  dimensions: 'Dimensiones', curvature: 'Curvatura', glans: 'Glande', foreskin: 'Prepucio', skin: 'Piel',
};

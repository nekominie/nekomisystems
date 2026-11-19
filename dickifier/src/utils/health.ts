import type { AnatomyCurvature } from '../types/dickifier';

/** Bandas de ejemplo: no son una norma de tallaje universal ni una prescripción. */
export const CONDOM_BANDS = [
  { label: 'Snug / Ajustado', min: 47, max: 49 },
  { label: 'Estándar', min: 52, max: 54 },
  { label: 'Grande / XL', min: 56, max: 60 },
  { label: 'Super XL / Custom', min: 64, max: 69 },
] as const;

export const FITTING_SCALE = { min: 45, max: 71 };
export function fittingPosition(mm: number): number {
  return Math.max(0, Math.min(100, (mm - FITTING_SCALE.min) / (FITTING_SCALE.max - FITTING_SCALE.min) * 100));
}

export function assessCurvature(curvature: AnatomyCurvature, symptoms: boolean) {
  const degrees = curvature.direction === 'straight' ? 0 : curvature.degrees;
  const recommended = symptoms || degrees > 45;
  const label = recommended ? 'Consulta urológica recomendada'
    : degrees <= 15 ? 'Desviación leve · 0–15°'
      : degrees <= 30 ? 'Variación de curvatura · >15–30°' : 'Curvatura pronunciada · >30–45°';
  return {
    degrees, recommended, label,
    message: recommended
      ? 'Comenta el cambio o los síntomas con urología. El ángulo por sí solo no confirma Peyronie ni permite escoger un tratamiento.'
      : 'Una curvatura estable puede ser una variación anatómica. Estas franjas son descriptivas: no certifican salud ni descartan enfermedad. Importan el dolor, los cambios y la comodidad.',
  };
}

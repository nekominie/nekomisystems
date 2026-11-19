export type Measurement = 'length' | 'girth';
export interface NormalReference { label: string; mean: number; sd: number; sample: number; }

/** Veale et al., BJU Int 2015;115:978–986, doi:10.1111/bju.13010. */
export const NORMAL_REFERENCES: Record<Measurement, NormalReference> = {
  length: { label: 'Longitud', mean: 13.12, sd: 1.66, sample: 692 },
  girth: { label: 'Perímetro', mean: 11.66, sd: 1.10, sample: 381 },
};

/** Abramowitz–Stegun 7.1.26; error absoluto máximo de erf ~1.5e-7. */
export function erf(x: number): number {
  if (x === 0) return 0;
  const sign = x < 0 ? -1 : 1;
  const magnitude = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * magnitude);
  const polynomial = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return sign * (1 - polynomial * Math.exp(-magnitude * magnitude));
}

export function normalPercentile(z: number): number {
  return Math.max(0, Math.min(100, 50 * (1 + erf(z / Math.SQRT2))));
}

export function percentileOf(value: number, reference: NormalReference): number {
  return normalPercentile((value - reference.mean) / reference.sd);
}

export function normalDensity(value: number, mean: number, sd: number): number {
  if (!(sd > 0)) throw new RangeError('La desviación estándar debe ser positiva');
  return Math.exp(-0.5 * ((value - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
}

/** Inversión numérica de la misma CDF; p en (0,1), sin constantes de cuantiles duplicadas. */
export function normalQuantile(p: number, reference: NormalReference): number {
  if (!(p > 0 && p < 1)) throw new RangeError('La probabilidad debe estar entre 0 y 1');
  let lo = -9, hi = 9;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (normalPercentile(mid) < p * 100) lo = mid; else hi = mid;
  }
  return reference.mean + reference.sd * (lo + hi) / 2;
}

export const CHART = { width: 760, height: 340, left: 52, right: 724, top: 64, baseline: 262 };

/** Dominio fijo ±4σ: no deformar la campana para acomodar medidas extremas. */
export function gaussianChart(reference: NormalReference, value: number) {
  const min = reference.mean - 4 * reference.sd;
  const max = reference.mean + 4 * reference.sd;
  const clipped = Math.max(min, Math.min(max, value));
  const peak = normalDensity(reference.mean, reference.mean, reference.sd);
  const x = (measurement: number) => CHART.left + (measurement - min) / (max - min) * (CHART.right - CHART.left);
  const y = (measurement: number) => CHART.baseline
    - normalDensity(measurement, reference.mean, reference.sd) / peak * (CHART.baseline - CHART.top);
  const samples = Array.from({ length: 241 }, (_, i) => min + (max - min) * i / 240);
  const coordinate = (measurement: number) => `${x(measurement).toFixed(3)},${y(measurement).toFixed(3)}`;
  const curve = samples.map((v, i) => `${i ? 'L' : 'M'}${coordinate(v)}`).join(' ');
  const accumulated = samples.filter((v) => v < clipped);
  accumulated.push(clipped);
  const area = value <= min ? '' : `M${CHART.left},${CHART.baseline} ${accumulated.map((v) => `L${coordinate(v)}`).join(' ')} L${x(clipped).toFixed(3)},${CHART.baseline} Z`;
  return {
    min, max, curve, area, pinX: x(clipped), pinY: y(clipped),
    outside: value < min ? 'below' as const : value > max ? 'above' as const : null,
    ticks: [-2, -1, 0, 1, 2].map((sigma) => ({
      sigma, value: reference.mean + sigma * reference.sd,
      x: x(reference.mean + sigma * reference.sd),
    })),
  };
}

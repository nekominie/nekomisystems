export const VEIN_CANVAS = { width: 1024, height: 512 };

export function getVeinCanvasSize(lengthCm: number, girthCm: number, glansLengthRatio: number): { width: number; height: number } {
  const safeLength = Number.isFinite(lengthCm) && lengthCm > 0 ? lengthCm : 13.5;
  const safeGirth = Number.isFinite(girthCm) && girthCm > 0 ? girthCm : 11.5;
  const safeGlans = Number.isFinite(glansLengthRatio) ? Math.max(0.05, Math.min(0.6, glansLengthRatio)) : 0.2;
  const shaftLength = Math.max(0.5, safeLength * (1 - safeGlans));
  const aspect = Math.max(0.35, Math.min(3.0, safeGirth / shaftLength));
  if (aspect >= 1) {
    return {
      width: 1024,
      height: Math.max(256, Math.min(1024, Math.round(1024 / aspect / 2) * 2)),
    };
  }
  return {
    width: Math.max(256, Math.min(1024, Math.round(1024 * aspect / 2) * 2)),
    height: 1024,
  };
}
export const VEIN_PRESETS = [
  { id: 'minimal', label: 'Mínimo / Fisiológico liso' },
  { id: 'dorsal', label: 'Vena dorsal central' },
  { id: 'branched', label: 'Vena dorsal ramificada' },
  { id: 'prominent', label: 'Vascularización prominente' },
] as const;
export type VeinPreset = typeof VEIN_PRESETS[number]['id'];

/** Patrones ilustrativos, no reconstrucciones clínicas ni indicadores de condición física. */
export function stampVeinPreset(canvas: HTMLCanvasElement, preset: VeinPreset): void {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D no disponible');
  const { width: w, height: h } = canvas;
  context.save();
  context.globalAlpha = 1; context.globalCompositeOperation = 'source-over';
  context.fillStyle = '#000'; context.fillRect(0, 0, w, h);
  context.lineCap = context.lineJoin = 'round';
  const path = (points: number[][], thickness: number, alpha: number) => {
    context.beginPath(); context.moveTo(points[0]![0]! * w, points[0]![1]! * h);
    for (let i = 1; i + 2 < points.length; i += 3) {
      const a = points[i]!, b = points[i + 1]!, c = points[i + 2]!;
      context.bezierCurveTo(a[0]! * w, a[1]! * h, b[0]! * w, b[1]! * h, c[0]! * w, c[1]! * h);
    }
    context.lineWidth = thickness * w / 1024; context.strokeStyle = `rgba(255,255,255,${alpha})`; context.stroke();
  };
  if (preset !== 'minimal') {
    path([[0.5, 0.94], [0.46, 0.72], [0.55, 0.34], [0.5, 0.07]], preset === 'prominent' ? 18 : 12, 0.85);
  }
  if (preset === 'branched' || preset === 'prominent') {
    for (const sign of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = 0.35 + i * 0.18;
      path([[0.5, y], [0.5 + sign * 0.05, y + 0.01], [0.5 + sign * 0.13, y + 0.16], [0.5 + sign * 0.24, y + 0.22]], 7 - i, 0.7);
    }
  }
  if (preset === 'prominent') {
    for (const sign of [-1, 1]) {
      path([[0.5 + sign * 0.28, 0.93], [0.5 + sign * 0.37, 0.66], [0.5 + sign * 0.19, 0.35], [0.5 + sign * 0.29, 0.12]], 9, 0.8);
    }
  }
  context.restore();
}

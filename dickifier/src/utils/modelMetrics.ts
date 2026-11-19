import type { AnatomyDimensions } from '../types/dickifier';

export const cylindricalVolume = ({ length, girth }: AnatomyDimensions): number => girth ** 2 * length / (4 * Math.PI);
export const nominalWidth = (girthCm: number): number => girthCm * 10 / 2 * 0.88;

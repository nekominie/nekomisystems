import { CanvasTexture, ClampToEdgeWrapping, NoColorSpace, RepeatWrapping } from 'three';

function validate(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
    || width > 2048 || height > 2048 || width * height > 2_097_152) throw new RangeError('Resolución de mapa no admitida');
}
const bounded = (value: number, max: number) => Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;
const wrap = (x: number, width: number) => (x % width + width) % width;
const clamp = (y: number, height: number) => Math.max(0, Math.min(height - 1, y));

/** Filtro separable: U periódico para la costura cilíndrica; V limitado en base/cuello. */
export function gaussianBlurHeights(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  validate(width, height);
  if (source.length !== width * height) throw new RangeError('Mapa de alturas incompleto');
  radius = bounded(radius, 12);
  if (radius < 0.01) return source.slice();
  const sigma = Math.max(0.5, radius / 2), extent = Math.ceil(radius * 2);
  const kernel = new Float32Array(extent * 2 + 1);
  let sum = 0;
  for (let k = -extent; k <= extent; k++) { const value = Math.exp(-k * k / (2 * sigma * sigma)); kernel[k + extent] = value; sum += value; }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
  const horizontal = new Float32Array(source.length), result = new Float32Array(source.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let value = 0;
    for (let k = -extent; k <= extent; k++) value += source[y * width + wrap(x + k, width)]! * kernel[k + extent]!;
    horizontal[y * width + x] = value;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let value = 0;
    for (let k = -extent; k <= extent; k++) value += horizontal[clamp(y + k, height) * width + x]! * kernel[k + extent]!;
    result[y * width + x] = value;
  }
  return result;
}

export function heightsFromRgba(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  validate(width, height);
  if (rgba.length !== width * height * 4) throw new RangeError('Imagen RGBA incompleta');
  const heights = new Float32Array(width * height);
  for (let i = 0; i < heights.length; i++) {
    const p = i * 4;
    heights[i] = (rgba[p]! * 0.2126 + rgba[p + 1]! * 0.7152 + rgba[p + 2]! * 0.0722) / 255 * rgba[p + 3]! / 255;
  }
  return heights;
}

/** Sobel 3×3 normalizado por 8. El eje Y se expresa en UV (hacia arriba), no en píxeles Canvas. */
export function normalPixelsFromHeights(source: Float32Array, width: number, height: number, blurRadius = 0, strength = 8): Uint8ClampedArray {
  const heights = gaussianBlurHeights(source, width, height, blurRadius);
  const output = new Uint8ClampedArray(width * height * 4);
  const force = bounded(strength, 32);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const l = wrap(x - 1, width), r = wrap(x + 1, width);
    const top = clamp(y - 1, height) * width, mid = y * width, bottom = clamp(y + 1, height) * width;
    const dx = (heights[top + r]! + 2 * heights[mid + r]! + heights[bottom + r]!
      - heights[top + l]! - 2 * heights[mid + l]! - heights[bottom + l]!) / 8;
    const dy = (heights[top + l]! + 2 * heights[top + x]! + heights[top + r]!
      - heights[bottom + l]! - 2 * heights[bottom + x]! - heights[bottom + r]!) / 8;
    const nx = -dx * force, ny = -dy * force;
    const inverseLength = 1 / Math.hypot(nx, ny, 1);
    const p = (y * width + x) * 4;
    output[p] = (nx * inverseLength + 1) * 127.5;
    output[p + 1] = (ny * inverseLength + 1) * 127.5;
    output[p + 2] = (inverseLength + 1) * 127.5;
    output[p + 3] = 255;
  }
  return output;
}

export function blurHeightCanvas(canvas: HTMLCanvasElement, radius: number): void {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D no disponible');
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const heights = gaussianBlurHeights(heightsFromRgba(image.data, canvas.width, canvas.height), canvas.width, canvas.height, radius);
  for (let i = 0; i < heights.length; i++) {
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = heights[i]! * 255;
    image.data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

export function generateNormalTexture(sourceCanvas: HTMLCanvasElement, blurRadius: number, strength: number): CanvasTexture {
  const { width, height } = sourceCanvas;
  validate(width, height);
  const context = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D no disponible');
  const pixels = context.getImageData(0, 0, width, height);
  const data = normalPixelsFromHeights(heightsFromRgba(pixels.data, width, height), width, height, blurRadius, strength);
  const output = document.createElement('canvas');
  output.width = width; output.height = height;
  const destination = output.getContext('2d');
  if (!destination) throw new Error('Canvas 2D no disponible');
  const image = destination.createImageData(width, height);
  image.data.set(data); destination.putImageData(image, 0, 0);
  const texture = new CanvasTexture(output);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  return texture;
}

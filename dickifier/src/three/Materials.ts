import {
  BufferGeometry, CanvasTexture, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, MeshPhysicalMaterial,
  NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import type { AnatomySkin } from '../types/dickifier';
import { generateNormalTexture } from './NormalMapGenerator';

interface SharedSkinTextures {
  albedoDetail: Texture | null;
  bumpMap: Texture | null;
  loading: boolean;
  loaded: boolean;
  callbacks: Set<() => void>;
}

const sharedSkinCache: SharedSkinTextures = {
  albedoDetail: null,
  bumpMap: null,
  loading: false,
  loaded: false,
  callbacks: new Set(),
};

function loadSharedSkinTextures(onReady?: () => void): void {
  if (sharedSkinCache.loaded) {
    onReady?.();
    return;
  }
  if (onReady) {
    sharedSkinCache.callbacks.add(onReady);
  }
  if (sharedSkinCache.loading) return;
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') return;

  sharedSkinCache.loading = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const albedoCanvas = document.createElement('canvas');
      albedoCanvas.width = w;
      albedoCanvas.height = h;
      const albedoCtx = albedoCanvas.getContext('2d');
      if (!albedoCtx) throw new Error('2D context unavailable');
      albedoCtx.drawImage(img, 0, 0, w, h);

      const imgData = albedoCtx.getImageData(0, 0, w, h);
      const pixels = imgData.data;

      // Encontrar rango de luminancia para normalización
      let minLum = 255;
      let maxLum = 0;
      const lums = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const lum = 0.299 * pixels[idx]! + 0.587 * pixels[idx + 1]! + 0.114 * pixels[idx + 2]!;
        lums[i] = lum;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
      }
      const lumRange = Math.max(1, maxLum - minLum);

      // 1. Mapa de detalle Albedo normalizado (rango 218-255, fondo neutro claro ~242)
      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = w;
      bumpCanvas.height = h;
      const bumpCtx = bumpCanvas.getContext('2d');
      const bumpData = bumpCtx ? bumpCtx.createImageData(w, h) : null;

      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const norm = (lums[i]! - minLum) / lumRange; // 0..1
        // Albedo neutro claro: conserva poros y variación orgánica sin oscurecer toneHex
        const detail = Math.round(218 + norm * 37);
        pixels[idx] = detail;
        pixels[idx + 1] = detail;
        pixels[idx + 2] = detail;

        if (bumpData) {
          // Micro-relieve en escala de grises de alto contraste local
          const bumpVal = Math.round(norm * 255);
          bumpData.data[idx] = bumpVal;
          bumpData.data[idx + 1] = bumpVal;
          bumpData.data[idx + 2] = bumpVal;
          bumpData.data[idx + 3] = 255;
        }
      }
      albedoCtx.putImageData(imgData, 0, 0);

      const albedoTex = new CanvasTexture(albedoCanvas);
      albedoTex.colorSpace = SRGBColorSpace;
      albedoTex.wrapS = RepeatWrapping;
      albedoTex.wrapT = RepeatWrapping;
      albedoTex.repeat.set(2, 4);
      albedoTex.needsUpdate = true;
      sharedSkinCache.albedoDetail = albedoTex;

      if (bumpCtx && bumpData) {
        bumpCtx.putImageData(bumpData, 0, 0);
        const bumpTex = new CanvasTexture(bumpCanvas);
        bumpTex.colorSpace = NoColorSpace;
        bumpTex.wrapS = RepeatWrapping;
        bumpTex.wrapT = RepeatWrapping;
        bumpTex.repeat.set(3, 6);
        bumpTex.needsUpdate = true;
        sharedSkinCache.bumpMap = bumpTex;
      }

      sharedSkinCache.loaded = true;
    } catch {
      // Fallback: keep procedural pores
    } finally {
      sharedSkinCache.loading = false;
      for (const cb of sharedSkinCache.callbacks) {
        try { cb(); } catch { /* ignore */ }
      }
      sharedSkinCache.callbacks.clear();
    }
  };
  img.onerror = () => {
    sharedSkinCache.loading = false;
    sharedSkinCache.callbacks.clear();
  };
  try {
    img.src = new URL('../assets/textures/skin.jpg', import.meta.url).href;
  } catch {
    sharedSkinCache.loading = false;
    sharedSkinCache.callbacks.clear();
  }
}

/** Los colores se interpolan en espacio lineal, igual que la iluminación de Three. */
export function updateTissueColors(geometry: BufferGeometry, skin: AnatomySkin): void {
  const colors = geometry.getAttribute('color');
  const tissue = geometry.getAttribute('tissue');
  const dermis = new Color(skin.toneHex);
  const mucosa = new Color(skin.glansColorHex);
  const scar = dermis.clone().lerp(new Color('#edbbc0'), 0.22);
  const color = new Color();
  for (let i = 0; i < colors.count; i++) {
    color.copy(dermis).lerp(mucosa, tissue.getX(i)).lerp(scar, tissue.getY(i));
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  colors.needsUpdate = true;
}

/** Transmisión de baja intensidad: aproximación visual de tejido, no SSS volumétrico. */
export class DermalMaterials {
  readonly body: MeshPhysicalMaterial;
  readonly foreskin: MeshPhysicalMaterial;
  private readonly pores: DataTexture;
  private customTexture: Texture | null = null;
  private textureSource: string | null = null;
  private textureKind: 'normal' | 'height' = 'normal';
  private textureRequest = 0;
  private disposed = false;

  constructor() {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const value = 115 + ((i * 73 + (i >> 3) * 19) % 27);
      data.set([value, value, value, 255], i * 4);
    }
    this.pores = new DataTexture(data, size, size, RGBAFormat);
    this.pores.wrapS = this.pores.wrapT = RepeatWrapping;
    this.pores.repeat.set(5, 12);
    this.pores.colorSpace = NoColorSpace;
    this.pores.needsUpdate = true;
    this.body = new MeshPhysicalMaterial({
      color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.58,
      clearcoat: 0.1, clearcoatRoughness: 0.3,
      transmission: 0.05, thickness: 1.2,
      attenuationColor: new Color('#b91c1c'), attenuationDistance: 2,
      bumpMap: this.pores, bumpScale: 0.012,
    });
    this.foreskin = this.body.clone();
    this.foreskin.side = DoubleSide;

    if (sharedSkinCache.loaded) {
      this.applySharedSkinTextures();
    } else {
      loadSharedSkinTextures();
    }
  }

  private applySharedSkinTextures(): void {
    if (this.disposed) return;
    for (const material of [this.body, this.foreskin]) {
      let changed = false;
      if (sharedSkinCache.albedoDetail && material.map !== sharedSkinCache.albedoDetail) {
        material.map = sharedSkinCache.albedoDetail;
        changed = true;
      }
      if (sharedSkinCache.bumpMap && material.bumpMap !== sharedSkinCache.bumpMap) {
        material.bumpMap = sharedSkinCache.bumpMap;
        changed = true;
      }
      if (changed) material.needsUpdate = true;
    }
  }

  update(skin: AnatomySkin, invalidate: () => void = () => {}): void {
    if (sharedSkinCache.loaded) {
      this.applySharedSkinTextures();
    } else {
      loadSharedSkinTextures(() => {
        if (!this.disposed) {
          this.applySharedSkinTextures();
          invalidate();
        }
      });
    }

    const r = Math.max(0, Math.min(1, skin.roughness));
    const noiseLevel = Math.max(0, Math.min(1, skin.organicNoise ?? 0.3));

    for (const material of [this.body, this.foreskin]) {
      // Rango amplio y realista: de 0.16 (piel húmeda/satinada) a 0.94 (piel seca/mate)
      material.roughness = 0.16 + r * 0.78;
      // Clearcoat inverso: más reflejo húmedo cuando la rugosidad es baja, casi nulo cuando es mate
      material.clearcoat = 0.28 * (1 - r * 0.85);
      material.clearcoatRoughness = 0.1 + r * 0.65;
      // Profundidad real de poros/textura modulada por irregularidad y rugosidad
      material.bumpScale = 0.015 + noiseLevel * 0.055 + r * 0.025;

      const intensity = Math.max(0, Math.min(1, skin.veinIntensity)) * (1 - Math.max(0, Math.min(1, skin.veinBlur)) * 0.65);
      material.normalScale.set(intensity, intensity);
    }
    const kind = skin.veinTextureType ?? 'height';
    if (skin.customVeinTexture === this.textureSource && kind === this.textureKind) return;
    this.textureSource = skin.customVeinTexture;
    this.textureKind = kind;
    const request = ++this.textureRequest;
    this.setNormalMap(null);
    this.customTexture?.dispose();
    this.customTexture = null;
    if (!skin.customVeinTexture) return;
    new TextureLoader().load(skin.customVeinTexture, (texture) => {
      if (this.disposed || request !== this.textureRequest) { texture.dispose(); return; }
      try {
        if (kind === 'height') {
          const image = texture.image as HTMLImageElement;
          const canvas = document.createElement('canvas');
          const ratio = Math.min(1, 1024 / Math.max(image.width, image.height, 1));
          canvas.width = Math.max(1, Math.round(image.width * ratio));
          canvas.height = Math.max(1, Math.round(image.height * ratio));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas no disponible');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          this.customTexture = generateNormalTexture(canvas, 1, 8);
          texture.dispose();
        } else this.customTexture = texture;
        this.customTexture.colorSpace = NoColorSpace;
        this.customTexture.wrapS = RepeatWrapping;
        this.customTexture.wrapT = ClampToEdgeWrapping;
        this.setNormalMap(this.customTexture);
      } catch { texture.dispose(); }
      invalidate();
    }, undefined, () => invalidate());
  }

  private setNormalMap(texture: Texture | null): void {
    for (const material of [this.body, this.foreskin]) {
      if (material.normalMap === texture) continue;
      material.normalMap = texture;
      material.needsUpdate = true;
    }
  }

  setWireframe(enabled: boolean): void {
    this.body.wireframe = this.foreskin.wireframe = enabled;
  }

  dispose(): void {
    this.disposed = true;
    ++this.textureRequest;
    this.customTexture?.dispose();
    this.pores.dispose();
    this.body.dispose();
    this.foreskin.dispose();
  }
}

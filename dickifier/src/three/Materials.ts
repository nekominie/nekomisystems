import {
  BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, MeshPhysicalMaterial,
  NoColorSpace, RepeatWrapping, RGBAFormat, Texture, TextureLoader,
} from 'three';
import type { AnatomySkin } from '../types/dickifier';
import { generateNormalTexture } from './NormalMapGenerator';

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
  }

  update(skin: AnatomySkin, invalidate: () => void = () => {}): void {
    for (const material of [this.body, this.foreskin]) {
      material.roughness = 0.5 + Math.max(0, Math.min(1, skin.roughness)) * 0.15;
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
          const ratio = Math.min(1, 1024 / image.width, 512 / image.height);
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

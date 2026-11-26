import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type {
  CommunityModelSummary,
  DickifierModel,
  AnatomyDimensions,
  AnatomyCurvature,
  AnatomyGlans,
  AnatomyForeskin,
  AnatomySkin,
} from '../types/dickifier';
import { AnatomyBuilder } from './AnatomyBuilder';
import { DermalMaterials, updateTissueColors } from './Materials';
import { DEFAULT_ANATOMY } from '../config/anatomy';
import { communityBodyProfile } from '../utils/bodyProfile';
import { normalizeSection, parseModel } from '../utils/modelValidation';
import { apiMessage } from '../services/api';

export class ThumbnailGenerator {
  private static instance: ThumbnailGenerator | null = null;

  private renderer: WebGLRenderer | null = null;
  private scene: Scene | null = null;
  private camera: PerspectiveCamera | null = null;
  private builder = new AnatomyBuilder();
  private materials: DermalMaterials | null = null;
  private modelGroup = new Group();
  private bodyMesh: Mesh | null = null;
  private foreskinMesh: Mesh | null = null;

  private cache = new Map<string, string>();
  private pending = new Map<string, Promise<string>>();
  private initialized = false;
  private available = true;

  constructor() {
    this.init();
  }

  public static getInstance(): ThumbnailGenerator {
    if (!ThumbnailGenerator.instance) {
      ThumbnailGenerator.instance = new ThumbnailGenerator();
    }
    return ThumbnailGenerator.instance;
  }

  private init(): boolean {
    if (this.initialized) return this.available;
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      this.available = false;
      this.initialized = true;
      return false;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;

      this.renderer = new WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      this.renderer.setSize(320, 240, false);
      this.renderer.setPixelRatio(1);
      this.renderer.outputColorSpace = SRGBColorSpace;
      this.renderer.toneMapping = ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;

      this.scene = new Scene();
      this.camera = new PerspectiveCamera(38, 320 / 240, 0.1, 100);

      // Iluminación de estudio
      const keyLight = new DirectionalLight('#fff5eb', 3.4);
      keyLight.position.set(6, 16, 12);
      this.scene.add(keyLight);

      const rimLight = new DirectionalLight('#c8dcff', 2.4);
      rimLight.position.set(-8, 10, -8);
      this.scene.add(rimLight);

      const fillLight = new HemisphereLight('#ffe6d8', '#384860', 1.8);
      this.scene.add(fillLight);

      this.materials = new DermalMaterials();

      this.bodyMesh = new Mesh();
      this.bodyMesh.material = this.materials.body;
      this.modelGroup.add(this.bodyMesh);

      this.foreskinMesh = new Mesh();
      this.foreskinMesh.material = this.materials.foreskin;
      this.foreskinMesh.visible = false;
      this.modelGroup.add(this.foreskinMesh);

      this.scene.add(this.modelGroup);

      this.available = true;
    } catch (err) {
      console.warn('ThumbnailGenerator: WebGL no disponible para thumbnails offscreen.', err);
      this.available = false;
    } finally {
      this.initialized = true;
    }

    return this.available;
  }

  public getCached(id: string, updatedAt?: string): string | undefined {
    if (updatedAt) return this.cache.get(`${id}:${updatedAt}`);
    return [...this.cache].reverse().find(([key]) => key.startsWith(`${id}:`))?.[1];
  }

  public async generateThumbnail(
    modelSummary: CommunityModelSummary,
    anatomyPayload?: unknown
  ): Promise<string> {
    const key = `${modelSummary.id}:${modelSummary.updatedAt}`;
    const payload = anatomyPayload ?? modelSummary.anatomyPayload;

    if (this.cache.has(key)) {
      return this.cache.get(key)!;
    }

    if (this.pending.has(key)) {
      return this.pending.get(key)!;
    }

    const promise = this.renderSnapshot(modelSummary, payload)
      .then((dataUrl) => {
        if (dataUrl) {
          this.cache.set(key, dataUrl);
          while (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value!);
        }
        return dataUrl;
      })
      .finally(() => {
        this.pending.delete(key);
      });

    this.pending.set(key, promise);
    return promise;
  }

  private async renderSnapshot(
    modelSummary: CommunityModelSummary,
    anatomyPayload?: unknown
  ): Promise<string> {
    if (!this.init() || !this.renderer || !this.scene || !this.camera || !this.materials || !this.bodyMesh) {
      return '';
    }

    const fullModel = this.reconstructModel(modelSummary, anatomyPayload);

    let anatomy;
    try {
      anatomy = this.builder.build(fullModel);
    } catch (err) {
      console.error('Error al construir anatomía para thumbnail:', err);
      return '';
    }

    // Actualizar colores y geometrías
    updateTissueColors(anatomy.body, fullModel.skin);
    this.bodyMesh.geometry = anatomy.body;

    // Visibilidad y actualización del Prepucio
    if (this.foreskinMesh) {
      if (fullModel.foreskin.isCircumcised) {
        this.foreskinMesh.visible = false;
      } else if (anatomy.foreskin) {
        updateTissueColors(anatomy.foreskin, fullModel.skin);
        this.foreskinMesh.geometry = anatomy.foreskin;
        this.foreskinMesh.visible = true;
      } else {
        this.foreskinMesh.visible = false;
      }
    }

    this.materials.update(fullModel.skin);

    // Encuadre de cámara en ángulo de tres cuartos (~3/4 view)
    const bounds = anatomy.bounds;
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 9);

    const fovRad = MathUtils.degToRad(this.camera.fov);
    const distance = (maxDim / 2) / Math.tan(fovRad / 2) * 1.32;

    // Vector dirección: vista ligeramente elevada y en tres cuartos para apreciar curvatura y corona
    const viewDir = new Vector3(0.55, 0.35, 0.9).normalize();
    this.camera.position.copy(center).addScaledVector(viewDir, distance);
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();

    // Renderizar único frame
    this.renderer.render(this.scene, this.camera);

    let dataUrl = '';
    try {
      dataUrl = this.renderer.domElement.toDataURL('image/webp', 0.85);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = this.renderer.domElement.toDataURL('image/png');
      }
    } catch {
      dataUrl = this.renderer.domElement.toDataURL('image/png');
    }

    // Limpieza de geometrías temporales para no fugar memoria GPU
    anatomy.body.dispose();
    anatomy.foreskin?.dispose();

    return dataUrl;
  }

  public reconstructModel(
    summary: CommunityModelSummary,
    payload?: unknown
  ): DickifierModel {
    const targetPayload = payload ?? summary.anatomyPayload;
    if (!targetPayload || typeof targetPayload !== 'object') throw new Error(apiMessage('geometry'));
    const raw = (targetPayload && typeof targetPayload === 'object') ? (targetPayload as Record<string, unknown>) : null;
    if (!raw?.dimensions || typeof raw.dimensions !== 'object') throw new Error(apiMessage('geometry'));

    // Dimensiones
    const rawDims = (raw?.dimensions && typeof raw.dimensions === 'object') ? (raw.dimensions as Record<string, unknown>) : {};
    const dimensions: AnatomyDimensions = {
      length: typeof rawDims.length === 'number' && Number.isFinite(rawDims.length) ? rawDims.length : summary.lengthCm,
      girth: typeof rawDims.girth === 'number' && Number.isFinite(rawDims.girth) ? rawDims.girth : summary.girthCm,
      taperTop: typeof rawDims.taperTop === 'number' && Number.isFinite(rawDims.taperTop)
        ? rawDims.taperTop
        : DEFAULT_ANATOMY.dimensions.taperTop,
      taperTopHeight: typeof rawDims.taperTopHeight === 'number' && Number.isFinite(rawDims.taperTopHeight)
        ? rawDims.taperTopHeight
        : DEFAULT_ANATOMY.dimensions.taperTopHeight,
      taperBottom: typeof rawDims.taperBottom === 'number' && Number.isFinite(rawDims.taperBottom)
        ? rawDims.taperBottom
        : DEFAULT_ANATOMY.dimensions.taperBottom,
      taperBottomHeight: typeof rawDims.taperBottomHeight === 'number' && Number.isFinite(rawDims.taperBottomHeight)
        ? rawDims.taperBottomHeight
        : DEFAULT_ANATOMY.dimensions.taperBottomHeight,
    };

    // Curvatura
    const rawCurv = (raw?.curvature && typeof raw.curvature === 'object') ? (raw.curvature as Record<string, unknown>) : {};
    const validDirections = ['straight', 'up', 'down', 'left', 'right'] as const;
    const direction = typeof rawCurv.direction === 'string' && (validDirections as readonly string[]).includes(rawCurv.direction)
      ? (rawCurv.direction as typeof validDirections[number])
      : (summary.curvatureDirection ?? DEFAULT_ANATOMY.curvature.direction);
    const degrees = typeof rawCurv.degrees === 'number' && Number.isFinite(rawCurv.degrees)
      ? rawCurv.degrees
      : (summary.curvatureDegrees ?? DEFAULT_ANATOMY.curvature.degrees);
    const erectionAngle = typeof rawCurv.erectionAngle === 'number' && Number.isFinite(rawCurv.erectionAngle)
      ? rawCurv.erectionAngle
      : DEFAULT_ANATOMY.curvature.erectionAngle;
    const curveOrigin = typeof rawCurv.curveOrigin === 'number' && Number.isFinite(rawCurv.curveOrigin)
      ? rawCurv.curveOrigin
      : (DEFAULT_ANATOMY.curvature.curveOrigin ?? 0.1);
    const curvature: AnatomyCurvature = { direction, degrees, erectionAngle, curveOrigin };

    // Glande
    const rawGlans = (raw?.glans && typeof raw.glans === 'object') ? (raw.glans as Record<string, unknown>) : {};
    const normalizedGlans = normalizeSection('glans', rawGlans, DEFAULT_ANATOMY.glans);
    const glans: AnatomyGlans = {
      length: typeof rawGlans.length === 'number' && Number.isFinite(rawGlans.length) ? rawGlans.length : DEFAULT_ANATOMY.glans.length,
      width: typeof rawGlans.width === 'number' && Number.isFinite(rawGlans.width) ? rawGlans.width : DEFAULT_ANATOMY.glans.width,
      widthX: normalizedGlans.widthX,
      widthY: normalizedGlans.widthY,
      coronaFlare: typeof rawGlans.coronaFlare === 'number' && Number.isFinite(rawGlans.coronaFlare) ? rawGlans.coronaFlare : DEFAULT_ANATOMY.glans.coronaFlare,
      coronaSlope: typeof rawGlans.coronaSlope === 'number' && Number.isFinite(rawGlans.coronaSlope) ? rawGlans.coronaSlope : DEFAULT_ANATOMY.glans.coronaSlope,
      frenulum: typeof rawGlans.frenulum === 'number' && Number.isFinite(rawGlans.frenulum) ? rawGlans.frenulum : DEFAULT_ANATOMY.glans.frenulum,
      urethraRidge: typeof rawGlans.urethraRidge === 'number' && Number.isFinite(rawGlans.urethraRidge) ? rawGlans.urethraRidge : DEFAULT_ANATOMY.glans.urethraRidge,
      tilt: 0,
      urethraSpread: typeof rawGlans.urethraSpread === 'number' && Number.isFinite(rawGlans.urethraSpread) ? rawGlans.urethraSpread : DEFAULT_ANATOMY.glans.urethraSpread,
      urethraWidth: typeof rawGlans.urethraWidth === 'number' && Number.isFinite(rawGlans.urethraWidth) ? rawGlans.urethraWidth : DEFAULT_ANATOMY.glans.urethraWidth,
      urethraDepth: typeof rawGlans.urethraDepth === 'number' && Number.isFinite(rawGlans.urethraDepth) ? rawGlans.urethraDepth : DEFAULT_ANATOMY.glans.urethraDepth,
    };

    // Prepucio
    const rawForeskin = (raw?.foreskin && typeof raw.foreskin === 'object') ? (raw.foreskin as Record<string, unknown>) : {};
    const foreskin: AnatomyForeskin = {
      isCircumcised: typeof rawForeskin.isCircumcised === 'boolean'
        ? rawForeskin.isCircumcised
        : DEFAULT_ANATOMY.foreskin.isCircumcised,
      coverage: typeof rawForeskin.coverage === 'number' && Number.isFinite(rawForeskin.coverage)
        ? rawForeskin.coverage
        : DEFAULT_ANATOMY.foreskin.coverage,
    };

    // Piel
    const rawSkin = (raw?.skin && typeof raw.skin === 'object') ? (raw.skin as Record<string, unknown>) : {};
    const skin: AnatomySkin = {
      toneHex: typeof rawSkin.toneHex === 'string' && /^#[\da-f]{6}$/i.test(rawSkin.toneHex) ? rawSkin.toneHex : DEFAULT_ANATOMY.skin.toneHex,
      glansColorHex: typeof rawSkin.glansColorHex === 'string' && /^#[\da-f]{6}$/i.test(rawSkin.glansColorHex) ? rawSkin.glansColorHex : DEFAULT_ANATOMY.skin.glansColorHex,
      roughness: typeof rawSkin.roughness === 'number' && Number.isFinite(rawSkin.roughness) ? rawSkin.roughness : DEFAULT_ANATOMY.skin.roughness,
      organicNoise: typeof rawSkin.organicNoise === 'number' && Number.isFinite(rawSkin.organicNoise) ? rawSkin.organicNoise : DEFAULT_ANATOMY.skin.organicNoise,
      veinIntensity: typeof rawSkin.veinIntensity === 'number' && Number.isFinite(rawSkin.veinIntensity) ? rawSkin.veinIntensity : DEFAULT_ANATOMY.skin.veinIntensity,
      veinBlur: typeof rawSkin.veinBlur === 'number' && Number.isFinite(rawSkin.veinBlur) ? rawSkin.veinBlur : DEFAULT_ANATOMY.skin.veinBlur,
      customVeinTexture: typeof rawSkin.customVeinTexture === 'string' || rawSkin.customVeinTexture === null ? (rawSkin.customVeinTexture as string | null) : DEFAULT_ANATOMY.skin.customVeinTexture,
      veinTextureType: rawSkin.veinTextureType === 'normal' || rawSkin.veinTextureType === 'height' ? rawSkin.veinTextureType : DEFAULT_ANATOMY.skin.veinTextureType,
      veinHeightTexture: typeof rawSkin.veinHeightTexture === 'string' || rawSkin.veinHeightTexture === null ? (rawSkin.veinHeightTexture as string | null) : DEFAULT_ANATOMY.skin.veinHeightTexture,
      veinMapBlur: typeof rawSkin.veinMapBlur === 'number' && Number.isFinite(rawSkin.veinMapBlur) ? rawSkin.veinMapBlur : DEFAULT_ANATOMY.skin.veinMapBlur,
    };

    return {
      id: summary.id,
      shortCode: summary.shortCode,
      name: summary.name,
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
      bodyProfile: communityBodyProfile(summary, raw?.bodyProfile),
      dimensions,
      curvature,
      glans,
      foreskin,
      skin,
    };
  }

  public clearCache() {
    this.cache.clear();
  }
}

export const thumbnailGenerator = ThumbnailGenerator.getInstance();

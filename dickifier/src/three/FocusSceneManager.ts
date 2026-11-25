import {
  ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, MathUtils,
  Mesh, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { DickifierModel, FocusZone } from '../types/dickifier';
import { AnatomyBuilder, anatomyGeometryKey, GLANS_ASYMMETRY } from './AnatomyBuilder';
import { DermalMaterials, updateTissueColors } from './Materials';
import { HumanBodyReference, bodyPlacementMatrix, placeAnatomy } from './HumanBodyReference';

export interface ZoneCameraConfig {
  target: Vector3;
  position: Vector3;
}

export type CameraPresetView = 'front' | 'side' | 'back' | 'top' | 'bottom' | 'perspective';
export const PRESET_VIEWS: CameraPresetView[] = ['front', 'side', 'back', 'top', 'bottom', 'perspective'];

/**
 * Calcula target y posición de la cámara para cada zona anatómica específica.
 */
export function calculateZoneCamera(
  model: DickifierModel,
  bounds: Box3,
  zone: FocusZone,
  builder: AnatomyBuilder = new AnatomyBuilder(),
): ZoneCameraConfig {
  const spine = builder.createSpine(model);
  const totalLength = model.dimensions.length;
  const headLength = model.glans.length;
  const headOffset = GLANS_ASYMMETRY * totalLength * headLength;

  switch (zone) {
    case 'glans': {
      // Extremo apical / meato uretral del glande
      const tipCenter = spine.getPointAt(1);
      const tipTangent = spine.getTangentAt(1);
      const right = new Vector3(1, 0, 0).addScaledVector(tipTangent, -tipTangent.x).normalize();
      const front = right.clone().cross(tipTangent).normalize();
      const tip = tipCenter.clone().addScaledVector(front, headOffset);

      // Ángulo diagonal superior cerrado (distancia ~4-6 cm: exactamente 4.8 cm)
      const viewDir = front.clone().multiplyScalar(3.0)
        .add(right.clone().multiplyScalar(1.5))
        .add(tipTangent.clone().multiplyScalar(2.8))
        .normalize();

      return {
        target: tip,
        position: tip.clone().addScaledVector(viewDir, 4.8),
      };
    }

    case 'shaft': {
      // Punto medio de la espina del tronco
      const tShaft = Math.max(0.08, 0.5 * (1 - headLength));
      const shaftMid = spine.getPointAt(tShaft);
      const shaftTangent = spine.getTangentAt(tShaft);
      const right = new Vector3(1, 0, 0).addScaledVector(shaftTangent, -shaftTangent.x).normalize();
      const front = right.clone().cross(shaftTangent).normalize();

      // Cámara lateral a media distancia (~8.5 cm) para detalles dérmicos y venosos
      const viewDir = front.clone().multiplyScalar(6.0)
        .add(right.clone().multiplyScalar(3.5))
        .add(new Vector3(0, 0.8, 0))
        .normalize();

      return {
        target: shaftMid,
        position: shaftMid.clone().addScaledVector(viewDir, 8.5),
      };
    }

    case 'base': {
      // Target en el plano basal Y = 0 (ligeramente elevado a 0.5 cm para encuadre)
      const baseTarget = new Vector3(0, 0.5, 0);
      // Cámara en ángulo frontal-elevado orientada hacia la transición basal (~7.3 cm)
      const baseOffset = new Vector3(2.5, 2.8, 6.5);
      return {
        target: baseTarget,
        position: baseTarget.clone().add(baseOffset),
      };
    }

    case 'curvature':
    case 'full':
    default: {
      // Target en el centro del bounding box con encuadre completo de la silueta
      const target = bounds.isEmpty()
        ? new Vector3(0, totalLength * 0.45, 0)
        : bounds.getCenter(new Vector3());
      const size = bounds.isEmpty()
        ? new Vector3(6, totalLength, 6)
        : bounds.getSize(new Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 8);
      // FOV 45º, encuadre completo con margen
      const distance = Math.max(14, (maxDim / 2) / Math.tan(MathUtils.degToRad(22.5)) * 1.3);
      const dir = new Vector3(0.35, 0.25, 1.0).normalize();

      return {
        target,
        position: target.clone().addScaledVector(dir, distance),
      };
    }
  }
}

export class FocusSceneManager {
  readonly scene = new Scene();
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(45, 1, 0.05, 150);
  protected controls: OrbitControls;
  public onManualControl: (() => void) | null = null;

  private readonly builder = new AnatomyBuilder();
  private readonly materials = new DermalMaterials();
  private readonly modelGroup = new Group();
  private humanBody: HumanBodyReference | null = null;
  private bodyContext = false;
  private presentationKey = '';

  private readonly keyLight = new DirectionalLight('#fff1e5', 3.0);
  private readonly rimLight = new DirectionalLight('#c7d9ff', 2.2);
  private readonly fillLight = new HemisphereLight('#ffe3d0', '#455572', 2.0);

  private body: Mesh | null = null;
  private foreskin: Mesh | null = null;
  private readonly bounds = new Box3();

  private currentZone: FocusZone = 'full';
  private currentViewIndex = 0;
  private desiredTarget = new Vector3(0, 6, 0);
  private desiredCameraPos = new Vector3(8, 8, 18);
  private animating = false;

  private currentModel: DickifierModel | null = null;
  private pendingModel: DickifierModel | null = null;
  private geometryKey = '';
  private skinKey = '';
  private firstModel = true;

  private frame = 0;
  private active = true;
  private dirty = true;
  private disposed = false;
  private contextLost = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    // Limitar pixel ratio a 1.2 para no penalizar la batería del móvil
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    // Deshabilitar sombras pesadas
    this.renderer.shadowMap.enabled = false;
    this.renderer.setClearColor('#090d16', 0);

    const w = canvas.clientWidth || canvas.width || 180;
    const h = canvas.clientHeight || canvas.height || 180;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // Iluminación ligera sin shadow maps
    this.keyLight.position.set(10, 20, 15);
    this.keyLight.castShadow = false;
    this.rimLight.position.set(-10, 15, -12);
    this.rimLight.castShadow = false;
    this.scene.add(this.keyLight, this.rimLight, this.fillLight, this.modelGroup);

    this.camera.position.copy(this.desiredCameraPos);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(this.desiredTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 50;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.minPolarAngle = 0.02; // ~1.1° (cenital sin singularidad en polo norte)
    this.controls.maxPolarAngle = Math.PI - 0.02; // ~178.9° (vista ventral/inferior casi en 180° sin singularidad en polo sur)

    this.controls.addEventListener('change', () => {
      this.dirty = true;
      if (!this.animating) {
        this.onManualControl?.();
      }
    });
    this.controls.addEventListener('start', () => {
      this.animating = false;
      this.onManualControl?.();
    });

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.schedule();
  }

  setBodyContext(enabled: boolean): void {
    if (this.disposed || this.bodyContext === enabled) return;
    this.bodyContext = enabled;
    this.controls.maxDistance = enabled ? 1200 : 50;
    this.camera.far = enabled ? 3000 : 150;
    this.camera.updateProjectionMatrix();
    this.updateBodyPresentation();
    this.setFocusZone(this.currentZone, false);
  }

  private updateBodyPresentation(): void {
    if (!this.currentModel) return;
    const profile = this.currentModel.bodyProfile;
    const key = JSON.stringify([this.bodyContext, profile]);
    if (key === this.presentationKey) return;
    this.presentationKey = key;
    if (this.bodyContext) {
      if (!this.humanBody) {
        this.humanBody = new HumanBodyReference(profile);
        this.scene.add(this.humanBody);
      } else this.humanBody.updateProfile(profile);
    } else {
      this.humanBody?.dispose();
      this.humanBody = null;
    }
    placeAnatomy(this.modelGroup, profile, this.bodyContext);
    this.setFocusZone(this.currentZone, false);
  }

  private zoneCamera(zone: FocusZone): ZoneCameraConfig {
    const config = calculateZoneCamera(this.currentModel!, this.bounds, zone, this.builder);
    if (this.bodyContext) {
      const matrix = bodyPlacementMatrix(this.currentModel?.bodyProfile);
      config.target.applyMatrix4(matrix);
      config.position.applyMatrix4(matrix);
    }
    return config;
  }

  setFocusZone(zone: FocusZone, animated = true): void {
    this.currentZone = zone;
    if (this.currentModel) {
      const { target, position } = this.zoneCamera(zone);
      this.desiredTarget.copy(target);
      this.desiredCameraPos.copy(position);

      if (!animated) {
        this.camera.position.copy(position);
        this.controls.target.copy(target);
        this.controls.update();
        this.animating = false;
        this.dirty = true;
      } else {
        this.animating = true;
        this.dirty = true;
      }
      this.schedule();
    }
  }

  setView(view: CameraPresetView, animated = true): void {
    const index = PRESET_VIEWS.indexOf(view);
    if (index !== -1) {
      this.currentViewIndex = index;
    }

    const yCenter = this.bounds.isEmpty()
      ? (this.currentModel?.dimensions.length ?? 14) * 0.5
      : this.bounds.getCenter(new Vector3()).y;
    const target = new Vector3(0, yCenter, 0);

    const size = this.bounds.isEmpty()
      ? new Vector3(6, (this.currentModel?.dimensions.length ?? 14), 6)
      : this.bounds.getSize(new Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 8);
    const distance = Math.max(14, (maxDim / 2) / Math.tan(MathUtils.degToRad(22.5)) * 1.3);

    let position: Vector3;
    switch (view) {
      case 'front':
        position = new Vector3(0, yCenter, distance);
        break;
      case 'side':
        position = new Vector3(distance, yCenter, 0);
        break;
      case 'back':
        position = new Vector3(0, yCenter, -distance);
        break;
      case 'top':
        position = new Vector3(0.01, yCenter + distance, 0.01);
        break;
      case 'bottom':
        position = new Vector3(0.01, yCenter - distance, 0.01);
        break;
      case 'perspective':
      default:
        position = new Vector3(distance * 0.7, yCenter + distance * 0.5, distance * 0.7);
        break;
    }

    if (this.bodyContext) {
      const matrix = bodyPlacementMatrix(this.currentModel?.bodyProfile);
      target.applyMatrix4(matrix);
      position.applyMatrix4(matrix);
    }
    this.desiredTarget.copy(target);
    this.desiredCameraPos.copy(position);

    if (!animated) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
      this.animating = false;
      this.dirty = true;
    } else {
      this.animating = true;
      this.dirty = true;
    }
    this.schedule();
  }

  cycleView(animated = true): CameraPresetView {
    this.currentViewIndex = (this.currentViewIndex + 1) % PRESET_VIEWS.length;
    const nextView = PRESET_VIEWS[this.currentViewIndex];
    this.setView(nextView, animated);
    return nextView;
  }

  getCurrentPresetView(): CameraPresetView {
    return PRESET_VIEWS[this.currentViewIndex] ?? 'front';
  }

  updateModel(model: DickifierModel): void {
    if (this.disposed) return;
    this.pendingModel = model;
    this.dirty = true;
    this.schedule();
  }

  private flushModel(): void {
    const model = this.pendingModel;
    if (!model) return;
    this.pendingModel = null;
    this.currentModel = model;

    const geometryKey = anatomyGeometryKey(model);
    const skinKey = JSON.stringify(model.skin);

    if (geometryKey !== this.geometryKey) {
      const anatomy = this.builder.build(model);
      this.geometryKey = geometryKey;
      this.body?.geometry.dispose();
      this.foreskin?.geometry.dispose();
      this.modelGroup.clear();

      this.body = new Mesh(anatomy.body, this.materials.body);
      this.body.name = 'FocusBody';
      this.modelGroup.add(this.body);

      this.foreskin = anatomy.foreskin ? new Mesh(anatomy.foreskin, this.materials.foreskin) : null;
      if (this.foreskin) {
        this.foreskin.name = 'FocusForeskin';
        this.modelGroup.add(this.foreskin);
      }

      this.bounds.copy(anatomy.bounds);
      placeAnatomy(this.modelGroup, model.bodyProfile, this.bodyContext);
      this.modelGroup.updateMatrixWorld(true);

      if (this.firstModel) {
        const { target, position } = this.zoneCamera(this.currentZone);
        this.desiredTarget.copy(target);
        this.desiredCameraPos.copy(position);
        this.camera.position.copy(position);
        this.controls.target.copy(target);
        this.controls.update();
        this.firstModel = false;
      }
      this.dirty = true;
    }

    this.updateBodyPresentation();
    if (skinKey !== this.skinKey) {
      this.skinKey = skinKey;
      if (this.body) updateTissueColors(this.body.geometry, model.skin);
      if (this.foreskin) updateTissueColors(this.foreskin.geometry, model.skin);
      this.materials.update(model.skin, () => { this.dirty = true; });
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0 || this.disposed) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    this.schedule();
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      this.dirty = true;
      this.schedule();
    } else {
      this.stop();
    }
  }

  setTheme(theme: 'dark' | 'light'): void {
    if (theme === 'light') {
      this.keyLight.color.set('#ffffff');
      this.keyLight.intensity = 2.6;
      this.rimLight.color.set('#dbeafe');
      this.rimLight.intensity = 1.6;
      this.fillLight.color.set('#ffffff');
      this.fillLight.groundColor.set('#94a3b8');
      this.fillLight.intensity = 1.9;
    } else {
      this.keyLight.color.set('#fff1e5');
      this.keyLight.intensity = 3.0;
      this.rimLight.color.set('#c7d9ff');
      this.rimLight.intensity = 2.2;
      this.fillLight.color.set('#ffe3d0');
      this.fillLight.groundColor.set('#455572');
      this.fillLight.intensity = 2.0;
    }
    this.renderer.setClearColor(theme === 'dark' ? '#090d16' : '#f8fafc', 0);
    this.dirty = true;
  }

  private schedule(): void {
    if (!this.frame && this.active && !document.hidden && !this.contextLost && !this.disposed) {
      this.frame = requestAnimationFrame(this.render);
    }
  }

  private readonly render = (): void => {
    this.frame = 0;
    if (this.disposed || !this.active || this.contextLost || document.hidden) return;
    this.flushModel();

    if (this.animating) {
      const factor = 0.14;
      this.camera.position.lerp(this.desiredCameraPos, factor);
      this.controls.target.lerp(this.desiredTarget, factor);
      if (
        this.camera.position.distanceTo(this.desiredCameraPos) < 0.02 &&
        this.controls.target.distanceTo(this.desiredTarget) < 0.02
      ) {
        this.camera.position.copy(this.desiredCameraPos);
        this.controls.target.copy(this.desiredTarget);
        this.animating = false;
      }
      this.dirty = true;
    }

    const changed = this.controls.update();

    if (this.dirty || changed) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }

    this.schedule();
  };

  private stop(): void {
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  private readonly handlePointerDown = (): void => {
    this.animating = false;
    this.onManualControl?.();
  };

  private readonly handleWheel = (): void => {
    this.animating = false;
    this.onManualControl?.();
  };

  private readonly handleVisibility = (): void => {
    if (document.hidden) this.stop();
    else {
      this.dirty = true;
      this.schedule();
    }
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.stop();
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.dirty = true;
    this.schedule();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.onManualControl = null;
    this.pendingModel = null;
    this.currentModel = null;

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibility);

    this.controls.dispose();
    this.body?.geometry.dispose();
    this.foreskin?.geometry.dispose();
    this.materials.dispose();
    this.humanBody?.dispose();
    this.keyLight.dispose();
    this.rimLight.dispose();
    this.scene.clear();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

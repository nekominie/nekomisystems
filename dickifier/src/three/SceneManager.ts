import {
  ACESFilmicToneMapping, Box3, CatmullRomCurve3, Group, MathUtils, Mesh, MOUSE, OrthographicCamera,
  PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, TOUCH, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { DickifierModel } from '../types/dickifier';
import { AnatomyBuilder, anatomyGeometryKey } from './AnatomyBuilder';
import { DermalMaterials, updateTissueColors } from './Materials';
import { LightingRig } from './LightingRig';
import { RulerObject } from './RulerObject';
import { HumanBodyReference, placeAnatomy } from './HumanBodyReference';

export type QuickView = 'front' | 'back' | 'side' | 'top';
export interface SceneManagerOptions { maxDistance?: number; far?: number; }

/** Encaja las ocho esquinas respecto al centro del modelo, incluyendo profundidad. */
export function fitCameraDistance(bounds: Box3, target: Vector3, direction: Vector3, aspect: number, fov = 45, maxDistance = 60): number {
  const forward = direction.clone().normalize();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), forward).normalize();
  if (right.lengthSq() < 0.001) right.set(1, 0, 0);
  const up = new Vector3().crossVectors(forward, right).normalize();
  const tan = Math.tan(MathUtils.degToRad(fov / 2));
  let distance = 5;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const corner = new Vector3(x, y, z).sub(target);
    const depth = corner.dot(forward);
    distance = Math.max(distance, Math.abs(corner.dot(up)) / tan + depth,
      Math.abs(corner.dot(right)) / (tan * Math.max(aspect, 0.1)) + depth);
  }
  return Math.min(maxDistance, distance * 1.18);
}

export class SceneManager {
  readonly scene = new Scene();
  readonly renderer: WebGLRenderer;
  readonly perspective = new PerspectiveCamera(45, 1, 0.05, 250);
  readonly orthographic = new OrthographicCamera(-10, 10, 10, -10, 0.05, 250);
  protected camera: PerspectiveCamera | OrthographicCamera = this.perspective;
  protected controls: OrbitControls;
  private readonly builder = new AnatomyBuilder();
  private readonly materials: DermalMaterials;
  protected readonly lighting: LightingRig;
  protected readonly ruler: RulerObject;
  private readonly modelGroup = new Group();
  private readonly rulerPlacement = new Group();
  private humanBody: HumanBodyReference | null = null;
  private currentModel: DickifierModel | null = null;
  private readonly localBounds = new Box3();
  private readonly anatomyBounds = new Box3();
  private spine?: CatmullRomCurve3;
  private presentationKey = '';
  protected bodyContext = false;
  private body: Mesh | null = null;
  private foreskin: Mesh | null = null;
  protected bounds = new Box3();
  private geometryKey = '';
  private skinKey = '';
  private pendingModel: DickifierModel | null = null;
  private frame = 0;
  private width = 1;
  private height = 1;
  private orthoHeight = 20;
  private active = true;
  protected disposed = false;
  private contextLost = false;
  protected dirty = true;
  private firstModel = true;
  private lastFrameTime = performance.now();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onContext: (message: string) => void = () => {},
    private readonly options: SceneManagerOptions = {}) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor('#090d16', 0);
    this.perspective.far = this.orthographic.far = options.far ?? 250;
    this.perspective.updateProjectionMatrix();
    this.orthographic.updateProjectionMatrix();
    this.materials = new DermalMaterials();
    this.lighting = new LightingRig();
    this.ruler = new RulerObject();
    this.rulerPlacement.add(this.ruler);
    this.scene.add(this.lighting, this.modelGroup, this.rulerPlacement);
    this.perspective.position.set(12, 13, 26);
    this.controls = this.createControls(new Vector3(0, 6, 0));
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.schedule();
  }

  protected readonly invalidate = (): void => { this.dirty = true; };

  private createControls(target: Vector3): OrbitControls {
    const controls = new OrbitControls(this.camera, this.canvas);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = this.maxCameraDistance();
    controls.minZoom = 0.35;
    controls.maxZoom = 6;
    controls.minPolarAngle = 0.015;
    controls.maxPolarAngle = Math.PI / 2 - 0.015;
    const is2D = this.camera === this.orthographic;
    controls.enableRotate = !is2D;
    controls.screenSpacePanning = true;
    if (is2D) {
      controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
      controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    } else {
      controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
      controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    }
    controls.addEventListener('change', this.invalidate);
    return controls;
  }

  /** Solo se conserva el estado más reciente; el trabajo pesado ocurre una vez por frame. */
  updateModel(model: DickifierModel): void {
    if (!this.disposed) { this.pendingModel = model; this.dirty = true; }
  }

  protected maxCameraDistance(): number {
    return this.bodyContext ? Math.max(1200, this.options.maxDistance ?? 60) : this.options.maxDistance ?? 60;
  }

  setBodyContext(enabled: boolean): void {
    if (this.disposed || this.bodyContext === enabled) return;
    this.bodyContext = enabled;
    this.controls.maxDistance = this.maxCameraDistance();
    this.perspective.far = this.orthographic.far = enabled ? Math.max(3000, this.options.far ?? 250) : this.options.far ?? 250;
    this.perspective.updateProjectionMatrix();
    this.orthographic.updateProjectionMatrix();
    if (this.currentModel) this.updatePresentation(this.currentModel);
    this.resetCamera();
    this.dirty = true;
  }

  focusAnatomy(): void {
    this.flushModel();
    this.frameBounds(this.anatomyBounds, new Vector3(1, 0.22, 1).normalize());
  }

  private updatePresentation(model: DickifierModel): void {
    const key = JSON.stringify([this.geometryKey, model.bodyProfile, this.bodyContext]);
    if (key === this.presentationKey) return;
    this.presentationKey = key;
    if (this.bodyContext) {
      if (!this.humanBody) {
        this.humanBody = new HumanBodyReference(model.bodyProfile);
        this.scene.add(this.humanBody);
      } else this.humanBody.updateProfile(model.bodyProfile);
    } else if (this.humanBody) {
      this.humanBody.dispose();
      this.humanBody = null;
    }
    placeAnatomy(this.modelGroup, model.bodyProfile, this.bodyContext);
    placeAnatomy(this.rulerPlacement, model.bodyProfile, this.bodyContext);
    this.ruler.update(this.localBounds, model, this.spine);
    this.anatomyBounds.copy(this.localBounds).applyMatrix4(this.modelGroup.matrix);
    this.bounds.copy(this.anatomyBounds);
    if (this.humanBody) this.bounds.union(this.humanBody.getBounds());
    if (this.bodyContext) this.lighting.fitBounds(this.bounds);
    this.renderer.shadowMap.needsUpdate = true;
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
      this.body.name = 'ContinuousAnatomy';
      this.body.castShadow = this.body.receiveShadow = true;
      this.modelGroup.add(this.body);
      this.foreskin = anatomy.foreskin ? new Mesh(anatomy.foreskin, this.materials.foreskin) : null;
      if (this.foreskin) {
        this.foreskin.name = 'Foreskin';
        this.foreskin.castShadow = this.foreskin.receiveShadow = true;
        this.modelGroup.add(this.foreskin);
      }
      this.localBounds.copy(anatomy.bounds);
      this.spine = anatomy.spine;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.updatePresentation(model);
    if (this.firstModel) { this.firstModel = false; this.resetCamera(); }
    if (skinKey !== this.skinKey) {
      this.skinKey = skinKey;
      if (this.body) updateTissueColors(this.body.geometry, model.skin);
      if (this.foreskin) updateTissueColors(this.foreskin.geometry, model.skin);
      this.materials.update(model.skin, this.invalidate);
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0 || this.disposed) return;
    const initial = this.width === 1;
    this.width = width; this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(width, height, false);
    this.perspective.aspect = width / height;
    this.perspective.updateProjectionMatrix();
    this.updateOrthoFrustum();
    if (initial && !this.bounds.isEmpty()) this.resetCamera();
    this.dirty = true;
  }

  private updateOrthoFrustum(): void {
    const half = this.orthoHeight / 2;
    this.orthographic.left = -half * this.width / this.height;
    this.orthographic.right = half * this.width / this.height;
    this.orthographic.top = half;
    this.orthographic.bottom = -half;
    this.orthographic.updateProjectionMatrix();
  }

  set2DMode(is2D: boolean): void {
    const next = is2D ? this.orthographic : this.perspective;
    if (next === this.camera || this.disposed) return;
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    if (is2D) {
      this.orthoHeight = 2 * offset.length() * Math.tan(MathUtils.degToRad(this.perspective.fov / 2));
      this.orthographic.zoom = 1;
      this.updateOrthoFrustum();
    } else {
      const distance = this.orthoHeight / this.orthographic.zoom / (2 * Math.tan(MathUtils.degToRad(this.perspective.fov / 2)));
      offset.setLength(MathUtils.clamp(distance, 5, this.maxCameraDistance()));
    }
    next.position.copy(target).add(offset);
    next.up.copy(this.camera.up);
    next.lookAt(target);
    this.controls.dispose();
    this.camera = next;
    this.controls = this.createControls(target);
    this.controls.update();
    this.dirty = true;
  }

  resetCamera(): void { this.frameModel(new Vector3(0.4, 0.18, 1).normalize()); }

  setView(view: QuickView): void {
    this.frameModel(view === 'front' ? new Vector3(0, 0.016, 1)
      : view === 'back' ? new Vector3(0, 0.016, -1)
        : view === 'side' ? new Vector3(1, 0.016, 0) : new Vector3(0, 1, 0.016));
  }

  protected frameModel(direction: Vector3): void { this.frameBounds(this.bounds, direction); }

  protected frameBounds(bounds: Box3, direction: Vector3, includeRuler = true): void {
    if (bounds.isEmpty() || this.disposed) return;
    const target = bounds.getCenter(new Vector3());
    const fitBounds = bounds.clone();
    if (this.bodyContext && bounds.max.y - bounds.min.y > 60) {
      fitBounds.expandByVector(new Vector3(0, (bounds.max.y - bounds.min.y) * 0.09, 0));
    }
    if (includeRuler && this.ruler.visible) fitBounds.union(this.ruler.getBounds());
    const distance = fitCameraDistance(fitBounds, target, direction, this.width / this.height, 45, this.maxCameraDistance());
    // Recrear controles elimina el impulso residual antes de una vista precisa.
    this.controls.dispose();
    this.camera.position.copy(target).addScaledVector(direction.normalize(), distance);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    this.orthographic.zoom = 1;
    this.orthoHeight = 2 * distance * Math.tan(MathUtils.degToRad(22.5));
    this.updateOrthoFrustum();
    this.controls = this.createControls(target);
    this.controls.update();
    this.dirty = true;
  }

  toggleRuler(visible: boolean): void { this.ruler.visible = visible; this.dirty = true; }
  setWireframe(enabled: boolean): void { this.materials.setWireframe(enabled); this.dirty = true; }
  setTheme(theme: 'dark' | 'light'): void {
    this.lighting.setTheme(theme);
    this.renderer.setClearColor(theme === 'dark' ? '#090d16' : '#f8fafc', 0);
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  setActive(active: boolean): void {
    this.active = active;
    this.lastFrameTime = performance.now();
    if (active) { this.dirty = true; this.schedule(); } else this.stop();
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
    const now = performance.now();
    if (this.beforeRender(Math.min(0.05, (now - this.lastFrameTime) / 1000))) this.dirty = true;
    this.lastFrameTime = now;
    const changed = this.controls.update();
    // El objetivo y la cámara nunca atraviesan el plano del suelo tras un pan.
    if (this.camera.position.y < 0.1) { this.camera.position.y = 0.1; this.dirty = true; }
    if (this.controls.target.y < 0) { this.controls.target.y = 0; this.dirty = true; }
    if (this.dirty || changed) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
    this.schedule();
  };

  /** Punto de extensión para escenas derivadas; devuelve true mientras haya animación. */
  protected beforeRender(_deltaSeconds: number): boolean { return false; }

  private stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; }
  private readonly handleVisibility = (): void => { if (document.hidden) this.stop(); else { this.dirty = true; this.schedule(); } };
  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.stop();
    this.onContext('Se perdió el contexto WebGL. Esperando su recuperación…');
  };
  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.onContext('');
    this.dirty = true;
    this.schedule();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.pendingModel = null;
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.controls.dispose();
    this.body?.geometry.dispose();
    this.foreskin?.geometry.dispose();
    this.materials.dispose();
    this.humanBody?.dispose();
    this.ruler.dispose();
    this.lighting.dispose();
    this.scene.clear();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

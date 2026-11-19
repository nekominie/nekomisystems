import {
  Box3, CanvasTexture, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial,
  PMREMGenerator, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ComparisonEntry, ComparisonLayout } from '../stores/useComparatorStore';
import { AnatomyBuilder } from './AnatomyBuilder';
import { DermalMaterials } from './Materials';
import { SceneManager } from './SceneManager';
import { ReferenceObjectsBuilder } from './ReferenceObjectsBuilder';
import type { ReferenceType } from './ReferenceObjectsBuilder';

export interface ComparisonSettings {
  layout: ComparisonLayout;
  spacing: number;
  ghostIds: string[];
  wireframe: boolean;
}
interface RenderedEntry {
  key: string;
  signature: string;
  root: Group;
  content: Group;
  body: Mesh;
  cover: Mesh | null;
  materials: DermalMaterials;
  ghost: MeshBasicMaterial;
  ghostCover: MeshBasicMaterial;
  label: Sprite | null;
  bounds: Box3;
  target: Vector3;
}

export class ComparatorSceneManager extends SceneManager {
  private readonly anatomyBuilder = new AnatomyBuilder();
  private readonly records = new Map<string, RenderedEntry>();
  private readonly references = new ReferenceObjectsBuilder();
  private environmentTarget: WebGLRenderTarget | null = null;
  private readonly viewportSize = new Vector2();
  private readonly labelPosition = new Vector3();
  private pending: { entries: ComparisonEntry[]; settings: ComparisonSettings } | null = null;
  private referenceType: ReferenceType = 'none';
  private rulerRequested = true;
  private needsLayout = false;
  private lastEntries: ComparisonEntry[] = [];
  private settings: ComparisonSettings = { layout: 'line', spacing: 12, ghostIds: [], wireframe: false };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly comparisonCanvas: HTMLCanvasElement,
    private readonly reportContext: (message: string) => void = () => {}) {
    super(comparisonCanvas, reportContext, { maxDistance: 1500, far: 4000 });
    try {
      this.prepareEnvironment();
      comparisonCanvas.addEventListener('webglcontextrestored', this.restoreEnvironment);
    } catch (error) {
      super.dispose();
      throw error;
    }
  }

  private prepareEnvironment(): void {
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(this.renderer);
    try {
      const next = generator.fromScene(room, 0.04);
      this.environmentTarget?.dispose();
      this.environmentTarget = next;
      this.scene.environment = this.environmentTarget.texture;
    } finally {
      room.dispose();
      generator.dispose();
    }
  }

  private readonly restoreEnvironment = (): void => {
    if (this.disposed) return;
    try { this.prepareEnvironment(); this.invalidate(); }
    catch { this.reportContext('No se pudo recuperar la iluminación WebGL. Vuelve a abrir el comparador.'); }
  };

  setModels(entries: ComparisonEntry[], settings: ComparisonSettings): void {
    if (this.disposed) return;
    // Defensa adicional al límite de ocho de la interfaz/store.
    this.pending = { entries: entries.slice(0, 8), settings: { ...settings, spacing: MathUtils.clamp(settings.spacing, 8, 30), ghostIds: [...settings.ghostIds].slice(0, 2) } };
    this.invalidate();
  }

  setReferenceObject(type: ReferenceType): void {
    if (type === this.referenceType || this.disposed) return;
    this.referenceType = type;
    this.references.addTo(this.scene, type);
    this.needsLayout = true;
    this.invalidate();
  }

  private createEntry(entry: ComparisonEntry, signature: string): RenderedEntry {
    const geometry = this.anatomyBuilder.build(entry.model);
    const materials = new DermalMaterials();
    materials.update(entry.model.skin, this.invalidate);
    const root = new Group(), content = new Group();
    root.name = entry.model.name;
    root.userData = { type: 'comparisonModel', instanceKey: entry.key };
    const body = new Mesh(geometry.body, materials.body);
    const cover = geometry.foreskin ? new Mesh(geometry.foreskin, materials.foreskin) : null;
    for (const mesh of [body, cover]) if (mesh) { mesh.castShadow = mesh.receiveShadow = true; content.add(mesh); }
    root.add(content);
    const ghost = new MeshBasicMaterial({ color: '#06b6d4', transparent: true, opacity: 0.5, depthWrite: false });
    const ghostCover = ghost.clone();
    ghostCover.side = DoubleSide;
    ghostCover.forceSinglePass = true;
    const label = this.createLabel(entry);
    if (label) root.add(label);
    this.scene.add(root);
    return { key: entry.key, signature, root, content, body, cover, materials, ghost, ghostCover, label, bounds: geometry.bounds, target: new Vector3() };
  }

  private createLabel(entry: ComparisonEntry): Sprite | null {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#0b1223ee'; context.fillRect(0, 0, 640, 128);
    context.strokeStyle = '#6366f180'; context.strokeRect(1, 1, 638, 126);
    context.fillStyle = '#eef2ff'; context.font = '600 34px sans-serif';
    context.textAlign = 'center';
    const fullName = `#${entry.order} ${entry.model.name}`;
    let name = fullName;
    while (context.measureText(name).width > 604 && name.length > 2) name = `${name.slice(0, -2)}…`;
    context.fillText(name, 320, 47);
    context.fillStyle = '#a5b4fc'; context.font = '28px monospace';
    context.fillText(`L ${entry.model.dimensions.length.toFixed(1)} cm / P ${entry.model.dimensions.girth.toFixed(1)} cm`, 320, 96);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const label = new Sprite(new SpriteMaterial({ map: texture, depthWrite: false }));
    label.scale.set(7, 1.4, 1);
    return label;
  }

  private disposeEntry(record: RenderedEntry): void {
    record.body.geometry.dispose();
    record.cover?.geometry.dispose();
    record.materials.dispose();
    record.ghost.dispose();
    record.ghostCover.dispose();
    record.label?.material.map?.dispose();
    record.label?.material.dispose();
    record.root.removeFromParent();
    record.root.clear();
  }

  private flushComparison(): void {
    if (!this.pending) return;
    const { entries, settings } = this.pending;
    this.pending = null;
    const wanted = new Set(entries.map((entry) => entry.key));
    for (const [key, record] of this.records) if (!wanted.has(key)) {
      this.disposeEntry(record);
      this.records.delete(key);
    }
    for (const entry of entries) {
      const signature = JSON.stringify(entry.model);
      const previous = this.records.get(entry.key);
      if (previous?.signature === signature) continue;
      const position = previous?.root.position.clone();
      if (previous) this.disposeEntry(previous);
      const record = this.createEntry(entry, signature);
      if (position) record.root.position.copy(position);
      this.records.set(entry.key, record);
    }
    this.lastEntries = entries;
    this.settings = settings;
    this.needsLayout = true;
  }

  private applyLayout(): void {
    const { layout, ghostIds, spacing, wireframe } = this.settings;
    const active = this.lastEntries.filter((entry) => entry.visible && (layout === 'line' || ghostIds.includes(entry.key)));
    const commonLift = Math.max(0, ...active.map((entry) => -this.records.get(entry.key)!.bounds.min.y));
    const finalBounds = new Box3();
    for (const record of this.records.values()) record.root.visible = false;
    active.forEach((entry, index) => {
      const record = this.records.get(entry.key)!;
      const slot = ghostIds.indexOf(entry.key);
      const ghost = layout === 'ghost';
      record.root.visible = true;
      record.target.set(ghost ? 0 : (index - (active.length - 1) / 2) * spacing, 0, 0);
      record.content.position.y = ghost ? commonLift : -record.bounds.min.y;
      const color = slot === 1 ? '#ec4899' : '#06b6d4';
      record.ghost.color.set(color); record.ghostCover.color.set(color);
      record.ghost.wireframe = record.ghostCover.wireframe = wireframe;
      record.materials.setWireframe(false);
      record.body.material = ghost ? record.ghost : record.materials.body;
      record.body.castShadow = record.body.receiveShadow = !ghost;
      if (record.cover) {
        record.cover.material = ghost ? record.ghostCover : record.materials.foreskin;
        record.cover.castShadow = record.cover.receiveShadow = !ghost;
      }
      record.body.renderOrder = ghost ? slot + 1 : 0;
      if (record.cover) record.cover.renderOrder = record.body.renderOrder;
      if (ghost || this.reducedMotion) record.root.position.copy(record.target);
      if (record.label) {
        record.label.visible = !ghost;
        record.label.position.set((record.bounds.min.x + record.bounds.max.x) / 2, record.bounds.max.y + record.content.position.y + 1.4, 0);
      }
      const modelBox = record.bounds.clone().translate(record.content.position).translate(record.target);
      if (!ghost) {
        modelBox.min.x = Math.min(modelBox.min.x, record.target.x - 3.5);
        modelBox.max.x = Math.max(modelBox.max.x, record.target.x + 3.5);
      }
      modelBox.max.y += 2.2;
      finalBounds.union(modelBox);
    });
    const reference = this.references.current;
    if (reference) {
      const referenceBounds = new Box3().setFromObject(reference);
      const width = referenceBounds.max.x - referenceBounds.min.x;
      reference.position.set((finalBounds.isEmpty() ? 0 : finalBounds.min.x) - 2 - width / 2, 0, 0);
      reference.updateMatrixWorld(true);
      finalBounds.union(new Box3().setFromObject(reference));
    }
    this.bounds.copy(finalBounds);
    this.ruler.visible = this.rulerRequested && !this.bounds.isEmpty();
    if (!this.bounds.isEmpty()) {
      this.ruler.update(this.bounds);
      this.lighting.fitBounds(this.bounds);
      const direction = this.camera.position.clone().sub(this.controls.target).normalize();
      this.frameBounds(this.bounds, direction.lengthSq() ? direction : new Vector3(0.2, 0.15, 1).normalize());
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.needsLayout = false;
  }

  protected override beforeRender(deltaSeconds: number): boolean {
    this.flushComparison();
    const layoutChanged = this.needsLayout;
    if (this.needsLayout) this.applyLayout();
    let moving = false;
    for (const record of this.records.values()) {
      if (!record.root.visible || record.root.position.distanceToSquared(record.target) < 1e-8) {
        record.root.position.copy(record.target); continue;
      }
      record.root.position.lerp(record.target, 1 - Math.exp(-12 * deltaSeconds));
      if (record.root.position.distanceToSquared(record.target) < 1e-6) record.root.position.copy(record.target);
      moving = true;
    }
    this.renderer.getSize(this.viewportSize);
    this.scene.updateMatrixWorld(true);
    for (const record of this.records.values()) {
      if (!record.root.visible || !record.label?.visible) continue;
      record.label.getWorldPosition(this.labelPosition);
      const visibleHeight = this.camera === this.perspective
        ? 2 * this.camera.position.distanceTo(this.labelPosition) * Math.tan(MathUtils.degToRad(this.perspective.fov / 2))
        : (this.orthographic.top - this.orthographic.bottom) / this.orthographic.zoom;
      const height = visibleHeight * 38 / Math.max(1, this.viewportSize.y);
      if (Math.abs(record.label.scale.y - height) > 1e-5) {
        record.label.scale.set(height * 5, height, 1);
        moving = true;
      }
    }
    if (moving) this.renderer.shadowMap.needsUpdate = true;
    return moving || layoutChanged;
  }

  focusModel(key: string): void {
    this.flushComparison();
    if (this.needsLayout) this.applyLayout();
    const record = this.records.get(key);
    if (!record?.root.visible) return;
    const bounds = record.bounds.clone().translate(record.content.position).translate(record.target);
    record.root.position.copy(record.target);
    this.frameBounds(bounds, new Vector3(0.2, 0.12, 1).normalize(), false);
  }

  override toggleRuler(visible: boolean): void {
    this.rulerRequested = visible;
    this.ruler.visible = visible && !this.bounds.isEmpty();
    this.invalidate();
  }

  override resize(width: number, height: number): void {
    super.resize(width, height);
    if (width > 0 && height > 0 && !this.bounds.isEmpty()) {
      this.frameBounds(this.bounds, this.camera.position.clone().sub(this.controls.target).normalize());
    }
  }

  override resetCamera(): void {
    this.flushComparison();
    if (this.needsLayout) this.applyLayout();
    super.resetCamera();
  }

  override dispose(): void {
    if (this.disposed) return;
    this.comparisonCanvas.removeEventListener('webglcontextrestored', this.restoreEnvironment);
    this.pending = null;
    this.records.forEach((record) => this.disposeEntry(record));
    this.records.clear();
    this.references.dispose();
    this.scene.environment = null;
    this.environmentTarget?.dispose();
    super.dispose();
  }
}

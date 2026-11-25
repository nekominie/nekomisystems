import {
  Box3, CanvasTexture, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial,
  Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import type { ComparisonEntry, ComparisonLayout } from '../stores/useComparatorStore';
import { AnatomyBuilder } from './AnatomyBuilder';
import { DermalMaterials } from './Materials';
import { SceneManager } from './SceneManager';
import { ReferenceObjectsBuilder } from './ReferenceObjectsBuilder';
import type { ReferenceType } from './ReferenceObjectsBuilder';
import { HumanBodyReference, placeAnatomy } from './HumanBodyReference';

export interface ComparisonSettings {
  layout: ComparisonLayout;
  spacing: number;
  ghostIds: string[];
  wireframe: boolean;
  showCurvature: boolean;
  showBodyContext?: boolean;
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
  humanBody: HumanBodyReference | null;
  anatomyBounds: Box3;
}

export class ComparatorSceneManager extends SceneManager {
  private readonly anatomyBuilder = new AnatomyBuilder();
  private readonly records = new Map<string, RenderedEntry>();
  private readonly references = new ReferenceObjectsBuilder();
  private readonly viewportSize = new Vector2();
  private readonly labelPosition = new Vector3();
  private currentTheme: 'dark' | 'light' = 'dark';
  private pending: { entries: ComparisonEntry[]; settings: ComparisonSettings } | null = null;
  private referenceType: ReferenceType = 'none';
  private rulerRequested = true;
  private needsLayout = false;
  private lastEntries: ComparisonEntry[] = [];
  private settings: ComparisonSettings = { layout: 'line', spacing: 12, ghostIds: [], wireframe: false, showCurvature: false };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly comparisonCanvas: HTMLCanvasElement,
    private readonly reportContext: (message: string) => void = () => {}) {
    super(comparisonCanvas, reportContext, { maxDistance: 1500, far: 4000 });
    this.scene.environment = null;
  }

  protected override maxCameraDistance(): number { return this.bodyContext ? 10000 : 1500; }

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

  private createEntry(entry: ComparisonEntry, signature: string, settings: ComparisonSettings): RenderedEntry {
    const modelToBuild = settings.showCurvature ? entry.model : {
      ...entry.model,
      curvature: {
        ...entry.model.curvature,
        direction: 'straight' as const,
        degrees: 0,
        erectionAngle: 90,
      },
    };
    const geometry = this.anatomyBuilder.build(modelToBuild);
    const materials = new DermalMaterials();
    materials.update(entry.model.skin, this.invalidate);
    const root = new Group(), content = new Group();
    root.name = entry.model.name;
    root.userData = { type: 'comparisonModel', instanceKey: entry.key };
    const body = new Mesh(geometry.body, materials.body);
    const cover = geometry.foreskin ? new Mesh(geometry.foreskin, materials.foreskin) : null;
    for (const mesh of [body, cover]) if (mesh) { mesh.castShadow = mesh.receiveShadow = true; content.add(mesh); }
    root.add(content);
    const humanBody = settings.showBodyContext ? new HumanBodyReference(entry.model.bodyProfile) : null;
    if (humanBody) root.add(humanBody);
    placeAnatomy(content, entry.model.bodyProfile, !!settings.showBodyContext);
    const anatomyBounds = geometry.bounds.clone().applyMatrix4(content.matrix);
    const bounds = anatomyBounds.clone();
    if (humanBody) bounds.union(humanBody.getBounds());
    const ghost = new MeshBasicMaterial({ color: '#06b6d4', transparent: true, opacity: 0.5, depthWrite: false });
    const ghostCover = ghost.clone();
    ghostCover.side = DoubleSide;
    ghostCover.forceSinglePass = true;
    const label = this.createLabel(entry);
    if (label) root.add(label);
    this.scene.add(root);
    return { key: entry.key, signature, root, content, body, cover, materials, ghost, ghostCover, label,
      bounds, anatomyBounds, humanBody, target: new Vector3() };
  }

  private createLabel(entry: ComparisonEntry): Sprite | null {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 136;
    const context = canvas.getContext('2d');
    if (!context) return null;

    context.clearRect(0, 0, 512, 136);
    context.textAlign = 'center';
    context.lineJoin = 'round';

    const isDark = this.currentTheme === 'dark';

    // Nombre con contorno protector adaptable al tema
    context.font = '700 32px sans-serif';
    const fullName = `#${entry.order} ${entry.model.name}`;
    let name = fullName;
    while (context.measureText(name).width > 484 && name.length > 2) {
      name = `${name.slice(0, -2)}…`;
    }
    context.lineWidth = 8;
    context.strokeStyle = isDark ? 'rgba(9, 13, 22, 0.92)' : 'rgba(255, 255, 255, 0.95)';
    context.strokeText(name, 256, 54);
    context.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    context.fillText(name, 256, 54);

    // Métricas
    const metricsText = `L ${entry.model.dimensions.length.toFixed(1)} · P ${entry.model.dimensions.girth.toFixed(1)} cm`;
    context.font = '600 24px monospace';
    context.lineWidth = 7;
    context.strokeStyle = isDark ? 'rgba(9, 13, 22, 0.92)' : 'rgba(255, 255, 255, 0.95)';
    context.strokeText(metricsText, 256, 102);
    context.fillStyle = isDark ? '#a5b4fc' : '#4338ca';
    context.fillText(metricsText, 256, 102);

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const label = new Sprite(new SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }));
    label.renderOrder = 25;
    label.scale.set(5.12, 1.36, 1);
    return label;
  }

  private disposeEntry(record: RenderedEntry): void {
    record.body.geometry.dispose();
    record.cover?.geometry.dispose();
    record.materials.dispose();
    record.ghost.dispose();
    record.ghostCover.dispose();
    record.humanBody?.dispose();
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
      const signature = JSON.stringify([entry.model, settings.showCurvature, !!settings.showBodyContext]);
      const previous = this.records.get(entry.key);
      if (previous?.signature === signature) continue;
      const position = previous?.root.position.clone();
      if (previous) this.disposeEntry(previous);
      const record = this.createEntry(entry, signature, settings);
      if (position) record.root.position.copy(position);
      this.records.set(entry.key, record);
    }
    this.lastEntries = entries;
    this.settings = settings;
    this.bodyContext = !!settings.showBodyContext;
    this.perspective.far = this.orthographic.far = this.bodyContext ? 15000 : 4000;
    this.perspective.updateProjectionMatrix();
    this.orthographic.updateProjectionMatrix();
    this.needsLayout = true;
  }

  private applyLayout(): void {
    const { layout, ghostIds, spacing, wireframe } = this.settings;
    const active = this.lastEntries.filter((entry) => entry.visible && (layout === 'line' || ghostIds.includes(entry.key)));
    const finalBounds = new Box3();
    const bodyOffsets: number[] = [];
    if (this.bodyContext && layout === 'line') {
      let cursor = 0;
      for (const entry of active) {
        const box = this.records.get(entry.key)!.bounds;
        const width = box.max.x - box.min.x;
        bodyOffsets.push(cursor + width / 2);
        cursor += width + spacing;
      }
      const center = (cursor - spacing) / 2;
      bodyOffsets.forEach((offset, index) => { bodyOffsets[index] = offset - center; });
    }
    for (const record of this.records.values()) record.root.visible = false;
    active.forEach((entry, index) => {
      const record = this.records.get(entry.key)!;
      const slot = ghostIds.indexOf(entry.key);
      const ghost = layout === 'ghost';
      record.root.visible = true;
      record.target.set(ghost ? 0 : bodyOffsets[index] ?? (index - (active.length - 1) / 2) * spacing, 0, 0);
      if (record.humanBody) record.humanBody.setColor(ghost ? (slot === 1 ? '#ec4899' : '#06b6d4') : '#818cf8', ghost ? 0.12 : 0.24);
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
        record.label.position.set((record.bounds.min.x + record.bounds.max.x) / 2, record.bounds.max.y + 1.4, 0);
      }
      const modelBox = record.bounds.clone().translate(record.target);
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
      const height = visibleHeight * 42 / Math.max(1, this.viewportSize.y);
      const aspect = 512 / 136;
      const idealWidth = height * aspect;
      const availableWidth = this.bodyContext ? record.bounds.max.x - record.bounds.min.x + this.settings.spacing : this.settings.spacing;
      const maxLabelWidth = this.settings.layout === 'line' ? availableWidth * 0.88 : idealWidth;
      const finalWidth = Math.min(idealWidth, maxLabelWidth);
      const finalHeight = finalWidth / aspect;
      if (Math.abs(record.label.scale.y - finalHeight) > 1e-5 || Math.abs(record.label.scale.x - finalWidth) > 1e-5) {
        record.label.scale.set(finalWidth, finalHeight, 1);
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
    const bounds = (this.bodyContext ? record.anatomyBounds : record.bounds).clone().translate(record.target);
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

  override setTheme(theme: 'dark' | 'light'): void {
    super.setTheme(theme);
    if (this.currentTheme !== theme) {
      this.currentTheme = theme;
      for (const entry of this.lastEntries) {
        const record = this.records.get(entry.key);
        if (!record) continue;
        if (record.label) {
          record.label.material.map?.dispose();
          record.label.material.dispose();
          record.label.removeFromParent();
        }
        const nextLabel = this.createLabel(entry);
        if (nextLabel) {
          nextLabel.visible = this.settings.layout !== 'ghost';
          nextLabel.position.set(
            (record.bounds.min.x + record.bounds.max.x) / 2,
            record.bounds.max.y + 1.4,
            0
          );
          record.root.add(nextLabel);
        }
        record.label = nextLabel;
      }
      this.invalidate();
    }
  }

  override dispose(): void {
    if (this.disposed) return;
    this.pending = null;
    this.records.forEach((record) => this.disposeEntry(record));
    this.records.clear();
    this.references.dispose();
    this.scene.environment = null;
    super.dispose();
  }
}

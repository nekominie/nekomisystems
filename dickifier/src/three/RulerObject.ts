import {
  Box3, BufferGeometry, CanvasTexture, CatmullRomCurve3, Float32BufferAttribute, Group,
  LineBasicMaterial, LineSegments, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import type { DickifierModel } from '../types/dickifier';

export class RulerObject extends Group {
  private lastSignature = '';
  private readonly lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#334155' }));
  private readonly labels = new Group();

  constructor() {
    super();
    this.name = 'MedicalRuler';
    this.add(this.lines, this.labels);
  }

  update(bounds: Box3, model?: DickifierModel, spine?: CatmullRomCurve3): void {
    const hasCurvature = !!spine && !!model && (
      (model.curvature.direction !== 'straight' && model.curvature.degrees > 0) ||
      model.curvature.erectionAngle !== 90
    );

    const signature = hasCurvature && model
      ? `curved:${model.dimensions.length}:${model.dimensions.girth}:${model.curvature.direction}:${model.curvature.degrees}:${model.curvature.erectionAngle}:${model.curvature.curveOrigin}`
      : `straight:${Math.max(5, Math.ceil(bounds.max.y / 5) * 5)}:${bounds.min.x.toFixed(2)}`;

    if (signature === this.lastSignature) return;
    this.lastSignature = signature;

    const points: number[] = [];
    this.disposeLabels();

    if (hasCurvature && model && spine) {
      this.position.set(0, 0, 0);
      const totalMm = Math.round(model.dimensions.length * 10);
      const lateralOffset = Math.max(1.8, (model.dimensions.girth / (2 * Math.PI)) + 1.2);
      let prevP1: Vector3 | null = null;

      for (let mm = 0; mm <= totalMm; mm++) {
        const u = mm / totalMm;
        const pos = spine.getPointAt(u);
        const tangent = spine.getTangentAt(u).normalize();
        let side = new Vector3().crossVectors(new Vector3(0, 0, 1), tangent);
        if (side.lengthSq() < 1e-4) {
          side = new Vector3().crossVectors(new Vector3(0, 1, 0), tangent);
        }
        side.normalize();

        const p1 = pos.clone().addScaledVector(side, lateralOffset);
        if (prevP1) {
          points.push(prevP1.x, prevP1.y, prevP1.z, p1.x, p1.y, p1.z);
        }
        prevP1 = p1;

        const tickLength = mm % 10 === 0 ? 0.6 : mm % 5 === 0 ? 0.38 : 0.18;
        const p2 = p1.clone().addScaledVector(side, -tickLength);
        points.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }

      if (typeof document !== 'undefined') {
        const totalCm = Math.floor(model.dimensions.length);
        const lastCm = Math.floor(totalCm / 5) * 5;
        for (let cm = 0; cm <= totalCm; cm += 5) {
          const text = cm === lastCm ? `${cm} cm` : String(cm);
          const label = this.createLabelSprite(text);
          if (label) {
            const u = cm / model.dimensions.length;
            const pos = spine.getPointAt(u);
            const tangent = spine.getTangentAt(u).normalize();
            let side = new Vector3().crossVectors(new Vector3(0, 0, 1), tangent);
            if (side.lengthSq() < 1e-4) {
              side = new Vector3().crossVectors(new Vector3(0, 1, 0), tangent);
            }
            side.normalize();
            const p1 = pos.addScaledVector(side, lateralOffset);
            label.position.copy(p1.addScaledVector(side, 0.85));
            this.labels.add(label);
          }
        }
      }
    } else {
      this.position.set(bounds.min.x - 1.6, 0, 0);
      const height = Math.max(5, Math.ceil(bounds.max.y / 5) * 5);
      points.push(0, 0, 0, 0, height, 0);

      for (let mm = 0; mm <= height * 10; mm++) {
        const y = mm / 10;
        const size = mm % 10 === 0 ? 0.6 : mm % 5 === 0 ? 0.38 : 0.18;
        points.push(0, y, 0, size, y, 0);
      }

      if (typeof document !== 'undefined') {
        for (let cm = 0; cm <= height; cm += 5) {
          const text = cm === height ? `${cm} cm` : String(cm);
          const label = this.createLabelSprite(text);
          if (label) {
            label.position.set(-0.85, cm, 0);
            this.labels.add(label);
          }
        }
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    this.lines.geometry.dispose();
    this.lines.geometry = geometry;
  }

  private createLabelSprite(text: string): Sprite | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) return null;

    context.font = 'bold 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace';
    context.textAlign = 'right';
    context.textBaseline = 'middle';

    // Trazo blanco exterior protector (halo) para contraste en cualquier fondo
    context.lineWidth = 6;
    context.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    context.strokeText(text, 240, 48);

    // Texto principal oscuro de alta visibilidad
    context.fillStyle = '#0f172a';
    context.fillText(text, 240, 48);

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const label = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    label.scale.set(2.2, 0.825, 1);
    return label;
  }

  getBounds(): Box3 {
    return new Box3().setFromObject(this);
  }

  private disposeLabels(): void {
    for (const child of this.labels.children) {
      const label = child as Sprite;
      label.material.map?.dispose();
      label.material.dispose();
    }
    this.labels.clear();
  }

  dispose(): void {
    this.disposeLabels();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.clear();
  }
}

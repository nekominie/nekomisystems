import {
  Box3, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group,
  LineBasicMaterial, LineSegments, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';

export class RulerObject extends Group {
  private height = -1;
  private readonly lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#64748b' }));
  private readonly labels = new Group();

  constructor() {
    super();
    this.name = 'MedicalRuler';
    this.add(this.lines, this.labels);
  }

  update(bounds: Box3): void {
    this.position.set(bounds.min.x - 1.6, 0, 0);
    const height = Math.max(5, Math.ceil(bounds.max.y / 5) * 5);
    if (height === this.height) return;
    this.height = height;
    const points = [0, 0, 0, 0, height, 0];
    for (let mm = 0; mm <= height * 10; mm++) {
      const y = mm / 10;
      const size = mm % 10 === 0 ? 0.55 : mm % 5 === 0 ? 0.34 : 0.16;
      points.push(0, y, 0, size, y, 0);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    this.lines.geometry.dispose();
    this.lines.geometry = geometry;
    this.disposeLabels();
    if (typeof document === 'undefined') return;
    for (let cm = 0; cm <= height; cm += 5) {
      const canvas = document.createElement('canvas');
      canvas.width = 160; canvas.height = 64;
      const context = canvas.getContext('2d');
      if (!context) continue;
      context.font = '500 32px monospace';
      context.fillStyle = '#b6c3d7';
      context.textAlign = 'right';
      context.textBaseline = 'middle';
      context.fillText(cm === height ? `${cm} cm` : String(cm), 152, 32);
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const label = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      label.position.set(-0.85, cm, 0);
      label.scale.set(1.65, 0.66, 1);
      this.labels.add(label);
    }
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

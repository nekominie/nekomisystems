import { Box3, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Shape, Vector3 } from 'three';
import type { BodyProfile } from '../types/dickifier';
import { BODY_REFERENCE, resolveBodyProfile } from '../utils/bodyProfile';

/** Aproximación visual de complexión; no reconstruye grasa, músculo ni proporciones individuales. */
export function bodyMeasurements(profile?: BodyProfile | null) {
  const resolved = resolveBodyProfile(profile);
  const h = resolved.heightCm;
  const bmi = resolved.weightKg / (h / 100) ** 2;
  const build = MathUtils.clamp(Math.sqrt(bmi / BODY_REFERENCE.bmi), 0.65, 1.85);
  const depth = h * 0.105 * build;
  const bevel = h * 0.006;
  return { ...resolved, build, depth, bevel, anchor: new Vector3(0, h * 0.51, depth / 2 + bevel) };
}

/** Añade aristas a altura fija para que una tapa larga no interpole sobre el anclaje. */
function splitAtHeight(geometry: BufferGeometry, height: number): BufferGeometry {
  const source = geometry.attributes.position;
  const positions: number[] = [];
  const emit = (polygon: Vector3[]) => {
    for (let i = 1; i < polygon.length - 1; i++) {
      for (const point of [polygon[0]!, polygon[i]!, polygon[i + 1]!]) positions.push(point.x, point.y, point.z);
    }
  };
  for (let i = 0; i < source.count; i += 3) {
    const triangle = [0, 1, 2].map(offset => new Vector3().fromBufferAttribute(source, i + offset));
    if (Math.min(...triangle.map(p => p.y)) >= height || Math.max(...triangle.map(p => p.y)) <= height) {
      emit(triangle); continue;
    }
    for (const side of [-1, 1]) {
      const polygon: Vector3[] = [];
      const push = (p: Vector3) => {
        if (!polygon.length || polygon[polygon.length - 1]!.distanceToSquared(p) > 1e-16) polygon.push(p);
      };
      for (let edge = 0; edge < 3; edge++) {
        const a = triangle[edge]!, c = triangle[(edge + 1) % 3]!;
        const insideA = side * (a.y - height) >= 0, insideC = side * (c.y - height) >= 0;
        if (insideA) push(a);
        if (insideA !== insideC) push(a.clone().lerp(c, (height - a.y) / (c.y - a.y)));
      }
      if (polygon.length > 2 && polygon[0]!.distanceToSquared(polygon[polygon.length - 1]!) < 1e-16) polygon.pop();
      emit(polygon);
    }
  }
  const result = new BufferGeometry();
  result.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.dispose();
  return result;
}

/** Y del genital → +Z del cuerpo. Rotación rígida: no escala ni modifica la anatomía. */
export function bodyPlacementMatrix(profile?: BodyProfile | null): Matrix4 {
  return new Matrix4().compose(bodyMeasurements(profile).anchor,
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2), new Vector3(1, 1, 1));
}

export function placeAnatomy(group: Group, profile: BodyProfile | null | undefined, enabled: boolean): void {
  group.position.copy(enabled ? bodyMeasurements(profile).anchor : new Vector3());
  group.rotation.set(enabled ? Math.PI / 2 : 0, 0, 0);
  group.updateMatrixWorld(true);
}

/**
 * Una única silueta extrusionada, sin caras ni texturas. A diferencia de piezas
 * translúcidas superpuestas, no oscurece articulaciones ni necesita un modelo externo.
 */
export class HumanBodyReference extends Group {
  private readonly material = new MeshBasicMaterial({
    color: '#818cf8', transparent: true, opacity: 0.24, depthWrite: false,
  });
  private mesh: Mesh<BufferGeometry, MeshBasicMaterial> | null = null;
  private signature = '';

  constructor(profile?: BodyProfile | null) {
    super();
    this.name = 'HumanBodyReference';
    this.updateProfile(profile);
  }

  updateProfile(profile?: BodyProfile | null): void {
    const metrics = bodyMeasurements(profile);
    const signature = `${metrics.heightCm}:${metrics.weightKg}`;
    if (signature === this.signature) return;
    this.signature = signature;
    const h = metrics.heightCm, b = metrics.build;
    const shape = new Shape();
    // Contorno izquierdo desde la coronilla hasta el pie, luego espejo.
    shape.moveTo(0, 1);
    shape.bezierCurveTo(-0.066, 1, -0.068, 0.90, -0.035, 0.88);
    shape.lineTo(-0.035, 0.85);
    shape.quadraticCurveTo(-0.09 * b, 0.84, -0.125 * b, 0.81);
    shape.quadraticCurveTo(-0.15 * b, 0.73, -0.18 * b, 0.57);
    shape.quadraticCurveTo(-0.20 * b, 0.50, -0.18 * b, 0.46);
    shape.quadraticCurveTo(-0.16 * b, 0.44, -0.15 * b, 0.49);
    shape.lineTo(-0.12 * b, 0.67);
    shape.lineTo(-0.10 * b, 0.74);
    shape.quadraticCurveTo(-0.085 * b, 0.66, -0.09 * b, 0.59);
    shape.quadraticCurveTo(-0.12 * b, 0.53, -0.105 * b, 0.47);
    shape.lineTo(-0.087 * b, 0.27);
    shape.lineTo(-0.08 * b, 0.035);
    shape.quadraticCurveTo(-0.125 * b, 0.025, -0.12 * b, 0);
    shape.lineTo(-0.035 * b, 0);
    shape.lineTo(-0.026 * b, 0.25);
    shape.lineTo(-0.014 * b, 0.455);
    shape.quadraticCurveTo(0, 0.475, 0.014 * b, 0.455);
    shape.lineTo(0.026 * b, 0.25);
    shape.lineTo(0.035 * b, 0);
    shape.lineTo(0.12 * b, 0);
    shape.quadraticCurveTo(0.125 * b, 0.025, 0.08 * b, 0.035);
    shape.lineTo(0.087 * b, 0.27);
    shape.lineTo(0.105 * b, 0.47);
    shape.quadraticCurveTo(0.12 * b, 0.53, 0.09 * b, 0.59);
    shape.quadraticCurveTo(0.085 * b, 0.66, 0.10 * b, 0.74);
    shape.lineTo(0.12 * b, 0.67);
    shape.lineTo(0.15 * b, 0.49);
    shape.quadraticCurveTo(0.16 * b, 0.44, 0.18 * b, 0.46);
    shape.quadraticCurveTo(0.20 * b, 0.50, 0.18 * b, 0.57);
    shape.quadraticCurveTo(0.15 * b, 0.73, 0.125 * b, 0.81);
    shape.quadraticCurveTo(0.09 * b, 0.84, 0.035, 0.85);
    shape.lineTo(0.035, 0.88);
    shape.bezierCurveTo(0.068, 0.90, 0.066, 1, 0, 1);
    shape.closePath();
    // Normalizar después del bisel garantiza altura exacta (incluyendo el borde).
    const contour = shape.getPoints(12);
    const samples = [];
    for (let i = 0; i < contour.length - 1; i++) {
      const a = contour[i]!, c = contour[i + 1]!;
      const steps = Math.max(1, Math.ceil(a.distanceTo(c) / 0.012));
      for (let step = 0; step < steps; step++) samples.push(a.clone().lerp(c, step / steps));
    }
    let geometry: BufferGeometry = new ExtrudeGeometry(new Shape(samples), {
      depth: metrics.depth / h, steps: 1, curveSegments: 12,
      bevelEnabled: true, bevelThickness: metrics.bevel / h,
      bevelSize: metrics.bevel / h, bevelSegments: 2,
    });
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const minY = bounds.min.y, height = bounds.max.y - minY;
    geometry.translate(0, -minY, -metrics.depth / h / 2);
    geometry.scale(h, h / height, h);
    geometry = splitAtHeight(splitAtHeight(geometry, h * 0.46), h * 0.58);
    // Grosor variable: cuello estrecho, cráneo redondeado, torso y piernas.
    // Mantener una zona púbica plana conserva el anclaje en el frente exacto.
    const depths = [
      [0, 0.65], [0.025, 0.95], [0.06, 0.35], [0.18, 0.55], [0.28, 0.40],
      [0.4, 0.72], [0.46, 1], [0.58, 1], [0.65, 0.83], [0.76, 1],
      [0.82, 0.7], [0.855, 0.32], [0.89, 0.66], [0.94, 0.94], [0.975, 0.70], [1, 0.08],
    ];
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const y = MathUtils.clamp(position.getY(i) / h, 0, 1);
      const index = Math.min(depths.length - 2, Math.max(0, depths.findIndex(point => point[0]! >= y) - 1));
      const a = depths[index]!, c = depths[index + 1]!;
      const blend = MathUtils.smoothstep(y, a[0]!, c[0]!);
      position.setZ(i, position.getZ(i) * MathUtils.lerp(a[1]!, c[1]!, blend));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    this.mesh?.geometry.dispose();
    if (this.mesh) this.remove(this.mesh);
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'BodySilhouette';
    this.mesh.renderOrder = -2;
    this.add(this.mesh);
    this.userData.profile = { heightCm: metrics.heightCm, weightKg: metrics.weightKg };
  }

  setColor(color: string, opacity = 0.24): void {
    this.material.color.set(color);
    this.material.opacity = opacity;
  }

  getBounds(): Box3 { this.updateMatrixWorld(true); return new Box3().setFromObject(this); }

  dispose(): void {
    this.mesh?.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
    this.clear();
  }
}

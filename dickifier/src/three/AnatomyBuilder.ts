import { Box3, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import type { DickifierModel } from '../types/dickifier';
import { updateTissueColors } from './Materials';

const RADIAL = 48;
const RING_VERTICES = RADIAL + 1;
const SHAFT_RINGS = 64;
const HEAD_RINGS = 48;
const smooth = (a: number, b: number, x: number) => MathUtils.smoothstep(x, a, b);
const gauss = (x: number, width: number) => Math.exp(-((x / width) ** 2));
const ANGLES = Array.from({ length: RADIAL }, (_, j) => {
  const theta = j / RADIAL * Math.PI * 2 + Math.PI / 2;
  return {
    theta, cos: Math.cos(theta), sin: Math.sin(theta),
    ventral: gauss(Math.atan2(Math.sin(theta - Math.PI / 2), Math.cos(theta - Math.PI / 2)), 0.22),
  };
});

export interface AnatomyGeometry {
  body: BufferGeometry;
  foreskin: BufferGeometry | null;
  bounds: Box3;
}

export const anatomyGeometryKey = (model: DickifierModel): string => JSON.stringify([
  model.dimensions, model.curvature, model.glans, model.foreskin,
  model.skin.customVeinTexture ? 'custom-normal' : [model.skin.veinIntensity, model.skin.veinBlur],
]);

/** Una unidad = un centímetro. La superficie principal no une primitivas separadas. */
export class AnatomyBuilder {
  createSpine(model: DickifierModel): CatmullRomCurve3 {
    const { length } = model.dimensions;
    const { direction, degrees, erectionAngle } = model.curvature;
    const angle = direction === 'straight' ? 0 : MathUtils.degToRad(degrees);
    const bend = direction === 'left' ? new Vector3(-1, 0, 0)
      : direction === 'right' ? new Vector3(1, 0, 0)
        : direction === 'up' ? new Vector3(0, 0, -1) : new Vector3(0, 0, 1);
    const points: Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const y = angle < 1e-6 ? length * t : length * Math.sin(angle * t) / angle;
      const deviation = angle < 1e-6 ? 0 : length * (1 - Math.cos(angle * t)) / angle;
      points.push(bend.clone().multiplyScalar(deviation).add(new Vector3(0, y, 0))
        .applyAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(90 - erectionAngle)));
    }
    return new CatmullRomCurve3(points, false, 'centripetal');
  }

  build(model: DickifierModel): AnatomyGeometry {
    const spine = this.createSpine(model);
    const start = 1 - model.glans.length;
    const baseRadius = model.dimensions.girth / (2 * Math.PI);
    const { length: totalLength, taperBottom, taperBottomHeight, taperTop, taperTopHeight } = model.dimensions;
    const { length: headLength, width: headWidth, coronaFlare, tilt, urethraDepth, urethraWidth, urethraSpread } = model.glans;
    const { veinIntensity, veinBlur } = model.skin;
    const { isCircumcised } = model.foreskin;
    const headTilt = Math.sin(MathUtils.degToRad(tilt)) * totalLength * headLength * 0.5;
    const veinDenominator = 0.008 + veinBlur * 0.065;
    const dentWidth = baseRadius * (0.025 + urethraWidth * 0.13);
    const dentSpread = baseRadius * (0.16 + urethraSpread * 0.45);
    const point = (t: number): Vector3 => {
      const center = spine.getPointAt(Math.min(1, t));
      const tangent = spine.getTangentAt(Math.min(1, t));
      if (t > 1) center.addScaledVector(tangent, (t - 1) * totalLength);
      const head = Math.max(0, (t - start) / (1 - start));
      // Flexión apical gradual; no se rota una esfera rígida sobre un cuello.
      const right = new Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
      const front = right.clone().cross(tangent).normalize();
      return center.addScaledVector(front, headTilt * head * head);
    };
    const shaftRadius = (t: number): number => {
      const lower = 1 + taperBottom * 0.38 * (1 - smooth(0, taperBottomHeight, t));
      const upper = 1 + taperTop * 0.3 * smooth(Math.min(taperTopHeight, 0.999), 1, t);
      return baseRadius * lower * upper;
    };
    const radius = (t: number): number => {
      if (t <= start) return shaftRadius(t) * (1 - 0.1 * smooth(start - 0.045, start, t));
      const s = (t - start) / (1 - start);
      const neck = shaftRadius(start) * 0.9;
      const crest = shaftRadius(start) * headWidth * (1.03 + coronaFlare * 0.28);
      if (s < 0.14) return MathUtils.lerp(neck, crest, smooth(0, 0.14, s));
      const q = Math.min(1, (s - 0.14) / 0.86);
      return crest * Math.sqrt(Math.max(0, 1 - q * q));
    };

    interface Ring { t: number; padding: number; mucosa: number; }
    const bodyRings: Ring[] = [];
    for (let i = 0; i <= SHAFT_RINGS; i++) {
      const t = start * i / SHAFT_RINGS;
      bodyRings.push({ t, padding: 0, mucosa: 0 });
    }
    for (let i = 1; i < HEAD_RINGS; i++) {
      // Concentrar anillos cerca de la punta para resolver la hendidura.
      const s = 1 - (1 - i / HEAD_RINGS) ** 1.5;
      bodyRings.push({ t: start + (1 - start) * s, padding: 0, mucosa: smooth(0, 0.1, s) });
    }

    const makeSurface = (rings: Ring[], cover: boolean): BufferGeometry => {
      const positions: number[] = [];
      const uv: number[] = [];
      const tissue: number[] = [];
      const indices: number[] = [];
      const center = new Vector3(), tangent = new Vector3(), right = new Vector3(), front = new Vector3();
      for (let row = 0; row < rings.length; row++) {
        const ring = rings[row]!;
        center.copy(point(ring.t));
        tangent.copy(point(ring.t + 0.0001)).sub(point(Math.max(0, ring.t - 0.0001))).normalize();
        right.set(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
        front.crossVectors(right, tangent).normalize();
        const s = Math.max(0, (ring.t - start) / (1 - start));
        const ringRadius = cover ? Math.max(radius(ring.t), baseRadius * 0.1) + ring.padding : radius(ring.t);
        const shaftMask = 1 - smooth(start - 0.04, start + 0.03, ring.t);
        const veinAmplitude = model.skin.customVeinTexture ? 0 : baseRadius * veinIntensity * 0.014 * shaftMask;
        const veinPhase = ring.t * 13 + Math.sin(ring.t * 9);
        const dentAmplitude = cover ? 0 : baseRadius * 0.16 * urethraDepth * smooth(0.85, 1, s);
        const scar = !cover && isCircumcised ? gauss(ring.t - (start - 0.025), 0.009) * 0.6 : 0;
        for (let j = 0; j <= RADIAL; j++) {
          const angular = ANGLES[j % RADIAL]!;
          // Canal ventral y venas suaves, periódicas: sin costura angular.
          const veinWave = veinAmplitude ? Math.sin(angular.theta * 3 + veinPhase) : 0;
          const vein = veinAmplitude ? Math.exp(-(veinWave ** 2) / veinDenominator) : 0;
          const r = ringRadius * (1 - angular.ventral * 0.035 * shaftMask) + veinAmplitude * vein;
          const x = angular.cos * r * 1.04;
          const z = angular.sin * r / 1.04;
          const dent = dentAmplitude ? dentAmplitude * gauss(x, dentWidth) * gauss(z, dentSpread) : 0;
          positions.push(center.x + right.x * x + front.x * z - tangent.x * dent,
            center.y + right.y * x + front.y * z - tangent.y * dent,
            center.z + right.z * x + front.z * z - tangent.z * dent);
          // U=0/1 ventral, U=.5 dorsal. V recorre únicamente base→cuello del tronco.
          uv.push(j / RADIAL, Math.min(1, ring.t / start));
          tissue.push(ring.mucosa, scar);
        }
        if (row > 0) {
          for (let j = 0; j < RADIAL; j++) {
            const a = (row - 1) * RING_VERTICES + j;
            const c = a + 1;
            const b = row * RING_VERTICES + j;
            const d = b + 1;
            indices.push(a, b, c, b, d, c);
          }
        }
      }
      if (!cover) {
        const bottom = positions.length / 3;
        const base = point(0);
        positions.push(base.x, base.y, base.z);
        uv.push(0.5, 0); tissue.push(0, 0);
        const top = bottom + 1;
        const tip = point(1).addScaledVector(spine.getTangentAt(1), -baseRadius * 0.16 * urethraDepth);
        positions.push(tip.x, tip.y, tip.z);
        uv.push(0.5, 1); tissue.push(1, 0);
        for (let j = 0; j < RADIAL; j++) {
          const next = j + 1;
          indices.push(bottom, j, next);
          indices.push((rings.length - 1) * RING_VERTICES + j, top, (rings.length - 1) * RING_VERTICES + next);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      geometry.setAttribute('tissue', new Float32BufferAttribute(tissue, 2));
      geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.length), 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const normals = geometry.getAttribute('normal'), seamNormal = new Vector3();
      for (let row = 0; row < rings.length; row++) {
        const first = row * RING_VERTICES, last = first + RADIAL;
        seamNormal.set(normals.getX(first) + normals.getX(last), normals.getY(first) + normals.getY(last), normals.getZ(first) + normals.getZ(last)).normalize();
        normals.setXYZ(first, seamNormal.x, seamNormal.y, seamNormal.z);
        normals.setXYZ(last, seamNormal.x, seamNormal.y, seamNormal.z);
      }
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      updateTissueColors(geometry, model.skin);
      return geometry;
    };

    const body = makeSurface(bodyRings, false);
    let foreskin: BufferGeometry | null = null;
    if (!model.foreskin.isCircumcised) {
      const coverage = model.foreskin.coverage;
      const from = start - 0.075;
      const end = start + (1 - start) * (0.035 + coverage * 0.995);
      const rings: Ring[] = [];
      for (let i = 0; i <= 32; i++) {
        const f = i / 32;
        rings.push({ t: MathUtils.lerp(from, end, f), padding: baseRadius * (0.012 + 0.025 * Math.sin(f * Math.PI / 2)), mucosa: 0 });
      }
      // Borde enrollado e interior breve: no es un cilindro abierto de grosor cero.
      rings.push({ t: end + 0.001, padding: baseRadius * 0.017, mucosa: 0.12 });
      rings.push({ t: end - 0.006, padding: baseRadius * 0.006, mucosa: 0.2 });
      foreskin = makeSurface(rings, true);
    }
    const bounds = body.boundingBox!.clone();
    if (foreskin) bounds.union(foreskin.boundingBox!);
    return { body, foreskin, bounds };
  }
}

import { Box3, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import type { DickifierModel } from '../types/dickifier';
import { updateTissueColors } from './Materials';
import { DEFAULT_ANATOMY } from '../config/anatomy';

const RADIAL = 48;
const RING_VERTICES = RADIAL + 1;
const SHAFT_RINGS = 64;
const HEAD_RINGS = 48;
const FORESKIN_RINGS = 64;
export const GLANS_ASYMMETRY = -0.25;
const smooth = (a: number, b: number, x: number) => MathUtils.smoothstep(x, a, b);
const gauss = (x: number, width: number) => Math.exp(-((x / width) ** 2));
const UP = new Vector3(0, 1, 0);
const X_AXIS = new Vector3(1, 0, 0);
const ANGLES = Array.from({ length: RADIAL }, (_, j) => {
  const theta = j / RADIAL * Math.PI * 2 + Math.PI / 2;
  const ventralDelta = Math.atan2(Math.sin(theta - Math.PI / 2), Math.cos(theta - Math.PI / 2));
  return {
    theta, cos: Math.cos(theta), sin: Math.sin(theta),
    ventral: gauss(ventralDelta, 0.28),
    frenulum: gauss(ventralDelta, 0.22),
    dorsal: (1 - Math.sin(theta)) / 2,
  };
});

export interface AnatomyGeometry {
  body: BufferGeometry;
  foreskin: BufferGeometry | null;
  bounds: Box3;
  spine?: CatmullRomCurve3;
}

export const anatomyGeometryKey = (model: DickifierModel): string => JSON.stringify([
  model.dimensions, model.curvature, { ...model.glans, tilt: 0 }, model.foreskin,
  model.skin.organicNoise ?? DEFAULT_ANATOMY.skin.organicNoise,
  model.skin.customVeinTexture ? 'custom-normal' : [model.skin.veinIntensity, model.skin.veinBlur],
]);

/** Una unidad = un centímetro. La superficie principal no une primitivas separadas. */
export class AnatomyBuilder {
  createSpine(model: DickifierModel): CatmullRomCurve3 {
    const { length } = model.dimensions;
    const { direction, degrees, erectionAngle, curveOrigin = 0.1 } = model.curvature;
    const angle = direction === 'straight' ? 0 : MathUtils.degToRad(degrees);
    const bend = direction === 'left' ? new Vector3(-1, 0, 0)
      : direction === 'right' ? new Vector3(1, 0, 0)
        : direction === 'up' ? new Vector3(0, 0, -1) : new Vector3(0, 0, 1);
    const points: Vector3[] = [new Vector3()];
    const center = new Vector3();
    const samples = 64;
    const erection = MathUtils.degToRad(90 - erectionAngle);
    const origin = MathUtils.clamp(curveOrigin, 0.03, 0.85);
    const transitionWidth = 0.18;
    const startT = origin;
    const endT = Math.min(1.0, origin + transitionWidth);

    for (let i = 1; i <= samples; i++) {
      const t = (i - 0.5) / samples;
      // La desviación comienza a partir de startT; por debajo permanece recta
      const factor = smooth(startT, endT, t);
      const progress = Math.max(0, (t - startT) / (1 - startT || 1));
      const turn = angle * progress * factor;
      const tangent = bend.clone().multiplyScalar(Math.sin(turn)).setY(Math.cos(turn));

      // El ángulo de erección también se modula a partir del origen seleccionado
      tangent.applyAxisAngle(X_AXIS, erection * factor);
      center.addScaledVector(tangent, length / samples);
      points.push(center.clone());
    }
    const curve = new CatmullRomCurve3(points, false, 'centripetal');
    const scale = length / curve.getLength();
    points.forEach((point) => point.multiplyScalar(scale));
    curve.updateArcLengths();
    return curve;
  }

  build(model: DickifierModel): AnatomyGeometry {
    const spine = this.createSpine(model);
    const start = 1 - model.glans.length;
    const baseRadius = model.dimensions.girth / (2 * Math.PI);
    const { length: totalLength, taperBottom, taperBottomHeight, taperTop, taperTopHeight } = model.dimensions;
    const { length: headLength, width: headWidth, coronaFlare, urethraDepth, urethraWidth, urethraSpread } = model.glans;
    const headWidthX = model.glans.widthX ?? DEFAULT_ANATOMY.glans.widthX;
    const headWidthY = model.glans.widthY ?? DEFAULT_ANATOMY.glans.widthY;
    const { veinIntensity, veinBlur } = model.skin;
    const coronaSlope = model.glans.coronaSlope ?? DEFAULT_ANATOMY.glans.coronaSlope;
    const frenulum = model.glans.frenulum ?? DEFAULT_ANATOMY.glans.frenulum;
    const urethraRidge = model.glans.urethraRidge ?? DEFAULT_ANATOMY.glans.urethraRidge;
    const organicNoise = model.skin.organicNoise ?? DEFAULT_ANATOMY.skin.organicNoise;
    const customVeins = !!model.skin.customVeinTexture;
    const { isCircumcised } = model.foreskin;
    const referenceBend = GLANS_ASYMMETRY * totalLength * headLength;
    const veinDenominator = 0.008 + veinBlur * 0.065;
    const dentWidth = baseRadius * (0.025 + urethraWidth * 0.13);
    const dentSpread = baseRadius * (0.16 + urethraSpread * 0.45);
    const meatusStart = 0.84 - urethraSpread * 0.08;
    const point = (t: number): Vector3 => {
      const center = spine.getPointAt(Math.min(1, t));
      const tangent = spine.getTangentAt(Math.min(1, t));
      if (t > 1) center.addScaledVector(tangent, (t - 1) * totalLength);
      // Asimetría local fija: conserva la figura de referencia sin rotar la pieza.
      const head = Math.max(0, (t - start) / (1 - start));
      const right = X_AXIS.clone().addScaledVector(tangent, -tangent.x).normalize();
      const front = right.clone().cross(tangent).normalize();
      return center.addScaledVector(front, referenceBend * head * head);
    };
    const shaftRadius = (t: number): number => {
      const lower = 1 + taperBottom * 0.38 * (1 - smooth(0, taperBottomHeight, t));
      const upper = 1 + taperTop * 0.3 * smooth(Math.min(taperTopHeight, 0.999), 1, t);
      return baseRadius * lower * upper;
    };
    const radius = (t: number, angular: typeof ANGLES[number], cover: boolean = false): number => {
      // La piel se apoya sobre la misma corona; solo suaviza el surco proximal.
      const crestRadius = shaftRadius(start) * headWidth * (1.025 + coronaFlare * 0.25);
      const neckRadius = cover
        ? shaftRadius(start) * 0.975
        : shaftRadius(start) * 0.92;

      if (t <= start) {
        const sulcusDip = (cover ? 0.025 : 0.08) * smooth(start - 0.08, start - 0.01, t);
        return shaftRadius(t) * (1 - sulcusDip);
      }

      const s = (t - start) / (1 - start);
      // El hombro conserva grosor axial también en el lado dorsal con caída máxima.
      const crestAt = 0.34 + 0.04 * coronaSlope * angular.sin;
      // La corona se interrumpe ventralmente: el frenillo une el cuello con la mucosa entre sus dos hombros.
      const ventralNotch = angular.ventral * (0.42 + 0.28 * frenulum) * (1 - smooth(0.3, 0.7, s));
      const localCrest = MathUtils.lerp(crestRadius, neckRadius * 1.01, ventralNotch);

      if (s < crestAt) {
        const u = s / crestAt;
        const rounded = u * u * u * (10 + u * (-15 + 6 * u));
        // Igualar pendiente Y curvatura con el casquete elíptico distal.
        // Una simple smoothstep concentra la curvatura en un labio estrecho.
        const crestCurvature = -localCrest / ((1 - crestAt) ** 2);
        const shoulder = 0.5 * crestCurvature * crestAt * crestAt * u ** 3 * (1 - u) ** 2;
        return MathUtils.lerp(neckRadius, localCrest, rounded) + shoulder;
      }
      const q = Math.min(1, (s - crestAt) / (1 - crestAt));
      return localCrest * Math.sqrt(Math.max(0, 1 - q * q));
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
      const position = new Vector3();
      for (let row = 0; row < rings.length; row++) {
        const ring = rings[row]!;
        center.copy(point(ring.t));
        tangent.copy(point(ring.t + 0.0001)).sub(point(Math.max(0, ring.t - 0.0001))).normalize();
        if (ring.t === 0) tangent.copy(UP);
        right.set(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
        front.crossVectors(right, tangent).normalize();
        const s = Math.max(0, (ring.t - start) / (1 - start));
        const shaftMask = 1 - smooth(start - 0.06, start, ring.t);
        const widthMask = smooth(start - 0.06, start, ring.t);
        const widthX = MathUtils.lerp(1, headWidthX, widthMask);
        const widthY = MathUtils.lerp(1, headWidthY, widthMask);
        const veinAmplitude = customVeins ? 0 : baseRadius * veinIntensity * 0.014 * shaftMask;
        const veinPhase = ring.t * 13 + Math.sin(ring.t * 9);
        const dentAmplitude = cover ? 0 : baseRadius * 0.16 * urethraDepth * smooth(0.85, 1, s);
        const scar = !cover && isCircumcised ? gauss(ring.t - (start - 0.025), 0.009) * 0.6 : 0;
        const signedHead = (ring.t - start) / headLength;
        // Trasladar juntos cuello y cresta, no comprimir sus anillos contra
        // una gaussiana. La anchura proximal limita la derivada a < 1 incluso
        // con coronaSlope=1; el recorrido axial no se invierte ni forma un filo.
        const coronalEnvelope = smooth(-1.5, -0.2, signedHead)
          * (1 - smooth(0.4, 1, signedHead));
        // El extremo del frenillo y el inicio del meato comparten la misma transición.
        const meatalTransition = smooth(meatusStart - 0.06, meatusStart + 0.06, s);
        const frenulumMask = smooth(start - 0.1, start - 0.02, ring.t) * (1 - meatalTransition);
        for (let j = 0; j <= RADIAL; j++) {
          const angular = ANGLES[j % RADIAL]!;
          let ringRadius = radius(ring.t, angular, cover);
          if (cover) ringRadius = Math.max(ringRadius, baseRadius * 0.1) + ring.padding;
          const veinWave = veinAmplitude ? Math.sin(angular.theta * 3 + veinPhase) : 0;
          const vein = veinAmplitude ? Math.exp(-(veinWave ** 2) / veinDenominator) : 0;
          // +Z sigue siendo ventral para conservar la orientación de UV y del diseñador vascular.
          const urethralTube = baseRadius * (0.08 + 0.12 * urethraRidge) * angular.ventral * shaftMask;
          const frenularGroove = baseRadius * 0.18 * frenulum * angular.frenulum * frenulumMask
            * (0.42 + 0.58 * gauss(signedHead - 0.22, 0.38));
          const noise =
            Math.sin(3 * angular.theta + ring.t * 17.5) * Math.cos(2 * angular.theta - ring.t * 11.3) * 0.52 +
            Math.sin(5 * angular.theta - ring.t * 29.0 + 1.2) * Math.cos(4 * angular.theta + ring.t * 19.0) * 0.28 +
            Math.cos(7 * angular.theta + ring.t * 41.0) * 0.20;
          const organic = baseRadius * 0.065 * organicNoise * noise * (0.25 + 0.75 * shaftMask);
          // El control del frenillo profundiza el surco ventral sin elevar una cresta.
          const surfaceRadius = ringRadius + veinAmplitude * vein + urethralTube - frenularGroove + organic;
          const surfaceX = angular.cos * surfaceRadius * 1.04;
          const ventralMeatus = cover ? 0 : meatalTransition * smooth(0, 0.6, angular.sin);
          // Hendidura ventral con labios laterales: nace al terminar el frenillo y alcanza el ápice.
          const cleft = baseRadius * 0.14 * urethraDepth * ventralMeatus * gauss(surfaceX, dentWidth);
          const lips = baseRadius * 0.035 * urethraDepth * ventralMeatus
            * (gauss(surfaceX - dentWidth * 1.7, dentWidth * 0.65)
              + gauss(surfaceX + dentWidth * 1.7, dentWidth * 0.65));
          const r = surfaceRadius - cleft + lips;
          let x = angular.cos * r * 1.04;
          let z = angular.sin * r / 1.04;
          const dent = dentAmplitude ? dentAmplitude * gauss(x, dentWidth) * gauss(z, dentSpread) : 0;
          // Sección local X/Y: Three usa Z para la cara ventral y Y para la longitud.
          // Escalar después del meato conserva sus detalles y no cambia la longitud.
          x *= widthX;
          z *= widthY;
          // El mismo desplazamiento para piel y mucosa evita intersecciones.
          const coronalDrop = totalLength * headLength * coronalEnvelope
            * (-(0.12 + 0.55 * coronaSlope) * (0.15 + 0.85 * angular.dorsal)
              + 0.18 * frenulum * angular.ventral);
          const axial = coronalDrop - dent;
          let verticalOffset = right.y * x + front.y * z + tangent.y * axial;
          // Solo limita extremos incompatibles del editor: no elevar toda la anatomía ni inclinar su disco basal.
          if (center.y > 0 && verticalOffset < -center.y * 0.75) {
            verticalOffset = -center.y * (0.75 + 0.25 * Math.tanh((-verticalOffset / center.y - 0.75) / 0.25));
          }
          position.set(center.x + right.x * x + front.x * z + tangent.x * axial,
            ring.t === 0 ? 0 : center.y + verticalOffset,
            center.z + right.z * x + front.z * z + tangent.z * axial);
          positions.push(position.x, position.y, position.z);
          // U=0/1 ventral, U=.5 dorsal. V recorre únicamente base→cuello del tronco.
          uv.push(j / RADIAL, Math.min(1, ring.t / start));
          tissue.push(cover ? ring.mucosa : Math.max(ring.mucosa, frenulum * 0.65 * angular.frenulum * frenulumMask), scar);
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
      for (let i = 0; i <= FORESKIN_RINGS; i++) {
        const f = i / FORESKIN_RINGS;
        // Lámina fina sobre la cresta, algo más llena cerca del borde libre.
        const tissueThickness = baseRadius * (0.024 + 0.018 * smooth(0.72, 1, f));
        rings.push({
          t: MathUtils.lerp(from, end, f),
          padding: tissueThickness,
          mucosa: 0,
        });
      }
      // Borde enrollado (acrobistia)
      rings.push({ t: end + 0.001, padding: baseRadius * 0.032, mucosa: 0.12 });
      rings.push({ t: end - 0.006, padding: baseRadius * 0.016, mucosa: 0.2 });
      foreskin = makeSurface(rings, true);
    }
    const bounds = body.boundingBox!.clone();
    if (foreskin) bounds.union(foreskin.boundingBox!);
    return { body, foreskin, bounds, spine };
  }
}

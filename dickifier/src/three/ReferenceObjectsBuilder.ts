import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Material, Mesh,
  MeshStandardMaterial, Object3D, SphereGeometry, Texture, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type ReferenceType = 'none' | 'can' | 'phone' | 'card' | 'tennis';
export type ReferenceKind = Exclude<ReferenceType, 'none'>;

function roundedBox(width: number, height: number, depth: number, radius: number): RoundedBoxGeometry {
  const geometry = new RoundedBoxGeometry(width, height, depth, 3, radius);
  geometry.computeBoundingBox();
  const actual = geometry.boundingBox!.getSize(new Vector3());
  // La discretización de las esquinas puede no muestrear el extremo analítico.
  geometry.scale(width / actual.x, height / actual.y, depth / actual.z);
  return geometry;
}

/** Dimensiones del objeto ilustrado (X ancho, Y alto, Z fondo), todas en cm. */
export const REFERENCE_OBJECTS = {
  can: {
    name: 'Lata de refresco · 330 ml', size: [6.6, 11.5, 6.6],
    description: '11,5 cm × Ø6,6 cm. Redondeo visual del formato Crown de 115,2 × Ø66 mm; otros formatos de lata varían.',
    source: 'https://www.crowncork.com/beverage-packaging/products/beverage-cans/113oz-330ml-standard',
  },
  phone: {
    name: 'Smartphone · 6,1 pulgadas', size: [7.15, 14.7, 0.8],
    description: '14,7 × 7,15 × 0,8 cm, aproximación estilizada de un iPhone 13 (14,67 × 7,15 × 0,765 cm). La diagonal de pantalla no determina las dimensiones exteriores.',
    source: 'https://support.apple.com/en-us/111872',
  },
  card: {
    name: 'Tarjeta bancaria · ID-1', size: [8.56, 5.398, 0.076],
    description: '8,56 × 5,398 × 0,076 cm nominales, formato ISO/IEC 7810 ID-1. Se corrigen los redondeos 5,39 cm y 0,1 cm para mantener la escala.',
    source: 'https://en.wikipedia.org/wiki/ISO_7810',
  },
  tennis: {
    name: 'Pelota de tenis', size: [6.7, 6.7, 6.7],
    description: 'Ø6,7 cm representados; dentro del rango ITF de 6,54–6,86 cm para pelotas estándar tipo 2.',
    source: 'https://www.world.tennis/media/7221/2026-rules-of-tennis-english.pdf',
  },
} as const;

/** Solo para árboles con recursos propios: evita liberar dos veces materiales compartidos. */
export function disposeReference(group: Group): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  group.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  textures.forEach((texture) => texture.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  group.removeFromParent();
  group.clear();
}

export class ReferenceObjectsBuilder {
  current: Group | null = null;

  create(type: ReferenceKind): Group {
    const group = new Group();
    group.name = REFERENCE_OBJECTS[type].name;
    group.userData = { type: 'referenceObject', name: group.name, referenceType: type, dimensionsCm: [...REFERENCE_OBJECTS[type].size] };
    const add = (geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    if (type === 'can') {
      const aluminum = new MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 });
      add(new CylinderGeometry(3.3, 3.3, 10.7, 64), aluminum, 0, 5.55, 0);
      add(new CylinderGeometry(2.94, 3.3, 0.55, 64), aluminum, 0, 11.025, 0);
      for (const y of [0.18, 11.32]) {
        const rim = add(new TorusGeometry(3.12, 0.18, 12, 64), aluminum, 0, y, 0);
        rim.rotation.x = Math.PI / 2;
      }
      add(new CylinderGeometry(2.96, 2.96, 0.08, 64), aluminum, 0, 11.27, 0);
      const tab = add(new TorusGeometry(0.45, 0.11, 8, 32), aluminum, 0, 11.38, -0.3);
      tab.rotation.x = Math.PI / 2;
      tab.scale.x = 0.65;
    } else if (type === 'phone') {
      const metal = new MeshStandardMaterial({ color: '#7b8ca5', metalness: 0.7, roughness: 0.3 });
      const glass = new MeshStandardMaterial({ color: '#0c172b', metalness: 0.25, roughness: 0.18 });
      add(roundedBox(7.15, 14.7, 0.78, 0.3), metal, 0, 7.35, 0);
      add(roundedBox(6.65, 14.1, 0.02, 0.009), glass, 0, 7.35, 0.39);
      add(roundedBox(2.6, 2.7, 0.02, 0.009), metal, -1.8, 12.6, -0.39);
      for (const [x, y] of [[-2.3, 13.2], [-1.4, 12.2]]) {
        const lens = add(new CylinderGeometry(0.43, 0.43, 0.02, 24), glass, x!, y!, -0.39);
        lens.rotation.x = Math.PI / 2;
      }
    } else if (type === 'card') {
      const plastic = new MeshStandardMaterial({ color: '#4651a3', metalness: 0.15, roughness: 0.5 });
      const gold = new MeshStandardMaterial({ color: '#d5b774', metalness: 0.7, roughness: 0.3 });
      add(roundedBox(8.56, 5.398, 0.074, 0.03), plastic, 0, 2.699, -0.001);
      add(new BoxGeometry(1.1, 0.85, 0.002), gold, -2.3, 2.9, 0.037);
      add(new BoxGeometry(4.6, 0.08, 0.002), gold, -0.5, 1.2, 0.037);
    } else {
      const felt = new MeshStandardMaterial({ color: '#c4e747', roughness: 0.95, metalness: 0 });
      const ball = add(new SphereGeometry(3.35, 64, 40), felt, 0, 3.35, 0);
      // Una costura coloreada en los mismos vértices, sin engordar el diámetro.
      const positions = ball.geometry.getAttribute('position');
      const colors = new Float32Array(positions.count * 3);
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        const seam = Math.abs(y - 1.3 * Math.sin(Math.atan2(z, x) * 2)) < 0.1;
        colors.set(seam ? [0.95, 0.97, 0.8] : [1, 1, 1], i * 3);
      }
      // BufferAttribute sin cargar texturas remotas.
      ball.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      felt.vertexColors = true;
    }
    return group;
  }

  addTo(parent: Object3D, type: ReferenceType): Group | null {
    this.remove();
    this.current = type === 'none' ? null : this.create(type);
    if (this.current) parent.add(this.current);
    return this.current;
  }

  remove(): void { if (this.current) disposeReference(this.current); this.current = null; }
  dispose(): void { this.remove(); }
}

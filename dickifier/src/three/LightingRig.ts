import {
  Box3, DirectionalLight, Group, HemisphereLight, Mesh, PlaneGeometry, ShadowMaterial, Vector3,
} from 'three';

export class LightingRig extends Group {
  readonly key = new DirectionalLight('#fff3e8', 3.6);
  readonly rim = new DirectionalLight('#93c5fd', 2.8);
  readonly fill = new HemisphereLight('#ffe7d6', '#1e293b', 1.15);
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>;

  constructor() {
    super();
    this.key.name = 'KeyLight';
    this.key.position.set(10, 25, 16);
    this.key.target.position.set(0, 9, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, { left: -32, right: 32, top: 36, bottom: -32, near: 0.5, far: 100 });
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.normalBias = 0.035;
    this.key.shadow.bias = -0.0002;
    this.rim.name = 'RimLight';
    this.rim.position.set(-12, 18, -14);
    this.rim.target.position.set(0, 10, 0);
    this.floor = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({
      opacity: 0.30, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    this.floor.name = 'ShadowPlane';
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = 0;
    this.floor.receiveShadow = true;
    this.add(this.key, this.key.target, this.rim, this.rim.target, this.fill, this.floor);
  }

  fitBounds(bounds: Box3): void {
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const radius = Math.max(20, size.length() * 0.65);
    this.key.target.position.copy(center);
    this.key.position.copy(center).add(new Vector3(0.65, 1.05, 0.78).multiplyScalar(radius));
    this.rim.target.position.copy(center);
    this.rim.position.copy(center).add(new Vector3(-0.7, 0.85, -0.75).multiplyScalar(radius));
    const halfW = Math.max(16, size.x * 0.62);
    const halfH = Math.max(16, Math.max(size.y, size.z) * 0.85);
    Object.assign(this.key.shadow.camera, {
      left: -halfW,
      right: halfW,
      top: halfH,
      bottom: -halfH,
      near: 0.5,
      far: radius * 4.5,
    });
    this.key.shadow.camera.updateProjectionMatrix();
    const floorSize = Math.max(120, size.x * 1.6, size.z * 1.6);
    this.floor.scale.set(floorSize / 120, floorSize / 120, 1);
    this.floor.position.x = center.x;
    this.floor.position.z = center.z;
  }

  setTheme(theme: 'dark' | 'light'): void {
    if (theme === 'light') {
      this.key.color.set('#ffffff');
      this.key.intensity = 3.1;
      this.rim.color.set('#bfdbfe');
      this.rim.intensity = 2.1;
      this.fill.color.set('#ffffff');
      this.fill.groundColor.set('#64748b');
      this.fill.intensity = 1.35;
      this.floor.material.opacity = 0.18;
    } else {
      this.key.color.set('#fff3e8');
      this.key.intensity = 3.6;
      this.rim.color.set('#93c5fd');
      this.rim.intensity = 2.8;
      this.fill.color.set('#ffe7d6');
      this.fill.groundColor.set('#1e293b');
      this.fill.intensity = 1.15;
      this.floor.material.opacity = 0.30;
    }
  }

  dispose(): void {
    this.key.dispose();
    this.rim.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.clear();
  }
}

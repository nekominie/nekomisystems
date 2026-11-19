import {
  Box3, DirectionalLight, Group, HemisphereLight, Mesh, PlaneGeometry, ShadowMaterial, Vector3,
} from 'three';

export class LightingRig extends Group {
  readonly key = new DirectionalLight('#fff1e5', 3.2);
  readonly rim = new DirectionalLight('#c7d9ff', 2.4);
  readonly fill = new HemisphereLight('#ffe3d0', '#455572', 2.1);
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>;

  constructor() {
    super();
    this.key.name = 'KeyLight';
    this.key.position.set(10, 25, 16);
    this.key.target.position.set(0, 9, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, { left: -32, right: 32, top: 36, bottom: -32, near: 0.1, far: 100 });
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.normalBias = 0.035;
    this.key.shadow.bias = -0.0002;
    this.rim.name = 'RimLight';
    this.rim.position.set(-12, 18, -14);
    this.rim.target.position.set(0, 10, 0);
    this.floor = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({
      opacity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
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
    this.key.position.copy(center).add(new Vector3(0.5, 1.2, 0.8).multiplyScalar(radius));
    this.rim.target.position.copy(center);
    this.rim.position.copy(center).add(new Vector3(-0.6, 0.8, -0.7).multiplyScalar(radius));
    Object.assign(this.key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, far: radius * 5 });
    this.key.shadow.camera.updateProjectionMatrix();
    const floorSize = Math.max(120, size.x * 1.6, size.z * 1.6);
    this.floor.scale.set(floorSize / 120, floorSize / 120, 1);
    this.floor.position.x = center.x;
    this.floor.position.z = center.z;
  }

  dispose(): void {
    this.key.dispose();
    this.rim.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.clear();
  }
}

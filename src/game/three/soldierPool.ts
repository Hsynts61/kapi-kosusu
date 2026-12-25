import * as THREE from "three";

export interface SoldierPose {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  leanZ: number;
  stridePhase: number;
  hasWeapon: boolean;
}

/**
 * High-performance InstancedMesh 3D Articulated Tactical Soldier Pool.
 * Renders armored torso, helmeted head, glowing visor, tactical backpack,
 * animated running legs, and held rifle in just 7 draw calls (60 FPS on mobile).
 */
export class SoldierPool3D {
  private maxCount: number;
  private torsoMesh: THREE.InstancedMesh;
  private headMesh: THREE.InstancedMesh;
  private visorMesh: THREE.InstancedMesh;
  private packMesh: THREE.InstancedMesh;
  private leftLegMesh: THREE.InstancedMesh;
  private rightLegMesh: THREE.InstancedMesh;
  private gunMesh: THREE.InstancedMesh;
  private scene: THREE.Scene;
  private dummy = new THREE.Object3D();
  private bodyMat: THREE.MeshStandardMaterial;
  private headMat: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    maxCount: number,
    bodyColor: string | number,
    headColor: string | number
  ) {
    this.scene = scene;
    this.maxCount = maxCount;

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.38,
      metalness: 0.25,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: headColor,
      roughness: 0.3,
      metalness: 0.32,
    });
    const visorMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const packMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.3,
    });
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
    });
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.28,
      metalness: 0.8,
    });

    const torsoGeom = new THREE.BoxGeometry(0.48, 0.56, 0.34);
    const headGeom = new THREE.SphereGeometry(0.25, 10, 8);
    const visorGeom = new THREE.BoxGeometry(0.32, 0.12, 0.14);
    const packGeom = new THREE.BoxGeometry(0.32, 0.36, 0.18);
    const legGeom = new THREE.BoxGeometry(0.16, 0.38, 0.18);
    const gunGeom = new THREE.BoxGeometry(0.11, 0.13, 0.66);

    this.torsoMesh = new THREE.InstancedMesh(torsoGeom, this.bodyMat, maxCount);
    this.headMesh = new THREE.InstancedMesh(headGeom, this.headMat, maxCount);
    this.visorMesh = new THREE.InstancedMesh(visorGeom, visorMat, maxCount);
    this.packMesh = new THREE.InstancedMesh(packGeom, packMat, maxCount);
    this.leftLegMesh = new THREE.InstancedMesh(legGeom, legMat, maxCount);
    this.rightLegMesh = new THREE.InstancedMesh(legGeom, legMat, maxCount);
    this.gunMesh = new THREE.InstancedMesh(gunGeom, gunMat, maxCount);

    for (const m of [
      this.torsoMesh,
      this.headMesh,
      this.visorMesh,
      this.packMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.gunMesh,
    ]) {
      m.castShadow = m === this.torsoMesh || m === this.headMesh;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
  }

  public setColors(bodyColor: string | number, headColor: string | number): void {
    this.bodyMat.color.set(bodyColor);
    this.headMat.color.set(headColor);
  }

  public updatePoses(poses: SoldierPose[]): void {
    const n = Math.min(this.maxCount, poses.length);
    this.torsoMesh.count = n;
    this.headMesh.count = n;
    this.visorMesh.count = n;
    this.packMesh.count = n;
    this.leftLegMesh.count = n;
    this.rightLegMesh.count = n;
    this.gunMesh.count = n;

    for (let i = 0; i < n; i++) {
      const p = poses[i];
      const s = p.scale;
      const swing = Math.sin(p.stridePhase) * 0.55;
      const bounce = Math.abs(Math.sin(p.stridePhase)) * 0.14 * s;
      const sinY = Math.sin(p.rotY);
      const cosY = Math.cos(p.rotY);

      // Torso
      this.dummy.position.set(p.x, p.y + 0.62 * s + bounce, p.z);
      this.dummy.rotation.set(0, p.rotY, p.leanZ);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.torsoMesh.setMatrixAt(i, this.dummy.matrix);

      // Head / Helmet
      this.dummy.position.set(p.x, p.y + 1.1 * s + bounce, p.z);
      this.dummy.rotation.set(0, p.rotY, p.leanZ * 0.5);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.headMesh.setMatrixAt(i, this.dummy.matrix);

      // Glowing Visor on front of helmet (-Z is forward when rotY=0)
      const vx = p.x - 0.18 * s * sinY;
      const vz = p.z - 0.18 * s * cosY;
      this.dummy.position.set(vx, p.y + 1.12 * s + bounce, vz);
      this.dummy.rotation.set(0, p.rotY, p.leanZ * 0.5);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.visorMesh.setMatrixAt(i, this.dummy.matrix);

      // Tactical Backpack on back (+Z when rotY=0)
      const bx = p.x + 0.22 * s * sinY;
      const bz = p.z + 0.22 * s * cosY;
      this.dummy.position.set(bx, p.y + 0.66 * s + bounce, bz);
      this.dummy.rotation.set(0, p.rotY, p.leanZ);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.packMesh.setMatrixAt(i, this.dummy.matrix);

      // Left Leg
      const lx = p.x - 0.13 * s * cosY;
      const lz = p.z + 0.13 * s * sinY;
      this.dummy.position.set(lx, p.y + 0.2 * s, lz);
      this.dummy.rotation.set(swing, p.rotY, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.leftLegMesh.setMatrixAt(i, this.dummy.matrix);

      // Right Leg
      const rx = p.x + 0.13 * s * cosY;
      const rz = p.z - 0.13 * s * sinY;
      this.dummy.position.set(rx, p.y + 0.2 * s, rz);
      this.dummy.rotation.set(-swing, p.rotY, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.rightLegMesh.setMatrixAt(i, this.dummy.matrix);

      // Rifle held forward on right side
      if (p.hasWeapon) {
        const gx = p.x + 0.27 * s * cosY - 0.24 * s * sinY;
        const gz = p.z - 0.27 * s * sinY - 0.24 * s * cosY;
        this.dummy.position.set(gx, p.y + 0.64 * s + bounce, gz);
        this.dummy.rotation.set(0, p.rotY, 0);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.gunMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.gunMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }

    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.visorMesh.instanceMatrix.needsUpdate = true;
    this.packMesh.instanceMatrix.needsUpdate = true;
    this.leftLegMesh.instanceMatrix.needsUpdate = true;
    this.rightLegMesh.instanceMatrix.needsUpdate = true;
    this.gunMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const m of [
      this.torsoMesh,
      this.headMesh,
      this.visorMesh,
      this.packMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.gunMesh,
    ]) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

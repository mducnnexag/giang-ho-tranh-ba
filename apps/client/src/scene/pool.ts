import * as THREE from "three";

/** Kho bản sao nạp lại mỗi khung hình: begin(), add() nhiều lần, end(). Mỗi kho là một lệnh vẽ. */
export class Pool {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly q = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly max: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  begin(): void {
    this.n = 0;
  }

  add(x: number, y: number, z: number, turn: number, scale: number, color: number): void {
    if (this.n >= this.max) return;
    this.m.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(Pool.UP, turn), this.s.setScalar(scale));
    this.m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.c.setHex(color).toArray(this.mesh.instanceColor!.array, this.n * 3);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

/**
 * Bình phương khoảng cách tới vật thứ k gần tâm nhìn nhất. Vật xa hơn mức này thì vẽ bản nhẹ,
 * nhờ vậy dù bản đồ đông tới đâu, số tam giác vẫn có giới hạn trên.
 */
export function reach(points: Iterable<{ x: number; z: number }>, center: { x: number; z: number }, k: number): number {
  const d: number[] = [];
  for (const p of points) d.push((p.x - center.x) ** 2 + (p.z - center.z) ** 2);
  return d.length <= k ? Infinity : d.sort((a, b) => a - b)[k - 1]!;
}

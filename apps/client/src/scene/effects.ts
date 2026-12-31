import * as THREE from "three";
import type { CameraRig } from "./camera";
import { Pool } from "./pool";
import { merge, paint } from "./shapes";

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; life: number; size: number; color: number }

/** Bụi khi giao đấu, và vòng sáng khi tung tuyệt kỹ. Tối đa ba lệnh vẽ. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly dust: Pool;
  private readonly rings: Pool;
  private readonly beams: Pool;
  private puffs: Bit[] = [];
  private flashes: Bit[] = [];
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor() {
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.dust = new Pool(paint(new THREE.IcosahedronGeometry(0.34, 0), 0xffffff), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false }), 240);
    this.rings = new Pool(paint(new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), 0xffffff), glow, 24);
    this.beams = new Pool(merge([0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return paint(new THREE.ConeGeometry(0.14, 2.6, 4, 1, true).rotateZ(0.5).rotateY(a).translate(Math.cos(a) * 0.7, 1.2, -Math.sin(a) * 0.7), 0xffffff); })), glow, 24);
    this.group.add(this.dust.mesh, this.rings.mesh, this.beams.mesh);
  }

  /** Một nhịp giao đấu giữa hai bên. */
  clash(a: THREE.Vector3, b: THREE.Vector3, now: number): void {
    const n = this.calm.matches ? 2 : 6;
    for (let i = 0; i < n; i++) {
      const k = 0.35 + Math.random() * 0.3, turn = Math.random() * 6.3;
      this.puffs.push({ x: a.x + (b.x - a.x) * k + (Math.random() - 0.5) * 1.6, y: Math.min(a.y, b.y) + 0.3 + Math.random() * 0.8, z: a.z + (b.z - a.z) * k + (Math.random() - 0.5) * 1.6, vx: Math.cos(turn) * 0.7, vy: 0.9, vz: Math.sin(turn) * 0.7, born: now + Math.random() * 700, life: 750, size: 0.5 + Math.random() * 0.7, color: i % 3 ? 0xe9dcbc : 0xfff6d2 });
    }
  }

  /** Tuyệt kỹ: vòng sáng nở ra quanh người tung, màu của phái. */
  skill(at: THREE.Vector3, color: number, now: number): void {
    this.flashes.push({ x: at.x, y: at.y + 0.25, z: at.z, vx: 0, vy: 0, vz: 0, born: now, life: 1100, size: 1, color: new THREE.Color(color).lerp(new THREE.Color(0xffe08a), 0.45).getHex() });
  }

  update(now: number, rig: CameraRig): void {
    this.puffs = this.puffs.filter((b) => now < b.born + b.life);
    this.flashes = this.flashes.filter((b) => now < b.born + b.life);
    const big = Math.max(1, rig.distance * 0.018);
    for (const p of [this.dust, this.rings, this.beams]) p.begin();
    if (rig.level !== "far") for (const b of this.puffs) {
      const t = (now - b.born) / b.life;
      if (t > 0) this.dust.add(b.x + b.vx * t, b.y + b.vy * t, b.z + b.vz * t, b.born, b.size * big * Math.sin(Math.PI * Math.sqrt(t)), b.color);
    }
    for (const b of this.flashes) {
      const t = (now - b.born) / b.life, fade = new THREE.Color(b.color).multiplyScalar(1 - t).getHex();
      this.rings.add(b.x, b.y, b.z, 0, big * (0.8 + 3 * Math.sqrt(t)), fade);
      this.beams.add(b.x, b.y, b.z, t * 1.6, big * (0.7 + 0.5 * t), fade);
    }
    for (const p of [this.dust, this.rings, this.beams]) p.end();
  }
}

import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import { sample, type TerrainData } from "../map-data";
import { bridgeArch } from "./landmarks";

/** Độ cao chỗ quân đứng: mặt đất, hoặc mặt cầu nếu đang trên cầu. */
export class Ground {
  private readonly bridges = MAP.passes.filter((p) => p.type === "bridge").map((p) => ({ x: p.x, z: p.z, ux: Math.cos(p.angle), uz: Math.sin(p.angle), len: p.length + 1.5 }));

  constructor(private readonly data: TerrainData) {}

  at(x: number, z: number): number {
    const y = Math.max(0.05, sample(this.data.height, x, z));
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z;
      const along = dx * b.ux + dz * b.uz, off = Math.abs(dz * b.ux - dx * b.uz);
      if (off < 2.2 && Math.abs(along) < b.len / 2) return Math.max(y, bridgeArch(along / b.len + 0.5) + 0.14);
    }
    return y;
  }

  /** Điểm trên mặt đất mà tia nhìn chạm tới, tính cả núi. */
  hit(ray: THREE.Ray): THREE.Vector3 | null {
    if (ray.direction.y > -0.05) return null;
    const p = new THREE.Vector3();
    const top = (MAP.height.max + 1 - ray.origin.y) / ray.direction.y, bottom = -ray.origin.y / ray.direction.y;
    let lo = Math.max(0, top), hi = bottom;
    const steps = 80;
    for (let i = 1; i <= steps; i++) {
      const t = top + ((bottom - top) * i) / steps;
      ray.at(t, p);
      if (p.y <= sample(this.data.height, p.x, p.z)) { hi = t; break; }
      lo = t;
    }
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2;
      ray.at(t, p);
      if (p.y <= sample(this.data.height, p.x, p.z)) hi = t; else lo = t;
    }
    return ray.at(hi, p);
  }
}

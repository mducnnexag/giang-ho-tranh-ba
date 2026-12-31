import { MAP } from "@giang-ho/core";

/** Loại đất trong kind.bin, cùng thứ tự với tools/art/map/palette.py */
export const KIND = { land: 0, mountain: 1, river: 2, pass: 3, site: 4 } as const;

export interface TerrainData {
  /** (size + 1)² độ cao tại góc ô */
  height: Float32Array;
  /** size² loại đất */
  kind: Uint8Array;
  /** (size + 1)² độ sáng, 1 = bình thường */
  shade: Float32Array;
}

async function load(name: string): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}map/${name}`);
  if (!res.ok) throw new Error(`Không tải được ${name} (${res.status})`);
  return res.arrayBuffer();
}

export async function loadTerrain(): Promise<TerrainData> {
  const [h, k, s] = await Promise.all([load("height.bin"), load("kind.bin"), load("shade.bin")]);
  const { min, max } = MAP.height;
  const raw = new DataView(h);
  const n = MAP.size + 1;
  if (h.byteLength !== n * n * 2 || k.byteLength !== MAP.size ** 2 || s.byteLength !== n * n) {
    throw new Error("Dữ liệu địa hình không khớp kích thước bản đồ. Hãy chạy lại build_map.py.");
  }
  const height = new Float32Array(n * n);
  for (let i = 0; i < height.length; i++) height[i] = min + (raw.getUint16(i * 2, true) / 65535) * (max - min);
  return { height, kind: new Uint8Array(k), shade: Float32Array.from(new Uint8Array(s), (v) => v / 200) };
}

/** Lấy mẫu nội suy trên lưới góc ô. */
export function sample(grid: Float32Array, x: number, z: number): number {
  const n = MAP.size;
  const cx = Math.min(Math.max(x, 0), n - 1e-4);
  const cz = Math.min(Math.max(z, 0), n - 1e-4);
  const x0 = Math.floor(cx), z0 = Math.floor(cz);
  const fx = cx - x0, fz = cz - z0;
  const i = z0 * (n + 1) + x0;
  const a = grid[i]! * (1 - fx) + grid[i + 1]! * fx;
  const b = grid[i + n + 1]! * (1 - fx) + grid[i + n + 2]! * fx;
  return a * (1 - fz) + b * fz;
}

export function kindAt(t: TerrainData, x: number, z: number): number {
  const n = MAP.size;
  const cx = Math.min(Math.max(Math.floor(x), 0), n - 1);
  const cz = Math.min(Math.max(Math.floor(z), 0), n - 1);
  return t.kind[cz * n + cx]!;
}

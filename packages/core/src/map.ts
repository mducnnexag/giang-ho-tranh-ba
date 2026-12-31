import raw from "../data/map.json" with { type: "json" };

export type Ring = "outer" | "inner" | "center";

export interface Region {
  id: number;
  name: string;
  ring: Ring;
  x: number;
  z: number;
  area: number;
}

export interface Pass {
  id: number;
  name: string;
  x: number;
  z: number;
  /** Hướng đi xuyên qua cửa, từ links[0] sang links[1], tính bằng radian trên mặt phẳng x-z */
  angle: number;
  length: number;
  width: number;
  type: "gate" | "bridge";
  links: [number, number];
}

export interface Site {
  id: number;
  name: string;
  x: number;
  z: number;
  region: number;
}

export interface WorldMap {
  size: number;
  /** Cạnh lưới đi đường */
  nav: number;
  /** Một ô lưới rộng bao nhiêu ô thế giới */
  cell: number;
  height: { min: number; max: number };
  regions: Region[];
  passes: Pass[];
  sites: Site[];
  /** 0 = bị chặn, 1-10 = vùng, từ 101 = cửa ải */
  grid: Uint8Array;
}

// Có sẵn ở trình duyệt, Workers và Node, nhưng không nằm trong thư viện kiểu ES2022
declare function atob(text: string): string;

function decodeBase64(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const MAP: WorldMap = { ...(raw as unknown as Omit<WorldMap, "grid">), grid: decodeBase64(raw.grid) };

/** Mã ô lưới tại một điểm: 0 nếu bị chặn hoặc ngoài bản đồ. */
export function cellAt(x: number, z: number, map: WorldMap = MAP): number {
  const cx = Math.floor(x / map.cell);
  const cz = Math.floor(z / map.cell);
  if (cx < 0 || cz < 0 || cx >= map.nav || cz >= map.nav) return 0;
  return map.grid[cz * map.nav + cx] ?? 0;
}

export const isWalkable = (x: number, z: number, map: WorldMap = MAP): boolean => cellAt(x, z, map) !== 0;

export function regionAt(x: number, z: number, map: WorldMap = MAP): Region | undefined {
  const id = cellAt(x, z, map);
  return map.regions.find((r) => r.id === id);
}

export const regionById = (id: number, map: WorldMap = MAP): Region | undefined => map.regions.find((r) => r.id === id);

import { MAP } from "@giang-ho/core";

export type PlantType = "pine" | "round" | "bamboo" | "rock";

export interface Biome {
  /** Màu cỏ */
  land: number;
  /** Màu tô vùng khi nhìn từ xa */
  tint: number;
  /** Cây mọc trong vùng: loại, tỷ lệ, các màu lá */
  plants: { type: PlantType; share: number; colors: number[] }[];
  /** Mật độ cây, 1 = bình thường */
  density: number;
}

const PINE = [0x2f6b4f, 0x3a7a55, 0x27604c];
const ROCK = [0x9aa39a, 0x87938f, 0xaab0a2];

/** Mỗi vùng một cảnh riêng để nhìn là biết mình đang ở đâu. Khóa là mã vùng trong map.json. */
const BIOMES: Record<number, Biome> = {
  // Hắc Thủy: thông già, đất sẫm
  1: { land: 0x7c9c62, tint: 0x3f6b66, density: 1.05, plants: [{ type: "pine", share: 0.85, colors: [0x1f5247, 0x285e50, 0x19493f] }, { type: "rock", share: 0.15, colors: ROCK }] },
  // Trúc Hải: rừng trúc
  2: { land: 0x9cb765, tint: 0x7fae45, density: 1.25, plants: [{ type: "bamboo", share: 0.85, colors: [0x8fbf4a, 0x7bb04a, 0xa6c95a] }, { type: "round", share: 0.15, colors: [0x5f9c4e] }] },
  // Hồng Phong: phong đỏ
  3: { land: 0xb3ad63, tint: 0xc9583b, density: 1.05, plants: [{ type: "round", share: 0.8, colors: [0xc8452f, 0xd9662f, 0xb23a2e, 0xe08a3a] }, { type: "pine", share: 0.2, colors: PINE }] },
  // Bạch Thạch: đá trắng, cây thưa
  4: { land: 0xb7bd92, tint: 0xd9d6c2, density: 0.75, plants: [{ type: "rock", share: 0.45, colors: [0xe4e2d6, 0xd2d2c6, 0xf0eee4] }, { type: "pine", share: 0.55, colors: [0x4c8a63, 0x3f7c5b] }] },
  // Vân Lĩnh: thông xanh lam trong mây
  5: { land: 0x93b38a, tint: 0x5d93a8, density: 1.1, plants: [{ type: "pine", share: 0.8, colors: [0x3b7f79, 0x2f6f74, 0x4a8f80] }, { type: "rock", share: 0.2, colors: ROCK }] },
  // Thanh Khê: cỏ non, cây tròn
  6: { land: 0xa3c26d, tint: 0x5fae7b, density: 1, plants: [{ type: "round", share: 0.7, colors: [0x6fae4e, 0x86bd55, 0x5a9f50] }, { type: "bamboo", share: 0.3, colors: [0x9ac655] }] },
  // Long Cốc: rừng sâu
  7: { land: 0x82aa66, tint: 0x2f8a6a, density: 1.15, plants: [{ type: "round", share: 0.55, colors: [0x3f8f55, 0x337f52] }, { type: "pine", share: 0.45, colors: PINE }] },
  // Hổ Lĩnh: ngân hạnh vàng
  8: { land: 0xc0b566, tint: 0xd9a73a, density: 1, plants: [{ type: "round", share: 0.85, colors: [0xe0ad35, 0xecc14a, 0xd0952e] }, { type: "rock", share: 0.15, colors: ROCK }] },
  // Phượng Nguyên: đào hoa
  9: { land: 0xa9c27a, tint: 0xe08aa0, density: 1, plants: [{ type: "round", share: 0.85, colors: [0xf0a3b5, 0xe88aa3, 0xf7c3cc] }, { type: "round", share: 0.15, colors: [0x6fae4e] }] },
  // Thiên Tâm: bạch mai
  10: { land: 0xb4c9a0, tint: 0xf1e8d2, density: 0.9, plants: [{ type: "round", share: 0.6, colors: [0xfaf3ea, 0xf3e6df] }, { type: "pine", share: 0.4, colors: [0x35776a, 0x2d6a66] }] },
};

export function biomeOf(regionId: number): Biome {
  return BIOMES[regionId] ?? BIOMES[7]!;
}

/** Lưới vùng đã lấp kín: ô núi, sông, cửa ải mang mã của vùng gần nhất, để tô màu không bị hở. */
export function filledRegions(): Uint8Array {
  const n = MAP.nav;
  const out = Uint8Array.from(MAP.grid, (v) => (v > 100 ? 0 : v));
  let front: number[] = [];
  out.forEach((v, i) => v && front.push(i));
  while (front.length) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % n;
      for (const j of [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) {
        if (j < 0 || j >= out.length || out[j]) continue;
        out[j] = out[i]!;
        next.push(j);
      }
    }
    front = next;
  }
  return out;
}

import { createRng, type SectId } from "@giang-ho/core";
import { Kit, valley } from "./synth";

export type SoundName = "cham" | "xuatQuan" | "giaoTranh" | `tuyetKy.${SectId}` | "thang" | "thua" | "xayXong" | "tinNhan" | "biKip" | "biCong";

export interface Effect {
  /** Dài bao nhiêu giây, tính cả tiếng vang */
  length: number;
  /** Số bản khác nhau, để nghe nhiều lần không thấy lặp */
  variants: number;
  /** Đủ số tiếng cùng lúc thì tiếng có bậc cao hơn được giành chỗ */
  priority: number;
  /** Hai lần phát cách nhau ít nhất chừng này giây */
  gap: number;
  /** Độ to, chỉnh theo số đo trong e2e/sound.spec.ts */
  gain: number;
  /** Phần vang của thung lũng, 0-1 */
  wet: number;
  build: (k: Kit) => void;
}

/** Cung thương giốc chủy vũ, gốc Rê. Nhạc nền dùng cùng năm âm này nên hiệu ứng không bao giờ chỏi với nhạc. */
const SCALE = [0, 2, 4, 7, 9];
export const pitch = (step: number): number => 146.83 * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5]! / 12);

export const EFFECTS: Record<SoundName, Effect> = {
  cham: {
    length: 0.16, variants: 1, priority: 0, gap: 0.04, gain: 0.45, wet: 0,
    build: (k) => k.wood(0, 0.5, 980),
  },
  tinNhan: {
    length: 1.6, variants: 1, priority: 2, gap: 0.8, gain: 0.84, wet: 0.25,
    build: (k) => { k.string(0, pitch(13), 0.6); k.string(0.13, pitch(15), 0.7); },
  },
  xayXong: {
    length: 2.4, variants: 1, priority: 2, gap: 0.5, gain: 0.38, wet: 0.25,
    build: (k) => {
      k.wood(0, 0.7, 640); k.wood(0.16, 0.6, 700); k.wood(0.32, 0.9, 640);
      k.string(0.5, pitch(5), 0.6); k.string(0.5, pitch(8), 0.6); k.string(0.62, pitch(10), 0.7);
      k.gong(0.62, 0.12, pitch(15), 1.2);
    },
  },
  biKip: {
    length: 3, variants: 1, priority: 3, gap: 0.5, gain: 0.45, wet: 0.4,
    // Vuốt một dải dây đàn tranh rồi ngân chuông nhỏ
    build: (k) => {
      for (let i = 0; i < 11; i++) k.string(i * 0.052, pitch(5 + i), 0.35 + i * 0.035);
      k.gong(0.62, 0.22, pitch(15), 2);
      for (let i = 0; i < 7; i++) k.tone(0.7 + i * 0.09 + k.rnd() * 0.04, pitch(20 + Math.floor(k.rnd() * 6)), 0.35, 0.07);
    },
  },
  xuatQuan: {
    length: 3.8, variants: 1, priority: 3, gap: 1, gain: 0.28, wet: 0.3,
    build: (k) => {
      for (const [t, v] of [[0, 0.8], [0.34, 0.55], [0.51, 0.65], [0.68, 1], [1.36, 0.8], [1.7, 0.6], [1.87, 0.7], [2.04, 1]] as const) k.drum(t, v);
      k.horn(0.68, pitch(0), 0.62, 0.5);
      k.horn(1.36, pitch(3), 1.35, 0.6);
    },
  },
  giaoTranh: {
    length: 1.1, variants: 5, priority: 1, gap: 0.09, gain: 0.47, wet: 0.15,
    build: (k) => {
      const hits = 2 + Math.floor(k.rnd() * 2);
      for (let i = 0, t = 0; i < hits; i++, t += 0.11 + k.rnd() * 0.14) {
        k.noise(t, 900, 0.05, 0.16, { to: 2600, attack: 0.05 });
        k.blade(t + 0.06, 0.5 + k.rnd() * 0.4, 900 + k.rnd() * 900, 0.22 + k.rnd() * 0.3);
      }
      k.drum(0.05 + k.rnd() * 0.2, 0.3, 95, 0.2);
    },
  },
  // Kim Cang Phục Hổ: hít hơi, một chưởng nặng, chuông chùa ngân
  "tuyetKy.thieu_lam": {
    length: 3.4, variants: 1, priority: 4, gap: 0.3, gain: 0.26, wet: 0.35,
    build: (k) => {
      k.noise(0, 240, 0.12, 0.5, { to: 900, attack: 0.3, q: 1.4 });
      k.drum(0.34, 1.1, 52, 1.1);
      k.drum(0.37, 0.6, 88, 0.5);
      k.noise(0.34, 420, 0.7, 0.5, { type: "lowpass", to: 120, q: 0.6 });
      k.gong(0.35, 0.8, 196, 2.8);
      k.gong(0.36, 0.5, 392, 1.8);
      k.noise(0.34, 800, 0.16, 0.9, { q: 0.7 });
    },
  },
  // Mãn Thiên Hoa Vũ: hàng chục mũi kim xé gió, cắm liên tiếp
  "tuyetKy.duong_mon": {
    length: 2.2, variants: 1, priority: 4, gap: 0.3, gain: 0.58, wet: 0.2,
    build: (k) => {
      k.noise(0, 1200, 0.3, 0.3, { to: 5200, attack: 0.25, q: 1.2 });
      for (let i = 0; i < 26; i++) {
        const t = 0.12 + 1.15 * (i / 26) ** 0.8 + k.rnd() * 0.03, v = 0.35 + k.rnd() * 0.45;
        k.noise(t, 6500, 0.05, v, { to: 2200, attack: 0.012, q: 3 });
        k.tone(t + 0.05, 2300 + k.rnd() * 2600, 0.09 + k.rnd() * 0.1, v * 0.4, { attack: 0.001 });
        if (i % 3 === 0) k.wood(t + 0.055, v * 0.22, 480 + k.rnd() * 260);
      }
    },
  },
  // Phi Tuyết Liên Hoàn: ba nhát lướt gió, băng vỡ lanh canh theo sau
  "tuyetKy.con_lon": {
    length: 2.8, variants: 1, priority: 4, gap: 0.3, gain: 0.42, wet: 0.35,
    build: (k) => {
      for (let i = 0; i < 3; i++) {
        const t = i * 0.3;
        k.noise(t, 520 + i * 160, 0.1, 1.3, { to: 2900 + i * 700, attack: 0.12, q: 2.2 });
        k.blade(t + 0.14, 0.4, 1900 + i * 420, 0.22);
      }
      [15, 18, 17, 20, 19, 22, 23].forEach((step, i) => {
        k.tone(0.8 + i * 0.06, pitch(step), 0.7, 0.22, { attack: 0.002 });
        k.tone(0.8 + i * 0.06, pitch(step) * 2.76, 0.25, 0.08, { attack: 0.001 });
      });
      k.noise(0.76, 5200, 1.1, 0.12, { type: "highpass", q: 0.5, attack: 0.1 });
    },
  },
  thang: {
    length: 5, variants: 1, priority: 5, gap: 2, gain: 0.34, wet: 0.35,
    build: (k) => {
      for (let i = 0; i < 9; i++) k.drum(i * 0.07, 0.25 + i * 0.05, 80, 0.3);
      for (const t of [0.7, 1.4, 1.75, 2.1]) k.drum(t, 1);
      k.horn(0.7, pitch(3), 0.6, 0.35); k.horn(1.4, pitch(5), 0.3, 0.35); k.horn(1.75, pitch(6), 0.3, 0.35); k.horn(2.1, pitch(8), 1.5, 0.45);
      [5, 8, 10, 11, 13, 15].forEach((s, i) => k.string(2.1 + i * 0.075, pitch(s), 0.7));
      k.gong(2.1, 0.55, 220, 2.6);
      k.noise(2.1, 5200, 1.3, 0.2, { type: "highpass", q: 0.4 });
    },
  },
  thua: {
    length: 5.2, variants: 1, priority: 5, gap: 2, gain: 0.35, wet: 0.45,
    build: (k) => {
      k.drum(0, 0.9, 55, 1.2);
      k.gong(0.02, 0.45, 110, 3);
      k.flute(0.35, pitch(7), 0.7, 0.4); k.flute(1.1, pitch(6), 0.45, 0.36); k.flute(1.6, pitch(4), 0.8, 0.4); k.flute(2.5, pitch(2), 1.5, 0.36);
      k.string(1.6, pitch(-1), 0.7, true); k.string(2.5, pitch(-3), 0.8, true);
      k.drum(2.5, 0.5, 50, 1.2);
    },
  },
  // Thanh la gõ gấp, hai hồi. Phải nghe ra ngay giữa trận
  biCong: {
    length: 2.6, variants: 1, priority: 6, gap: 2, gain: 0.65, wet: 0.2,
    build: (k) => {
      for (let i = 0; i < 8; i++) {
        const t = i * 0.15 + (i > 3 ? 0.28 : 0), accent = i % 4 === 0 ? 1 : 0.75;
        k.gong(t, 0.6 * accent, 587, 0.42, 0.001);
        k.tone(t, 640, 0.3, 0.4 * accent, { to: 575, glide: 0.12, type: "triangle", attack: 0.001 });
        k.noise(t, 3200, 0.04, 0.5 * accent, { q: 0.7, attack: 0.001 });
      }
      k.drum(0, 0.8, 75, 0.4); k.drum(0.88, 0.8, 75, 0.4);
    },
  },
};

export const SOUND_NAMES = Object.keys(EFFECTS) as SoundName[];

/** Vẽ sẵn một hiệu ứng thành sóng âm. Lúc chơi chỉ phát lại nên gần như không tốn CPU, và việc này không chạy trên luồng vẽ hình. */
export async function renderEffect(name: SoundName, variant: number, rate: number): Promise<AudioBuffer> {
  const e = EFFECTS[name], c = new OfflineAudioContext(1, Math.ceil(e.length * rate), rate);
  const dry = c.createGain(), all = c.createGain();
  dry.connect(all).connect(c.destination);
  all.gain.setValueAtTime(e.gain, 0);
  all.gain.setValueAtTime(e.gain, e.length - 0.12);
  all.gain.linearRampToValueAtTime(0, e.length);
  if (e.wet) {
    const room = c.createConvolver(), wet = c.createGain();
    room.buffer = valley(rate, 1, 1.4);
    wet.gain.value = e.wet;
    dry.connect(room).connect(wet).connect(all);
  }
  e.build(new Kit(c, dry, createRng(101 + variant * 977 + name.length)));
  return c.startRendering();
}

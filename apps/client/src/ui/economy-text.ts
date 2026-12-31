import {
  BUILDINGS, TIER_NAMES, TIERS, TUTORIAL, advanceEconomy, armyCapacity, armySlots, heroSeats, infirmaryBeds, nextEconomyEvent, outputAt, trainBatch,
  type BuildingId, type Economy, type EconomyError, type Mods, type Quest, type Resources, type Spell, type Tier, ECONOMY,
} from "@giang-ho/core";
import { useEffect, useRef, useState } from "preact/hooks";

const nf = new Intl.NumberFormat("vi-VN"), pf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
/** Số nguyên, có dấu chấm ngăn hàng nghìn. Luôn làm tròn xuống để không hứa thứ chưa có. */
export const num = (n: number): string => nf.format(Math.floor(n));
/** Số gọn cho màn chính: 9.860, 12,4k, 1,2tr. Cũng làm tròn xuống. */
export const short = (n: number): string => (n < 10_000 ? num(n) : n < 1e6 ? `${pf.format(Math.floor(n / 100) / 10)}k` : `${pf.format(Math.floor(n / 1e5) / 10)}tr`);
export const percent = (k: number): string => `${pf.format(Math.abs(k) * 100)}%`;

/** Thời gian gọn cho nút bấm và đếm ngược: 45 giây, 3 phút 20 giây, 5 giờ 12 phút, 1 ngày 11 giờ. */
export function span(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const pair = (a: number, x: string, b: number, y: string) => (b ? `${a} ${x} ${b} ${y}` : `${a} ${x}`);
  if (d) return pair(d, "ngày", h % 24, "giờ");
  if (h) return pair(h, "giờ", m % 60, "phút");
  return m ? pair(m, "phút", s % 60, "giây") : `${s} giây`;
}

/** Giờ máy chủ, tự chạy mỗi giây kể cả khi bên ngoài chưa vẽ lại. */
export function useClock(now: number): number {
  const [, tick] = useState(0), base = useRef({ now, at: performance.now() });
  if (base.current.now !== now) base.current = { now, at: performance.now() };
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return base.current.now + performance.now() - base.current.at;
}

/** Môn phái ở một thời điểm: việc tới giờ thì cho xong luôn, không phải chờ máy chủ báo. */
export function economyAt(e: Economy, now: number): Economy {
  if ((nextEconomyEvent(e) ?? Infinity) > now) return e;
  const copy = structuredClone(e);
  advanceEconomy(copy, now);
  return copy;
}

export const RESOURCE_NAMES: Record<keyof Resources, string> = { luong: "Lương", go: "Gỗ", sat: "Sắt" };

export const ECONOMY_ERRORS: Record<EconomyError, string> = {
  khong_hop_le: "Lệnh không hợp lệ.",
  thieu_tai_nguyen: "Chưa đủ tài nguyên.",
  cap_toi_da: "Công trình đã đạt cấp cao nhất.",
  thieu_dieu_kien: "Cần nâng công trình khác trước.",
  hang_cho_day: "Hai thợ đều bận và hàng chờ đã đầy.",
  khong_co_viec_xay: "Việc này đã khởi công hoặc đã xong.",
  bac_chua_mo: "Cần nâng Luyện Võ Trường để mở bậc này.",
  dang_luyen: "Đang luyện một đợt rồi. Hãy đợi xong.",
  qua_dong: "Số người vượt quá mức cho phép.",
  khong_co_thuong_binh: "Không có ai bị thương.",
  dang_chua: "Y Quán đang chữa một đợt rồi. Hãy đợi xong.",
  da_co_hiep_khach: "Người này đã ở trong môn phái.",
  tuu_quan_day: "Tửu Quán hết chỗ. Hãy nâng Tửu Quán.",
  thieu_danh_vong: "Chưa đủ Danh Vọng.",
  viec_chua_xong: "Việc Kỳ Nhân giao chưa xong.",
  het_luot_viec: "Hôm nay đã hết lượt việc.",
  khong_du_quan: "Tổng đàn không đủ quân.",
};

/** Công trình ở cấp này cho gì. Hỏi thẳng luật chơi, không chép lại công thức. */
export function effectAt(e: Economy, ct: BuildingId, cap: number): string {
  const at: Economy = { ...e, cap: { ...e.cap, [ct]: cap } };
  switch (ct) {
    case "tong_dan": return `${armySlots(at)} đạo quân, mỗi đạo ${num(armyCapacity(at))} người`;
    case "nong_trang": return `${num(outputAt(cap))} Lương mỗi giờ`;
    case "lam_truong": return `${num(outputAt(cap))} Gỗ mỗi giờ`;
    case "mo_sat": return `${num(outputAt(cap))} Sắt mỗi giờ`;
    case "luyen_vo": {
      const open = ([1, 2] as Tier[]).find((b) => TIERS[b].unlock === cap);
      return `mỗi đợt ${num(trainBatch(at))} người${open && cap > e.cap.luyen_vo ? `, mở ${TIER_NAMES[open]}` : ""}`;
    }
    case "y_quan": return `${num(infirmaryBeds(at))} chỗ nằm`;
    case "tang_kinh": return `kinh nghiệm +${percent(ECONOMY.hero.studyPerLevel * (cap - 1))}`;
    case "tuu_quan": return `giữ ${heroSeats(at)} hiệp khách`;
  }
}

export function questTitle(q: Quest): string {
  switch (q.loai) {
    case "khoi_cong": return `Cho thợ nâng ${BUILDINGS[q.ct].name} lên cấp ${q.cap}`;
    case "chieu_mo": return `Mời ${q.can} hiệp khách`;
    case "dep_trai": return `Dẹp ${q.can} trại sơn tặc${q.cap > 1 ? ` từ cấp ${q.cap}` : ""}`;
    case "luyen": return `Luyện ${num(q.can)} đệ tử`;
    case "xay": return `Xây xong ${q.can} công trình`;
    case "do_tham": return `Do thám ${q.can} lần`;
    case "hanh_quan": return `Điều quân ra ngoài ${q.can} lần`;
  }
}

const TALK: Record<Quest["loai"], string> = {
  khoi_cong: "", chieu_mo: "",
  dep_trai: "Lại có người tới kêu cứu. Đem quân đi một chuyến.",
  luyen: "Quân đông thì lòng vững. Luyện thêm một đợt nữa.",
  xay: "Tổng đàn còn nhiều chỗ phải sửa sang. Việc nào cũng được, miễn là xong.",
  do_tham: "Biết người biết ta. Cho người đi dò la một nơi bạn để ý.",
  hanh_quan: "Quân ở nhà lâu sẽ lười. Cho họ ra ngoài một chuyến.",
};
/** Kỳ Nhân nói gì về việc đang giao. */
export const questTalk = (e: Economy): string => TUTORIAL[e.viec.so]?.loi ?? TALK[e.viec.dang.loai];

const MOD_TEXT: Record<keyof Mods, (n: string, up: boolean) => string> = {
  cong: (n, up) => `công ${up ? "+" : "−"}${n}`,
  thu: (n, up) => `thủ ${up ? "+" : "−"}${n}`,
  mau: (n, up) => `máu ${up ? "+" : "−"}${n}`,
  toc: (n) => `đi nhanh hơn ${n}`,
  giam: (n) => `nhận ít hơn ${n} sát thương`,
  noiLuc: (n) => `nội lực đầy nhanh hơn ${n}`,
  tuyetKy: (n) => `tuyệt kỹ của phái mạnh hơn ${n}`,
};
export const modsText = (m: Partial<Mods>): string =>
  Object.entries(m).filter(([, v]) => v).map(([k, v]) => MOD_TEXT[k as keyof Mods](percent(v), v > 0)).join(", ");

export function spellText(s: Spell): string {
  const own = modsText(s.minh), foe = modsText(s.dich);
  return [
    s.danh && `thêm ${pf.format(s.danh)} giây đánh thường`,
    s.hoi && `kéo lại ${percent(s.hoi)} số quân đã ngã`,
    own && `${own} trong ${s.giay} giây`,
    foe && `quân địch ${foe} trong ${s.giay} giây`,
  ].filter(Boolean).join("; ");
}

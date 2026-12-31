import { NO_MODS, makeFighter, tick, troopsOf, type Fighter } from "./combat";
import { TROOPS, TROOP_IDS, type TroopId } from "./config";
import { hash2 } from "./rng";
import { ARENA } from "./season-config";

const DAY = 86_400_000, VN = 7 * 3_600_000, STEP = 1000;
const TICKS = ARENA.minutes * 60;
/** Phe: 0 là Nam, 1 là Bắc */
export type ArenaSide = 0 | 1;

export type ArenaTarget = { loai: "di"; x: number; z: number } | { loai: "cu_diem"; id: number } | { loai: "danh"; id: number };
/** Lệnh của người chơi: đi tới một chỗ, giữ cứ điểm, đuổi đánh một đạo quân, hoặc chọn hệ cho lần hồi sinh tới. */
export type ArenaOrder = ArenaTarget | { loai: "he"; he: TroopId };
export type ArenaError = "khong_trong_tran" | "lenh_sai" | "dang_trong_tran" | "da_dang_ky";

export interface ArenaUnit {
  phe: ArenaSide;
  /** null = bot */
  nguoi: number | null;
  ten: string;
  he: TroopId;
  /** Hệ sẽ dùng khi hồi sinh */
  heSau: TroopId;
  x: number;
  z: number;
  lenh: ArenaTarget | null;
  /** Số quân và nội lực. Quân bằng 0 là đang chờ hồi sinh */
  n: number;
  noi: number;
  /** Nhịp hồi sinh */
  song: number;
  /** Máy đang điều quân thay, vì là bot hoặc vì người chơi để yên quá lâu */
  tuDong: boolean;
  /** Nhịp ra lệnh gần nhất, nhịp vào trận, số lệnh đã ra */
  cuoi: number;
  vao: number;
  soLenh: number;
  /** Thành tích: số quân hạ, số lần bị hạ, sát thương, số giây giữ cứ điểm */
  ha: number;
  thua: number;
  gay: number;
  giu: number;
}

export interface ArenaPoint {
  /** Phe đang giữ */
  giu: ArenaSide | null;
  /** Mức chiếm: ARENA.captureSeconds là Nam giữ trọn, số âm tương ứng là Bắc giữ trọn */
  muc: number;
}

export interface ArenaMatch {
  so: number;
  t0: number;
  hat: number;
  /** Số nhịp đã tính xong, mỗi nhịp một giây */
  nhip: number;
  quan: ArenaUnit[];
  cuDiem: ArenaPoint[];
  diem: [number, number];
  /** Các đòn của nhịp vừa rồi: ai đánh ai, có tung tuyệt kỹ không. Chỉ để vẽ */
  don: [from: number, to: number, skill: 0 | 1][];
}

export interface ArenaSignup { id: number; ten: string; he: TroopId }

export interface ArenaResultRow { ten: string; nguoi: number | null; phe: ArenaSide; cong: number; ha: number; thua: number; giu: number; danhVong: number }
export interface ArenaResult {
  so: number;
  luc: number;
  /** null = hòa */
  thang: ArenaSide | null;
  diem: [number, number];
  hang: ArenaResultRow[];
}

export type ArenaNews =
  | { loai: "mo_tran"; so: number; nguoi: number[] }
  /** Trả Danh Vọng theo ketQua.hang, và ghi sự kiện mùa nam_bac cho từng người */
  | { loai: "het_tran"; ketQua: ArenaResult };

export interface ArenaState {
  /** Giờ mở trận kế tiếp */
  tiep: number;
  so: number;
  hat: number;
  dangKy: ArenaSignup[];
  tran: ArenaMatch | null;
  ketQua: ArenaResult | null;
  /** Số trận và tổng công trạng của từng người, để chia phe cân */
  thanhTich: Record<number, [tran: number, cong: number]>;
  tin: ArenaNews[];
}

/** Giờ mở trận đầu tiên sau một thời điểm, theo giờ Việt Nam. */
export function nextArenaTime(after: number): number {
  const day = Math.floor((after + VN) / DAY) * DAY - VN;
  for (const d of [day, day + DAY]) for (const m of ARENA.schedule) if (d + m * 60_000 > after) return d + m * 60_000;
  return day + DAY + ARENA.schedule[0] * 60_000;
}

export const createArena = (now: number, seed: number): ArenaState => ({ tiep: nextArenaTime(now), so: 0, hat: seed, dangKy: [], tran: null, ketQua: null, thanhTich: {}, tin: [] });

export function drainArena(s: ArenaState): ArenaNews[] {
  return s.tin.splice(0);
}

const BOT_NAMES = ["Thanh Phong", "Mặc Vân", "Lục Trúc", "Hàn Mai", "Cô Tùng", "Thu Thủy", "Bạch Thạch", "Dạ Vũ", "Sơn Hà", "Tử Yên", "Thiết Tâm", "Vân Hạc", "Lãnh Nguyệt", "Kim Ngư", "Hồng Diệp", "Bình Sa", "Trường Khê", "Ngọc Lộ", "Phi Yến", "Đoạn Kiều"];
/** Chỉ số một đạo quân mượn của từng hệ: ai cũng như ai */
const BASE = Object.fromEntries(TROOP_IDS.map((h) => [h, makeFighter([{ sect: null, quan: troopsOf(h, [ARENA.troops, 0, 0]), mods: NO_MODS }])])) as Record<TroopId, Fighter>;
const beater = (h: TroopId): TroopId => TROOP_IDS.find((k) => TROOPS[k].beats === h)!;
const dist = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt((ax - bx) ** 2 + (az - bz) ** 2);
const home = (phe: ArenaSide, i: number): [number, number] => [ARENA.bases[phe][0] + ((i % ARENA.team) - (ARENA.team - 1) / 2) * 3.4, ARENA.bases[phe][1]];
/** Chỗ đứng của từng đạo quân quanh cột cờ, để không chồng lên nhau. Phe Nam đứng nửa dưới, phe Bắc nửa trên. */
const SPOTS = Array.from({ length: ARENA.team }, (_, i) => {
  const a = (((i * 7) % ARENA.team) + 0.5) / ARENA.team, k = 1 - 2 * a, r = ARENA.stand * (i % 2 ? 1 : 1.24);
  return [k * r, Math.sqrt(1 - k * k) * r] as const;
});

/** Mở trận ngay, không chờ giờ. Dùng cho lịch hằng ngày và để thử. */
export function openArena(s: ArenaState, at: number): void {
  const list = s.dangKy.splice(0, ARENA.team * 2), so = ++s.so, hat = Math.floor(hash2(so, s.hat, 31) * 2 ** 31);
  // Người mạnh yếu chia theo kiểu rắn bò 0-1-1-0, phe đi trước bốc thăm, nên hai phe luôn cân cả số lẫn sức
  const skill = (p: ArenaSignup) => { const t = s.thanhTich[p.id]; return t ? t[1] / t[0] : 0; };
  const first = hash2(so, hat, 1) < 0.5 ? 0 : 1;
  const teams: [ArenaSignup[], ArenaSignup[]] = [[], []];
  [...list].sort((a, b) => skill(b) - skill(a) || hash2(a.id, so, hat) - hash2(b.id, so, hat)).forEach((p, i) => teams[((((i + 1) >> 1) + first) % 2) as ArenaSide].push(p));
  const from = Math.floor(hash2(so, hat, 2) * BOT_NAMES.length);
  const quan = ([0, 1] as const).flatMap((phe) => Array.from({ length: ARENA.team }, (_, i): ArenaUnit => {
    const p = teams[phe][i], k = phe * ARENA.team + i, he = p?.he ?? TROOP_IDS[Math.floor(hash2(k, so, hat) * 3)]!, [x, z] = home(phe, i);
    return { phe, nguoi: p?.id ?? null, ten: p?.ten ?? BOT_NAMES[(from + k) % BOT_NAMES.length]!, he, heSau: he, x, z, lenh: null, n: ARENA.troops, noi: 0, song: 0, tuDong: !p, cuoi: 0, vao: 0, soLenh: 0, ha: 0, thua: 0, gay: 0, giu: 0 };
  }));
  s.tran = { so, t0: at, hat, nhip: 0, quan, cuDiem: ARENA.points.map(() => ({ giu: null, muc: 0 })), diem: [0, 0], don: [] };
  s.tiep = nextArenaTime(at);
  s.tin.push({ loai: "mo_tran", so, nguoi: list.map((p) => p.id) });
}

/** Giờ cần thức dậy kế tiếp. Không ai đăng ký thì không cần thức. */
export function nextArenaEvent(s: ArenaState): number | null {
  if (s.tran) return s.tran.t0 + (s.tran.nhip + 1) * STEP;
  return s.dangKy.length ? s.tiep : null;
}

/** Chạy tới giờ hiện tại, từng giây một. Ngủ giữa trận rồi thức thì tính bù đủ các nhịp còn thiếu. */
export function advanceArena(s: ArenaState, now: number): void {
  for (;;) {
    const m = s.tran;
    if (m) {
      while (m.nhip < TICKS && m.t0 + (m.nhip + 1) * STEP <= now) step(m);
      if (m.nhip < TICKS) return;
      finish(s, m);
    } else if (s.tiep <= now) {
      if (s.dangKy.length) openArena(s, s.tiep); else s.tiep = nextArenaTime(now);
    } else return;
  }
}

/** Đăng ký trận kế tiếp. Đang có trận mà còn chỗ của bot thì vào thay bot ngay. */
export function arenaJoin(s: ArenaState, p: ArenaSignup, now: number): ArenaError | null {
  advanceArena(s, now);
  if (!TROOP_IDS.includes(p.he)) return "lenh_sai";
  const m = s.tran;
  if (m && m.quan.some((u) => u.nguoi === p.id)) return "dang_trong_tran";
  if (s.dangKy.some((q) => q.id === p.id)) return "da_dang_ky";
  if (m && TICKS - m.nhip > ARENA.lateJoin) {
    const people = (phe: ArenaSide) => m.quan.filter((u) => u.phe === phe && u.nguoi !== null).length;
    const side: ArenaSide = people(0) !== people(1) ? (people(0) < people(1) ? 0 : 1) : m.diem[0] <= m.diem[1] ? 0 : 1;
    const bot = m.quan.find((u) => u.phe === side && u.nguoi === null) ?? m.quan.find((u) => u.nguoi === null);
    if (bot) {
      Object.assign(bot, { nguoi: p.id, ten: p.ten, heSau: p.he, tuDong: false, cuoi: m.nhip, vao: m.nhip, lenh: null, ha: 0, thua: 0, gay: 0, giu: 0, soLenh: 0 });
      return null;
    }
  }
  s.dangKy.push({ id: p.id, ten: p.ten, he: p.he });
  return null;
}

export function arenaLeave(s: ArenaState, id: number, now: number): void {
  advanceArena(s, now);
  s.dangKy = s.dangKy.filter((p) => p.id !== id);
}

export function arenaOrder(s: ArenaState, id: number, o: ArenaOrder, now: number): ArenaError | null {
  advanceArena(s, now);
  const m = s.tran, u = m?.quan.find((q) => q.nguoi === id);
  if (!m || !u) return "khong_trong_tran";
  if (o.loai === "he") {
    if (!TROOP_IDS.includes(o.he)) return "lenh_sai";
    u.heSau = o.he;
    return null;
  }
  if (o.loai === "di") {
    if (!Number.isFinite(o.x) || !Number.isFinite(o.z)) return "lenh_sai";
    const fit = (v: number) => Math.min(ARENA.size - 2, Math.max(2, v));
    u.lenh = { loai: "di", x: fit(o.x), z: fit(o.z) };
  } else if (o.loai === "cu_diem") {
    if (!m.cuDiem[o.id]) return "lenh_sai";
    u.lenh = { loai: "cu_diem", id: o.id };
  } else {
    if (m.quan[o.id]?.phe !== 1 - u.phe) return "lenh_sai";
    u.lenh = { loai: "danh", id: o.id };
  }
  u.tuDong = false;
  u.cuoi = m.nhip;
  u.soLenh++;
  return null;
}

/** Đạo quân đang nhắm tới chỗ nào. null = đứng yên. */
function goal(m: ArenaMatch, u: ArenaUnit, i: number): [number, number] | null {
  const o = u.lenh;
  if (!o) return null;
  if (o.loai === "di") return [o.x, o.z];
  if (o.loai === "cu_diem") {
    const p = ARENA.points[o.id]!, [dx, dz] = SPOTS[i % ARENA.team]!;
    return [p.x + dx, p.z + (u.phe ? -dz : dz)];
  }
  const e = m.quan[o.id]!;
  if (e.n <= 0) return null;
  // Đuổi tới sát thì dừng
  const d = dist(u.x, u.z, e.x, e.z), k = d > 2.4 ? (d - 2.4) / d : 0;
  return [u.x + (e.x - u.x) * k, u.z + (e.z - u.z) * k];
}

/** Một giây của trận. Mọi bước đều tính trên trạng thái đầu bước, nên thứ tự quân trong danh sách không làm ai được lợi. */
function step(m: ArenaMatch): void {
  m.nhip++;
  const now = m.nhip, Q = m.quan;
  Q.forEach((u, i) => {
    if (u.n <= 0 && now >= u.song) {
      [u.x, u.z] = home(u.phe, i);
      Object.assign(u, { he: u.heSau, n: ARENA.troops, noi: 0 });
      if (u.lenh?.loai === "danh") u.lenh = null;
    }
    if (u.lenh?.loai === "danh" && Q[u.lenh.id]!.n <= 0) u.lenh = null;
    if (u.nguoi !== null && now - u.cuoi > (u.lenh ? ARENA.idleBusy : ARENA.idle)) u.tuDong = true;
  });
  // Bot nghĩ lại mỗi 4 giây, lệch nhau để không đổi ý cùng lúc
  const plans = Q.map((u, i) => (u.tuDong && u.n > 0 && (!u.lenh || (now + i) % 4 === 0) ? think(m, u, i) : u.lenh));
  Q.forEach((u, i) => (u.lenh = plans[i]!));

  const near = (u: ArenaUnit, r: number) => {
    let best = -1, bestD = r;
    Q.forEach((e, j) => {
      if (e.phe === u.phe || e.n <= 0) return;
      const d = dist(u.x, u.z, e.x, e.z);
      if (d < bestD) { bestD = d; best = j; }
    });
    return best;
  };
  const moves = Q.map((u, i): [number, number] => {
    const g = u.n > 0 ? goal(m, u, i) : null;
    if (!g) return [u.x, u.z];
    const d = dist(u.x, u.z, g[0], g[1]), v = ARENA.speed * TROOPS[u.he].speed * (near(u, ARENA.range) >= 0 ? ARENA.engaged : 1);
    return d <= v ? g : [u.x + ((g[0] - u.x) * v) / d, u.z + ((g[1] - u.z) * v) / d];
  });
  Q.forEach((u, i) => ([u.x, u.z] = moves[i]!));

  fight(m, near);

  Q.forEach((u) => {
    const b = ARENA.bases[u.phe];
    if (u.n > 0 && dist(u.x, u.z, b[0], b[1]) < ARENA.healRange && near(u, ARENA.range) < 0) u.n = Math.min(ARENA.troops, u.n + ARENA.heal);
  });
  capture(m);
}

function fight(m: ArenaMatch, near: (u: ArenaUnit, r: number) => number): void {
  const Q = m.quan, pairs: { from: number; to: number; ground: 0 }[] = [];
  Q.forEach((u, i) => {
    if (u.n <= 0) return;
    // Đánh đúng quân được lệnh nếu trong tầm, không thì đánh quân gần nhất
    const o = u.lenh, e = o?.loai === "danh" ? Q[o.id]! : null;
    const to = e && e.n > 0 && dist(u.x, u.z, e.x, e.z) < ARENA.range && o?.loai === "danh" ? o.id : near(u, ARENA.range);
    if (to >= 0) pairs.push({ from: i, to, ground: 0 });
  });
  const all = new Map<number, Fighter>();
  for (const { from, to } of pairs) for (const i of [from, to]) if (!all.has(i)) all.set(i, { ...BASE[Q[i]!.he], n: Q[i]!.n, noi: Q[i]!.noi, mat: [0, 0, 0] });
  const blows = tick(all, pairs);
  m.don = blows.map((b) => [b.from, b.to, b.skill ? 1 : 0]);
  for (const b of blows) Q[b.from]!.gay += Math.min(b.damage, Q[b.to]!.n);
  for (const [i, f] of all) {
    const u = Q[i]!;
    u.n = f.n < 1 ? 0 : f.n;
    u.noi = f.noi;
    if (u.n > 0) continue;
    u.song = m.nhip + ARENA.respawn;
    u.thua++;
    m.diem[1 - u.phe]! += ARENA.killPoints;
    const last = blows.filter((b) => b.to === i).sort((a, b) => b.damage - a.damage || a.from - b.from)[0]!;
    Q[last.from]!.ha++;
  }
}

function capture(m: ArenaMatch): void {
  m.cuDiem.forEach((c, k) => {
    const p = ARENA.points[k]!, here = m.quan.filter((u) => u.n > 0 && dist(u.x, u.z, p.x, p.z) <= ARENA.capture);
    const lead = here.reduce((n, u) => n + (u.phe ? -1 : 1), 0), power = Math.max(-ARENA.captureMax, Math.min(ARENA.captureMax, lead));
    if (power) {
      const before = c.muc;
      c.muc = Math.max(-ARENA.captureSeconds, Math.min(ARENA.captureSeconds, c.muc + power));
      if (c.muc === ARENA.captureSeconds) c.giu = 0;
      else if (c.muc === -ARENA.captureSeconds) c.giu = 1;
      else if ((c.giu === 0 && c.muc <= 0) || (c.giu === 1 && c.muc >= 0)) c.giu = null;
      if (before !== c.muc) for (const u of here) if ((u.phe ? -1 : 1) * power > 0) u.giu++;
    }
    if (c.giu !== null) {
      m.diem[c.giu] += p.points;
      for (const u of here) if (u.phe === c.giu) u.giu++;
    }
  });
}

/** Bot chọn việc: yếu quá thì về nhà hồi quân, không thì chấm điểm từng cứ điểm rồi tới chỗ đáng nhất. */
function think(m: ArenaMatch, u: ArenaUnit, i: number): ArenaTarget {
  const Q = m.quan, b = ARENA.bases[u.phe], mass = u.n / ARENA.troops;
  const back = u.lenh?.loai === "di" && mass < 0.9;
  if (back || (mass < 0.3 && !Q.some((e) => e.phe !== u.phe && e.n > 0 && dist(u.x, u.z, e.x, e.z) < ARENA.range))) return { loai: "di", x: b[0], z: b[1] };
  // Phe đang dẫn thì bot lơ là hơn, phe đang thua thì tập trung hơn, để trận đấu giằng co tới cuối
  const lead = m.diem[u.phe] - m.diem[1 - u.phe]!, ease = Math.max(0.5, Math.min(2, 1 + lead / 1000));
  let best = 0, most = -Infinity;
  ARENA.points.forEach((p, k) => {
    let ours = 0, theirs = 0;
    Q.forEach((q, j) => {
      if (j === i || q.n <= 0) return;
      if (q.phe === u.phe) { if (q.lenh?.loai === "cu_diem" && q.lenh.id === k) ours += q.n / ARENA.troops; }
      else if (dist(q.x, q.z, p.x, p.z) < 14) theirs += q.n / ARENA.troops;
    });
    const mine = m.cuDiem[k]!.giu === u.phe && m.cuDiem[k]!.muc * (u.phe ? -1 : 1) > ARENA.captureSeconds * 0.6;
    let v = mine ? (theirs > 0 ? 0.85 : 0) : 0.8;
    v += (p.points - 1) * 0.2 - dist(u.x, u.z, p.x, p.z) / 75;
    // Đủ người rồi thì đi chỗ khác. Thiếu người thì chỉ tới khi gộp lại đủ sức, không đi lẻ vào chỗ chết
    if (ours > Math.min(ARENA.crowd, theirs * 1.4 + 0.6)) v -= 0.8;
    else if (theirs > 0) v += ours + mass > theirs * 0.8 ? 0.25 : -0.55 + 0.15 * ours;
    if (u.lenh?.loai === "cu_diem" && u.lenh.id === k) v += 0.3;
    v += hash2(m.nhip * 8 + k, i, m.hat) * 0.45 * ease;
    if (v > most) { most = v; best = k; }
  });
  // Lần hồi sinh tới chọn hệ khắc được hệ đông nhất bên kia, một phần ba số lần thì chọn bừa cho khó đoán
  if (u.nguoi === null) {
    const count = (h: TroopId) => Q.filter((q) => q.phe !== u.phe && q.he === h).length;
    const common = [...TROOP_IDS].sort((x, y) => count(y) - count(x))[0]!, luck = hash2(m.nhip, i, m.hat + 9);
    u.heSau = luck < 1 / 3 ? TROOP_IDS[Math.floor(luck * 9)]! : beater(common);
  }
  return { loai: "cu_diem", id: best };
}

/** Công trạng của một đạo quân, dùng để xếp hạng trong trận. */
export const arenaMerit = (u: Pick<ArenaUnit, "ha" | "gay" | "giu">): number => Math.round(u.ha * 20 + u.gay / 50 + u.giu / 5);

function finish(s: ArenaState, m: ArenaMatch): void {
  const [a, b] = m.diem, thang: ArenaSide | null = a === b ? null : a > b ? 0 : 1, R = ARENA.reward;
  const hang = m.quan.map((u) => ({ u, cong: arenaMerit(u) })).sort((p, q) => q.cong - p.cong || m.quan.indexOf(p.u) - m.quan.indexOf(q.u)).map(({ u, cong }, i, list): ArenaResultRow => {
    const best = list.findIndex((k) => k.u.phe === u.phe) === i;
    const full = (thang === null ? R.draw : thang === u.phe ? R.win : R.lose) + Math.min(R.maxKills, u.ha) * R.kill + (best ? R.best : 0);
    const lazy = u.soLenh < R.orders || u.vao > TICKS / 2;
    return { ten: u.ten, nguoi: u.nguoi, phe: u.phe, cong, ha: u.ha, thua: u.thua, giu: u.giu, danhVong: u.nguoi === null ? 0 : lazy ? Math.floor(full / 2) : full };
  });
  for (const r of hang) if (r.nguoi !== null) {
    const t = (s.thanhTich[r.nguoi] ??= [0, 0]);
    t[0]++;
    t[1] += r.cong;
  }
  s.ketQua = { so: m.so, luc: m.t0 + TICKS * STEP, thang, diem: [a, b], hang };
  s.tran = null;
  s.tin.push({ loai: "het_tran", ketQua: s.ketQua });
}

export type ArenaUnitView = Pick<ArenaUnit, "phe" | "ten" | "he" | "x" | "z" | "ha" | "thua"> & {
  /** Vị trí trong danh sách, dùng khi ra lệnh đánh */
  id: number;
  bot: boolean;
  /** Số quân, làm tròn. 0 = đang chờ hồi sinh */
  n: number;
  /** Nội lực, 0 tới 1 */
  noi: number;
  /** Giờ hồi sinh */
  song: number;
};

export interface ArenaViewData {
  /** Giờ mở trận kế tiếp, số người đã đăng ký, và mình có trong đó không */
  tiep: number;
  soDangKy: number;
  dangKy: boolean;
  /** Còn chỗ để vào giữa trận đang diễn ra */
  vaoDuoc: boolean;
  tran: {
    so: number;
    /** Giờ của nhịp vừa tính, và giờ hết trận */
    luc: number;
    het: number;
    diem: [number, number];
    cuDiem: ArenaPoint[];
    quan: ArenaUnitView[];
    don: ArenaMatch["don"];
    /** Đạo quân của người xem. null = chỉ đứng xem */
    toi: { id: number; heSau: TroopId; lenh: ArenaTarget | null; tuDong: boolean; cong: number } | null;
  } | null;
  ketQua: (ArenaResult & { toi: number }) | null;
}

export function arenaView(s: ArenaState, viewer: number | null): ArenaViewData {
  const m = s.tran, i = m && viewer !== null ? m.quan.findIndex((u) => u.nguoi === viewer) : -1, me = m?.quan[i];
  const r1 = (v: number) => Math.round(v * 100) / 100;
  return {
    tiep: s.tiep, soDangKy: s.dangKy.length, dangKy: s.dangKy.some((p) => p.id === viewer),
    vaoDuoc: !!m && !me && TICKS - m.nhip > ARENA.lateJoin && m.quan.some((u) => u.nguoi === null),
    tran: m && {
      so: m.so, luc: m.t0 + m.nhip * STEP, het: m.t0 + TICKS * STEP, diem: [...m.diem], cuDiem: m.cuDiem.map((c) => ({ ...c })), don: m.don,
      quan: m.quan.map((u, id) => ({ id, phe: u.phe, ten: u.ten, he: u.he, bot: u.nguoi === null, x: r1(u.x), z: r1(u.z), n: Math.ceil(u.n), noi: r1(u.noi / 1000), song: m.t0 + u.song * STEP, ha: u.ha, thua: u.thua })),
      toi: me ? { id: i, heSau: me.heSau, lenh: me.lenh, tuDong: me.tuDong, cong: arenaMerit(me) } : null,
    },
    ketQua: s.ketQua && { ...s.ketQua, toi: viewer === null ? -1 : s.ketQua.hang.findIndex((r) => r.nguoi === viewer) },
  };
}

import { CONFIG, SECTS, marchSpeed, type SectId } from "./config";
import { arrivalTime, pathLength, positionAt } from "./march";
import { findPath, shorten, type Point } from "./path";
import { pickBase } from "./spawn";

export interface Player {
  id: number;
  name: string;
  sect: SectId;
  base: Point;
  /** Bản băm mã khôi phục. Không bao giờ gửi cho ai */
  key: string;
  created: number;
}

/** di = đang tới đích, dung = đóng quân ngoài bản đồ, ve = đang về tổng đàn. Quân ở nhà thì không có trong danh sách. */
export type ArmyState = "di" | "dung" | "ve";

export interface Army {
  id: number;
  owner: number;
  slot: number;
  state: ArmyState;
  path: Point[];
  t0: number;
  speed: number;
}

/** Vùng nhìn, tính bằng mảnh 32 ô: từ mảnh (x0, z0) tới trước mảnh (x1, z1). */
export type Area = [x0: number, z0: number, x1: number, z1: number];
export const CHUNK = 32;

export type RealmError = "ten_khong_hop_le" | "trung_ten" | "het_cho" | "khong_toi_duoc" | "da_o_do" | "khong_co_quan";

const PLAYER_ROWS = 16, ARMY_ROWS = 4;
/** Số dòng lưu trữ mà Realm dùng: dòng 0-15 là người chơi, 16-19 là hành quân */
export const REALM_ROWS = PLAYER_ROWS + ARMY_ROWS;
/** Mỗi người tối đa 8 đạo quân, để mã đạo quân luôn suy ra được từ mã người */
const MAX_SLOTS = 8;

interface PlayerRow { nguoi: Player[] }
interface ArmyRow { quan: Army[]; lenh: [player: number, session: string, n: number][] }

/** Tên gồm chữ, số và dấu cách, 2-16 ký tự. Trả về tên đã chuẩn hóa, hoặc null. */
export function cleanName(raw: string): string | null {
  const s = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  const len = [...s].length;
  return len >= 2 && len <= 16 && /^[\p{L}\p{M}\p{N} ]+$/u.test(s) && /\p{L}/u.test(s) ? s : null;
}

/** Đoạn thẳng có cắt hình chữ nhật không (thuật toán Liang-Barsky). */
function crosses([ax, az]: Point, [bx, bz]: Point, x0: number, z0: number, x1: number, z1: number): boolean {
  let lo = 0, hi = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
    if (lo > hi) return false;
  }
  return true;
}

export const pointInArea = ([x, z]: Point, a: Area): boolean => x >= a[0] * CHUNK && x < a[2] * CHUNK && z >= a[1] * CHUNK && z < a[3] * CHUNK;

/**
 * Đường đi có chạm vùng nhìn không. Xét cả đường chứ không xét vị trí hiện tại, nên người xem biết trước
 * đạo quân sắp đi vào, và máy chủ không phải canh từng giây.
 */
export function armyInArea(m: Army, a: Area): boolean {
  if (m.path.length === 1) return pointInArea(m.path[0]!, a);
  return m.path.some((p, i) => i > 0 && crosses(m.path[i - 1]!, p, a[0] * CHUNK, a[1] * CHUNK, a[2] * CHUNK, a[3] * CHUNK));
}

/**
 * Toàn bộ trạng thái và luật của thế giới. Không biết gì về mạng, ổ đĩa hay đồng hồ: giờ luôn được truyền vào.
 * Nhờ vậy ngủ bao lâu rồi thức dậy, kết quả cũng giống như chưa từng ngủ.
 */
export class Realm {
  readonly players = new Map<number, Player>();
  readonly armies = new Map<number, Army>();
  /** Dòng lưu trữ cần ghi lại */
  readonly dirty = new Set<number>();
  /** Đạo quân thay đổi từ lần báo tin trước */
  readonly changed = new Set<number>();
  private readonly byKey = new Map<string, Player>();
  private readonly names = new Set<string>();
  private readonly lastCommand = new Map<number, [session: string, n: number]>();

  load(row: number, json: string): void {
    if (row < PLAYER_ROWS) {
      for (const p of (JSON.parse(json) as PlayerRow).nguoi) this.index(p);
    } else if (row < REALM_ROWS) {
      const r = JSON.parse(json) as ArmyRow;
      for (const a of r.quan) this.armies.set(a.id, a);
      for (const [id, session, n] of r.lenh) this.lastCommand.set(id, [session, n]);
    }
  }

  row(row: number): string {
    if (row < PLAYER_ROWS) return JSON.stringify({ nguoi: [...this.players.values()].filter((p) => p.id % PLAYER_ROWS === row) } satisfies PlayerRow);
    const mine = (id: number) => PLAYER_ROWS + (id % ARMY_ROWS) === row;
    return JSON.stringify({
      quan: [...this.armies.values()].filter((a) => mine(a.owner)),
      lenh: [...this.lastCommand].filter(([id]) => mine(id)).map(([id, [s, n]]) => [id, s, n]),
    } satisfies ArmyRow);
  }

  private index(p: Player): void {
    this.players.set(p.id, p);
    this.byKey.set(p.key, p);
    this.names.add(p.name.toLocaleLowerCase("vi"));
  }

  findByKey(key: string): Player | undefined {
    return this.byKey.get(key);
  }

  /** Lập phái mới. Gọi lại với cùng một mã thì trả về đúng người cũ, nên gửi lại không tạo hai tài khoản. */
  join(rawName: string, sect: SectId, key: string, now: number, seed: number): Player | RealmError {
    const old = this.byKey.get(key);
    if (old) return old;
    const name = cleanName(rawName);
    if (!name) return "ten_khong_hop_le";
    if (this.names.has(name.toLocaleLowerCase("vi"))) return "trung_ten";
    const base = this.players.size < CONFIG.world.maxPlayers ? pickBase([...this.players.values()].map((p) => p.base), seed) : null;
    if (!base) return "het_cho";
    const p: Player = { id: Math.max(0, ...this.players.keys()) + 1, name, sect, base, key, created: now };
    this.index(p);
    this.dirty.add(p.id % PLAYER_ROWS);
    return p;
  }

  /** Đã làm lệnh này chưa? Client gửi lại sau khi mất mạng thì không làm lần hai. */
  isRepeat(player: number, session: string, n: number): boolean {
    const last = this.lastCommand.get(player);
    return !!last && last[0] === session && n <= last[1];
  }

  markDone(player: number, session: string, n: number): void {
    this.lastCommand.set(player, [session, n]);
    this.dirty.add(PLAYER_ROWS + (player % ARMY_ROWS));
  }

  private touch(a: Army, gone = false): void {
    if (gone) this.armies.delete(a.id); else this.armies.set(a.id, a);
    this.changed.add(a.id);
    this.dirty.add(PLAYER_ROWS + (a.owner % ARMY_ROWS));
  }

  armyOf(owner: number, slot: number): Army | undefined {
    return this.armies.get(owner * MAX_SLOTS + slot);
  }

  /** Điều quân tới một điểm. Đang đi giữa đường thì đổi hướng từ chỗ đang đứng. */
  march(owner: number, slot: number, target: Point, now: number): RealmError | null {
    this.advance(now);
    const p = this.players.get(owner)!;
    const near = (b: Point) => Math.hypot(b[0] - target[0], b[1] - target[1]) < CONFIG.base.radius;
    if (near(p.base)) return this.recall(owner, slot, now);
    const cur = this.armyOf(owner, slot);
    const at = cur && positionAt(cur, now);
    let path = findPath(at ? [at.x, at.z] : p.base, target, SECTS[p.sect].crossesMountains);
    if (!path) return "khong_toi_duoc";
    const host = [...this.players.values()].find((q) => near(q.base));
    if (host) path = shorten(path, CONFIG.base.stop);
    if (pathLength(path) < CONFIG.march.minDistance) return "da_o_do";
    this.touch({ id: owner * MAX_SLOTS + slot, owner, slot, state: "di", path, t0: now, speed: marchSpeed(p.sect) });
    return null;
  }

  recall(owner: number, slot: number, now: number): RealmError | null {
    this.advance(now);
    const p = this.players.get(owner)!, cur = this.armyOf(owner, slot);
    if (!cur) return "khong_co_quan";
    if (cur.state === "ve") return null;
    const at = positionAt(cur, now);
    const path = findPath([at.x, at.z], p.base, SECTS[p.sect].crossesMountains)!;
    if (pathLength(path) < 0.05) this.touch(cur, true);
    else this.touch({ ...cur, state: "ve", path, t0: now });
    return null;
  }

  /** Giờ của sự kiện gần nhất sắp xảy ra, để đặt báo thức. */
  nextEvent(): number | null {
    let t = Infinity;
    for (const a of this.armies.values()) if (a.state !== "dung") t = Math.min(t, arrivalTime(a));
    return t === Infinity ? null : t;
  }

  /** Xử lý mọi sự kiện đã tới giờ, đúng thứ tự thời gian. */
  advance(now: number): void {
    const due = [...this.armies.values()].filter((a) => a.state !== "dung" && arrivalTime(a) <= now).sort((a, b) => arrivalTime(a) - arrivalTime(b) || a.id - b.id);
    for (const a of due) {
      if (a.state === "ve") this.touch(a, true);
      else this.touch({ ...a, state: "dung", path: [a.path.at(-1)!], t0: arrivalTime(a) });
    }
  }
}

import { CONFIG, MAP, MAX_SLOTS, Realm, SECT_IDS, STANCE_IDS, type Area, type Point, type SectId } from "@giang-ho/core";
import { applyOrder, meView, snapshot, updates, type ErrorCode, type OrderMessage } from "@giang-ho/protocol";
import type { Net, NetEvents, Order } from "./net";

const WHOLE: Area = [0, 0, 8, 8];
const BOTS = 24;

/**
 * Bản chơi thử không có máy chủ: chạy thẳng luật chơi (Realm) trong trình duyệt, với vài môn phái do máy điều khiển.
 * Không lưu gì cả. Tải lại trang là chơi lại từ đầu.
 */
export class DemoNet implements Net {
  private readonly realm = new Realm();
  private me = 0;

  constructor(private readonly on: NetEvents) {
    const now = Date.now();
    this.realm.start(now, now % 2 ** 31);
    for (let i = 1; i <= BOTS; i++) {
      const p = this.realm.join(`Máy ${i}`, SECT_IDS[i % 3]!, `may-${i}`, now, i * 97);
      if (typeof p !== "string") p.moi = 0;
    }
    for (let i = 1; i <= BOTS; i += 2) this.botMove(i);
    this.realm.news.clear();
    on.state({ status: "demo" });
    setInterval(() => this.tick(), 500);
  }

  now(): number {
    return Date.now();
  }

  async join(ten: string, phai: SectId): Promise<ErrorCode | null> {
    const p = this.realm.join(ten, phai, "toi", Date.now(), Math.floor(Math.random() * 2 ** 31));
    if (typeof p === "string") return p;
    this.me = p.id;
    // Chơi thử thì tặng sẵn vài món võ học để lắp thử, ngoài đời phải nhặt từng mảnh
    p.vo.hoc = ["hieu_chung", "truc_anh", "dam_thuy", "da_vu", "hoi_thoa", "hoa_dien", "tra_ma"];
    p.vo.manh = { thao_duong: 10, suong_nhan: 6, lo_hoa: 12 };
    this.on.message({ t: "chao", n: 0, gioMayChu: Date.now(), phienBan: 0, online: 1, thucTu: 0, toi: meView(this.realm, p.id) });
    this.on.message(snapshot(this.realm, p.id, WHOLE));
    this.realm.news.clear();
    return null;
  }

  async login(): Promise<ErrorCode | null> {
    return "sai_ma";
  }

  async order(o: Order): Promise<ErrorCode | null> {
    const e = applyOrder(this.realm, this.me, { ...o, n: 0 } as OrderMessage, Date.now());
    this.push();
    return e;
  }

  look(): void {}

  private botMove(id: number): void {
    const p = this.realm.players.get(id)!, b = p.base, now = Date.now(), k = Math.random();
    const near = [...this.realm.camps.values()].filter((c) => c.cap <= 2 && c.tu <= now && Math.hypot(c.x - b[0], c.z - b[1]) < 45);
    const camp = near[Math.floor(Math.random() * near.length)];
    if (k < 0.6 && camp) { this.realm.march(id, 0, { muc: camp.id }, now); return; }
    const r = MAP.regions[Math.floor(Math.random() * MAP.regions.length)]!, clamp = (v: number) => Math.min(Math.max(v, 0), MAP.size);
    const to: Point = k > 0.9 ? [r.x, r.z] : [b[0] + (Math.random() - 0.5) * 50, b[1] + (Math.random() - 0.5) * 50];
    this.realm.march(id, 0, [clamp(to[0]), clamp(to[1])], now);
  }

  private tick(): void {
    this.realm.advance(Date.now());
    if (Math.random() < 0.15) {
      const id = 1 + Math.floor(Math.random() * BOTS), a = this.realm.armyOf(id, 0);
      if (!a) this.botMove(id);
      else if (a.state === "dung" && Date.now() - a.t0 > CONFIG.combat.escapeMs) this.realm.recall(id, 0, Date.now());
    }
    this.botStances(Date.now());
    this.push();
  }

  /** Máy cũng biết luận võ: ra thế ngẫu nhiên sau vài giây. */
  private botStances(now: number): void {
    for (const d of this.realm.duels) for (const { id, the } of d.ben) {
      const owner = Math.floor(id / MAX_SLOTS);
      if (the || d.xong !== null || owner === this.me || now < d.han - 12_000 || Math.random() > 0.2) continue;
      this.realm.pickStance(owner, id % MAX_SLOTS, [0, 1, 2].map(() => STANCE_IDS[Math.floor(Math.random() * 3)]!), now);
    }
  }

  private push(): void {
    if (this.realm.news.empty) return;
    if (this.me) for (const m of updates(this.realm, this.me, WHOLE)) this.on.message(m);
    this.realm.news.clear();
  }
}

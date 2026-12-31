import { BOT_SECTS, MAX_SLOTS, Realm, STANCE_IDS, WAR_HOURS, newScroll, type Area, type SectId } from "@giang-ho/core";
import { applyOrder, arenaMessage, meView, scrollMessage, seasonMessage, snapshot, updates, type ErrorCode, type OrderMessage } from "@giang-ho/protocol";
import type { Net, NetEvents, Order } from "./net";

const WHOLE: Area = [0, 0, 8, 8];
/** Mười môn phái máy đã chơi trước chừng này, để người vào thử gặp một thế giới đang sống */
const HEAD_START_MS = 26 * 3_600_000;

/**
 * Bản chơi thử không có máy chủ: chạy thẳng luật chơi (Realm) trong trình duyệt, với mười môn phái máy như trên máy chủ thật.
 * Khung tranh đoạt mở cả ngày, để lúc nào vào thử cũng gặp bí kíp.
 * Không lưu gì cả. Tải lại trang là chơi lại từ đầu.
 */
export class DemoNet implements Net {
  /** Bắt đầu từ tuần 3 để thử được mọi thứ ngay */
  private readonly realm = new Realm({ mua: { tuan: 3 } });
  private me = 0;
  private arena = false;

  constructor(private readonly on: NetEvents) {
    const now = Date.now();
    this.realm.botsOn = true;
    this.realm.start(now - HEAD_START_MS, now % 2 ** 31);
    this.realm.advance(now);
    Object.assign(WAR_HOURS, { from: 0, to: 24 });
    // Bốn mươi giây đầu để người chơi dựng phái và nhìn quanh, rồi sách mới hiện
    this.realm.scroll = { ...newScroll(now, now), when: now + 40_000 };
    this.gossip(now);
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
    for (const m of [...seasonMessage(this.realm, p.id, Date.now()), arenaMessage(this.realm, p.id), scrollMessage(this.realm, p.id)]) this.on.message(m);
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

  askSeason(): void {
    this.realm.news.mua.add(this.me);
    this.push();
  }

  watchArena(on: boolean): void {
    this.arena = on;
    if (on) this.realm.news.san.add(this.me);
    this.push();
  }

  openArena(): void {
    this.realm.openArena(Date.now());
    this.push();
  }

  /** Giang hồ có sẵn chuyện để xem: bảng điểm, phe phái, vài người đang bị truy nã. */
  private gossip(now: number): void {
    for (let i = 1; i <= BOT_SECTS.length; i++) {
      for (let k = 0; k < 2 + ((i * 7) % 9); k++) this.realm.deed({ loai: "dep_trai", nguoi: i, so: 1 + ((i + k) % 6) }, now);
      if (i % 4 === 3) for (let k = 0; k < 3 + (i % 4); k++) this.realm.deed({ loai: "cuop", nguoi: i }, now);
      this.realm.chooseSide(i, i % 2 ? "ta" : "chinh", now);
    }
  }

  private tick(): void {
    this.realm.advance(Date.now());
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
    if (this.me) for (const m of updates(this.realm, this.me, WHOLE, this.arena)) this.on.message(m);
    this.realm.news.clear();
  }
}

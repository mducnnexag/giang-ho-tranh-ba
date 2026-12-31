import { Realm, WAR_HOURS, newScroll, type Area, type SectId } from "@giang-ho/core";
import { applyOrder, meView, scrollMessage, snapshot, updates, type ErrorCode, type OrderMessage } from "@giang-ho/protocol";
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
  private readonly realm = new Realm();
  private me = 0;

  constructor(private readonly on: NetEvents) {
    const now = Date.now();
    this.realm.botsOn = true;
    this.realm.start(now - HEAD_START_MS, now % 2 ** 31);
    this.realm.advance(now);
    Object.assign(WAR_HOURS, { from: 0, to: 24 });
    // Bốn mươi giây đầu để người chơi dựng phái và nhìn quanh, rồi sách mới hiện
    this.realm.scroll = { ...newScroll(now, now), when: now + 40_000 };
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
    this.on.message({ t: "chao", n: 0, gioMayChu: Date.now(), phienBan: 0, online: 1, thucTu: 0, toi: meView(this.realm, p.id) });
    this.on.message(snapshot(this.realm, p.id, WHOLE));
    this.on.message(scrollMessage(this.realm, p.id));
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

  private tick(): void {
    this.realm.advance(Date.now());
    this.push();
  }

  private push(): void {
    if (this.realm.news.empty) return;
    if (this.me) for (const m of updates(this.realm, this.me, WHOLE)) this.on.message(m);
    this.realm.news.clear();
  }
}

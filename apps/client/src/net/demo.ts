import { MAP, Realm, SECT_IDS, type Area, type Point, type SectId } from "@giang-ho/core";
import { difference, meView, snapshot, type ErrorCode } from "@giang-ho/protocol";
import type { Net, NetEvents, Order } from "./net";

const WHOLE: Area = [0, 0, 8, 8];
const BOTS = 24;

/**
 * Bản xem thử không có máy chủ: chạy thẳng luật chơi (Realm) trong trình duyệt, với vài môn phái do máy điều khiển.
 * Không lưu gì cả. Tải lại trang là chơi lại từ đầu.
 */
export class DemoNet implements Net {
  private readonly realm = new Realm();
  private me = 0;

  constructor(private readonly on: NetEvents) {
    for (let i = 1; i <= BOTS; i++) this.realm.join(`Máy ${i}`, SECT_IDS[i % 3]!, `may-${i}`, Date.now(), i * 97);
    for (let i = 1; i <= BOTS; i += 2) this.botMove(i);
    this.realm.changed.clear();
    on.state({ status: "demo" });
    setInterval(() => this.tick(), 1000);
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
    return null;
  }

  async login(): Promise<ErrorCode | null> {
    return "sai_ma";
  }

  async order(o: Order): Promise<ErrorCode | null> {
    const e = o.t === "hanhQuan" ? this.realm.march(this.me, o.doi, o.dich, Date.now()) : this.realm.recall(this.me, o.doi, Date.now());
    this.push();
    return e;
  }

  look(): void {}

  private botMove(id: number): void {
    const b = this.realm.players.get(id)!.base, r = MAP.regions[Math.floor(Math.random() * MAP.regions.length)]!;
    const far = Math.random() < 0.35;
    const to: Point = far ? [r.x, r.z] : [b[0] + (Math.random() - 0.5) * 50, b[1] + (Math.random() - 0.5) * 50];
    this.realm.march(id, 0, [Math.min(Math.max(to[0], 0), MAP.size), Math.min(Math.max(to[1], 0), MAP.size)], Date.now());
  }

  private tick(): void {
    this.realm.advance(Date.now());
    if (Math.random() < 0.3) {
      const id = 1 + Math.floor(Math.random() * BOTS), a = this.realm.armyOf(id, 0);
      if (!a) this.botMove(id);
      else if (a.state === "dung") this.realm.recall(id, 0, Date.now());
    }
    this.push();
  }

  private push(): void {
    if (this.me && this.realm.changed.size) {
      const m = difference(this.realm, this.me, WHOLE, this.realm.changed, []);
      if (m) this.on.message(m);
    }
    this.realm.changed.clear();
  }
}

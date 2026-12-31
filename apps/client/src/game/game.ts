import { CONFIG, SECTS, arrivalTime, findPath, marchSpeed, pathLength, positionAt, shorten, travelTime, type Point } from "@giang-ho/core";
import type { ArmyView, BaseView, Me, ServerMessage } from "@giang-ho/protocol";

export interface Plan {
  /** Điểm sẽ gửi lên máy chủ */
  to: Point;
  path: Point[];
  ms: number;
}

/** Những gì trình duyệt này biết về thế giới. Vị trí quân luôn tính từ giờ máy chủ, không tự đoán. */
export class Game {
  me: Me | null = null;
  readonly bases = new Map<number, BaseView>();
  readonly armies = new Map<number, ArmyView>();
  /** Tăng mỗi khi danh sách thay đổi, để phần vẽ biết lúc nào cần dựng lại */
  version = 0;

  apply(m: ServerMessage): void {
    if (m.t === "chao") {
      this.me = m.toi;
      if (m.toi) this.addBase({ id: m.toi.id, name: m.toi.name, sect: m.toi.sect, x: m.toi.base[0], z: m.toi.base[1] });
    } else if (m.t === "khuVuc") {
      this.bases.clear();
      this.armies.clear();
      m.nha.forEach((b) => this.addBase(b));
      m.quan.forEach((a) => this.armies.set(a.id, a));
    } else if (m.t === "thayDoi") {
      m.nha?.forEach((b) => this.addBase(b));
      m.quan?.forEach((a) => this.armies.set(a.id, a));
      m.xoa?.forEach((id) => this.armies.delete(id));
    }
    this.version++;
  }

  private addBase(b: BaseView): void {
    this.bases.set(b.id, b);
  }

  /** Đạo quân của mình. undefined = đang ở tổng đàn. */
  mine(now: number): ArmyView | undefined {
    for (const a of this.armies.values()) if (a.owner === this.me?.id && !this.isHome(a, now)) return a;
    return undefined;
  }

  /** Đã về tới nhà mà máy chủ chưa kịp báo. */
  isHome(a: ArmyView, now: number): boolean {
    return a.state === "ve" && arrivalTime(a) <= now;
  }

  /** Tính trước đường đi và thời gian, bằng đúng luật của máy chủ. gap = dừng cách đích bao xa. */
  plan(target: Point, gap: number, now: number): Plan | null {
    if (!this.me) return null;
    const a = this.mine(now), at = a && positionAt(a, now);
    let path = findPath(at ? [at.x, at.z] : this.me.base, target, SECTS[this.me.sect].crossesMountains);
    if (path && gap) path = shorten(path, gap);
    if (!path || pathLength(path) < CONFIG.march.minDistance) return null;
    return { to: path.at(-1)!, path, ms: travelTime(path, marchSpeed(this.me.sect)) };
  }
}

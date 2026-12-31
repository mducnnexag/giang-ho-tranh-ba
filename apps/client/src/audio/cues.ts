import { SECTS } from "@giang-ho/core";
import type { ServerMessage } from "@giang-ho/protocol";
import type { Game } from "../game/game";
import { Armies } from "../scene/armies";
import type { World } from "../scene/world";
import { nearness, sound } from "./sound";

/** Nghe tin từ máy chủ rồi chọn tiếng cho hợp. Không quyết định gì về luật chơi. */
export class Cues {
  private threats = 0;
  private clash = 0;
  private jobs = 0;

  constructor(private readonly game: Game, private readonly world: World) {}

  /** Gọi sau khi Game đã nhận tin. */
  hear(m: ServerMessage, now: number): void {
    if (m.t === "bao") sound.play("tinNhan");
    if (m.t === "biKip" && m.moi.some((e) => e.type !== "tam_dung")) sound.play("biKip");
    if (m.t === "baoCao" && this.game.reports.length > m.bao.length) {
      const r = m.bao[0]!;
      if (r.loai !== "do_tham" && r.thang !== null) sound.play(r.thang ? "thang" : "thua");
    }
    if (m.t !== "khuVuc" && m.t !== "thayDoi") return;
    const n = this.game.incoming().length;
    if (n > this.threats) sound.play("biCong");
    this.threats = n;
    if (m.tran) this.battles(now);
  }

  /** Trận gần camera nhất thì nghe rõ nhất. */
  private battles(now: number): void {
    const cam = this.world.rig.camera.position;
    let gan = 0;
    for (const [id, , , , chieu] of this.game.battles.values()) {
      const p = Armies.spot(this.game, id, now);
      if (!p) continue;
      const near = nearness(Math.hypot(cam.x - p[0], cam.y, cam.z - p[1]));
      gan = Math.max(gan, near);
      const a = this.game.armies.get(id), b = this.game.bases.get(id - 10_000), sect = a?.sect ?? b?.sect;
      if (chieu && sect && sect in SECTS && near > 0) sound.play(`tuyetKy.${sect}`, { gan: near });
    }
    const mine = [...this.game.battles.keys()].some((id) => this.game.armies.get(id)?.owner === this.game.me?.id);
    if (gan > 0 && now - this.clash > 700) { this.clash = now; sound.play("giaoTranh", { gan }); }
    sound.mood(mine || gan > 0.6 ? "chien" : "yen");
  }

  /** Mỗi nửa giây: nghe xem có việc xây hay luyện nào vừa xong. */
  tick(now: number): void {
    const e = this.game.economy(now);
    if (!e) return;
    const n = e.xay.length + e.cho.length + (e.luyen ? 1 : 0) + (e.chua ? 1 : 0), done = e.viec.xong;
    const key = Object.values(e.cap).reduce((s, x) => s + x, 0) + done * 1000;
    if (this.jobs && key > this.jobs && n >= 0) sound.play("xayXong");
    this.jobs = key;
  }
}

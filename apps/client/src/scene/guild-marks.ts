import { MAP, SITE_LIST } from "@giang-ho/core";
import * as THREE from "three";
import type { Game } from "../game/game";
import type { Armies } from "./armies";
import { env, withAtmosphere } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import type { Labels } from "./labels";
import { Pool } from "./pool";
import { merge, paint } from "./shapes";

const WHITE = 0xffffff, POLE = 0x4a3226, GOLD = 0xe7b84a, PAPER = 0xfbf0cf, RED = 0xb3392b;
/** Màu bang mình, để liếc qua là biết ai cùng phe */
export const ALLY = 0x35a585;
const OTHERS = [0xc8492f, 0x5f74c4, 0x9a5fb0, 0xd08f2a, 0x6b8f35, 0xb84a78, 0x3b8aa8, 0x84664c];
export const guildColor = (game: Game, guild: number): number => (guild === game.guild.bang?.id ? ALLY : OTHERS[guild % OTHERS.length]!);

/** Phướn dọc treo trên cột cao, luôn quay mặt về camera. */
function banner(): THREE.BufferGeometry {
  const cloth = new THREE.BufferGeometry();
  const v = [0.08, 3.3, 0, 0.08, 1.2, 0, 1.05, 1.2, 0, 0.08, 3.3, 0, 1.05, 1.2, 0, 1.05, 3.3, 0, 0.08, 1.2, 0, 0.56, 0.85, 0, 1.05, 1.2, 0];
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return merge([
    paint(new THREE.CylinderGeometry(0.06, 0.08, 3.7, 5, 1, true).translate(0, 1.85, 0), POLE),
    paint(new THREE.CylinderGeometry(0.045, 0.045, 1.25, 4, 1, true).rotateZ(Math.PI / 2).translate(0.55, 3.33, 0), POLE),
    paint(new THREE.OctahedronGeometry(0.15).translate(0, 3.8, 0), GOLD),
    paint(cloth, WHITE),
  ]);
}

/** Quyển kinh cuộn tròn, buộc dải đỏ. Có thể có vài chục quyển cùng lúc nên giữ dưới 100 tam giác. */
function scroll(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 8).rotateZ(Math.PI / 2), PAPER), paint(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 8, 1, true).rotateZ(Math.PI / 2), RED)];
  for (const s of [-1, 1]) parts.push(paint(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 6, 1, true).rotateZ(Math.PI / 2).translate(s * 0.58, 0, 0), POLE), paint(new THREE.OctahedronGeometry(0.14).translate(s * 0.72, 0, 0), GOLD));
  return merge(parts);
}

const flat = (inner: number, outer: number) => paint(new THREE.RingGeometry(inner, outer, 32).rotateX(-Math.PI / 2), WHITE);

/** Phướn và vòng màu của bang ở danh sơn, cửa ải; quyển kinh của Đạo Kinh Đêm ở nhà, dưới đất và trên đầu quân đang mang. */
export class GuildMarks {
  readonly group = new THREE.Group();
  private readonly banners: Pool;
  private readonly rings: Pool;
  private readonly scrolls: Pool;
  private seen = -1;
  private readonly spots: { id: number; x: number; y: number; z: number; ring: number }[];
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 7);

  constructor(private readonly ground: Ground, private readonly labels: Labels, private readonly armies: Armies) {
    const cloth = withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    this.banners = new Pool(banner(), cloth, SITE_LIST.length);
    this.scrolls = new Pool(scroll(), cloth, 80);
    this.rings = new Pool(flat(4.5, 4.95), withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), { tint: true }), SITE_LIST.length + 60);
    this.group.add(this.banners.mesh, this.rings.mesh, this.scrolls.mesh);
    // Phướn cắm cạnh bảo tháp, hoặc trên nóc cửa ải
    this.spots = SITE_LIST.map((s) => {
      const gate = MAP.passes.find((p) => p.id === s.id)?.type === "gate", side = s.kind === "danh_son" ? 2.3 : gate ? 0 : 1.7;
      return { id: s.id, x: s.x + side, y: gate ? ground.at(s.x, s.z) + 5.2 : ground.at(s.x + side, s.z + side), z: s.z + side, ring: s.kind === "danh_son" ? 1 : 0.8 };
    });
  }

  private sync(game: Game): void {
    this.seen = game.version;
    for (const s of SITE_LIST) {
      const g = game.guildInfo(game.sites[s.id]?.guild ?? null);
      this.labels.rename(`${s.kind === "danh_son" ? "site" : "pass"}${s.id}`, g ? `[${g.tag}] ${s.name}` : s.name);
    }
  }

  update(game: Game, rig: CameraRig, frustum: THREE.Frustum): void {
    if (this.seen !== game.version) this.sync(game);
    const near = rig.level === "near", scale = Math.max(1.1, rig.distance * 0.012), time = env.uTime.value;
    for (const p of [this.banners, this.rings, this.scrolls]) p.begin();
    for (const s of this.spots) {
      const guild = game.sites[s.id]?.guild ?? null, i = SITE_LIST.find((k) => k.id === s.id)!;
      if (guild === null) continue;
      this.sphere.center.set(s.x, s.y, s.z);
      if (!frustum.intersectsSphere(this.sphere)) continue;
      const color = guildColor(game, guild);
      this.banners.add(s.x, s.y, s.z, 0, scale, color);
      // Nhìn xa thì chỉ khoanh danh sơn, để bản đồ không rối
      if (near || i.kind === "danh_son") this.rings.add(i.x, this.ground.at(i.x, i.z) + 0.2, i.z, 0, s.ring * (near ? 1 : Math.min(1.9, Math.max(1, scale * 0.8))), color);
    }
    const n = game.night;
    if (n?.phase === "dien") {
      const book = (x: number, y: number, z: number, k = 1) => this.scrolls.add(x, y + Math.sin(time * 2.2 + x) * 0.12 * scale, z, Math.sin(time * 1.1 + z) * 0.35, scale * k, WHITE);
      for (const b of n.books) {
        // Lơ lửng trước cổng, không khuất sau tên nhà
        if (b.at === "gia") { const h = game.bases.get(b.id), k = Math.max(1, rig.distance / 170); if (h) book(h.x, this.ground.at(h.x, h.z) + 1.5 * k, h.z + 2.9 * k, 1.15); }
        if (b.fallen) {
          const y = this.ground.at(b.fallen.x, b.fallen.z);
          book(b.fallen.x, y + 0.8 * scale, b.fallen.z, 1.2);
          this.rings.add(b.fallen.x, y + 0.2, b.fallen.z, 0, 0.32 * scale * (1 + Math.sin(time * 4) * 0.08), GOLD);
        }
        const m = b.at === "mang" ? this.armies.at.get(b.army!) : undefined;
        // Bên trái cán cờ, để không che lá cờ
        if (m && m.pos.y > -100) book(m.pos.x - 0.8 * scale, m.pos.y - 0.75 * scale, m.pos.z);
      }
    }
    for (const p of [this.banners, this.rings, this.scrolls]) p.end();
  }
}

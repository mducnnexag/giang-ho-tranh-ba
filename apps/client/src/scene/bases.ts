import { CONFIG, GUILD, SECT_IDS, type SectId } from "@giang-ho/core";
import * as THREE from "three";
import type { Game } from "../game/game";
import { withAtmosphere } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import { ALLY } from "./guild-marks";
import { hall, hallLite, hallRing, hallTop, roofColor, TIERS, tierOf, type Tier } from "./houses";
import type { Labels } from "./labels";
import { Pool, reach } from "./pool";
import { opening, type Clearing } from "./scatter";
import { paint } from "./shapes";

/** Khoảng trống quanh tổng đàn không có cây, và phần lấn thêm về phía camera */
const CLEAR = 4.3, CLEAR_SOUTH = 2.6;
/** Xa hơn mức này, hoặc ngoài chừng này nhà gần tâm nhìn nhất, thì vẽ bản nhẹ */
const FULL = 58, FULL_MAX = 14;

/** Mọi tổng đàn đang nhìn thấy. */
export class Bases {
  readonly group = new THREE.Group();
  /** Mỗi phái ba mốc hình theo cấp tổng đàn */
  private readonly near: Record<SectId, Pool[]>;
  private readonly far: Record<SectId, Pool[]>;
  private readonly pools: Pool[];
  private readonly ring: Pool;
  private seen = -1;
  private items: { id: number; x: number; y: number; z: number; sect: SectId; tier: Tier; cap: number; mine: boolean; mate: boolean; wanted: boolean; name: string; roof: number }[] = [];
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 6);

  constructor(private readonly ground: Ground, private readonly labels: Labels, private readonly onMoved: (points: Clearing[]) => void) {
    const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    const make = (shape: typeof hall, cap: number) => Object.fromEntries(SECT_IDS.map((s) => [s, TIERS.map((t) => new Pool(shape(s, t), mat, cap))])) as Record<SectId, Pool[]>;
    this.near = make(hall, FULL_MAX + 2);
    this.far = make(hallLite, CONFIG.world.maxPlayers + 10);
    this.ring = new Pool(paint(new THREE.RingGeometry(3.75, 4.15, 36).rotateX(-Math.PI / 2), 0xffffff), withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { tint: true }), GUILD.maxMembers + 1);
    this.pools = [...SECT_IDS.flatMap((s) => [...this.near[s], ...this.far[s]]), this.ring];
    this.group.add(...this.pools.map((p) => p.mesh));
  }

  private sync(game: Game): void {
    this.seen = game.version;
    const mark = () => this.items.map((b) => `${b.id},${b.x},${b.z},${b.mate},${b.wanted},${b.cap},${b.name},${b.roof}`).join();
    const before = mark();
    this.items = [...game.bases.values()].map((b) => ({ id: b.id, x: b.x, y: this.ground.at(b.x, b.z), z: b.z, sect: b.sect, tier: tierOf(b.cap), cap: b.cap, mine: b.id === game.me?.id, mate: game.isMate(b.id), wanted: !!game.wanted(b.id), name: game.tagOf(b.id) + b.name, roof: roofColor(b.sect, b.mac) }));
    if (mark() === before) return;
    const keep = new Set<string>();
    for (const b of this.items) {
      const key = `base${b.id}`;
      keep.add(key);
      this.labels.set(key, { place: { type: "base", id: b.id }, text: b.name, badge: { cap: b.cap, loai: b.mine ? "" : b.mate ? "bang-hoi" : "dich" }, kind: `base${b.mine ? " mine" : b.mate ? " mate" : ""}${b.wanted ? " wanted" : ""}`, pos: new THREE.Vector3(b.x, b.y + hallTop(b.tier), b.z), levels: b.mine || b.wanted ? ["near", "mid", "far"] : ["near", "mid"], rank: b.mine ? 5 : b.wanted ? 10 : 50 });
    }
    this.labels.prune("base", keep);
    this.onMoved(this.items.map((b) => opening(b.x, b.z, CLEAR, CLEAR_SOUTH)));
  }

  update(game: Game, rig: CameraRig, frustum: THREE.Frustum): void {
    if (this.seen !== game.version) this.sync(game);
    const near = rig.level === "near";
    // Nhìn càng xa thì nhà càng được phóng to, để luôn nhận ra được
    const scale = near ? 1 : THREE.MathUtils.clamp(rig.distance / 170, 1, 2);
    const c = rig.target, sharp = rig.distance < FULL ? reach(this.items, c, FULL_MAX) : -1;
    for (const p of this.pools) p.begin();
    for (const b of this.items) {
      this.sphere.center.set(b.x, b.y, b.z);
      if (!frustum.intersectsSphere(this.sphere)) continue;
      ((b.x - c.x) ** 2 + (b.z - c.z) ** 2 <= sharp ? this.near : this.far)[b.sect][b.tier]!.add(b.x, b.y, b.z, 0, scale, b.roof);
      if (b.mine || b.mate) this.ring.add(b.x, b.y + 0.32, b.z, 0, scale * hallRing(b.tier), b.mine ? 0xffe9a8 : ALLY);
    }
    for (const p of this.pools) p.end();
  }
}

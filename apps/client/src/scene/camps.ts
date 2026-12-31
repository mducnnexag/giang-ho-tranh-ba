import * as THREE from "three";
import type { Game } from "../game/game";
import { withAtmosphere } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import { camp, campColor, campLite, campRadius, campScale, campTop, TIERS, tierOf } from "./houses";
import type { Labels } from "./labels";
import { Pool, reach } from "./pool";
import { opening, type Clearing } from "./scatter";
import { merge, paint } from "./shapes";

const WHITE = 0xffffff, DARK = 0x3a2b22, PURPLE = 0x8f7bd8, SPOTTED = 0xe0523c;
/** Xa hơn mức này, hoặc ngoài chừng này trại gần tâm nhìn nhất, thì vẽ bản nhẹ */
const FULL = 58, FULL_MAX = 10;

/** Bẫy: đĩa sắt có răng, nằm sát đất. */
function trap(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.62, 0.7, 0.1, 10).translate(0, 0.06, 0), DARK), paint(new THREE.TorusGeometry(0.66, 0.05, 4, 14).rotateX(Math.PI / 2).translate(0, 0.12, 0), WHITE)];
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; parts.push(paint(new THREE.ConeGeometry(0.08, 0.34, 4, 1, true).translate(Math.cos(a) * 0.42, 0.26, Math.sin(a) * 0.42), WHITE)); }
  return merge(parts);
}

/** Trại sơn tặc và bẫy. */
export class Camps {
  readonly group = new THREE.Group();
  /** Ba mốc hình theo cấp trại */
  private readonly near: Pool[];
  private readonly far: Pool[];
  private readonly traps: Pool;
  private readonly pools: Pool[];
  private seen = -1;
  private waiting = 0;
  private items: { id: number; x: number; y: number; z: number; cap: number; turn: number }[] = [];
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 4);

  constructor(private readonly ground: Ground, private readonly labels: Labels, private readonly onMoved: (points: Clearing[]) => void) {
    const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    this.near = TIERS.map((t) => new Pool(camp(t), mat, FULL_MAX + 2));
    this.far = TIERS.map((t) => new Pool(campLite(t), mat, 160));
    this.traps = new Pool(trap(), mat, 60);
    this.pools = [...this.near, ...this.far, this.traps];
    this.group.add(...this.pools.map((p) => p.mesh));
  }

  private sync(game: Game, now: number): void {
    this.seen = game.campVersion;
    const all = [...game.camps.values()], live = all.filter((c) => c.tu <= now);
    // Trại chưa mọc lại thì lúc tới giờ sẽ dựng lại danh sách
    this.waiting = Math.min(...all.filter((c) => c.tu > now).map((c) => c.tu), Infinity);
    this.items = live.map((c) => ({ id: c.id, x: c.x, y: this.ground.at(c.x, c.z), z: c.z, cap: c.cap, turn: ((c.id * 37) % 5) * 0.3 - 0.6 }));
    const keep = new Set<string>();
    for (const c of live) {
      const key = `camp${c.id}`;
      keep.add(key);
      this.labels.set(key, { place: { type: "camp", id: c.id }, text: "", badge: { cap: c.cap, loai: "trai" }, kind: "camp", pos: new THREE.Vector3(c.x, this.ground.at(c.x, c.z) + campTop(c.cap), c.z), levels: ["near"], rank: 70 });
    }
    this.labels.prune("camp", keep);
    this.onMoved(live.map((c) => opening(c.x, c.z, campRadius(c.cap) + 1, 2.4)));
  }

  update(game: Game, now: number, rig: CameraRig, frustum: THREE.Frustum): void {
    if (this.seen !== game.campVersion || now >= this.waiting) this.sync(game, now);
    const near = rig.level === "near", far = rig.level === "far", scale = near ? 1 : Math.max(1, rig.distance / 140);
    const o = rig.target, sharp = rig.distance < FULL ? reach(this.items, o, FULL_MAX) : -1;
    for (const p of this.pools) p.begin();
    // Nhìn cả bản đồ thì chỉ vẽ trại mạnh, cho đỡ rối
    for (const c of this.items) {
      if (far) break;
      this.sphere.center.set(c.x, c.y, c.z);
      if (frustum.intersectsSphere(this.sphere)) ((c.x - o.x) ** 2 + (c.z - o.z) ** 2 <= sharp ? this.near : this.far)[tierOf(c.cap)]!.add(c.x, c.y, c.z, c.turn, scale * campScale(c.cap), campColor(c.cap));
    }
    if (!far) for (const b of game.traps) if (b.het > now) this.traps.add(b.x, this.ground.at(b.x, b.z) + 0.03, b.z, 0, near ? 1.2 : scale * 1.6, b.cuaToi ? PURPLE : SPOTTED);
    for (const p of this.pools) p.end();
  }
}

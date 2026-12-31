import { CONFIG, SECTS, SECT_IDS, type SectId } from "@giang-ho/core";
import * as THREE from "three";
import type { Game } from "../game/game";
import { withAtmosphere } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import { ALLY } from "./guild-marks";
import type { Labels } from "./labels";
import { Pool } from "./pool";
import type { Clearing } from "./scatter";
import { box, merge, paint, roof } from "./shapes";

/** Khoảng trống quanh tổng đàn, không có cây */
const CLEAR = 4.2;
const WHITE = 0xffffff, PLASTER = 0xefe6cf, STONE = 0xbab5a3, STONE_DARK = 0x969381, WOOD = 0x7a4a33, RED = 0xa93b2c, TILE = 0x44555a;

/** Tổng đàn: sân đá có tường bao, cổng hướng nam, chính điện hai tầng mái và hai dãy nhà. Mái cổng và mái chính điện mang màu phái. */
function full(): THREE.BufferGeometry {
  const parts = [box(5.6, 0.5, 5.6, 0, -0.3, 0, STONE)];
  for (const s of [-1, 1]) {
    parts.push(box(0.22, 0.75, 5.4, s * 2.6, 0.2, 0, PLASTER), box(0.36, 0.12, 5.5, s * 2.6, 0.95, 0, TILE));
    parts.push(box(1.75, 0.75, 0.22, s * 1.75, 0.2, 2.6, PLASTER), box(1.8, 0.12, 0.36, s * 1.75, 0.95, 2.6, TILE));
    parts.push(box(0.2, 1.3, 0.2, s * 0.72, 0.2, 2.6, RED));
    parts.push(box(0.95, 0.75, 2.2, s * 1.75, 0.2, 0.35, PLASTER), roof(1.5, 2.7, 0.6, s * 1.75, 0.95, 0.35, TILE));
  }
  parts.push(box(5.4, 0.75, 0.22, 0, 0.2, -2.6, PLASTER), box(5.5, 0.12, 0.36, 0, 0.95, -2.6, TILE), roof(2.2, 0.9, 0.5, 0, 1.45, 2.6, WHITE));
  parts.push(box(2.9, 0.25, 2.1, 0, 0.2, -1.3, STONE_DARK), box(2.3, 1.1, 1.5, 0, 0.45, -1.3, RED), roof(3.5, 2.7, 0.8, 0, 1.55, -1.3, WHITE));
  parts.push(box(1.5, 0.7, 1.0, 0, 2.05, -1.3, PLASTER), roof(2.4, 1.9, 0.9, 0, 2.75, -1.3, WHITE));
  for (const x of [-0.95, -0.35, 0.35, 0.95]) parts.push(box(0.13, 1.1, 0.13, x, 0.45, -0.4, WOOD));
  parts.push(box(0.5, 0.8, 0.08, 0, 0.45, -0.52, WOOD), box(0.7, 0.5, 0.05, 0, 2.95, -0.32, 0xe7b84a));
  return merge(parts);
}

function lite(): THREE.BufferGeometry {
  return merge([box(5.4, 0.7, 5.4, 0, -0.3, 0, PLASTER), box(5.6, 0.14, 5.6, 0, 0.4, 0, TILE), box(2.4, 1.2, 1.8, 0, 0.4, -0.6, RED), roof(4.2, 3.4, 1.0, 0, 1.5, -0.6, WHITE), roof(2.6, 2.1, 1.1, 0, 2.6, -0.6, WHITE)]);
}

/** Ngói cùng màu phái nhưng trầm hơn màu cờ */
const ROOF = Object.fromEntries(SECT_IDS.map((id) => [id, new THREE.Color(SECTS[id].color).multiplyScalar(0.72).getHex()])) as Record<SectId, number>;

/** Mọi tổng đàn đang nhìn thấy. */
export class Bases {
  readonly group = new THREE.Group();
  private readonly near: Pool;
  private readonly far: Pool;
  private readonly ring: Pool;
  private seen = -1;
  private items: { id: number; x: number; y: number; z: number; color: number; mine: boolean; mate: boolean; wanted: boolean; name: string }[] = [];
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 5);

  constructor(private readonly ground: Ground, private readonly labels: Labels, private readonly onMoved: (points: Clearing[]) => void) {
    const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    this.near = new Pool(full(), mat, 60);
    this.far = new Pool(lite(), mat, CONFIG.world.maxPlayers + 10);
    this.ring = new Pool(paint(new THREE.RingGeometry(3.5, 3.95, 32).rotateX(-Math.PI / 2), WHITE), withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { tint: true }), 40);
    this.group.add(this.near.mesh, this.far.mesh, this.ring.mesh);
  }

  private sync(game: Game): void {
    this.seen = game.version;
    const mark = () => this.items.map((b) => `${b.id},${b.x},${b.z},${b.mate},${b.wanted},${b.name}`).join();
    const before = mark();
    this.items = [...game.bases.values()].map((b) => ({ id: b.id, x: b.x, y: this.ground.at(b.x, b.z), z: b.z, color: ROOF[b.sect], mine: b.id === game.me?.id, mate: game.isMate(b.id), wanted: !!game.wanted(b.id), name: game.tagOf(b.id) + b.name }));
    if (mark() === before) return;
    const keep = new Set<string>();
    for (const b of this.items) {
      const key = `base${b.id}`;
      keep.add(key);
      this.labels.set(key, { place: { type: "base", id: b.id }, text: b.name, kind: `base${b.mine ? " mine" : b.mate ? " mate" : ""}${b.wanted ? " wanted" : ""}`, pos: new THREE.Vector3(b.x, b.y + 4.2, b.z), levels: b.mine || b.wanted ? ["near", "mid", "far"] : ["near", "mid"], rank: b.mine ? 5 : b.wanted ? 10 : 50 });
    }
    this.labels.prune("base", keep);
    this.onMoved(this.items.map((b) => ({ x: b.x, z: b.z, r: CLEAR })));
  }

  update(game: Game, rig: CameraRig, frustum: THREE.Frustum): void {
    if (this.seen !== game.version) this.sync(game);
    const near = rig.level === "near";
    // Nhìn càng xa thì nhà càng được phóng to, để luôn nhận ra được
    const scale = near ? 1 : THREE.MathUtils.clamp(rig.distance / 170, 1, 2);
    for (const p of [this.near, this.far, this.ring]) p.begin();
    for (const b of this.items) {
      this.sphere.center.set(b.x, b.y, b.z);
      if (!frustum.intersectsSphere(this.sphere)) continue;
      (near ? this.near : this.far).add(b.x, b.y, b.z, 0, scale, b.color);
      if (b.mine || b.mate) this.ring.add(b.x, b.y + 0.32, b.z, 0, scale, b.mine ? 0xffe9a8 : ALLY);
    }
    for (const p of [this.near, this.far, this.ring]) p.end();
  }
}

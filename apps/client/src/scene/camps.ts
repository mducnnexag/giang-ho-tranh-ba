import * as THREE from "three";
import type { Game } from "../game/game";
import { withAtmosphere } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import type { Labels } from "./labels";
import { Pool } from "./pool";
import type { Clearing } from "./scatter";
import { box, merge, paint } from "./shapes";

const WHITE = 0xffffff, HIDE = 0xb99a6b, HIDE_DARK = 0x8f7049, LOG = 0x6b4a33, FIRE = 0xffa63d, EMBER = 0xc4401d, DARK = 0x3a2b22, PURPLE = 0x8f7bd8, SPOTTED = 0xe0523c;

/** Trại sơn tặc: hàng rào cọc nhọn hở một mặt, hai lều da, đống lửa và cờ. Cờ nhuộm đậm dần theo cấp. */
function full(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * 0.68 + (i / 12) * Math.PI * 1.64, x = Math.cos(a) * 1.75, z = Math.sin(a) * 1.75, h = 0.75 + (i % 3) * 0.1;
    parts.push(paint(new THREE.CylinderGeometry(0.1, 0.12, h, 5, 1, true).translate(x, h / 2, z), LOG), paint(new THREE.ConeGeometry(0.1, 0.22, 5, 1, true).translate(x, h + 0.11, z), HIDE));
  }
  for (const [x, z, s, hex] of [[-0.55, -0.6, 1, HIDE], [0.75, -0.35, 0.78, HIDE_DARK]] as const) {
    parts.push(paint(new THREE.ConeGeometry(0.72 * s, 1.15 * s, 6, 1, true).translate(x, 0.57 * s, z), hex));
    parts.push(paint(new THREE.ConeGeometry(0.2 * s, 0.6 * s, 3, 1, true).translate(x, 0.3 * s, z + 0.52 * s), DARK));
  }
  parts.push(box(0.5, 0.09, 0.09, 0.05, 0.02, 0.75, LOG), box(0.09, 0.09, 0.5, 0.05, 0.06, 0.75, LOG));
  parts.push(paint(new THREE.ConeGeometry(0.17, 0.5, 5, 1, true).translate(0.05, 0.33, 0.75), FIRE), paint(new THREE.ConeGeometry(0.1, 0.3, 4, 1, true).translate(0.15, 0.2, 0.8), EMBER));
  parts.push(banner(1.35, 0.75, 2.3));
  return merge(parts);
}

function banner(x: number, z: number, h: number): THREE.BufferGeometry {
  const cloth = new THREE.BufferGeometry();
  const v = [0, 0, 0, 0, -0.8, 0, 0.75, -0.7, 0, 0, 0, 0, 0.75, -0.7, 0, 0.75, -0.08, 0];
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return merge([paint(new THREE.CylinderGeometry(0.04, 0.05, h, 5, 1, true).translate(x, h / 2, z), DARK), paint(cloth.translate(x, h, z), WHITE)]);
}

function lite(): THREE.BufferGeometry {
  return merge([paint(new THREE.ConeGeometry(0.95, 1.4, 5, 1, true).translate(-0.4, 0.7, -0.3), HIDE), paint(new THREE.CylinderGeometry(1.5, 1.6, 0.5, 8, 1, true).translate(0, 0.25, 0), LOG), banner(0.7, 0.4, 2.7)]);
}

/** Bẫy: đĩa sắt có răng, nằm sát đất. */
function trap(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.62, 0.7, 0.1, 10).translate(0, 0.06, 0), DARK), paint(new THREE.TorusGeometry(0.66, 0.05, 4, 14).rotateX(Math.PI / 2).translate(0, 0.12, 0), WHITE)];
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; parts.push(paint(new THREE.ConeGeometry(0.08, 0.34, 4, 1, true).translate(Math.cos(a) * 0.42, 0.26, Math.sin(a) * 0.42), WHITE)); }
  return merge(parts);
}

/** Trại sơn tặc và bẫy. */
export class Camps {
  readonly group = new THREE.Group();
  private readonly near: Pool;
  private readonly far: Pool;
  private readonly traps: Pool;
  private seen = -1;
  private waiting = 0;
  private items: { id: number; x: number; y: number; z: number; color: number; turn: number }[] = [];
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 3);

  constructor(private readonly ground: Ground, private readonly labels: Labels, private readonly onMoved: (points: Clearing[]) => void) {
    const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    this.near = new Pool(full(), mat, 60);
    this.far = new Pool(lite(), mat, 160);
    this.traps = new Pool(trap(), mat, 60);
    this.group.add(this.near.mesh, this.far.mesh, this.traps.mesh);
  }

  /** Cờ trại cấp thấp màu đất, cấp cao đỏ sẫm */
  static color(cap: number): number {
    return new THREE.Color(0xd2a24c).lerp(new THREE.Color(0x9c1f1a), (cap - 1) / 9).getHex();
  }

  private sync(game: Game, now: number): void {
    this.seen = game.campVersion;
    const all = [...game.camps.values()], live = all.filter((c) => c.tu <= now);
    // Trại chưa mọc lại thì lúc tới giờ sẽ dựng lại danh sách
    this.waiting = Math.min(...all.filter((c) => c.tu > now).map((c) => c.tu), Infinity);
    this.items = live.map((c) => ({ id: c.id, x: c.x, y: this.ground.at(c.x, c.z), z: c.z, color: Camps.color(c.cap), turn: ((c.id * 37) % 5) * 0.3 - 0.6 }));
    const keep = new Set<string>();
    for (const c of live) {
      const key = `camp${c.id}`;
      keep.add(key);
      this.labels.set(key, { place: { type: "camp", id: c.id }, text: `Trại cấp ${c.cap}`, kind: "camp", pos: new THREE.Vector3(c.x, this.ground.at(c.x, c.z) + 2.9, c.z), levels: ["near"], rank: 70 });
    }
    this.labels.prune("camp", keep);
    this.onMoved(live.map((c) => ({ x: c.x, z: c.z, r: 2.3 })));
  }

  update(game: Game, now: number, rig: CameraRig, frustum: THREE.Frustum): void {
    if (this.seen !== game.campVersion || now >= this.waiting) this.sync(game, now);
    const near = rig.level === "near", far = rig.level === "far", scale = near ? 1.15 : Math.max(1.15, rig.distance / 130);
    for (const p of [this.near, this.far, this.traps]) p.begin();
    // Nhìn cả bản đồ thì chỉ vẽ trại mạnh, cho đỡ rối
    for (const c of this.items) {
      if (far) break;
      this.sphere.center.set(c.x, c.y, c.z);
      if (frustum.intersectsSphere(this.sphere)) (near ? this.near : this.far).add(c.x, c.y, c.z, c.turn, scale, c.color);
    }
    if (!far) for (const b of game.traps) if (b.het > now) this.traps.add(b.x, this.ground.at(b.x, b.z) + 0.03, b.z, 0, near ? 1.2 : scale * 1.4, b.cuaToi ? PURPLE : SPOTTED);
    for (const p of [this.near, this.far, this.traps]) p.end();
  }
}

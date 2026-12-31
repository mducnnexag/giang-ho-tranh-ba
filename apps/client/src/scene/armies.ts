import { BASE_ID, CONFIG, POST_ID, SECTS, arrivalTime, kindOf, positionAt, siteInfo, type Point } from "@giang-ho/core";
import * as THREE from "three";
import type { Game, Plan } from "../game/game";
import { env, withAtmosphere } from "./atmosphere";
import { Bars } from "./bars";
import type { CameraRig } from "./camera";
import { Effects } from "./effects";
import type { Ground } from "./ground";
import { ALLY } from "./guild-marks";
import type { Labels } from "./labels";
import { Pool } from "./pool";
import { Routes, type Route } from "./routes";
import { merge, paint } from "./shapes";

const WHITE = 0xffffff, SKIN = 0xf0cba0, HAT = 0xd8b464, POLE = 0x5b3b2a;
const MINE = 0xfff3cf, FOE = 0xe5432f, BANDIT = 0x7b5a45;
/** Đội hình: 3 hàng ngang, vừa đủ lọt vòm cửa ải */
const COLS = 3, ROWS = 4, GAP = 0.72;

/** Một đệ tử: áo chùng nhuộm màu phái, đầu to, nón lá. Tạm thời, giai đoạn 5 sẽ thay bằng model thật. */
function disciple(): THREE.BufferGeometry {
  return merge([
    paint(new THREE.CylinderGeometry(0.13, 0.27, 0.58, 6, 1, true).translate(0, 0.29, 0), WHITE),
    paint(new THREE.IcosahedronGeometry(0.19, 0).translate(0, 0.7, 0), SKIN),
    paint(new THREE.ConeGeometry(0.33, 0.2, 7).translate(0, 0.89, 0), HAT),
  ]);
}

/** Cờ đuôi nheo, luôn quay mặt về camera. */
function flag(): THREE.BufferGeometry {
  const cloth = new THREE.BufferGeometry();
  const v = [0, 2.35, 0, 0, 1.45, 0, 1.25, 1.55, 0, 0, 2.35, 0, 1.25, 1.55, 0, 0.98, 1.92, 0, 0, 2.35, 0, 0.98, 1.92, 0, 1.25, 2.3, 0];
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return merge([paint(new THREE.CylinderGeometry(0.045, 0.055, 2.5, 5, 1, true).translate(-0.03, 1.25, 0), POLE), paint(new THREE.OctahedronGeometry(0.1).translate(-0.03, 2.55, 0), HAT), paint(cloth, WHITE)]);
}

interface Marker { pos: THREE.Vector3; turn: number }

/** Các đạo quân đang ở ngoài bản đồ, cùng đường đi của chúng. */
export class Armies {
  readonly group = new THREE.Group();
  readonly routes: Routes;
  /** Vị trí đang vẽ, dùng để bắt điểm chạm và để camera bám theo */
  readonly at = new Map<number, Marker>();
  selected: number | null = null;
  private readonly men: Pool;
  private readonly flags: Pool;
  private readonly rings: Pool;
  private readonly bars = new Bars();
  private readonly effects = new Effects();
  /** Danh sách trận đã vẽ hiệu ứng, để mỗi nhịp chỉ vẽ một lần */
  private beat: unknown = null;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly epoch: number;
  private seen = -1;
  private plan: Plan | null = null;
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 4);

  constructor(private readonly ground: Ground, private readonly labels: Labels, now: number) {
    // Giờ gốc để số trong shader đủ nhỏ, không mất độ chính xác
    this.epoch = now;
    this.routes = new Routes(ground);
    const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    const cloth = withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
    this.men = new Pool(disciple(), mat, 50 * COLS * ROWS);
    this.flags = new Pool(flag(), cloth, 220);
    const ring = paint(new THREE.RingGeometry(1.5, 1.78, 28).rotateX(-Math.PI / 2), WHITE);
    this.rings = new Pool(ring, withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), { tint: true }), 60);
    this.group.add(this.routes.mesh, this.men.mesh, this.flags.mesh, this.rings.mesh, this.bars.mesh, this.effects.group);
  }

  /** Đường dự kiến khi người chơi đang cân nhắc điểm đến. */
  preview(plan: Plan | null): void {
    this.plan = plan;
    this.seen = -1;
  }

  private sync(game: Game): void {
    this.seen = game.version;
    const list: Route[] = [], threats = new Set(game.incoming()), own = [...game.armies.values()].filter((a) => game.slotOf(a) !== null).length;
    const keep = new Set<string>();
    for (const a of game.armies.values()) {
      // Quân mang bí kíp thì đã có nhãn riêng
      const slot = game.slotOf(a), mine = slot !== null, mate = game.isMate(a.owner), key = `army${a.id}`, hostile = threats.has(a), scroll = game.scroll?.sach.army === a.id, book = game.hasBook(a.id) ? ", mang kinh" : "";
      if (a.path.length > 1 && !(mine && this.plan)) list.push({ path: a.path, color: mine ? MINE : hostile ? FOE : mate ? ALLY : SECTS[a.sect].color, alpha: mine || hostile ? 1 : 0.62, t0: (a.t0 - this.epoch) / 1000, speed: a.speed });
      keep.add(key);
      const m = this.at.get(a.id) ?? { pos: new THREE.Vector3(), turn: NaN };
      this.at.set(a.id, m);
      this.labels.set(key, { place: { type: "army", id: a.id }, text: (mine ? (a.doi ? "Hội quân" : own > 1 ? `Đạo ${slot + 1}` : "Quân của bạn") : `${game.tagOf(a.owner)}Quân ${a.name}`) + book, kind: `${mine ? "army mine" : hostile ? "army hostile" : mate ? "army mate" : "army"}${game.wanted(a.owner) ? " wanted" : ""}`, pos: m.pos, levels: scroll ? [] : mine || hostile ? ["near", "mid", "far"] : ["near", "mid"], rank: mine ? 1 : hostile ? 2 : 40 });
    }
    for (const id of this.at.keys()) if (!game.armies.has(id)) this.at.delete(id);
    this.labels.prune("army", keep);
    if (this.plan) list.push({ path: this.plan.path, color: MINE, alpha: 1, t0: 1e9, speed: 0 });
    this.routes.set(list);
  }

  /** Một thứ đánh được đang ở đâu: quân, tổng đàn, trại, danh sơn. */
  static spot(game: Game, id: number, now: number): Point | null {
    switch (kindOf(id)) {
      case "quan": { const a = game.armies.get(id), p = a && positionAt(a, now); return p ? [p.x, p.z] : null; }
      case "nha": { const b = game.bases.get(id - BASE_ID); return b ? [b.x, b.z] : null; }
      case "trai": { const c = game.camps.get(id); return c ? [c.x, c.z] : null; }
      case "diem": { const s = siteInfo(id - POST_ID); return s && [s.x, s.z]; }
    }
  }

  /** Thanh máu, bụi và ánh tuyệt kỹ của mọi trận đang nhìn thấy. */
  private fights(game: Game, now: number, w: number, h: number): void {
    this.bars.begin(w, h);
    const fresh = this.beat !== game.battleBeat;
    this.beat = game.battleBeat;
    for (const [id, muc, con, noi, chieu] of game.battles.values()) {
      const p = Armies.spot(game, id, now);
      if (!p) continue;
      const kind = kindOf(id), y = this.ground.at(...p), army = game.armies.get(id), base = game.bases.get(id - BASE_ID);
      this.a.set(p[0], y, p[1]);
      const mark = this.at.get(id)?.pos;
      if (kind === "quan" && mark) this.b.copy(mark); else this.b.set(p[0], y + (kind === "nha" ? 4.2 : kind === "diem" ? 5 : 2.9), p[1]);
      this.bars.add(this.b, con, noi, army ? game.slotOf(army) !== null : base ? base.id === game.me?.id : kind === "diem" && game.sites[id - POST_ID]?.guild === (game.guild.bang?.id ?? -1));
      if (!fresh) continue;
      const q = muc === null ? null : Armies.spot(game, muc, now);
      if (q) this.effects.clash(this.a, this.b.set(q[0], this.ground.at(...q), q[1]), performance.now());
      if (chieu) this.effects.skill(this.a, SECTS[army?.sect ?? base?.sect ?? "thieu_lam"].color, performance.now());
    }
    this.bars.end();
  }

  update(game: Game, now: number, dt: number, rig: CameraRig, frustum: THREE.Frustum, w: number, h: number): void {
    if (this.seen !== game.version) this.sync(game);
    this.routes.tick((now - this.epoch) / 1000);
    const near = rig.level === "near", far = rig.level === "far";
    const d = rig.distance, time = env.uTime.value;
    const flagScale = Math.max(1.15, d * 0.0155), manScale = near ? 1.25 : Math.max(1.25, d * 0.021);
    for (const p of [this.men, this.flags, this.rings]) p.begin();
    for (const a of game.armies.values()) {
      const m = this.at.get(a.id);
      if (!m) continue;
      const home = game.isHome(a, now);
      const p = positionAt(a, now);
      const foe = a.state === "danh" && a.muc !== null ? Armies.spot(game, a.muc, now) : null, left = game.battles.get(a.id)?.[2] ?? 1;
      if (foe) {
        p.angle = Math.atan2(foe[1] - p.z, foe[0] - p.x);
        // Hai quân áp sát thì vẽ lùi ra một chút, để hai đội hình không chồng lên nhau
        const back = Math.max(0, 3.1 - Math.hypot(foe[1] - p.z, foe[0] - p.x)) / 2;
        p.x -= Math.cos(p.angle) * back;
        p.z -= Math.sin(p.angle) * back;
      }
      const y = this.ground.at(p.x, p.z);
      // Quay người từ từ ở chỗ gấp khúc
      if (Number.isNaN(m.turn)) m.turn = p.angle;
      if (a.state !== "dung" || foe) {
        const diff = Math.atan2(Math.sin(p.angle - m.turn), Math.cos(p.angle - m.turn));
        m.turn += diff * Math.min(1, dt * 6);
      }
      const mine = game.slotOf(a) !== null, mate = game.isMate(a.owner), size = mine ? 1.2 : 1;
      m.pos.set(p.x, home ? -999 : y + 2.7 * flagScale * size, p.z);
      this.sphere.center.set(p.x, y, p.z);
      if (home || !frustum.intersectsSphere(this.sphere)) continue;
      // Ra khỏi cổng thì hiện dần, về tới cổng thì ẩn dần, không giẫm lên nhà
      const b = game.bases.get(a.owner);
      const show = b ? THREE.MathUtils.smoothstep(Math.hypot(b.x - p.x, b.z - p.z), CONFIG.base.radius * 0.6, CONFIG.base.radius * 1.15) : 1;
      if (show < 0.02) continue;
      const color = SECTS[a.sect].color, moving = a.path.length > 1 && now < arrivalTime(a);
      const cos = Math.cos(m.turn), sin = Math.sin(m.turn);
      const put = (along: number, side: number, i: number) => {
        // Đang đánh thì từng người lao lên rồi lùi lại
        if (foe) along += Math.max(0, Math.sin(time * 6 + i * 2.4)) * 0.55 * manScale;
        const x = p.x + cos * along - sin * side, z = p.z + sin * along + cos * side;
        const hop = moving ? Math.abs(Math.sin(time * 7 + i * 1.9)) * 0.13 * manScale : Math.max(0, Math.sin(time * 1.6 + i)) * 0.02;
        this.men.add(x, this.ground.at(x, z) + hop, z, -m.turn, manScale * show, color);
      };
      if (near) for (let i = 0; i < Math.max(1, Math.ceil(COLS * ROWS * left)); i++) put(((ROWS - 1) / 2 - Math.floor(i / COLS)) * GAP * 1.15, ((i % COLS) - 1) * GAP, i);
      else if (!far) for (let i = 0; i < 3; i++) put((i === 1 ? 0.5 : -0.4) * manScale, (i - 1) * 0.62 * manScale, i);
      this.flags.add(p.x, y, p.z, 0, flagScale * size * show, color);
      if (mine || mate || a.id === this.selected) this.rings.add(p.x, y + 0.15, p.z, 0, near ? 1 : manScale * (far ? 0.75 : 0.8), a.id === this.selected ? 0xffd86b : mine ? MINE : ALLY);
    }
    if (near) this.bandits(game, now, manScale, time, frustum);
    this.fights(game, now, w, h);
    this.effects.update(performance.now(), rig);
    if (this.plan) this.rings.add(this.plan.to[0], this.ground.at(...this.plan.to) + 0.2, this.plan.to[1], 0, Math.max(0.7, d * 0.011) * (1 + Math.sin(time * 5) * 0.08), 0xffd86b);
    for (const p of [this.men, this.flags, this.rings]) p.end();
  }

  /** Vài tên sơn tặc đứng quanh trại. Bị đánh thì xông ra. */
  private bandits(game: Game, now: number, scale: number, time: number, frustum: THREE.Frustum): void {
    for (const c of game.camps.values()) {
      if (c.tu > now) continue;
      const y = this.ground.at(c.x, c.z), fight = game.battles.get(c.id), foe = fight?.[1] != null ? Armies.spot(game, fight[1], now) : null;
      this.sphere.center.set(c.x, y, c.z);
      if (!frustum.intersectsSphere(this.sphere)) continue;
      const n = Math.min(6, 2 + Math.ceil(c.cap / 2)), out = foe ? Math.atan2(foe[1] - c.z, foe[0] - c.x) : 0.9 + (c.id % 5) * 0.35;
      for (let i = 0; i < Math.ceil(n * (fight?.[2] ?? 1)); i++) {
        const spread = (i - (n - 1) / 2) * (foe ? 0.3 : 0.62), r = 2.35 + (foe ? 0.5 + Math.max(0, Math.sin(time * 6 + i * 2)) * 0.6 : 0);
        const x = c.x + Math.cos(out + spread) * r, z = c.z + Math.sin(out + spread) * r;
        this.men.add(x, this.ground.at(x, z) + (foe ? 0 : Math.max(0, Math.sin(time * 1.4 + i + c.id)) * 0.02), z, -(out + spread), scale * 0.95, BANDIT);
      }
    }
  }
}

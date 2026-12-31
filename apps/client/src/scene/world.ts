import { CHUNK, MAP, cellAt, regionAt, type Area } from "@giang-ho/core";
import * as THREE from "three";
import type { Game, Plan } from "../game/game";
import { loadTerrain, sample, type TerrainData } from "../map-data";
import { Armies } from "./armies";
import { MIST, env, initAtmosphere } from "./atmosphere";
import { Bases } from "./bases";
import { CameraRig, type ZoomLevel } from "./camera";
import { Camps } from "./camps";
import { Ground } from "./ground";
import { GuildMarks } from "./guild-marks";
import { campRadius, campTop, hallRing, hallTop, tierOf } from "./houses";
import { Models } from "./models";
import { Labels, type Place } from "./labels";
import { createLandmarks } from "./landmarks";
import { Scatter, type Clearing } from "./scatter";
import { ScrollMark } from "./scroll-mark";
import { Terrain } from "./terrain";
import { createWater } from "./water";

export interface FrameStats {
  fps: number;
  /** Thời gian khung hình chậm nhất trong nửa giây qua, mili giây */
  worst: number;
  calls: number;
  triangles: number;
  pixelRatio: number;
}

export interface ViewState {
  level: ZoomLevel;
  region: string | null;
  x: number;
  z: number;
}

export interface BenchResult {
  fps: number;
  low: number;
  calls: number;
  triangles: number;
  pixelRatio: number;
}

export function placeName(x: number, z: number): string | null {
  const id = cellAt(x, z);
  return MAP.passes.find((p) => p.id === id)?.name ?? regionAt(x, z)?.name ?? null;
}

/** Gần hơn mức này thì vẽ cây chi tiết */
const FULL_TREES = 150;

export class World {
  readonly rig: CameraRig;
  onStats: (s: FrameStats) => void = () => {};
  onView: (v: ViewState) => void = () => {};
  onPick: (p: Place | null) => void = () => {};
  /** Vùng đang nhìn vừa đổi */
  onArea: (a: Area) => void = () => {};
  /** Gọi sau mỗi khung hình, để giao diện bám theo bản đồ */
  onFrame: () => void = () => {};
  private game: Game | null = null;
  private now: () => number = Date.now;
  private armies!: Armies;
  private bases!: Bases;
  private camps!: Camps;
  private ground!: Ground;
  private scrollMark!: ScrollMark;
  private marks!: GuildMarks;
  private areaKey = "";
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private terrain!: Terrain;
  private scatter!: Scatter;
  private labels!: Labels;
  private data!: TerrainData;
  private models!: Models;
  private readonly frustum = new THREE.Frustum();
  private readonly mat = new THREE.Matrix4();
  private last = 0;
  private acc = { t: 0, frames: 0, worst: 0, slow: 0 };
  private maxRatio = 1;
  private viewKey = "";
  private bench: { t: number; times: number[]; calls: number; tris: number; done: (r: BenchResult) => void } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly labelRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(MIST);
    this.renderer.info.autoReset = true;
    this.rig = new CameraRig(canvas);
  }

  async load(): Promise<void> {
    initAtmosphere();
    [this.data, this.models] = await Promise.all([loadTerrain(), Models.load()]);
    this.terrain = new Terrain(this.data);
    this.scatter = new Scatter(this.data);
    this.scene.add(this.terrain.group, createWater(this.data), this.scatter.group, createLandmarks(this.data));
    this.scene.add(new THREE.HemisphereLight(0xf4f7ea, 0x7d8c70, 1.75));
    const sun = new THREE.DirectionalLight(0xfff1d2, 2.3);
    sun.position.set(-0.62, 0.95, -0.48).multiplyScalar(100);
    this.scene.add(sun);
    this.labels = new Labels(this.labelRoot, (x, z) => sample(this.data.height, x, z));
    this.ground = new Ground(this.data);
    this.listenTap();
    const resize = () => this.resize();
    new ResizeObserver(resize).observe(this.canvas);
    this.resize();
    this.rig.place(new THREE.Vector3(MAP.size / 2, 0, MAP.size / 2), 1e4);
  }

  /** Gắn dữ liệu game vào cảnh: tổng đàn, đạo quân. */
  connect(game: Game, now: () => number): void {
    this.game = game;
    this.now = now;
    // Chặt cây ở chỗ có nhà và có trại
    const open: Record<"nha" | "trai", Clearing[]> = { nha: [], trai: [] };
    const clear = (k: keyof typeof open) => (points: Clearing[]) => { open[k] = points; this.scatter.clear([...open.nha, ...open.trai]); };
    this.bases = new Bases(this.ground, this.labels, clear("nha"));
    this.camps = new Camps(this.ground, this.labels, clear("trai"));
    this.armies = new Armies(this.ground, this.labels, this.models, now());
    this.marks = new GuildMarks(this.ground, this.labels, this.armies);
    this.scene.add(this.bases.group, this.camps.group, this.armies.group, this.marks.group);
    this.scrollMark = new ScrollMark(this.ground, this.labels);
    this.scene.add(this.scrollMark.group);
  }

  preview(plan: Plan | null): void {
    this.armies.preview(plan);
  }

  select(army: number | null): void {
    this.armies.selected = army;
  }

  armyPosition(id: number): { x: number; z: number } | null {
    const m = this.armies.at.get(id);
    return m && m.pos.y > -100 ? { x: m.pos.x, z: m.pos.z } : null;
  }

  /** Nơi này ở đâu trên màn hình: chân, vòng tròn ôm quanh chân rộng bao nhiêu điểm ảnh, và đỉnh cao tới đâu. */
  spot(p: Place): { x: number; y: number; r: number; top: number } | null {
    const g = this.game, find = (list: readonly { id: number; x: number; z: number }[]) => list.find((k) => "id" in p && k.id === p.id), far = this.rig.level === "near" ? 1 : THREE.MathUtils.clamp(this.rig.distance / 170, 1, 2);
    let at: { x: number; z: number } | null | undefined, reach = 0, high = 0;
    switch (p.type) {
      case "ground": at = p; reach = 1.1; break;
      case "region": at = find(MAP.regions); break;
      case "site": at = find(MAP.sites); reach = 4; high = 6; break;
      case "pass": at = find(MAP.passes); reach = 4; high = 6; break;
      case "army": at = this.armyPosition(p.id); reach = 1.9; high = 2.5; break;
      case "camp": { const c = g?.camps.get(p.id); if (c) { at = c; reach = campRadius(c.cap) + 1.5; high = campTop(c.cap); } break; }
      case "base": { const b = g?.bases.get(p.id); if (b) { at = b; reach = 3.6 * hallRing(tierOf(b.cap)) * far; high = hallTop(tierOf(b.cap)) * far; } break; }
    }
    if (!at) return null;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, v = new THREE.Vector3(at.x, this.ground.at(at.x, at.z), at.z), up = v.clone().setY(v.y + high);
    const away = this.rig.camera.position.distanceTo(v);
    v.project(this.rig.camera);
    up.project(this.rig.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h, r: (reach / away) * (h / 2) * this.rig.camera.projectionMatrix.elements[5]!, top: (0.5 - up.y * 0.5) * h };
  }

  /** Chỗ này nằm đâu trên màn hình. Ở ngoài thì lấy điểm sát mép về phía đó. */
  edge(x: number, z: number): { x: number; y: number } {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, dx = x - this.rig.target.x, dz = z - this.rig.target.z;
    const t = Math.hypot(dx, dz) < this.rig.distance ? this.spot({ type: "ground", x, z }) : null;
    if (t && t.x > 20 && t.y > 20 && t.x < w - 20 && t.y < h - 20) return t;
    const k = Math.min((w / 2 - 20) / Math.max(0.01, Math.abs(dx)), (h / 2 - 20) / Math.max(0.01, Math.abs(dz)));
    return { x: w / 2 + dx * k, y: h / 2 + dz * k };
  }

  start(): void {
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  /** Ngừng vẽ khi có màn khác che kín bản đồ, để máy chỉ phải vẽ một cảnh. */
  pause(): void {
    this.renderer.setAnimationLoop(null);
  }

  resume(): void {
    this.start();
  }

  pick(p: Place | null): void {
    this.onPick(p);
    if (!p) return;
    this.zoomIn(p);
    if (p.type !== "region" && !this.rig.flying) this.center(p);
  }

  /** Mục tiêu sát mép thì cuộn vừa đủ để thẻ và nút có chỗ đứng quanh nó. Cầm dọc thì thẻ ở trên, nút ở dưới. need = thẻ đang cao tới đâu, chỉ cuộn đúng phần bị che. */
  center(p: Place, need = 0): void {
    const t = this.spot(p), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!t) return;
    const tall = w <= 560, rise = t.y - t.top, low = 160 + t.r * 0.67;
    const fit = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : THREE.MathUtils.clamp(v, lo, hi));
    const x = need ? t.x : tall ? fit(t.x, 140, w - 170) : fit(t.x, 190, w - 370), y = need ? Math.max(t.y, Math.min(need + rise, h - low)) : tall ? fit(t.y, Math.max(330 + rise, h * 0.42), Math.min(h - low, h * 0.62)) : fit(t.y, Math.max(180, 60 + rise), h - low);
    if (Math.hypot(x - t.x, y - t.y) < 4) return;
    // Tính trên mặt phẳng ngang chứ không trên mặt đất thật, để núi chắn phía trước không làm lệch
    const flat = new THREE.Plane(new THREE.Vector3(0, 1, 0)), from = this.rayAt(t.x, t.y).intersectPlane(flat, new THREE.Vector3()), to = this.rayAt(x, y).intersectPlane(flat, new THREE.Vector3()), c = this.rig.target;
    if (from && to) this.rig.flyTo(c.x + from.x - to.x, c.z + from.z - to.z, this.rig.distance, 0.35);
  }

  /** Đang nhìn xa quá thì bay lại gần nơi vừa chọn. */
  private zoomIn(p: Place): void {
    if (p.type === "ground") return;
    if (p.type === "region") {
      const r = MAP.regions.find((k) => k.id === p.id)!;
      if (this.rig.level === "far") this.rig.goTo("mid", r.x, r.z);
    } else if (p.type === "base" || p.type === "army" || p.type === "camp") {
      const at = p.type === "base" ? this.game?.bases.get(p.id) : p.type === "camp" ? this.game?.camps.get(p.id) : this.armyPosition(p.id);
      if (at && this.rig.level === "far") this.rig.goTo("near", at.x, at.z);
    } else {
      const k = (p.type === "pass" ? MAP.passes : MAP.sites).find((q) => q.id === p.id)!;
      if (this.rig.level !== "near") this.rig.goTo("near", k.x, k.z);
    }
  }

  /** Bay một vòng cố định qua ba mức zoom và đo tốc độ khung hình. */
  measure(): Promise<BenchResult> {
    return new Promise((done) => (this.bench = { t: 0, times: [], calls: 0, tris: 0, done }));
  }

  private resize(): void {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.maxRatio = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.maxRatio);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.labels.measure();
  }

  private frame(now: number): void {
    const ms = Math.min(now - this.last, 250);
    this.last = now;
    env.uTime.value = now / 1000;
    if (this.bench) this.benchStep(ms);
    this.rig.update(ms / 1000);
    const cam = this.rig.camera;
    this.frustum.setFromProjectionMatrix(this.mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const near = this.rig.level === "near";
    this.terrain.update(near, this.frustum);
    if (this.game) {
      this.bases.update(this.game, this.rig, this.frustum);
      this.camps.update(this.game, this.now(), this.rig, this.frustum);
      this.armies.update(this.game, this.now(), ms / 1000, this.rig, this.frustum, this.canvas.clientWidth, this.canvas.clientHeight);
      this.scrollMark.update(this.game, this.now(), this.rig, (id) => this.armyPosition(id));
      this.marks.update(this.game, this.rig, this.frustum);
      this.reportArea();
    }
    this.scatter.update(this.rig.distance < FULL_TREES ? "full" : "lite", near, this.frustum);
    this.renderer.render(this.scene, cam);
    this.labels.update(this.rig, this.canvas.clientWidth, this.canvas.clientHeight);
    this.onFrame();
    this.report(ms);
  }

  /** Các mảnh bản đồ nằm trong khung nhìn, rộng thêm một mảnh mỗi bên. */
  private reportArea(): void {
    const cam = this.rig.camera, side = MAP.size / CHUNK, v = new THREE.Vector3();
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      v.set(sx, sy, 0.5).unproject(cam).sub(cam.position);
      const t = v.y < -0.01 ? -cam.position.y / v.y : 1e4;
      const x = cam.position.x + v.x * t, z = cam.position.z + v.z * t;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const lo = (w: number) => THREE.MathUtils.clamp(Math.floor(w / CHUNK) - 1, 0, side), hi = (w: number) => THREE.MathUtils.clamp(Math.floor(w / CHUNK) + 2, 0, side);
    const area: Area = this.rig.level === "far" ? [0, 0, side, side] : [lo(x0), lo(z0), hi(x1), hi(z1)];
    const key = area.join();
    if (key === this.areaKey) return;
    this.areaKey = key;
    this.onArea(area);
  }

  private report(ms: number): void {
    const a = this.acc;
    a.t += ms; a.frames++; a.worst = Math.max(a.worst, ms);
    const { x, z } = this.rig.target;
    const view: ViewState = { level: this.rig.level, region: placeName(x, z), x: Math.round(x), z: Math.round(z) };
    const key = JSON.stringify(view);
    if (key !== this.viewKey) { this.viewKey = key; this.onView(view); }
    if (a.t < 500) return;
    const fps = (a.frames * 1000) / a.t;
    const ratio = this.renderer.getPixelRatio();
    this.onStats({ fps, worst: a.worst, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, pixelRatio: ratio });
    // Máy yếu: chậm liên tục 1,5 giây thì vẽ ở độ nét thấp hơn
    a.slow = fps < 42 ? a.slow + 1 : 0;
    if (a.slow >= 3 && ratio > 1) {
      this.renderer.setPixelRatio(Math.max(1, ratio - 0.25));
      a.slow = 0;
    }
    a.t = a.frames = a.worst = 0;
  }

  private benchStep(ms: number): void {
    const b = this.bench!;
    const spots: [number, number, number][] = [[128, 128, 1e4], [128, 128, 120], [MAP.sites[0]!.x, MAP.sites[0]!.z, 40], [60, 60, 44], [196, 90, 60], [150, 200, 120], [128, 128, 1e4]];
    const leg = 1.7;
    if (b.t === 0) this.rig.place(new THREE.Vector3(128, 0, 128), 1e4);
    const before = Math.floor(b.t / leg);
    b.t += ms / 1000;
    if (b.t > 0.4) b.times.push(ms);
    b.calls = Math.max(b.calls, this.renderer.info.render.calls);
    b.tris = Math.max(b.tris, this.renderer.info.render.triangles);
    const i = Math.floor(b.t / leg);
    if ((i !== before || b.t === ms / 1000) && spots[i + 1]) this.rig.flyTo(...spots[i + 1]!, leg);
    if (b.t < leg * (spots.length - 1)) return;
    const sorted = [...b.times].sort((x, y) => y - x);
    const worst = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.01)));
    const mean = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length;
    this.bench = null;
    b.done({ fps: 1000 / mean(b.times), low: 1000 / mean(worst), calls: b.calls, triangles: b.tris, pixelRatio: this.renderer.getPixelRatio() });
  }

  /** Chạm (không phải kéo) thì chọn thứ gần ngón tay nhất, hoặc chọn chỗ đất trống làm điểm đến. */
  private listenTap(): void {
    let down: { x: number; y: number; t: number } | null = null;
    this.canvas.addEventListener("pointerdown", (e) => (down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null));
    this.canvas.addEventListener("pointerup", (e) => {
      if (!down || !e.isPrimary || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || e.timeStamp - down.t > 500) return;
      down = null;
      const r = this.canvas.getBoundingClientRect();
      const label = this.labels.at(e.clientX - r.left, e.clientY - r.top);
      if (label) return this.pick(label);
      const hit = this.touch(e.clientX - r.left, e.clientY - r.top);
      if (hit) this.pick(this.find(hit.x, hit.z));
    });
  }

  /** Điểm trên mặt đất nằm dưới một điểm của khung vẽ. Núi che phía trước thì trúng sườn núi. */
  touch(x: number, y: number): THREE.Vector3 | null {
    return this.ground.hit(this.rayAt(x, y));
  }

  private rayAt(x: number, y: number): THREE.Ray {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2), this.rig.camera);
    return ray.ray;
  }

  private find(x: number, z: number): Place | null {
    const far = this.rig.level === "far", me = this.game?.me?.id;
    let best: Place | null = null, bestD = Infinity;
    const look = (place: Place, px: number, pz: number, reach: number) => {
      const d = Math.hypot(px - x, pz - z);
      if (d < Math.min(reach, bestD)) { bestD = d; best = place; }
    };
    const small = Math.max(2, this.rig.distance * 0.022), big = Math.max(4.5, this.rig.distance * 0.04);
    for (const a of this.game?.armies.values() ?? []) {
      const m = this.armies.at.get(a.id);
      if (m && m.pos.y > -100 && (!far || a.owner === me)) look({ type: "army", id: a.id }, m.pos.x, m.pos.z, small);
    }
    if (best) return best;
    for (const b of this.game?.bases.values() ?? []) if (!far || b.id === me) look({ type: "base", id: b.id }, b.x, b.z, Math.max(3.4, small));
    if (best) return best;
    if (!far) for (const c of this.game?.camps.values() ?? []) if (c.tu <= this.now()) look({ type: "camp", id: c.id }, c.x, c.z, Math.max(2.4, small));
    const book = this.game?.scroll?.sach.place;
    if (book && !far) look({ type: "ground", x: book[0], z: book[1] }, book[0], book[1], Math.max(2.4, small));
    if (best) return best;
    if (far) {
      const region = regionAt(x, z);
      return region ? { type: "region", id: region.id } : null;
    }
    for (const s of MAP.sites) look({ type: "site", id: s.id }, s.x, s.z, big);
    for (const p of MAP.passes) look({ type: "pass", id: p.id }, p.x, p.z, big);
    const inside = x >= 0 && z >= 0 && x <= MAP.size && z <= MAP.size;
    return best ?? (inside ? { type: "ground", x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 } : null);
  }
}

import { ARENA, ARENA_SIDES, TROOP_IDS, createRng, hash2, type ArenaTarget, type ArenaViewData, type TroopId } from "@giang-ho/core";
import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { MIST, env, initAtmosphere, withAtmosphere } from "./atmosphere";
import { Pool } from "./pool";
import { box, merge, paint, roof } from "./shapes";

type Match = NonNullable<ArenaViewData["tran"]>;

/** Rìa cây và sương quanh sân. Tọa độ sân cộng thêm chừng này ra tọa độ trong cảnh */
const EDGE = 26, WORLD = ARENA.size + EDGE * 2;
const WHITE = 0xffffff, SKIN = 0xf0cba0, STRAW = 0xd8b464, WOOD = 0x5b3b2a, STONE = 0xbab5a3, STONE_DARK = 0x969381, RED = 0xa93b2c, NEUTRAL = 0xe6dfc9, GOLD = 0xffd86b, DARK = 0x2c2a2e;
const FOV = 38, TILT = THREE.MathUtils.degToRad(46), MIN_DIST = 34;
const SQUAD = 9;
const COLORS = ARENA_SIDES.map((s) => s.color);

const cyl = (r0: number, r1: number, h: number, y: number, hex: number, seg = 6) => paint(new THREE.CylinderGeometry(r1, r0, h, seg, 1).translate(0, y + h / 2, 0), hex);
const cone = (r: number, h: number, y: number, hex: number, seg = 7) => paint(new THREE.ConeGeometry(r, h, seg).translate(0, y + h / 2, 0), hex);

/** Đệ tử quân mượn. Mỗi hệ một dáng để nhìn là biết: Quyền cước vai rộng cầm côn, Khinh công nón lá đeo kiếm, Ám khí trùm khăn. */
function fighter(he: TroopId): THREE.BufferGeometry {
  const head = paint(new THREE.IcosahedronGeometry(0.19, 0).translate(0, 0.72, 0), SKIN);
  if (he === "quyen") {
    return merge([cyl(0.27, 0.23, 0.6, 0, WHITE), box(0.24, 0.16, 0.66, 0, 0.42, 0, WHITE), head, paint(new THREE.TorusGeometry(0.18, 0.04, 3, 6).rotateX(Math.PI / 2).translate(0, 0.78, 0), RED), box(0.06, 0.06, 1.5, 0.26, 0.5, 0, WOOD)]);
  }
  if (he === "khinh") {
    return merge([cyl(0.25, 0.11, 0.6, 0, WHITE), head, cone(0.33, 0.2, 0.8, WHITE), cone(0.17, 0.13, 0.9, STRAW), paint(new THREE.BoxGeometry(0.05, 0.75, 0.07).rotateX(0.7).translate(-0.17, 0.55, 0), 0xdfe6e6)]);
  }
  return merge([cone(0.31, 0.72, 0, WHITE, 6), head, paint(new THREE.ConeGeometry(0.26, 0.36, 6).rotateZ(0.35).translate(-0.06, 0.86, 0), DARK), box(0.12, 0.14, 0.4, 0.17, 0.3, 0, STRAW)]);
}

/** Cờ phe: Nam là cờ đuôi nheo tam giác, Bắc là cờ vuông, để không cần nhìn màu cũng phân biệt được. */
function banner(side: number): THREE.BufferGeometry {
  const v = side === 0 ? [0, 2.4, 0, 0, 1.3, 0, 1.6, 1.85, 0] : [0, 2.4, 0, 0, 1.3, 0, 1.15, 1.3, 0, 0, 2.4, 0, 1.15, 1.3, 0, 1.15, 2.4, 0];
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return merge([cyl(0.055, 0.045, 2.55, 0, WOOD, 5), paint(cloth, WHITE)]);
}

/** Đài cứ điểm: nền đá tròn, đình bốn cột. Mái nhuộm màu phe đang giữ. */
function shrine(): THREE.BufferGeometry {
  const parts = [cyl(ARENA.capture + 0.3, ARENA.capture, 0.22, -0.05, STONE, 28), cyl(1.9, 1.75, 0.3, 0.15, STONE_DARK, 8)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(box(0.2, 1.5, 0.2, x, 0.4, z, RED));
  parts.push(roof(3.3, 3.3, 1.2, 0, 1.85, 0, WHITE, 0.2), box(0.75, 0.7, 0.75, 0, 0.42, 0, 0xc9a35a));
  return merge(parts);
}

function tent(): THREE.BufferGeometry {
  return merge([cyl(1.5, 1.35, 0.9, 0, 0xefe6cf, 8), cone(1.8, 1.4, 0.85, WHITE, 8), box(0.06, 0.8, 0.7, 1.42, 0, 0, WOOD)]);
}

const pine = () => merge([cyl(0.12, 0.08, 0.5, 0, 0x6b4a35, 5), cone(0.72, 1.1, 0.35, WHITE, 6), cone(0.52, 1, 1.0, WHITE, 6), cone(0.34, 0.9, 1.6, WHITE, 6)]);
const maple = () => merge([cyl(0.12, 0.08, 0.8, 0, 0x6b4a35, 5), paint(new THREE.IcosahedronGeometry(0.75, 0).scale(1, 0.85, 1).translate(0, 1.3, 0), WHITE), paint(new THREE.IcosahedronGeometry(0.5, 0).translate(0.45, 1.0, 0.2), 0xe6e6e6), paint(new THREE.IcosahedronGeometry(0.42, 0).translate(-0.42, 1.08, -0.2), 0xf2f2f2)]);

/** Mặt sân: cỏ, đường đất nối hai doanh trại với năm cứ điểm. Ánh sáng nhân sẵn vào màu. */
function field(): THREE.BufferGeometry {
  const step = 2, n = WORLD / step, v: number[] = [], col: number[] = [];
  const at = (i: number, j: number): [number, number] => {
    const edge = i <= 0 || j <= 0 || i >= n || j >= n;
    return [i * step + (edge ? 0 : (hash2(i, j, 1) - 0.5) * 1.3), j * step + (edge ? 0 : (hash2(i, j, 2) - 0.5) * 1.3)];
  };
  const [mid, west, east, south, north] = ARENA.points;
  const lines = [[ARENA.bases[0], [south.x, south.z]], [[south.x, south.z], [mid.x, mid.z]], [[mid.x, mid.z], [north.x, north.z]], [[north.x, north.z], ARENA.bases[1]], [[west.x, west.z], [east.x, east.z]],
    [[south.x, south.z], [west.x, west.z]], [[south.x, south.z], [east.x, east.z]], [[north.x, north.z], [west.x, west.z]], [[north.x, north.z], [east.x, east.z]]] as const;
  const road = (x: number, z: number) => Math.min(...lines.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
  }));
  const warm = new THREE.Color(0xb9b56b), cool = new THREE.Color(0x93b38a), earth = new THREE.Color(0xd0bd8c), c = new THREE.Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const quad = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)] as const;
    for (const t of [[0, 1, 2], [0, 2, 3]] as const) {
      const p = t.map((k) => quad[k]), x = (p[0]![0] + p[1]![0] + p[2]![0]) / 3 - EDGE, z = (p[0]![1] + p[1]![1] + p[2]![1]) / 3 - EDGE;
      // Nửa Nam cỏ ngả vàng, nửa Bắc cỏ ngả xanh, để nhìn đâu cũng biết mình ở phía nào
      c.lerpColors(cool, warm, THREE.MathUtils.smoothstep(z, 30, 66)).offsetHSL(0, 0, Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * 0.018);
      if (x > -2 && z > -2 && x < ARENA.size + 2 && z < ARENA.size + 2) c.lerp(earth, 0.8 * (1 - THREE.MathUtils.smoothstep(road(x, z), 1.1, 2.6)));
      c.multiplyScalar(1 + (hash2(i, j, 3 + t[1]) - 0.5) * 0.09);
      for (const q of p) { v.push(q![0], 0, q![1]); col.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

interface Tag { el: HTMLElement; name: HTMLElement; bar: HTMLElement; key: string; pos: THREE.Vector3; w: number; h: number; x: number; y: number; on: boolean; rank: number; target: ArenaTarget | null }
interface Unit { x: number; z: number; fx: number; fz: number; tx: number; tz: number; turn: number; tag: Tag; died: number }

/** Cảnh chiến trường Nam - Bắc. Tự có bộ vẽ riêng, đóng lại thì phải gọi dispose(). */
export class ArenaScene {
  /** Chạm vào sân: cứ điểm, quân địch, hoặc chỗ đất trống */
  onPick: (t: ArenaTarget) => void = () => {};
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900);
  private readonly controls: MapControls;
  private readonly own = { uTime: { value: 0 }, uFar: { value: 0 }, uCamDist: { value: 100 }, uSize: { value: WORLD }, uMist: { value: new THREE.Color(MIST) }, uNoise: { value: null as THREE.Texture | null } };
  private readonly pools: Record<TroopId | "nam" | "bac" | "ring" | "dot" | "spark" | "shadow" | "shrine", Pool>;
  private readonly units: Unit[] = [];
  private readonly points: Tag[] = [];
  private readonly watch: ResizeObserver;
  private readonly off = new AbortController();
  private match: Match | null = null;
  /** Lúc nhận bản tin gần nhất, theo đồng hồ của trang */
  private got = 0;
  private last = 0;
  private follow = true;
  private whole = 150;
  private want = 0;
  /** Các khung giao diện đang che sân. Chữ không hiện dưới chúng */
  private hud: [number, number, number, number][] = [];
  private frames = 0;
  private readonly v = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly labels: HTMLElement) {
    if (!env.uNoise.value) initAtmosphere();
    const noise = env.uNoise.value!.clone();
    noise.needsUpdate = true;
    this.own.uNoise.value = noise;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(MIST);
    this.controls = new MapControls(this.camera, canvas);
    Object.assign(this.controls, { enableRotate: false, enableDamping: true, dampingFactor: 0.24, screenSpacePanning: false, zoomToCursor: true, zoomSpeed: 1.6, minDistance: MIN_DIST, minPolarAngle: TILT, maxPolarAngle: TILT });
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.target.set(WORLD / 2, 0, WORLD / 2);

    const solid = this.misty(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const cloth = this.misty(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const flat = (opacity: number) => this.misty(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const disc = (r: number, seg: number) => paint(new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2), WHITE);
    const max = ARENA.team * 2;
    this.pools = {
      quyen: new Pool(fighter("quyen"), solid, max * SQUAD), khinh: new Pool(fighter("khinh"), solid, max * SQUAD), am: new Pool(fighter("am"), solid, max * SQUAD),
      nam: new Pool(banner(0), cloth, max + 8), bac: new Pool(banner(1), cloth, max + 8),
      shrine: new Pool(shrine(), solid, ARENA.points.length),
      shadow: new Pool(disc(1, 14), flat(0.2), max + 4),
      ring: new Pool(paint(new THREE.RingGeometry(0.87, 1, 36).rotateX(-Math.PI / 2), WHITE), flat(0.95), 60),
      dot: new Pool(disc(0.22, 8), flat(0.9), 60),
      spark: new Pool(paint(new THREE.OctahedronGeometry(0.2).scale(2.4, 0.7, 0.7), WHITE), cloth, 90),
    };
    this.scene.add(new THREE.Mesh(field(), this.misty(new THREE.MeshBasicMaterial({ vertexColors: true }), false)), ...Object.values(this.pools).map((p) => p.mesh));
    this.scene.add(new THREE.HemisphereLight(0xf4f7ea, 0x7d8c70, 1.75));
    const sun = new THREE.DirectionalLight(0xfff1d2, 2.3);
    sun.position.set(-62, 95, -48);
    this.scene.add(sun);
    this.decorate(solid);

    ARENA.points.forEach((p, id) => this.points.push(this.tag("point", new THREE.Vector3(p.x + EDGE, 4.3, p.z + EDGE), { loai: "cu_diem", id })));
    this.listen();
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas);
    this.resize();
    this.place(WORLD / 2, WORLD / 2, this.whole);
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  /** Dùng lại sương của bản đồ chính nhưng với biến riêng, để hai cảnh không giẫm lên nhau. */
  private misty<T extends THREE.Material>(mat: T, tint = true): T {
    withAtmosphere(mat, { tint });
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      base.call(mat, s, r);
      Object.assign(s.uniforms, this.own);
    };
    return mat;
  }

  /** Cây quanh sân, cọc đá viền sân, lều của hai doanh trại. Không đổi suốt trận nên chỉ nạp một lần. */
  private decorate(mat: THREE.Material): void {
    const rng = createRng(12), S = ARENA.size;
    const trees = [new Pool(maple(), mat, 420), new Pool(pine(), mat, 420)] as const, posts = new Pool(merge([box(0.5, 0.9, 0.5, 0, -0.1, 0, STONE), box(0.66, 0.18, 0.66, 0, 0.8, 0, STONE_DARK)]), mat, 80), tents = new Pool(tent(), mat, 12);
    const all = [...trees, posts, tents];
    for (const p of all) p.begin();
    for (let k = 0; k < 900; k++) {
      const x = rng() * WORLD - EDGE, z = rng() * WORLD - EDGE, out = Math.max(-x, x - S, -z, z - S);
      if (out < 2.5 || rng() > 0.35 + out / 20) continue;
      const south = z + (rng() - 0.5) * 34 > S / 2, tone = [[0xc8452f, 0xd9662f, 0xe08a3a, 0xb23a2e], [0x3b7f79, 0x2f6f74, 0x4a8f80, 0x2f6b4f]][south ? 0 : 1]!;
      trees[south ? 0 : 1].add(x + EDGE, 0, z + EDGE, rng() * 6, 1.3 + rng() * 1.1, tone[Math.floor(rng() * 4)]!);
    }
    for (let i = 0; i <= S; i += 8) for (const [x, z] of [[i, 0], [i, S], [0, i], [S, i]] as const) if (!(i % S === 0 && x === i)) posts.add(x + EDGE, 0, z + EDGE, 0, 1, WHITE);
    ARENA.bases.forEach(([x, z], side) => {
      const dir = side === 0 ? 1 : -1;
      for (const [dx, dz, k] of [[-17, 6.5, 0.9], [-9, 8.5, 1.05], [0, 9.5, 1.35], [9, 8.5, 1.05], [17, 6.5, 0.9]] as const) tents.add(x + dx + EDGE, 0, z + dz * dir + EDGE, side === 0 ? Math.PI / 2 : -Math.PI / 2, k, COLORS[side]!);
    });
    for (const p of all) p.end();
    this.scene.add(...all.map((p) => p.mesh));
  }

  private tag(kind: string, pos: THREE.Vector3, target: ArenaTarget | null): Tag {
    const el = document.createElement("div"), name = document.createElement("span"), bar = document.createElement("i");
    el.className = `atag ${kind}`;
    el.append(name, bar);
    this.labels.append(el);
    return { el, name, bar, key: "", pos, w: 0, h: 0, x: 0, y: 0, on: false, rank: kind === "point" ? 1 : 9, target };
  }

  private write(t: Tag, text: string, kind: string, fill: number): void {
    const key = `${text}|${kind}`;
    if (key !== t.key) {
      t.key = key;
      t.name.textContent = text;
      t.el.className = `atag ${kind}${t.on ? " on" : ""}`;
      t.w = t.el.offsetWidth;
      t.h = t.el.offsetHeight;
    }
    t.bar.style.setProperty("--n", fill.toFixed(3));
  }

  /** Nhận tình hình mới từ máy chủ, mỗi giây một lần. Quân trượt dần tới vị trí mới trong giây kế tiếp. */
  set(m: Match): void {
    const now = performance.now(), fresh = !this.match || this.match.so !== m.so;
    if (this.match && !fresh && m.luc === this.match.luc) { this.match = m; this.paintTags(m); return; }
    const old = fresh ? null : this.match;
    this.match = m;
    this.got = now;
    m.quan.forEach((q, i) => {
      const x = q.x + EDGE, z = q.z + EDGE;
      const u = (this.units[i] ??= { x, z, fx: x, fz: z, tx: x, tz: z, turn: q.phe === 0 ? -Math.PI / 2 : Math.PI / 2, tag: this.tag("unit", new THREE.Vector3(), null), died: -1e9 });
      const was = old?.quan[i];
      if (was && was.n > 0 && q.n <= 0) u.died = now;
      // Mới vào trận hoặc vừa hồi sinh thì hiện ngay ở chỗ mới, không trượt ngang sân
      if (!was || (was.n <= 0 && q.n > 0)) { u.x = x; u.z = z; u.turn = q.phe === 0 ? -Math.PI / 2 : Math.PI / 2; }
      Object.assign(u, { fx: u.x, fz: u.z, tx: x, tz: z });
    });
    this.paintTags(m);
    if (fresh) this.focus();
  }

  private paintTags(m: Match): void {
    const mine = m.toi ? m.quan[m.toi.id]!.phe : null;
    m.quan.forEach((q, i) => {
      const u = this.units[i]!, me = m.toi?.id === i;
      u.tag.target = mine !== null && q.phe !== mine ? { loai: "danh", id: i } : null;
      u.tag.rank = me ? 0 : q.bot ? 4 : 2;
      this.write(u.tag, me ? "Bạn" : q.bot ? LETTER[q.he] : `${LETTER[q.he]} ${q.ten}`, `unit ${q.phe ? "bac" : "nam"}${me ? " me" : ""}`, q.n / ARENA.troops);
    });
    m.cuDiem.forEach((c, i) => this.write(this.points[i]!, ARENA.points[i]!.name, `point ${c.giu === null ? "" : c.giu ? "bac" : "nam"} ${c.muc < 0 ? "tobac" : "tonam"}`, Math.abs(c.muc) / ARENA.captureSeconds));
  }

  /** Đưa camera về quân mình rồi bám theo, hoặc lùi ra thấy cả sân. */
  focus(all = false): void {
    this.follow = !all && !!this.match?.toi;
    this.want = this.follow ? Math.min(this.whole, this.camera.aspect > 1 ? 74 : 118) : this.whole;
  }

  private place(x: number, z: number, d: number): void {
    this.controls.target.set(x, 0, z);
    this.camera.position.set(x, d * Math.cos(TILT), z + d * Math.sin(TILT));
    this.camera.lookAt(this.controls.target);
  }

  private resize(): void {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, was = this.whole;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Cầm dọc thì bảng quân mình che phần dưới, nên đẩy tâm nhìn lên một chút
    if (h > w) this.camera.setViewOffset(w, h, 0, h * 0.08, w, h); else this.camera.clearViewOffset();
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.whole = Math.max((ARENA.size * 0.6) / (half * this.camera.aspect), (ARENA.size * 0.47) / half);
    this.controls.maxDistance = this.whole;
    if (this.want === was) this.want = this.whole;
    for (const t of [...this.points, ...this.units.map((u) => u.tag)]) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
  }

  private frame(t: number): void {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.own.uTime.value = t / 1000;
    const m = this.match, me = m?.toi ? this.units[m.toi.id] : undefined, c = this.controls;
    if (this.want) {
      const d = this.camera.position.distanceTo(c.target), k = 1 - Math.exp(-dt * 5), mid = WORLD / 2;
      // Bám theo quân mình nhưng nhìn lệch về giữa sân, nơi có việc để làm
      const lead = this.follow && me ? 0.62 : 0, x = me ? mid + (me.x - mid) * lead : mid, z = me ? mid + (me.z - mid) * lead : mid;
      const next = d + (this.want - d) * k;
      this.place(c.target.x + (x - c.target.x) * k, c.target.z + (z - c.target.z) * k, next);
      if (!this.follow && Math.abs(next - this.want) < 0.5) this.want = 0;
    } else {
      c.update(dt);
      const x = THREE.MathUtils.clamp(c.target.x, EDGE, WORLD - EDGE), z = THREE.MathUtils.clamp(c.target.z, EDGE, WORLD - EDGE);
      this.camera.position.add(this.v.set(x - c.target.x, -c.target.y, z - c.target.z));
      c.target.set(x, 0, z);
    }
    const d = this.camera.position.distanceTo(c.target);
    this.own.uCamDist.value = d;
    this.camera.near = d * 0.12;
    this.camera.far = d * 3.2;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (m) this.draw(m, t, dt, d);
    this.renderer.render(this.scene, this.camera);
    this.layout();
  }

  private draw(m: Match, t: number, dt: number, d: number): void {
    const P = this.pools, k = Math.min(1, (t - this.got) / 1000), time = t / 1000, size = THREE.MathUtils.clamp(d * 0.0185, 1.35, 3);
    for (const p of Object.values(P)) p.begin();
    m.cuDiem.forEach((c, i) => {
      const p = ARENA.points[i]!, x = p.x + EDGE, z = p.z + EDGE, color = c.giu === null ? NEUTRAL : COLORS[c.giu]!;
      P.shrine.add(x, 0, z, 0, 1, color);
      P.ring.add(x, 0.24, z, 0, ARENA.capture - 0.2, color);
      if (c.muc && (c.giu === null || Math.abs(c.muc) < ARENA.captureSeconds)) P.ring.add(x, 0.25, z, 0, 2.2 + (3.2 * Math.abs(c.muc)) / ARENA.captureSeconds, COLORS[c.muc > 0 ? 0 : 1]!);
      if (c.giu !== null) (c.giu ? P.bac : P.nam).add(x, 2.4, z, 0, 1.5, color);
    });
    ARENA.bases.forEach(([x, z], s) => P.ring.add(x + EDGE, 0.06, z + EDGE, 0, ARENA.healRange, COLORS[s]!));

    const hits = new Map(m.don.map(([a, b, s]) => [a, { b, s }]));
    m.quan.forEach((q, i) => {
      const u = this.units[i]!, color = COLORS[q.phe]!, age = (t - u.died) / 700;
      if (q.n <= 0) {
        u.tag.pos.y = -99;
        if (age < 1) for (const r of [2.4, 1.5]) P.ring.add(u.x, 0.3, u.z, 0, r * (0.4 + age), color);
        return;
      }
      u.x = u.fx + (u.tx - u.fx) * k;
      u.z = u.fz + (u.tz - u.fz) * k;
      const foe = hits.get(i), other = foe && this.units[foe.b], moving = Math.hypot(u.tx - u.fx, u.tz - u.fz) > 0.05 && k < 1;
      const face = other ? Math.atan2(other.z - u.z, other.x - u.x) : moving ? Math.atan2(u.tz - u.fz, u.tx - u.fx) : u.turn;
      u.turn += Math.atan2(Math.sin(face - u.turn), Math.cos(face - u.turn)) * Math.min(1, dt * 7);
      const cos = Math.cos(u.turn), sin = Math.sin(u.turn), men = Math.max(1, Math.ceil((q.n / ARENA.troops) * SQUAD)), me = m.toi?.id === i;
      P.shadow.add(u.x, 0.27, u.z, 0, size * 1.2, 0x16211f);
      for (let j = 0; j < men; j++) {
        const lunge = other ? Math.max(0, Math.sin(time * 9 + i * 2 + j * 2.3)) * 0.3 : 0;
        const a = (1 - Math.floor(j / 3)) * 0.72 + lunge, b = ((j % 3) - 1) * 0.68;
        const hop = moving ? Math.abs(Math.sin(time * 8 + j * 1.9)) * 0.14 : 0;
        P[q.he].add(u.x + (cos * a - sin * b) * size, 0.2 + hop * size, u.z + (sin * a + cos * b) * size, -u.turn, size * 1.12, color);
      }
      (q.phe ? P.bac : P.nam).add(u.x, 0.2, u.z, 0, size * (me ? 1.15 : 0.9), color);
      if (me) P.ring.add(u.x, 0.32, u.z, 0, size * 1.75 * (1 + Math.sin(time * 4) * 0.03), GOLD);
      u.tag.pos.set(u.x, (me ? 3.1 : 2.6) * size, u.z);
      if (!other || !foe) return;
      const len = Math.hypot(other.x - u.x, other.z - u.z);
      for (let j = 0; j < 3; j++) {
        // Ám khí bay từ xa tới, hai hệ kia tóe lửa ngay chỗ giáp trận
        const f = (time * 1.6 + j / 3 + i * 0.13) % 1, along = q.he === "am" ? f : 0.42 + f * 0.16, side = (hash2(i, j, Math.floor(time * 1.6 + j / 3 + i * 0.13)) - 0.5) * size * 1.6;
        P.spark.add(u.x + (other.x - u.x) * along - (sin * side), size * (0.6 + Math.sin(f * Math.PI) * 0.45), u.z + (other.z - u.z) * along + cos * side, -u.turn, size * (q.he === "am" ? 0.8 : 1.1 * (1 - f)), q.he === "am" ? DARK : 0xffe9a8);
      }
      if (foe.s && k < 1) for (const r of [0, 0.35]) if (k > r) P.ring.add(other.x, 0.6, other.z, 0, size * (0.6 + (k - r) * 3.2), r ? GOLD : color);
      if (foe.s && k < 1 && len > 0.1) P.dot.add(u.x + (other.x - u.x) * Math.min(1, k * 2), size, u.z + (other.z - u.z) * Math.min(1, k * 2), 0, size * 3 * (1 - k * 0.6), GOLD);
    });

    const o = m.toi?.lenh, me = m.toi && m.quan[m.toi.id]!.n > 0 ? this.units[m.toi.id]! : null;
    if (o) {
      const to = o.loai === "di" ? { x: o.x + EDGE, z: o.z + EDGE } : o.loai === "cu_diem" ? { x: ARENA.points[o.id]!.x + EDGE, z: ARENA.points[o.id]!.z + EDGE } : this.units[o.id]!;
      P.ring.add(to.x, 0.36, to.z, 0, (o.loai === "cu_diem" ? ARENA.capture + 0.5 : size * 1.5) * (1 + Math.sin(time * 5) * 0.04), GOLD);
      if (me) {
        const len = Math.hypot(to.x - me.x, to.z - me.z), gap = Math.max(1.8, len / 40);
        for (let s = size * 1.8 + ((time * 2.5) % gap); s < len - 1; s += gap) P.dot.add(me.x + ((to.x - me.x) * s) / len, 0.1, me.z + ((to.z - me.z) * s) / len, 0, size * 0.8, GOLD);
      }
    }
    for (const p of Object.values(P)) p.end();
  }

  /** Đặt chữ lên trên quân và cứ điểm. Chữ kém quan trọng hơn mà bị đè thì ẩn đi. */
  private layout(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (this.frames++ % 20 === 0) {
      const o = this.canvas.getBoundingClientRect();
      this.hud = [...this.labels.parentElement!.querySelectorAll("section, button")].map((e) => { const b = e.getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top]; });
    }
    const taken = [...this.hud];
    for (const t of [...this.points, ...this.units.map((u) => u.tag)].sort((a, b) => a.rank - b.rank)) {
      let on = t.pos.y > 0 && !!t.key;
      if (on) {
        this.v.copy(t.pos).project(this.camera);
        t.x = Math.round((this.v.x * 0.5 + 0.5) * w - t.w / 2);
        t.y = Math.round((-this.v.y * 0.5 + 0.5) * h - t.h);
        on = this.v.z < 1 && t.x > -t.w / 2 && t.x < w - t.w / 2 && t.y > -4 && t.y < h - 8 && !taken.some((b) => t.x < b[2] && t.x + t.w > b[0] && t.y < b[3] && t.y + t.h > b[1]);
        if (on) { taken.push([t.x, t.y, t.x + t.w, t.y + t.h]); t.el.style.transform = `translate(${t.x}px, ${t.y}px)`; }
      }
      if (on !== t.on) { t.on = on; t.el.classList.toggle("on", on); }
    }
  }

  private listen(): void {
    const o = { signal: this.off.signal };
    let down: { x: number; y: number; t: number } | null = null;
    this.canvas.addEventListener("pointerdown", (e) => (down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null), o);
    this.canvas.addEventListener("pointermove", (e) => {
      // Kéo tay thì thôi bám theo quân mình
      if (down && e.buttons && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) this.release();
    }, o);
    this.canvas.addEventListener("wheel", () => this.release(), { ...o, passive: true });
    this.canvas.addEventListener("pointerup", (e) => {
      if (!down || !e.isPrimary || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || e.timeStamp - down.t > 500) return;
      down = null;
      const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const hit = [...this.units.map((u) => u.tag), ...this.points].find((t) => t.on && t.target && x >= t.x - 6 && x <= t.x + t.w + 6 && y >= t.y - 6 && y <= t.y + t.h + 6);
      if (hit) return this.onPick(hit.target!);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), this.camera);
      const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (at) this.onPick(this.find(at.x, at.z));
    }, o);
  }

  private release(): void {
    this.follow = false;
    this.want = 0;
  }

  private find(x: number, z: number): ArenaTarget {
    const reach = Math.max(2.6, this.camera.position.distanceTo(this.controls.target) * 0.03);
    let best: ArenaTarget | null = null, near: number = reach;
    this.units.forEach((u, i) => {
      const d = Math.hypot(u.x - x, u.z - z);
      if (u.tag.target && this.match!.quan[i]!.n > 0 && d < near) { near = d; best = u.tag.target; }
    });
    if (best) return best;
    const id = ARENA.points.findIndex((p) => Math.hypot(p.x + EDGE - x, p.z + EDGE - z) < ARENA.capture);
    return id >= 0 ? { loai: "cu_diem", id } : { loai: "di", x: Math.round((x - EDGE) * 10) / 10, z: Math.round((z - EDGE) * 10) / 10 };
  }

  /** Trả lại mọi bộ nhớ đồ họa. Gọi khi đóng màn. */
  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.off.abort();
    this.watch.disconnect();
    this.controls.dispose();
    const mats = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      for (const m of [o.material].flat()) mats.add(m as THREE.Material);
    });
    for (const m of mats) m.dispose();
    this.own.uNoise.value?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.labels.replaceChildren();
  }
}

const LETTER: Record<TroopId, string> = Object.fromEntries(TROOP_IDS.map((h) => [h, { quyen: "Q", khinh: "K", am: "Á" }[h]])) as Record<TroopId, string>;

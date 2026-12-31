import type { SectId } from "@giang-ho/core";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { readFile } from "../files";
import { withAtmosphere } from "./atmosphere";
import { Pool } from "./pool";

/** Động tác của hiệp khách. dung, chay lặp mãi; danh, tuyet_ky chạy một lần rồi trở về động tác nền. */
export type Clip = "dung" | "chay" | "danh" | "tuyet_ky";
const LOOPS: Clip[] = ["dung", "chay"];

/** Tệp .glb nhìn về +Z, còn quân trong cảnh nhìn về +X. */
const FACE = Math.PI / 2;

/** Người trong đội hình: đệ tử ba phái và sơn tặc */
export type Soldier = SectId | "son_tac";
export const SOLDIERS: Soldier[] = ["thieu_lam", "duong_mon", "con_lon", "son_tac"];

/** Bản gần (tối đa 300 tam giác) và bản nhẹ (tối đa 80), chân ở gốc tọa độ, nhìn về +X */
export interface Man { near: THREE.BufferGeometry; lite: THREE.BufferGeometry }

/**
 * Lấy hình học từ tệp: đỉnh rời, position / normal / color (3 số) giống khối tạm cũ, nên thay thẳng vào Pool được.
 * Thêm thuộc tính limb = (biên độ vung, độ cao khớp, độ thoáng sáng, góc ra đòn) cho manMaterial().
 */
function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const at = (name: string) => src.getAttribute(name) as THREE.BufferAttribute;
  const [pos, nor, col, swing] = [at("position"), at("normal"), at("color"), at("_limb")];
  const n = pos.count, turn = new THREE.Matrix4().makeRotationY(FACE).multiply(mesh.matrixWorld);
  const normalTurn = new THREE.Matrix3().getNormalMatrix(turn);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), L = new Float32Array(n * 4);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(turn).toArray(P, i * 3);
    v.fromBufferAttribute(nor, i).applyMatrix3(normalTurn).normalize().toArray(N, i * 3);
    v.fromBufferAttribute(col, i).toArray(C, i * 3);
    L.set([swing.getX(i), swing.getY(i), col.itemSize > 3 ? col.getW(i) : 1, swing.getZ(i)], i * 4);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [["position", P], ["normal", N], ["color", C]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, 3));
  g.setAttribute("limb", new THREE.BufferAttribute(L, 4));
  return g;
}

/** Đọc .glb qua readFile, để bản chơi thử lấy được tệp nhúng sẵn trong mã. */
const parse = async (name: string) => new GLTFLoader().parseAsync(await readFile(`models/${name}.glb`), "");

/** Model của game. Đệ tử tải trước, hiệp khách chỉ tải khi có người cần tới. */
export class Models {
  private readonly heroes = new Map<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[] } | null>();
  private readonly skin = heroMaterial();

  private constructor(readonly men: Record<Soldier, Man>) {}

  private static loading: Promise<Models> | null = null;

  /** Tải quân của mọi phái. Gọi nhiều lần cũng chỉ tải một lần, bản đồ và chiến trường dùng chung. */
  static load(): Promise<Models> {
    return (Models.loading ??= Models.read());
  }

  private static async read(): Promise<Models> {
    const men = await Promise.all(SOLDIERS.map(async (kind) => {
      const { scene } = await parse(kind);
      const part = (name: string) => {
        const m = scene.getObjectByName(name);
        if (!(m as THREE.Mesh | undefined)?.isMesh) throw new Error(`${kind}.glb thiếu phần ${name}. Hãy chạy lại npm run character.`);
        return unpack(m as THREE.Mesh);
      };
      return [kind, { near: part("gan"), lite: part("nhe") }] as const;
    }));
    return new Models(Object.fromEntries(men) as Record<Soldier, Man>);
  }

  /** Tải một hiệp khách. Gọi lại nhiều lần cũng chỉ tải một lần. */
  async fetch(id: string): Promise<void> {
    if (this.heroes.has(id)) return;
    this.heroes.set(id, null);
    try {
      const { scene, animations } = await parse(id);
      scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh) return;
        mesh.material = this.skin;
        // Khung bao tính lúc đứng yên, không đúng khi vung vũ khí. Người gọi tự cắt theo khung nhìn.
        mesh.frustumCulled = false;
      });
      this.heroes.set(id, { scene, clips: animations });
    } catch (e) {
      // Thiếu một hiệp khách thì đạo quân vẫn đi, chỉ không thấy người dẫn đầu
      console.warn(`Không tải được hiệp khách ${id}`, e);
    }
  }

  /** Thêm một hiệp khách vào cảnh. Chưa tải xong thì trả về null và bắt đầu tải. Mọi bản sao dùng chung lưới, mỗi người một lệnh vẽ. */
  hero(id: string): Hero | null {
    const h = this.heroes.get(id);
    if (h) return new Hero(clone(h.scene), h.clips);
    void this.fetch(id);
    return null;
  }
}

/** Thêm bước chân vào shader: tay chân xoay quanh khớp, thân nhún theo nhịp. */
const GAIT_PARS = /* glsl */ `
  #include <common>
  attribute vec4 limb;
  attribute vec3 gait;
`;
const GAIT_NORMAL = /* glsl */ `
  #include <beginnormal_vertex>
  float swing = limb.x * sin(gait.x) * gait.y + limb.w * gait.z;
  mat2 swingTurn = mat2(cos(swing), sin(swing), -sin(swing), cos(swing));
  objectNormal.xy = swingTurn * objectNormal.xy;
`;
const GAIT_POSITION = /* glsl */ `
  #include <begin_vertex>
  transformed.xy = swingTurn * (transformed.xy - vec2(0.0, limb.y)) + vec2(0.0, limb.y);
`;

/**
 * Mặt trời trong cảnh chiếu từ phía sau, nên mặt và ngực nhân vật (quay về camera) bị tối và xỉn.
 * Bù sáng cho các mặt đứng, không bù mặt ngửa lên trời để đỉnh đầu khỏi cháy sáng.
 */
const FILL = 0.3;
function fillLight(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.fragmentShader = s.fragmentShader.replace(
    "outgoingLight = applyMist(outgoingLight);",
    `outgoingLight += diffuseColor.rgb * ${FILL} * (1.0 - max(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.0));
    outgoingLight = applyMist(outgoingLight);`,
  );
}

/** Vật liệu cho cả hai bản đệ tử: nhuộm màu phái vào phần sơn trắng, bóng khuất tính sẵn, tay chân cử động. */
export function manMaterial(): THREE.MeshLambertMaterial {
  const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    fillLight(s);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", GAIT_PARS)
      .replace("#include <beginnormal_vertex>", GAIT_NORMAL)
      .replace("#include <begin_vertex>", `${GAIT_POSITION}\n vColor.rgb *= limb.z;`);
  };
  mat.customProgramCacheKey = () => "de-tu";
  return mat;
}

function heroMaterial(): THREE.MeshLambertMaterial {
  const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    fillLight(s);
  };
  mat.customProgramCacheKey = () => "hiep-khach";
  return mat;
}

/** Kho đệ tử: như Pool, thêm nhịp bước và đòn đánh riêng cho từng người. */
export class Crowd extends Pool {
  private readonly gait: THREE.InstancedBufferAttribute;
  private k = 0;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly cap: number) {
    super(geo, mat, cap);
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.gait.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("gait", this.gait);
  }

  override begin(): void {
    super.begin();
    this.k = 0;
  }

  /** phase = nhịp bước (radian), stride = độ rộng bước: 0 đứng yên, 1 đi bình thường. blow = tay vũ khí: 0 thủ thế, -0,25 lấy đà, 1 bổ hết đòn. */
  override add(x: number, y: number, z: number, turn: number, scale: number, color: number, phase = 0, stride = 0, blow = 0): void {
    if (this.k >= this.cap) return;
    super.add(x, y, z, turn, scale, color);
    this.gait.setXYZ(this.k++, phase % (Math.PI * 2), stride, blow);
  }

  override end(): void {
    super.end();
    this.gait.clearUpdateRanges();
    this.gait.addUpdateRange(0, this.k * 3);
    this.gait.needsUpdate = true;
  }
}

/**
 * Bóng tròn dưới chân, cùng màu với bóng cây trong scatter.ts, để người không bị lơ lửng.
 * Một lệnh vẽ cho mọi người trong cảnh: add(x, mặt đất, z, 0, cỡ người, 0xffffff). Đặt sát đất, không theo độ nhún.
 */
export function footShadows(cap: number): Pool {
  const disc = new THREE.CircleGeometry(0.25, 10).rotateX(-Math.PI / 2).translate(0.04, 0.03, 0.03);
  const mat = withAtmosphere(new THREE.MeshBasicMaterial({ color: 0x24402f, transparent: true, opacity: 0.26, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  return new Pool(disc, mat, cap);
}

/** Một đòn của người thường theo nhịp t (0..1): lấy đà, bổ xuống nhanh, thu về chậm. Số đầu là tay vũ khí, số sau là bước lao tới. */
export function blow(t: number): [number, number] {
  const ease = (k: number) => k * k * (3 - 2 * k), at = (a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
  const back = at(0, 0.28), hit = at(0.28, 0.42), home = at(0.55, 1);
  return [(-0.25 * back + 1.25 * hit) * (1 - home), hit * (1 - home) - 0.15 * back * (1 - hit)];
}

/** Một hiệp khách có xương. Đặt vị trí, hướng, cỡ qua root; gọi update mỗi khung hình. */
export class Hero {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Clip, THREE.AnimationAction>();
  private base: Clip = "dung";
  private now: Clip = "dung";

  constructor(body: THREE.Object3D, clips: THREE.AnimationClip[]) {
    body.rotation.y = FACE;
    this.root.add(body);
    this.mixer = new THREE.AnimationMixer(body);
    for (const c of clips) {
      const a = this.mixer.clipAction(c), name = c.name as Clip;
      if (!LOOPS.includes(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions.set(name, a);
    }
    this.mixer.addEventListener("finished", () => this.fade(this.base, 0.18));
    this.actions.get(this.now)!.play();
  }

  /** Động tác đang diễn */
  get clip(): Clip {
    return this.now;
  }

  /** Đổi động tác. Gọi lại mỗi khung với cùng dung/chay cũng được, không bị giật. */
  play(clip: Clip): void {
    const loop = LOOPS.includes(clip);
    if (loop) {
      if (this.base === clip) return;
      this.base = clip;
      // Đang ra đòn thì đánh xong mới chuyển
      if (!LOOPS.includes(this.now)) return;
    }
    this.fade(clip, loop ? 0.2 : 0.08);
  }

  private fade(clip: Clip, seconds: number): void {
    const from = this.actions.get(this.now)!, to = this.actions.get(clip)!;
    this.now = clip;
    to.reset().setEffectiveWeight(1).play();
    if (to !== from) from.crossFadeTo(to, seconds, false);
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  /** Đặt đúng một thời điểm của động tác, dùng để chụp ảnh duyệt. */
  pose(clip: Clip, seconds: number): void {
    this.mixer.stopAllAction();
    const a = this.actions.get(clip)!;
    a.reset().play();
    a.time = seconds;
    this.mixer.update(0);
    this.base = LOOPS.includes(clip) ? clip : "dung";
    this.now = clip;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot() as THREE.Object3D);
    this.root.removeFromParent();
    this.root.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
  }
}

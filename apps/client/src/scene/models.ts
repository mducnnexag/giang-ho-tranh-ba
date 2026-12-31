import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { withAtmosphere } from "./atmosphere";
import { Pool } from "./pool";

/** Động tác của hiệp khách. dung, chay lặp mãi; danh, tuyet_ky chạy một lần rồi trở về động tác nền. */
export type Clip = "dung" | "chay" | "danh" | "tuyet_ky";
const LOOPS: Clip[] = ["dung", "chay"];

/** Tệp .glb nhìn về +Z, còn quân trong cảnh nhìn về +X. */
const FACE = Math.PI / 2;

export interface Models {
  /** Đệ tử Thiếu Lâm: bản gần (tối đa 300 tam giác) và bản nhẹ (tối đa 80), chân ở gốc tọa độ, nhìn về +X */
  disciple: { near: THREE.BufferGeometry; lite: THREE.BufferGeometry };
  /** Thêm một Thạch Tâm. Mọi bản sao dùng chung lưới và vật liệu, mỗi người một lệnh vẽ. */
  hero(): Hero;
}

/**
 * Lấy hình học từ tệp: đỉnh rời, position / normal / color (3 số) giống khối tạm cũ, nên thay thẳng vào Pool được.
 * Thêm thuộc tính limb = (biên độ vung, độ cao khớp, độ thoáng sáng) cho discipleMaterial().
 */
function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const at = (name: string) => src.getAttribute(name) as THREE.BufferAttribute;
  const [pos, nor, col, swing] = [at("position"), at("normal"), at("color"), at("_limb")];
  const n = pos.count, turn = new THREE.Matrix4().makeRotationY(FACE).multiply(mesh.matrixWorld);
  const normalTurn = new THREE.Matrix3().getNormalMatrix(turn);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), L = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(turn).toArray(P, i * 3);
    v.fromBufferAttribute(nor, i).applyMatrix3(normalTurn).normalize().toArray(N, i * 3);
    v.fromBufferAttribute(col, i).toArray(C, i * 3);
    L.set([swing.getX(i), swing.getY(i), col.itemSize > 3 ? col.getW(i) : 1], i * 3);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [["position", P], ["normal", N], ["color", C], ["limb", L]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, 3));
  return g;
}

/** Tải mọi model. Gọi một lần, trước khi dựng Armies. */
export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader().setPath(`${import.meta.env.BASE_URL}models/`);
  const [men, monk] = await Promise.all([loader.loadAsync("de-tu-thieu-lam.glb"), loader.loadAsync("thach-tam.glb")]);
  const part = (name: string) => {
    const m = men.scene.getObjectByName(name);
    if (!(m as THREE.Mesh | undefined)?.isMesh) throw new Error(`de-tu-thieu-lam.glb thiếu phần ${name}. Hãy chạy lại npm run character.`);
    return unpack(m as THREE.Mesh);
  };
  const skin = heroMaterial();
  monk.scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.material = skin;
    // Khung bao tính lúc đứng yên, không đúng khi vung gậy. Người gọi tự cắt theo khung nhìn.
    mesh.frustumCulled = false;
  });
  return { disciple: { near: part("gan"), lite: part("nhe") }, hero: () => new Hero(clone(monk.scene), monk.animations) };
}

/** Thêm bước chân vào shader: tay chân xoay quanh khớp, thân nhún theo nhịp. */
const GAIT_PARS = /* glsl */ `
  #include <common>
  attribute vec3 limb;
  attribute vec2 gait;
`;
const GAIT_NORMAL = /* glsl */ `
  #include <beginnormal_vertex>
  float swing = limb.x * sin(gait.x) * gait.y;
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
export function discipleMaterial(): THREE.MeshLambertMaterial {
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

/** Kho đệ tử: như Pool, thêm nhịp bước riêng cho từng người. */
export class Crowd extends Pool {
  private readonly gait: THREE.InstancedBufferAttribute;
  private k = 0;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly cap: number) {
    super(geo, mat, cap);
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.gait.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("gait", this.gait);
  }

  override begin(): void {
    super.begin();
    this.k = 0;
  }

  /** phase = nhịp bước (radian), stride = độ rộng bước: 0 đứng yên, 1 đi bình thường. */
  override add(x: number, y: number, z: number, turn: number, scale: number, color: number, phase = 0, stride = 0): void {
    if (this.k >= this.cap) return;
    super.add(x, y, z, turn, scale, color);
    this.gait.setXY(this.k++, phase % (Math.PI * 2), stride);
  }

  override end(): void {
    super.end();
    this.gait.clearUpdateRanges();
    this.gait.addUpdateRange(0, this.k * 2);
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

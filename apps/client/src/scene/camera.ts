import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { env } from "./atmosphere";

export type ZoomLevel = "near" | "mid" | "far";

/** MapControls gốc không tính độ nghiêng nên khi kéo dọc, mặt đất trượt khỏi ngón tay. */
class GroundControls extends MapControls {
  _pan(dx: number, dy: number): void {
    // @ts-expect-error _pan có trong mã nguồn nhưng không có trong tệp kiểu
    super._pan(dx, dy / Math.cos(this.getPolarAngle()));
  }
}

const FOV = 38;
const MIN_DIST = 26;
/** Dưới mức này là nhìn gần, trên mức kia là nhìn xa */
export const NEAR_MAX = 78;
export const MID_MAX = 190;
const PRESET: Record<ZoomLevel, number> = { near: 44, mid: 120, far: Infinity };
/** Góc nghiêng tính từ phương thẳng đứng: nhìn gần nghiêng 50 độ, nhìn xa gần như từ trên xuống */
const TILT_NEAR = THREE.MathUtils.degToRad(48);
const TILT_FAR = THREE.MathUtils.degToRad(20);

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
  readonly controls: MapControls;
  private flight: { from: THREE.Vector3; to: THREE.Vector3; d0: number; d1: number; t: number; dur: number } | null = null;
  private maxDist = 380;
  private readonly keys = new Set<string>();
  private readonly offset = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.controls = new GroundControls(this.camera, canvas);
    Object.assign(this.controls, { enableRotate: false, enableDamping: true, dampingFactor: 0.24, screenSpacePanning: false, zoomToCursor: true, zoomSpeed: 1.6, minDistance: MIN_DIST });
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.target.set(MAP.size / 2, 0, MAP.size / 2);
    this.controls.addEventListener("start", () => (this.flight = null));
    this.place(this.controls.target, 300);
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && /input|textarea/i.test(e.target.tagName))) return;
      if (/^(Arrow(Up|Down|Left|Right)|Key[WASD]|Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(e.code)) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
  }

  get distance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  get target(): THREE.Vector3 {
    return this.controls.target;
  }

  get level(): ZoomLevel {
    const d = this.distance;
    return d < NEAR_MAX ? "near" : d < Math.min(MID_MAX, this.maxDist * 0.72) ? "mid" : "far";
  }

  resize(w: number, h: number): void {
    const wasFar = this.distance > this.maxDist * 0.97;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Xa nhất là vừa đủ thấy cả bản đồ, kể cả khi cầm dọc điện thoại
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.maxDist = (MAP.size * 0.53) / (half * Math.min(1, this.camera.aspect));
    this.controls.maxDistance = this.maxDist;
    if (wasFar) this.place(this.target, this.maxDist);
  }

  /** Đang bay tới chỗ khác. */
  get flying(): boolean {
    return !!this.flight;
  }

  goTo(level: ZoomLevel, x = this.target.x, z = this.target.z): void {
    this.flyTo(x, z, PRESET[level]);
  }

  zoomBy(factor: number): void {
    this.flyTo(this.target.x, this.target.z, this.distance * factor, 0.35);
  }

  flyTo(x: number, z: number, dist: number, dur = 0.9): void {
    const to = new THREE.Vector3(x, 0, z);
    const d1 = THREE.MathUtils.clamp(dist, MIN_DIST, this.maxDist);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) dur = 0.01;
    this.flight = { from: this.target.clone(), to, d0: this.distance, d1, t: 0, dur };
  }

  /** Đặt thẳng camera, không chuyển động. */
  place(target: THREE.Vector3, dist: number): void {
    const tilt = this.tilt(dist);
    this.controls.target.copy(target);
    this.camera.position.set(target.x, target.y + dist * Math.cos(tilt), target.z + dist * Math.sin(tilt));
    this.controls.minPolarAngle = this.controls.maxPolarAngle = tilt;
    this.camera.lookAt(this.controls.target);
  }

  private tilt(dist: number): number {
    const t = THREE.MathUtils.smoothstep(Math.log(dist / 40) / Math.log(this.maxDist / 40), 0, 1);
    return THREE.MathUtils.lerp(TILT_NEAR, TILT_FAR, t);
  }

  update(dt: number): void {
    if (this.keys.size) this.moveByKeys(dt);
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.dur);
      const k = ease(f.t);
      // Zoom theo tỷ lệ nhân để tốc độ nhìn đều mắt
      this.place(this.offset.lerpVectors(f.from, f.to, k), f.d0 * (f.d1 / f.d0) ** k);
      if (f.t >= 1) this.flight = null;
    } else {
      this.controls.minPolarAngle = this.controls.maxPolarAngle = this.tilt(this.distance);
      this.controls.update(dt);
    }
    this.clamp();
    const d = this.distance;
    env.uCamDist.value = d;
    env.uFar.value = THREE.MathUtils.smoothstep(d, NEAR_MAX * 0.9, Math.min(MID_MAX, this.maxDist * 0.72) * 1.15);
    this.camera.near = Math.max(1, d * 0.12);
    this.camera.far = d * 3.2;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private moveByKeys(dt: number): void {
    this.flight = null;
    const has = (...c: string[]) => (c.some((k) => this.keys.has(k)) ? 1 : 0);
    const v = this.distance * 0.75 * dt;
    const dx = (has("ArrowRight", "KeyD") - has("ArrowLeft", "KeyA")) * v;
    const dz = (has("ArrowDown", "KeyS") - has("ArrowUp", "KeyW")) * v;
    const zoom = has("Minus", "NumpadSubtract") - has("Equal", "NumpadAdd");
    const dist = THREE.MathUtils.clamp(this.distance * Math.exp(zoom * dt * 1.6), MIN_DIST, this.maxDist);
    this.place(this.offset.set(this.target.x + dx, 0, this.target.z + dz), dist);
  }

  /** Không cho kéo ra ngoài bản đồ. Càng xa càng bị giữ gần tâm. */
  private clamp(): void {
    const t = this.controls.target;
    const slack = THREE.MathUtils.clamp((this.distance / this.maxDist) ** 1.5, 0, 1) * MAP.size * 0.5;
    const lo = Math.min(10 + slack, MAP.size / 2), hi = MAP.size - lo;
    const nx = THREE.MathUtils.clamp(t.x, lo, hi), nz = THREE.MathUtils.clamp(t.z, lo, hi);
    this.camera.position.x += nx - t.x;
    this.camera.position.z += nz - t.z;
    this.camera.position.y -= t.y;
    t.set(nx, 0, nz);
  }
}

import type { Point } from "@giang-ho/core";
import * as THREE from "three";
import { env } from "./atmosphere";
import type { Ground } from "./ground";

export interface Route {
  path: Point[];
  color: number;
  alpha: number;
  /** Giờ xuất phát (giây tính từ mốc) và tốc độ. Đoạn đã đi qua sẽ biến mất */
  t0: number;
  speed: number;
}

/** Đường hành quân: dải mũi tên chạy trên mặt đất. Cả bản đồ gộp thành một lệnh vẽ. */
export class Routes {
  readonly mesh: THREE.Mesh;
  private readonly uNow = { value: 0 };

  constructor(private readonly ground: Ground) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uNow: this.uNow, uTime: env.uTime, uCamDist: env.uCamDist, uFar: env.uFar },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
      vertexShader: /* glsl */ `
        attribute vec3 side; attribute vec4 tint; attribute vec3 trip;
        uniform float uCamDist, uFar;
        varying vec4 vTint; varying vec3 vTrip; varying float vSide, vWidth;
        void main() {
          vTint = tint; vTrip = trip; vSide = side.z;
          // Nhìn xa thì đường của người khác nhỏ và mờ đi, để không che bản đồ
          float other = step(tint.a, 0.99) * uFar;
          vTint.a *= 1.0 - other * 0.55;
          vWidth = max(0.22, uCamDist * 0.0058) * (1.0 - other * 0.6);
          vec3 p = position + vec3(side.x, 0.0, side.y) * side.z * vWidth;
          p.y += uCamDist * 0.004;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNow, uTime;
        varying vec4 vTint; varying vec3 vTrip; varying float vSide, vWidth;
        void main() {
          if (vTrip.x < (uNow - vTrip.y) * vTrip.z) discard;
          float period = vWidth * 5.0;
          float k = fract((vTrip.x + abs(vSide) * vWidth * 1.1 - uTime * vWidth * 3.0) / period);
          float edge = fwidth(vTrip.x / period) * 1.5 + 0.001;
          float dash = smoothstep(0.0, edge, k) * (1.0 - smoothstep(0.56, 0.56 + edge, k));
          float rim = smoothstep(0.62, 0.74, abs(vSide));
          vec3 c = mix(vTint.rgb, vec3(0.07, 0.13, 0.14), rim * 0.75);
          gl_FragColor = vec4(c, vTint.a * dash);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  tick(nowSeconds: number): void {
    this.uNow.value = nowSeconds;
  }

  set(routes: Route[]): void {
    const pos: number[] = [], side: number[] = [], tint: number[] = [], trip: number[] = [], index: number[] = [];
    const c = new THREE.Color();
    for (const r of routes) {
      c.setHex(r.color);
      let along = 0;
      for (let i = 1; i < r.path.length; i++) {
        const [ax, az] = r.path[i - 1]!, [bx, bz] = r.path[i]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (!len) continue;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        const steps = Math.max(1, Math.ceil(len / 1.2));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          const y = this.ground.at(x, z) + 0.12, v = pos.length / 3;
          for (const s of [-1, 1]) {
            pos.push(x, y, z);
            side.push(nx, nz, s);
            tint.push(c.r, c.g, c.b, r.alpha);
            trip.push(along + len * t, r.t0, r.speed);
          }
          if (k < steps) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
        along += len;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("side", new THREE.Float32BufferAttribute(side, 3));
    g.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 4));
    g.setAttribute("trip", new THREE.Float32BufferAttribute(trip, 3));
    g.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = index.length > 0;
  }
}

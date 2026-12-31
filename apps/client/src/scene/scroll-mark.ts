import { type Point } from "@giang-ho/core";
import * as THREE from "three";
import type { Game } from "../game/game";
import { env } from "./atmosphere";
import type { CameraRig } from "./camera";
import type { Ground } from "./ground";
import type { Labels, Place } from "./labels";
import { merge, paint } from "./shapes";

const GOLD = 0xffb61a;

/** Cột sáng: đậm ở chân, tan dần lên trời, có vệt sáng chạy lên. */
function beam(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: env.uTime, uColor: { value: new THREE.Color(GOLD) }, uPower: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uTime, uPower; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        // Đậm giữa, nhạt hai bên thì trông như ánh sáng chứ không như cái ống
        float side = pow(abs(sin(vUv.x * 6.2832)), 0.6), fade = pow(1.0 - vUv.y, 1.1), flow = 0.8 + 0.2 * sin(vUv.y * 26.0 - uTime * 3.2);
        gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.95, 0.7), fade * 0.35), (0.35 + 0.65 * side) * fade * flow * 0.62 * uPower);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

/** Cuốn sách tre cuộn dở. */
function book(): THREE.BufferGeometry {
  const roll = (y: number) => [paint(new THREE.CylinderGeometry(0.2, 0.2, 1.5, 8).rotateZ(Math.PI / 2).translate(0, y, 0), 0x24507a), paint(new THREE.CylinderGeometry(0.09, 0.09, 1.95, 6).rotateZ(Math.PI / 2).translate(0, y, 0), 0xa92b20)];
  return merge([...roll(0.62), ...roll(-0.62), paint(new THREE.BoxGeometry(1.42, 1.25, 0.04), 0x5b3b2a), paint(new THREE.BoxGeometry(1.24, 1.25, 0.08), 0xfff0bd), ...[-0.36, 0, 0.36].map((x) => paint(new THREE.BoxGeometry(0.1, 0.74, 0.12).translate(x, 0, 0), 0xa92b20))]);
}

/** Dấu bí kíp trên bản đồ: cột sáng thấy từ xa, cuốn sách và một dòng chữ. Ba lệnh vẽ. */
export class ScrollMark {
  readonly group = new THREE.Group();
  private readonly light = beam();
  private readonly column = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1, 1, 24, 1, true).translate(0, 0.5, 0), this.light);
  private readonly ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
  private readonly book = new THREE.Mesh(book(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  private readonly top = new THREE.Vector3();
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly ground: Ground, private readonly labels: Labels) {
    this.group.visible = false;
    this.group.add(this.column, this.ring, this.book);
    for (const m of [this.column, this.ring, this.book]) m.renderOrder = 6;
  }

  update(game: Game, now: number, rig: CameraRig, army: (id: number) => { x: number; z: number } | null): void {
    const s = game.scroll?.sach, at: Point | null = game.scrollAt(now);
    this.group.visible = !!s && !!at;
    if (!s || !at) return this.labels.prune("sach", new Set());
    // Bám đúng chỗ đang vẽ đạo quân, không để cột sáng chạy trước quân
    const drawn = s.phase === "mang" ? army(s.army!) : null, [x, z] = drawn ? [drawn.x, drawn.z] : at;
    const big = Math.max(1, rig.distance * 0.02), t = this.calm.matches ? 0 : env.uTime.value, waiting = s.phase === "cho", held = s.phase === "mang" || s.phase === "giu";
    this.group.position.set(x, this.ground.at(x, z), z);
    this.light.uniforms.uPower!.value = waiting ? 0.35 : 1;
    this.column.scale.set(1.25 * big, (waiting ? 9 : 17) * big, 1.25 * big);
    this.ring.scale.setScalar((s.phase === "giu" ? 3.6 : 2.1) * Math.max(1, big * 0.8) * (1 + 0.06 * Math.sin(t * 3)));
    this.ring.position.y = 0.2;
    const lift = (s.phase === "giu" ? 6.2 : s.phase === "mang" ? 4.4 : 1.7) * (held ? Math.max(1, big * 0.8) : big);
    this.book.visible = !waiting;
    this.book.scale.setScalar(0.85 * big);
    this.book.position.y = lift + 0.18 * big * Math.sin(t * 2);
    // Luôn ngửa mặt sách về phía người xem
    this.book.rotation.set(rig.controls.getPolarAngle() - Math.PI / 2, 0, Math.sin(t * 0.9) * 0.12);
    this.top.set(x, this.group.position.y + lift + 1.5 * big, z);
    const place: Place = s.phase === "mang" ? { type: "army", id: s.army! } : s.phase === "giu" ? { type: "base", id: s.owner! } : { type: "ground", x, z };
    // Sách chưa ra thì chỉ là lời nhắc, nhường chỗ cho tên núi. Ra rồi thì đứng trên mọi nhãn khác
    this.labels.set("sach", { place, text: this.text(game), icon: "sk-bi-kip", kind: "scroll", pos: this.top, levels: waiting ? ["near", "mid"] : ["near", "mid", "far"], rank: waiting ? 25 : 0 });
  }

  private text(game: Game): string {
    const s = game.scroll!.sach, name = (id: number) => (id === game.me?.id ? "Bạn" : game.scrollName(id));
    switch (s.phase) {
      case "cho": return "Nơi bí kíp sắp ra";
      case "dat": return s.grab ? `Bí kíp, ${name(s.grab.owner)} đang nhặt` : "Bí kíp";
      case "mang": return `${name(s.owner!)} mang bí kíp`;
      case "giu": return `${name(s.owner!)} giữ bí kíp`;
    }
  }
}

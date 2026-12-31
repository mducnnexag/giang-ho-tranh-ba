import * as THREE from "three";

const MAX = 160;

/** Thanh quân số và nội lực trên đầu mỗi bên đang đánh. Luôn quay về camera, cỡ cố định trên màn hình, tất cả là một lệnh vẽ. */
export class Bars {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly val: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private n = 0;

  constructor() {
    this.geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.val = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    for (const a of [this.pos, this.val]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("at", this.pos);
    this.geo.setAttribute("val", this.val);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { px: { value: new THREE.Vector2(1, 1) } },
      vertexShader: `attribute vec3 at; attribute vec3 val; uniform vec2 px; varying vec2 vUv; varying vec3 vVal;
        void main() {
          vUv = vec2(position.x + 0.5, position.y); vVal = val;
          vec4 c = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
          // Nằm ngay dưới nhãn tên, vì nhãn là chữ HTML nên luôn đè lên cảnh
          c.xy += vec2(position.x * 74.0, position.y * 15.0 - 19.0) * px * 2.0 * c.w;
          gl_Position = c;
        }`,
      // Trên là quân số: xanh của mình, đỏ của người khác. Dưới là nội lực, đầy thì tung tuyệt kỹ
      fragmentShader: `varying vec2 vUv; varying vec3 vVal;
        void main() {
          vec2 p = vUv * vec2(74.0, 15.0);
          vec3 c = vec3(0.10, 0.14, 0.13);
          if (p.x > 1.5 && p.x < 72.5) {
            float x = (p.x - 1.5) / 71.0;
            if (p.y > 6.0 && p.y < 13.5) c = x < vVal.x ? mix(vec3(0.82, 0.20, 0.14), vec3(0.16, 0.66, 0.44), vVal.z) * (p.y > 10.0 ? 1.15 : 0.95) : vec3(0.26, 0.29, 0.27);
            else if (p.y > 1.5 && p.y < 4.7) c = x < vVal.y ? vec3(0.98, 0.80, 0.30) : vec3(0.26, 0.29, 0.27);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false, transparent: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  begin(width: number, height: number): void {
    this.n = 0;
    (this.mat.uniforms.px!.value as THREE.Vector2).set(1 / width, 1 / height);
  }

  add(at: THREE.Vector3, con: number, noi: number, mine: boolean): void {
    if (this.n >= MAX) return;
    at.toArray(this.pos.array, this.n * 3);
    this.val.setXYZ(this.n++, con, noi, mine ? 1 : 0);
  }

  end(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.pos.needsUpdate = this.val.needsUpdate = true;
  }
}

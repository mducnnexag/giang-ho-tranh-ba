import { MAP, SECTS } from "@giang-ho/core";
import * as THREE from "three";
import { loadTerrain } from "../../../../apps/client/src/map-data";
import { env, initAtmosphere, MIST } from "../../../../apps/client/src/scene/atmosphere";
import { Ground } from "../../../../apps/client/src/scene/ground";
import { createLandmarks } from "../../../../apps/client/src/scene/landmarks";
import { Crowd, footShadows, manMaterial, Models, SOLDIERS, type Clip, type Soldier } from "../../../../apps/client/src/scene/models";
import { Pool } from "../../../../apps/client/src/scene/pool";
import { Scatter } from "../../../../apps/client/src/scene/scatter";
import { Terrain } from "../../../../apps/client/src/scene/terrain";
import { createWater } from "../../../../apps/client/src/scene/water";

/** Cảnh chụp ảnh duyệt: cùng đèn với world.ts, cùng ống kính và độ nghiêng với camera.ts. */
export interface Shot {
  w: number;
  h: number;
  /** Khoảng cách camera */
  dist: number;
  /** Nghiêng từ phương thẳng đứng, độ. Trong game nhìn gần là 48. */
  tilt?: number;
  /** Độ cao điểm nhìn */
  look?: number;
  /** Tâm cảnh. Có map = true thì đứng trên bản đồ thật. */
  at?: [number, number];
  map?: boolean;
  /** Cắt một khung w x h ra khỏi màn hình 1920 x 1080, để thấy đúng cỡ người chơi thấy. Số là độ lệch tâm. */
  screen?: [number, number];
  /** Nhân số điểm ảnh khi chụp */
  sharp?: number;
  /** turn: độ, -90 là quay mặt về camera */
  heroes?: { id: string; x?: number; z?: number; turn?: number; clip: Clip; t: number; scale?: number }[];
  /** Nhà cửa: hình học, vật liệu, màu nhuộm */
  houses?: { geo: THREE.BufferGeometry; mat: THREE.Material; color: number; x: number; z: number; scale?: number }[];
  /** Bán kính dọn cây quanh tâm cảnh */
  clear?: number;
  men?: { kind?: Soldier; blow?: number; x: number; z: number; turn?: number; phase?: number; stride?: number; scale?: number; lite?: boolean; color?: number }[];
}

const DEG = Math.PI / 180;
const TINT: Record<Soldier, number> = { thieu_lam: SECTS.thieu_lam.color, duong_mon: SECTS.duong_mon.color, con_lon: SECTS.con_lon.color, son_tac: 0x8d6a4c };
/** Nền đất trống cho các ô cận cảnh, lấy theo màu đồng cỏ của terrain.ts */
const MEADOW = 0x93a368;

const models = Models.load();
const terrain = loadTerrain();

export async function shot(s: Shot): Promise<string> {
  const m = await models;
  initAtmosphere();
  const canvas = document.createElement("canvas");
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(s.sharp ?? 1);
  r.setSize(s.w, s.h, false);
  r.setClearColor(MIST);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf4f7ea, 0x7d8c70, 1.75));
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.3);
  sun.position.set(-0.62, 0.95, -0.48).multiplyScalar(100);
  scene.add(sun);

  const [ox, oz] = s.at ?? [MAP.size / 2, MAP.size / 2];
  const cam = new THREE.PerspectiveCamera(38, s.w / s.h, Math.max(0.05, s.dist * 0.12), s.dist * 3.2 + 5);
  if (s.screen) {
    cam.aspect = 16 / 9;
    cam.setViewOffset(1920, 1080, (1920 - s.w) / 2 + s.screen[0], (1080 - s.h) / 2 + s.screen[1], s.w, s.h);
  }
  const tilt = (s.tilt ?? 48) * DEG, look = s.look ?? 0.5;
  let height = (_x: number, _z: number) => 0;
  cam.position.set(ox, look + s.dist * Math.cos(tilt), oz + s.dist * Math.sin(tilt));
  cam.lookAt(ox, look, oz);
  cam.updateMatrixWorld();
  if (s.map) {
    const data = await terrain, land = new Terrain(data), trees = new Scatter(data);
    const ground = new Ground(data);
    height = (x, z) => ground.at(x, z);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    scene.add(land.group, createWater(data), trees.group, createLandmarks(data));
    land.update(true, frustum);
    trees.clear([{ x: ox, z: oz, r: s.clear ?? 7.5 }]);
    trees.update("full", true, frustum);
  } else {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: MEADOW }));
    g.position.set(ox, 0, oz);
    scene.add(g);
  }
  for (const b of s.houses ?? []) {
    const p = new Pool(b.geo, b.mat, 1), x = ox + b.x, z = oz + b.z;
    p.begin();
    p.add(x, height(x, z), z, 0, b.scale ?? 1, b.color);
    p.end();
    scene.add(p.mesh);
  }
  const shadows = footShadows(300);
  shadows.begin();
  for (const h of s.heroes ?? []) {
    await m.fetch(h.id);
    const k = m.hero(h.id)!, x = ox + (h.x ?? 0), z = oz + (h.z ?? 0);
    k.root.position.set(x, height(x, z), z);
    k.root.rotation.y = (h.turn ?? -90) * DEG;
    k.root.scale.setScalar(h.scale ?? 1);
    k.pose(h.clip, h.t);
    scene.add(k.root);
    shadows.add(x, height(x, z), z, 0, (h.scale ?? 1) * 1.35, 0xffffff);
  }
  if (s.men) {
    const mat = manMaterial();
    const pools = SOLDIERS.flatMap((k) => [new Crowd(m.men[k].near.clone(), mat, 200), new Crowd(m.men[k].lite.clone(), mat, 200)]);
    for (const p of pools) p.begin();
    for (const d of s.men) {
      const x = ox + d.x, z = oz + d.z;
      const hop = Math.abs(Math.cos(d.phase ?? 0)) * 0.06 * (d.stride ?? 0) * (d.scale ?? 1);
      const kind = d.kind ?? "thieu_lam";
      pools[SOLDIERS.indexOf(kind) * 2 + (d.lite ? 1 : 0)]!.add(x, height(x, z) + hop, z, (d.turn ?? -90) * DEG, d.scale ?? 1, d.color ?? TINT[kind], d.phase ?? 0, d.stride ?? 0, d.blow ?? 0);
      shadows.add(x, height(x, z), z, 0, d.scale ?? 1, 0xffffff);
    }
    for (const p of pools) { p.end(); scene.add(p.mesh); }
  }
  shadows.end();
  scene.add(shadows.mesh);
  env.uCamDist.value = s.dist;
  env.uFar.value = 0;
  r.render(scene, cam);
  const url = canvas.toDataURL("image/png");
  r.dispose();
  r.forceContextLoss();
  return url;
}

/** Đội 12 người đúng đội hình của armies.ts: 3 cột, 4 hàng. heading: hướng đi, độ, tính như turn. */
export function squad(heading: number, scale: number, opts: { kind?: Soldier; blow?: number; x?: number; z?: number; stride?: number; lite?: boolean; color?: number } = {}) {
  const COLS = 3, ROWS = 4, GAP = 0.72, a = -heading * DEG;
  return Array.from({ length: COLS * ROWS }, (_, i) => {
    const along = ((ROWS - 1) / 2 - Math.floor(i / COLS)) * GAP * 1.15, side = ((i % COLS) - 1) * GAP;
    return { x: (opts.x ?? 0) + Math.cos(a) * along - Math.sin(a) * side, z: (opts.z ?? 0) + Math.sin(a) * along + Math.cos(a) * side,
      turn: heading, scale, phase: 0.6 + i * 1.9, stride: opts.stride ?? 1, lite: opts.lite, color: opts.color, kind: opts.kind, blow: opts.blow };
  });
}

Object.assign(window, { shot, squad, ready: Promise.all([models, terrain]).then(() => true) });

import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import { iconUrl } from "../ui/Icon";
import type { CameraRig, ZoomLevel } from "./camera";

export type Place =
  | { type: "region"; id: number }
  | { type: "pass"; id: number }
  | { type: "site"; id: number }
  | { type: "base"; id: number }
  | { type: "army"; id: number }
  | { type: "camp"; id: number }
  | { type: "ground"; x: number; z: number };

export interface LabelSpec {
  place: Place;
  text: string;
  /** Hạt cấp đứng trước chữ: số trong hạt (để trống thì hạt có hình riêng) và lớp màu của hạt */
  badge?: { cap?: number; loai: string };
  /** Hoặc một icon 16 đứng trước chữ */
  icon?: string;
  /** Lớp CSS */
  kind: string;
  /** Vị trí trong cảnh. Có thể đổi tại chỗ mỗi khung hình */
  pos: THREE.Vector3;
  levels: ZoomLevel[];
  /** Nhỏ hơn = ưu tiên hơn khi chữ chồng nhau */
  rank: number;
}

interface Label extends LabelSpec {
  el: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
  shown: boolean;
}

/** Hạt cấp hoặc icon đứng trước chữ. */
function head({ badge, icon }: LabelSpec): HTMLElement[] {
  const out: HTMLElement[] = [], src = icon && iconUrl(icon);
  if (badge) out.push(Object.assign(document.createElement("span"), { className: `cap ${badge.loai}`, textContent: badge.cap === undefined ? "" : String(badge.cap) }));
  if (src) out.push(Object.assign(new Image(16, 16), { src, className: "i16", alt: "" }));
  return out;
}

/** Tên vùng, cửa ải, danh sơn, tổng đàn, đạo quân: chữ HTML đặt chồng lên cảnh nên luôn sắc nét. */
export class Labels {
  private readonly items = new Map<string, Label>();
  private order: Label[] = [];
  private readonly v = new THREE.Vector3();
  private hud: [number, number, number, number][] = [];
  private frame = 0;

  constructor(private readonly root: HTMLElement, heightAt: (x: number, z: number) => number) {
    root.classList.add("tp", "troi");
    for (const s of MAP.sites) this.set(`site${s.id}`, { place: { type: "site", id: s.id }, text: s.name, badge: { loai: "ai son" }, kind: "site", pos: new THREE.Vector3(s.x, heightAt(s.x, s.z) + (s.region === 10 ? 8.6 : 6.2), s.z), levels: ["near", "mid"], rank: 20 });
    for (const r of MAP.regions) this.set(`region${r.id}`, { place: { type: "region", id: r.id }, text: r.name, kind: "region", pos: new THREE.Vector3(r.x, 0, r.z), levels: ["far", "mid"], rank: 30 });
    for (const p of MAP.passes) this.set(`pass${p.id}`, { place: { type: "pass", id: p.id }, text: p.name, badge: { loai: "ai cua" }, kind: "pass", pos: new THREE.Vector3(p.x, p.type === "gate" ? 7 : 3, p.z), levels: ["near", "mid"], rank: 60 });
    void document.fonts?.ready.then(() => this.measure());
  }

  set(key: string, spec: LabelSpec): void {
    const old = this.items.get(key);
    if (old) {
      const same = old.text === spec.text && old.kind === spec.kind && old.icon === spec.icon && old.badge?.cap === spec.badge?.cap && old.badge?.loai === spec.badge?.loai;
      Object.assign(old, spec);
      if (same) return;
    }
    const el = old?.el ?? this.root.appendChild(document.createElement("span"));
    el.className = `label ${spec.kind}`;
    el.replaceChildren(...head(spec), spec.text);
    const l: Label = old ?? { ...spec, el, x: 0, y: 0, w: 0, h: 0, shown: false };
    l.shown = false;
    l.w = el.offsetWidth;
    l.h = el.offsetHeight;
    this.items.set(key, l);
    this.order = [...this.items.values()].sort((a, b) => a.rank - b.rank);
  }

  /** Đổi chữ của một nhãn có sẵn. */
  rename(key: string, text: string): void {
    const l = this.items.get(key);
    if (l && l.text !== text) this.set(key, { place: l.place, text, badge: l.badge, icon: l.icon, kind: l.kind, pos: l.pos, levels: l.levels, rank: l.rank });
  }

  /** Bỏ mọi nhãn có tiền tố này mà không nằm trong danh sách giữ lại. */
  prune(prefix: string, keep: Set<string>): void {
    for (const [key, l] of this.items) {
      if (!key.startsWith(prefix) || keep.has(key)) continue;
      l.el.remove();
      this.items.delete(key);
    }
    this.order = this.order.filter((l) => l.el.isConnected);
  }

  measure(): void {
    for (const l of this.order) {
      l.w = l.el.offsetWidth;
      l.h = l.el.offsetHeight;
    }
  }

  /**
   * Chữ nằm dưới một điểm chạm. Bản thân chữ không nhận cảm ứng,
   * nếu không thì đặt ngón tay trúng chữ sẽ không kéo hay zoom được bản đồ.
   */
  at(x: number, y: number): Place | null {
    return this.order.find((l) => l.shown && x >= l.x - 6 && x <= l.x + l.w + 6 && y >= l.y - 8 && y <= l.y + l.h + 8)?.place ?? null;
  }

  /** Các khung giao diện đang che cảnh. Chữ không hiện dưới chúng. */
  private readHud(): void {
    this.hud = [...document.querySelectorAll(".top, .tai-nguyen dl, .viec, .su-kien, .armies > *, .zoom .flip, .muc-phong, .where, .chat-pill, .chat, .dock > div, .dock > .tron, .card, .vong-nut, .toast, .alarm, .join, .dialog, .settings")].filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    });
  }

  update(rig: CameraRig, width: number, height: number): void {
    const level = rig.level;
    if (this.frame++ % 15 === 0) this.readHud();
    const taken = [...this.hud];
    for (const l of this.order) {
      let show = l.levels.includes(level);
      let x = 0, y = 0;
      if (show) {
        this.v.copy(l.pos).project(rig.camera);
        x = Math.round((this.v.x * 0.5 + 0.5) * width - l.w / 2);
        y = Math.round((-this.v.y * 0.5 + 0.5) * height - l.h);
        show = this.v.z < 1 && x > -l.w * 0.3 && y >= 4 && x < width - l.w * 0.7 && y < height - l.h;
      }
      if (show) {
        const box: [number, number, number, number] = [x - 4, y - 2, x + l.w + 4, y + l.h + 2];
        show = !taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
        if (show) taken.push(box);
      }
      if (show && (l.x !== x || l.y !== y || !l.shown)) {
        l.x = x;
        l.y = y;
        l.el.style.transform = `translate(${x}px, ${y}px)`;
      }
      if (show !== l.shown) {
        l.shown = show;
        l.el.classList.toggle("on", show);
      }
    }
  }
}

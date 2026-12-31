/** Phần dùng chung của các bảng duyệt: chữ, lưới, khung ảnh. */
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/charm/700.css";
import { shot, type Shot } from "./canh";

export interface Result { iou: [number, number]; tam_giac: Record<string, number>; kb: number }
export const info = (window as unknown as { info: { ketQua: Record<string, Result>; art: string; bang: string } }).info;

const css = `
  body { margin: 0; width: 1600px; background: #f3f1e3; color: #1d2b2a; font: 400 19px/1.45 "Be Vietnam Pro"; }
  main { padding: 36px 40px 40px; }
  h1 { font: 700 58px/1.25 "Charm"; margin: 0 0 6px; } h2 { font: 700 36px/1.2 "Charm"; margin: 36px 0 12px; }
  .row { display: grid; gap: 12px; margin-top: 12px; } figure { margin: 0; } img { display: block; width: 100%; }
  figcaption { padding: 8px 2px 0; } b { font-weight: 600; } .soft { color: #4c5c58; }
  .chan { background: #d5dccb; } td, th { padding: 5px 34px 5px 0; text-align: right; } td:first-child, th:first-child { text-align: left; } th { font-weight: 600; }
`;

export async function pic(s: Shot, caption = ""): Promise<string> {
  // Chụp to gấp rưỡi rồi thu nhỏ cho mịn mép
  const url = await shot({ ...s, sharp: 1.5 });
  return `<figure><img src="${url}" style="aspect-ratio:${s.w}/${s.h}">${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
}

export const still = (src: string, caption: string, cls = "") => `<figure><img class="${cls}" src="${src}"><figcaption>${caption}</figcaption></figure>`;
export const row = (cols: string, ...cells: string[]) => `<div class="row" style="grid-template-columns: ${cols}">${cells.join("")}</div>`;
export const num = (v: number) => String(v).replace(".", ",");
export const pct = (v: number) => (v * 100).toFixed(1).replace(".", ",") + "%";

export async function show(html: string): Promise<true> {
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
  document.body.innerHTML = `<main>${html}</main>`;
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode()));
  return true;
}

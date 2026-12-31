/** Dàn trang ảnh duyệt. Mọi hình 3D chụp bằng code của game, không chỉnh sửa sau khi chụp. */
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/charm/700.css";
import type { Clip } from "../../../../apps/client/src/scene/models";
import { shot, squad, type Shot } from "./canh";

interface Result { iou: [number, number]; tam_giac: Record<string, number>; kb: number }
const info = (window as unknown as { info: { ketQua: Record<string, Result>; art: string } }).info;

const css = `
  body { margin: 0; width: 1600px; background: #f3f1e3; color: #1d2b2a; font: 400 19px/1.45 "Be Vietnam Pro"; }
  main { padding: 36px 40px 40px; }
  h1 { font: 700 58px/1.1 "Charm"; margin: 0; } h2 { font: 700 36px/1.2 "Charm"; margin: 40px 0 12px; }
  .row { display: grid; gap: 12px; } figure { margin: 0; } img { display: block; width: 100%; }
  figcaption { padding: 8px 2px 0; } figcaption b { font-weight: 600; } .soft { color: #4c5c58; }
  .chan { background: #d5dccb; }
`;

async function pic(s: Shot, caption = ""): Promise<string> {
  // Chụp to gấp rưỡi rồi thu nhỏ cho mịn mép
  const url = await shot({ ...s, sharp: 1.5 });
  return `<figure><img src="${url}" style="aspect-ratio:${s.w}/${s.h}">${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
}

const still = (src: string, caption: string, cls = "") => `<figure><img class="${cls}" src="${src}"><figcaption>${caption}</figcaption></figure>`;

async function build(): Promise<void> {
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
  const [men, hero] = [info.ketQua["de-tu"]!, info.ketQua["thach-tam"]!];
  const pct = (v: number) => (v * 100).toFixed(1).replace(".", ",") + "%";
  const H = -58;
  const lead = { x: Math.cos(-H * Math.PI / 180) * 2.75, z: Math.sin(-H * Math.PI / 180) * 2.75 };
  const game = await pic({ w: 1520, h: 640, dist: 26, at: [133, 227], map: true, look: 0.9, screen: [-60, 0], men: squad(H, 1.25), heroes: [{ ...lead, turn: H, clip: "chay", t: 0.16, scale: 1.25 }] });
  // Góc bất lợi: đi ngang và đi ra xa thì không thấy mặt. Phải cho người duyệt xem cả hai
  const away = (turn: number, caption: string) => {
    const a = -turn * Math.PI / 180;
    return pic({ w: 754, h: 360, dist: 26, at: [133, 227], map: true, look: 0.9, screen: [0, -20], men: squad(turn, 1.25), heroes: [{ x: Math.cos(a) * 2.75, z: Math.sin(a) * 2.75, turn, clip: "chay", t: 0.16, scale: 1.25 }] }, caption);
  };
  const side = await away(0, "<b>Đi ngang</b>, chỉ thấy nửa mặt"), back = await away(70, "<b>Đi ra xa</b>, không thấy mặt và tràng hạt trước ngực");
  const poses: [Clip, number, string, number[]][] = [["dung", 0.3, "Đứng", [0.9, 1.8]], ["chay", 0.16, "Chạy", [0.32, 0.48]], ["danh", 0.5, "Đánh", [0.3, 0.43]], ["tuyet_ky", 1.3, "Tuyệt kỹ", [0.5, 0.84]]];
  const turnOf = (c: Clip) => (c === "chay" ? -52 : c === "danh" ? -58 : -72);
  const acts: string[] = [], frames: string[] = [];
  for (const [clip, t, name, more] of poses) {
    acts.push(await pic({ w: 371, h: 400, dist: 3.5, look: 0.66, heroes: [{ clip, t, turn: turnOf(clip), x: clip === "danh" ? -0.5 : clip === "chay" ? -0.32 : 0.1, z: clip === "danh" ? -0.45 : clip === "chay" ? -0.15 : 0 }] }, `<b>${name}</b>`));
    for (const f of more) frames.push(await pic({ w: 180, h: 190, dist: 3.9, look: 0.8, heroes: [{ clip, t: f, turn: clip !== "dung" ? turnOf(clip) : f < 1 ? 0 : 115, x: f === 0.84 ? -0.3 : f === 0.5 ? 0.3 : 0.05 }] }));
  }
  const team = await pic({ w: 754, h: 520, dist: 6.3, look: 0.4, men: squad(-64, 1.25, { stride: 0 }) }, `<b>Đội 12 người</b>, đội hình đang dùng trong game`);
  const near = await pic({ w: 371, h: 520, dist: 2.35, look: 0.5, men: [{ x: 0.03, z: 0, turn: -72 }] }, `<b>Bản gần</b>, ${men.tam_giac.gan} tam giác`);
  const lite = await pic({ w: 371, h: 520, dist: 2.35, look: 0.5, men: [{ x: 0.03, z: 0, turn: -72, lite: true }] }, `<b>Bản nhẹ</b>, ${men.tam_giac.nhe} tam giác, chỉ dùng khi nhìn từ xa`);
  // Mức vừa: 3 người mỗi đạo, cỡ người lớn dần theo khoảng cách như armies.ts
  const d = 100, big = d * 0.021, three = (x: number, z: number, turn: number, color: number) => [-1, 0, 1].map((i) => {
    const a = -turn * Math.PI / 180, along = (i === 0 ? 0.5 : -0.4) * big, side = i * 0.62 * big;
    return { x: x + Math.cos(a) * along - Math.sin(a) * side, z: z + Math.sin(a) * along + Math.cos(a) * side, turn, scale: big, phase: i * 1.9, stride: 1, lite: true, color };
  });
  const mid = await pic({ w: 754, h: 420, dist: d, at: [128, 146], map: true, look: 0, screen: [0, 0], men: [...three(-3, -8, -35, 0xd9812e), ...three(12, -5, -160, 0xd9812e)] }, `<b>Bản nhẹ ở mức zoom vừa</b>, mỗi đạo 3 người`);
  const walk = await pic({ w: 754, h: 420, dist: 3.9, tilt: 62, look: 0.52, men: [0, 1, 2, 3].map((i) => ({ x: (i - 1.5) * 1.05, z: 0, turn: -28, phase: (i * Math.PI) / 2 + 0.4, stride: 1, scale: 1.1 })) }, `<b>Bước đi của đệ tử</b>, tay chân cử động bằng shader (hình này chụp thấp hơn camera game)`);
  document.body.innerHTML = `<main>
    <h1>Phái Thiếu Lâm</h1>
    <div class="soft">Bản duyệt phong cách, Giai đoạn 5. Model chưa gắn vào game.<br>Hình 3D dựng thử bằng bản đồ, đèn và camera của game, góc 48 độ. Nhân vật được thêm một chút sáng mặt trước và bóng dưới chân.</div>
    <h2>Trên bản đồ, nhìn gần nhất</h2>${game}<div class="soft" style="padding-top:8px">Cắt từ màn hình 1920 x 1080, đúng cỡ người chơi thấy.</div>
    <div class="row" style="grid-template-columns: 1fr 1fr; margin-top: 16px">${side}${back}</div>
    <h2>Ảnh concept và chân dung</h2>
    <div class="row" style="grid-template-columns: repeat(4, 1fr) 1fr">
      ${still(`${info.art}/concept/thach-tam-chinh-dien.png`, "<b>Thạch Tâm</b>, chính diện")}${still(`${info.art}/concept/thach-tam-nghieng.png`, "Nghiêng")}
      ${still(`${info.art}/concept/de-tu-chinh-dien.png`, "<b>Đệ tử</b>, chính diện")}${still(`${info.art}/concept/de-tu-nghieng.png`, "Nghiêng")}
      <div class="row" style="align-content: start; grid-template-columns: 1fr"><img class="chan" style="height:176px;object-fit:contain" src="/portraits/thach-tam.png"><img class="chan" style="height:176px;object-fit:contain" src="/portraits/de-tu.png"><figcaption style="padding:0 2px">Chân dung cho giao diện</figcaption></div>
    </div>
    <h2>Thạch Tâm, 4 động tác</h2>
    <div class="row" style="grid-template-columns: repeat(4, 1fr)">${acts.join("")}</div>
    <div class="row" style="grid-template-columns: repeat(8, 1fr); margin-top: 12px">${frames.join("")}</div>
    <h2>Đệ tử</h2>
    <div class="row" style="grid-template-columns: 2.032fr 1fr 1fr">${team}${near}${lite}</div>
    <div class="row" style="grid-template-columns: 1fr 1fr; margin-top: 16px">${walk}${mid}</div>
    <h2>Số đo</h2>
    <div>Thạch Tâm: ${hero.tam_giac.hiep_khach!.toLocaleString("vi")} tam giác, 15 xương, ${String(hero.kb).replace(".", ",")} KB. Trùng với concept ${pct(hero.iou[0])} chính diện, ${pct(hero.iou[1])} nghiêng.<br>
    Đệ tử: ${men.tam_giac.gan} và ${men.tam_giac.nhe} tam giác, ${String(men.kb).replace(".", ",")} KB cho cả hai bản. Trùng với concept ${pct(men.iou[0])} chính diện, ${pct(men.iou[1])} nghiêng.</div>
  </main>`;
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode()));
}

Object.assign(window, { xong: build().then(() => true) });

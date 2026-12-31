/** Bảng duyệt một phái. Mọi hình 3D chụp bằng code của game, không chỉnh sửa sau khi chụp. */
import type { HeroId } from "@giang-ho/core";
import { HEROES, SECTS } from "@giang-ho/core";
import type { Clip, Soldier } from "../../../../apps/client/src/scene/models";
import { squad } from "./canh";
import { info, num, pct, pic, row, show, still } from "./khung";

const PAGES: Record<string, { title: string; man: Soldier; manName: string; heroes: [HeroId, HeroId]; at: [number, number] }> = {
  "thieu-lam": { title: "Phái Thiếu Lâm", man: "thieu_lam", manName: "Đệ tử", heroes: ["thach_tam", "moc_an"], at: [133, 227] },
  "duong-mon": { title: "Đường Môn", man: "duong_mon", manName: "Đệ tử", heroes: ["duong_lac_vu", "duong_tieu_mach"], at: [133, 227] },
  "con-lon": { title: "Phái Côn Lôn", man: "con_lon", manName: "Đệ tử", heroes: ["bach_lo", "han_phong"], at: [133, 227] },
  "giang-ho": { title: "Sơn tặc và khách tự do", man: "son_tac", manName: "Sơn tặc", heroes: ["a_tuu", "to_diep"], at: [133, 227] },
};
/** Lúc đẹp nhất của từng động tác: [đánh, tuyệt kỹ, hai khung giữa tuyệt kỹ] */
const PEAK: Record<HeroId, [number, number, number, number]> = {
  thach_tam: [0.5, 1.3, 0.5, 0.84], moc_an: [0.5, 1.2, 0.8, 1.56], duong_lac_vu: [0.46, 0.55, 0.9, 1.45], duong_tieu_mach: [0.3, 1.02, 0.6, 1.24],
  bach_lo: [0.42, 1.06, 0.7, 1.28], han_phong: [0.5, 1.08, 0.5, 1.28], a_tuu: [0.46, 0.6, 1.0, 1.4], to_diep: [0.36, 0.7, 1.0, 1.45],
};

async function build(): Promise<true> {
  const p = PAGES[info.bang]!, men = info.ketQua[p.man]!, R = Math.PI / 180;
  const lead = (turn: number, x = 0, z = 0) => ({ x: x + Math.cos(-turn * R) * 2.9, z: z + Math.sin(-turn * R) * 2.9, turn, scale: 1.25 });
  const march = [[-50, -3.4, 0.6], [-118, 3.6, -0.6]] as const;
  const game = await pic({ w: 1520, h: 640, dist: 26, at: p.at, map: true, look: 0.9, screen: [0, 0],
    men: march.flatMap(([t, x, z]) => squad(t, 1.25, { kind: p.man, x, z })), heroes: march.map(([t, x, z], i) => ({ id: p.heroes[i]!, clip: "chay" as Clip, t: 0.16 + i * 0.3, ...lead(t, x, z) })) });
  const away = (turn: number, id: string, caption: string) => pic({ w: 754, h: 330, dist: 26, at: p.at, map: true, look: 0.9, screen: [0, -20], men: squad(turn, 1.25, { kind: p.man }), heroes: [{ id, clip: "chay", t: 0.16, ...lead(turn) }] }, caption);
  const side = await away(0, p.heroes[0], "<b>Đi ngang</b>"), back = await away(70, p.heroes[1], "<b>Đi ra xa</b>");

  const acts: string[] = [];
  for (const id of p.heroes) {
    const [hit, best, a, b] = PEAK[id], h = HEROES[id];
    const big = (clip: Clip, t: number, turn: number, caption: string) => pic({ w: 371, h: 390, dist: 3.8, look: 0.76, heroes: [{ id, clip, t, turn }] }, caption);
    const small = (clip: Clip, t: number, turn: number) => pic({ w: 180, h: 190, dist: 4.4, look: 0.85, heroes: [{ id, clip, t, turn }] });
    acts.push(`<h2>${h.name}</h2><div class="soft">${h.style} Tuyệt kỹ: ${h.skill.name}.</div>`,
      row("repeat(4, 1fr)", await big("dung", 0.3, -72, "<b>Đứng</b>"), await big("chay", 0.16, -52, "<b>Chạy</b>"), await big("danh", hit, -58, "<b>Đánh</b>"), await big("tuyet_ky", best, -66, "<b>Tuyệt kỹ</b>")),
      row("repeat(8, 1fr)", await small("dung", 0.9, 0), await small("dung", 1.8, 115), await small("chay", 0.32, -52), await small("chay", 0.48, -52), await small("danh", 0.28, -58), await small("danh", 0.6, -58), await small("tuyet_ky", a, -66), await small("tuyet_ky", b, -66)));
  }
  const team = await pic({ w: 754, h: 470, dist: 6.3, look: 0.4, men: squad(-64, 1.25, { kind: p.man, stride: 0 }) }, "<b>Đội 12 người</b>");
  const near = await pic({ w: 371, h: 470, dist: 2.5, look: 0.5, men: [{ kind: p.man, x: 0.03, z: 0, turn: -72 }] }, `<b>Bản gần</b>, ${men.tam_giac.gan} tam giác`);
  const lite = await pic({ w: 371, h: 470, dist: 2.5, look: 0.5, men: [{ kind: p.man, x: 0.03, z: 0, turn: -72, lite: true }] }, `<b>Bản nhẹ</b>, ${men.tam_giac.nhe} tam giác, chỉ dùng khi nhìn từ xa`);
  const line = (list: { phase?: number; stride?: number; blow?: number }[]) => list.map((m, i) => ({ kind: p.man, x: (i - (list.length - 1) / 2) * 1.05, z: 0, turn: -28, scale: 1.1, ...m }));
  const walk = await pic({ w: 754, h: 360, dist: 3.7, tilt: 62, look: 0.6, men: line([0, 1, 2, 3].map((i) => ({ phase: (i * Math.PI) / 2 + 0.4, stride: 1 }))) }, "<b>Bước đi</b>, tay chân cử động bằng shader");
  const hit = await pic({ w: 754, h: 360, dist: 3.7, tilt: 62, look: 0.6, men: line([0, -0.25, 0.5, 1].map((blow) => ({ blow }))) }, p.man === "duong_mon" ? "<b>Bắn nỏ</b>: ngắm, hạ nỏ, giật lên" : "<b>Ra đòn</b>: thủ thế, lấy đà, bổ xuống");

  const people = [...p.heroes.map((id) => [id, HEROES[id].name] as const), [p.man, p.manName] as const];
  const art = people.flatMap(([id, name]) => [still(`${info.art}/concept/${id}-chinh-dien.png`, `<b>${name}</b>`), still(`${info.art}/concept/${id}-nghieng.png`, "")]);
  const table = people.map(([id, name]) => { const r = info.ketQua[id]!; return `<tr><td>${name}</td><td>${pct(r.iou[0])}</td><td>${pct(r.iou[1])}</td><td>${Object.values(r.tam_giac).map((n) => n.toLocaleString("vi")).join(" và ")}</td><td>${num(r.kb)} KB</td></tr>`; }).join("");
  const color = p.man === "son_tac" ? "nâu đất" : `màu ${SECTS[p.man].name}`;
  return show(`<h1>${p.title}</h1>
    <div class="soft">Hình 3D chụp bằng code của game: cùng bản đồ, đèn, camera nghiêng 48 độ. Áo ${p.manName.toLowerCase()} nhuộm ${color}.</div>
    <h2>Trên bản đồ, nhìn gần nhất</h2>${game}<div class="soft" style="padding-top:8px">Cắt từ màn hình 1920 x 1080, đúng cỡ người chơi thấy.</div>
    ${row("1fr 1fr", side, back)}
    <h2>Bản vẽ và chân dung</h2>
    ${row("repeat(6, 1fr) 0.92fr", ...art, `<div class="row" style="margin:0;align-content:start">${p.heroes.map((id) => `<img class="chan" src="/portraits/${id}.png" style="height:118px;object-fit:contain">`).join("")}</div>`)}
    ${acts.join("")}
    <h2>${p.manName}</h2>
    ${row("2.032fr 1fr 1fr", team, near, lite)}${row("1fr 1fr", walk, hit)}
    <h2>Số đo</h2>
    <table><tr><th></th><th>Khớp bản vẽ, chính diện</th><th>Nghiêng</th><th>Tam giác</th><th>Tệp</th></tr>${table}</table>
    <div class="soft" style="padding-top:6px">Mức phải đạt: 90% chính diện, 85% nghiêng. Vũ khí và đồ đeo không có trong bản vẽ nên không chấm.</div>`);
}

Object.assign(window, { xong: build() });

import { DUEL, MARTIALS, STANCES, TIER_NAMES, TROOPS, TROOP_IDS, countTroops, type Loot, type Point, type Report, type Stances } from "@giang-ho/core";
import { useState } from "preact/hooks";
import { Bang, HE, ResRow } from "./Bang";
import { Icon } from "./Icon";
import { plus } from "./martial-text";
import { ago, duration, num, sectName, where } from "./text";
import "./panels.css";

const ICONS: Record<Report["loai"], string> = { dep_trai: "hd-danh", giao_tranh: "hd-danh", cong: "hd-danh", thu: "tt-giu", danh_son: "hd-danh", do_tham: "hd-do-tham", bay: "hd-dat-bay", su_kien: "hd-chi-tiet" };

function headline(r: Report): string {
  const foe = r.doi?.[0], names = r.doi?.map((d) => (d.phai || !d.cap ? d.ten : `Trại cấp ${d.cap}`)).join(", ");
  if (r.loai === "bay") return r.thang ? `${foe?.ten ?? "Có người"} dính bẫy của bạn` : `Dính bẫy của ${foe?.ten ?? "Đường Môn"}`;
  if (r.loai === "do_tham") return r.tham ? `Do thám ${r.tham.ten}` : "Do thám: không thấy gì";
  if (r.loai === "su_kien") return r.chu ?? "Tin tức";
  if (r.loai === "dep_trai") return `${r.thang ? "Dẹp xong" : r.thang === false ? "Thua" : "Bỏ dở"} trại cấp ${foe?.cap ?? "?"}`;
  const verb = r.thang === null ? "Rút khỏi trận với" : r.loai === "cong" ? (r.thang ? "Phá được tổng đàn" : "Không phá nổi tổng đàn") : r.loai === "thu" ? (r.thang ? "Giữ vững trước" : "Tổng đàn bị phá bởi") : r.thang ? "Thắng" : "Thua";
  return `${verb} ${names ?? ""}`;
}

const stances = (the: Stances): string => the.map((t) => STANCES[t].ten).join(", ");
const Side = ({ ten, n, n0 }: { ten: string; n: number; n0: number }) => <p class="ben"><span>{ten}</span><b>{num(n)}</b><small class="nhat">/ {num(n0)}</small></p>;

function Detail({ r, onGo }: { r: Report; onGo: (o: Point) => void }) {
  const t = r.ta, lost = t ? [["con", t.con, "Còn khỏe"], ["nang", t.nang, "Trọng thương"], ["chet", t.chet, "Mất"]] as const : null;
  return (
    <div class="chi-tiet cuon">
      <h3 class="vua-chu">{headline(r)}</h3>
      {t && lost && (
        <>
          <div class="quan-so" aria-hidden="true">{/* Vẽ chồng: mất dài nhất ở dưới, còn khỏe ngắn nhất ở trên */}{([["chet", t.con + t.nang + t.chet], ["nang", t.con + t.nang], ["con", t.con]] as const).map(([k, n]) => n > 0 && t[k] > 0 && <i key={k} class={k} style={{ width: `max(14px, ${(100 * n) / (t.con + t.nang + t.chet)}%)` }} />)}</div>
          <dl class="ba-so">{lost.map(([k, n, name]) => <div key={k}><dt><i class={k} />{name}</dt><dd class={k === "chet" && n ? "thieu" : ""}>{num(n)}</dd></div>)}</dl>
          {(t.nhe > 0 || t.giay > 0) && <p class="nhat nho-chu">{[t.giay > 0 && `Đánh ${duration(t.giay * 1000)}`, t.nhe > 0 && `${num(t.nhe)} bị nhẹ, đã hồi`].filter(Boolean).join(". ")}</p>}
        </>
      )}
      {r.doi?.map((d) => <Side key={d.id} ten={d.phai ? `${d.ten}, ${sectName(d.phai)}` : d.cap ? `Sơn tặc cấp ${d.cap}` : d.ten} n={d.n} n0={d.n0} />)}
      {r.luan && <p>Luận võ {r.luan.thang === null ? "hòa" : r.luan.thang ? <b class="tot">thắng, quân bạn {plus(DUEL.attack)} công</b> : <b class="thieu">thua, quân địch {plus(DUEL.attack)} công</b>}<small class="nhat khoi">Bạn {stances(r.luan.ta)}. Đối phương {stances(r.luan.dich)}.</small></p>}
      {r.thuong && <div class="duoc"><span class="nhat">Được</span><ResRow gia={r.thuong} dau="+" />{!!r.thuong.kinhNghiem && <span>{num(r.thuong.kinhNghiem)} kinh nghiệm</span>}</div>}
      {r.mat && <div class="duoc"><span class="thieu">Mất</span><ResRow gia={r.mat} dau="−" /></div>}
      {r.manh && <p class="hang"><Icon ten="menu-vo-hoc" co={20} />{r.manh.so} mảnh {MARTIALS[r.manh.mon].ten}</p>}
      {r.chu && r.loai !== "su_kien" && <p class="nhat">{r.chu}</p>}
      {r.tham && (
        <>
          {r.tham.quan && (countTroops(r.tham.quan) ? <ul class="thuong">{TROOP_IDS.filter((h) => r.tham!.quan![h].some(Boolean)).map((h) => <li key={h} class="hang"><Icon ten={HE[h]} co={28} chu={TROOPS[h].name} /><small>{r.tham!.quan![h].map((n, b) => n > 0 && `${TIER_NAMES[b]} ${num(n)}`).filter(Boolean).join(", ")}</small></li>)}</ul> : <p>Không có quân</p>)}
          {r.tham.taiNguyen && (Object.values(r.tham.taiNguyen as Loot).some(Boolean) ? <div class="duoc"><span class="nhat">Kho có</span><ResRow gia={r.tham.taiNguyen} /></div> : <p class="nhat">Trống kho</p>)}
          <p class={r.tham.bay ? "thieu" : "nhat"}>{r.tham.bay ? `Có ${r.tham.bay} cái bẫy quanh đó` : "Không có bẫy quanh đó"}</p>
        </>
      )}
      <button type="button" class="nut kim" aria-label={`Xem chỗ này: ${where(...r.o)}`} onClick={() => onGo(r.o)}>Xem chỗ này</button>
    </div>
  );
}

/** Báo cáo gần nhất: danh sách bên trái, chi tiết bên phải. Màn dọc thì chi tiết nằm dưới. */
export function Reports({ list, readUpTo, now, onClose, onGo }: { list: Report[]; readUpTo: number; now: number; onClose: () => void; onGo: (o: Point) => void }) {
  const [open, set] = useState<number | null>(null), at = list.find((r) => r.id === open) ?? list[0];
  return (
    <Bang ten="Báo cáo" lop="reports" vai="dialog" onClose={onClose}>
      {!at ? <div class="chua-co"><Icon ten="menu-bao-cao" co={56} /><p class="to">Chưa có báo cáo</p><p class="nhat">Hãy đi dẹp một trại sơn tặc cấp 1 gần tổng đàn.</p></div> : (
        <div class="bao-cao">
          <ul class="cuon">
            {list.map((r) => (
              <li key={r.id}>
                <button type="button" class={`dong-tin${r === at ? " chon" : ""}`} aria-expanded={r === at} onClick={() => set(r.id)}>
                  <Icon ten={ICONS[r.loai]} co={28} /><span><b>{headline(r)}</b><small>{ago(now - r.luc)}</small></span>
                  {r.id > readUpTo ? <i class="bao cham-bao"><span class="sr">Mới</span></i> : r.thang !== null && <i class={r.thang ? "dau-dung" : "dau-x"} role="img" aria-label={r.thang ? "Thắng" : "Thua"} />}
                </button>
              </li>
            ))}
          </ul>
          <Detail key={at.id} r={at} onGo={onGo} />
        </div>
      )}
    </Bang>
  );
}

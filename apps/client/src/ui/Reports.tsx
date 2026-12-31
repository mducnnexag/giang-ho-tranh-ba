import { DUEL, MARTIALS, STANCES, TROOPS, TROOP_IDS, countTroops, type Loot, type Point, type Report, type Stances } from "@giang-ho/core";
import { useState } from "preact/hooks";
import { plus } from "./martial-text";
import { ago, duration, num, sectName, where } from "./text";

const KIND: Record<Report["loai"], string> = { dep_trai: "Dẹp trại sơn tặc", giao_tranh: "Giao tranh", cong: "Công tổng đàn", thu: "Giữ tổng đàn", danh_son: "Tranh danh sơn", do_tham: "Do thám", bay: "Dính bẫy", su_kien: "Tin tức" };

function headline(r: Report): string {
  const foe = r.doi?.[0], names = r.doi?.map((d) => (d.phai || !d.cap ? d.ten : `Trại cấp ${d.cap}`)).join(", ");
  if (r.loai === "bay") return r.thang ? `${foe?.ten ?? "Có người"} dính bẫy của bạn` : `Dính bẫy của ${foe?.ten ?? "Đường Môn"}`;
  if (r.loai === "do_tham") return r.tham ? `Do thám ${r.tham.ten}` : "Do thám: không thấy gì";
  if (r.loai === "su_kien") return r.chu ?? "Tin tức";
  if (r.loai === "dep_trai") return `${r.thang ? "Dẹp xong" : r.thang === false ? "Thua" : "Bỏ dở"} trại cấp ${foe?.cap ?? "?"}`;
  const verb = r.thang === null ? "Rút khỏi trận với" : r.loai === "cong" ? (r.thang ? "Phá được tổng đàn" : "Không phá nổi tổng đàn") : r.loai === "thu" ? (r.thang ? "Giữ vững trước" : "Tổng đàn bị phá bởi") : r.thang ? "Thắng" : "Thua";
  return `${verb} ${names ?? ""}`;
}

const lootText = (l: Loot): string => [l.luong && `${num(l.luong)} Lương`, l.go && `${num(l.go)} Gỗ`, l.sat && `${num(l.sat)} Sắt`, l.danhVong && `${num(l.danhVong)} Danh Vọng`, l.kinhNghiem && `${num(l.kinhNghiem)} kinh nghiệm`].filter(Boolean).join(", ");

const stances = (the: Stances): string => the.map((t) => STANCES[t].ten).join(", ");

function Detail({ r, onGo }: { r: Report; onGo: (o: Point) => void }) {
  return (
    <div class="detail">
      {r.ta && (
        <dl>
          <dt>Quân bạn</dt><dd>{num(r.ta.n0)} người</dd>
          <dt>Còn khỏe</dt><dd>{num(r.ta.con)}{r.ta.nhe > 0 && <small> ({num(r.ta.nhe)} bị nhẹ, đã hồi)</small>}</dd>
          <dt>Trọng thương</dt><dd>{num(r.ta.nang)}{r.ta.nang > 0 && <small> về Y Quán</small>}</dd>
          <dt>Đã mất</dt><dd class={r.ta.chet ? "bad" : ""}>{num(r.ta.chet)}</dd>
          {r.ta.giay > 0 && <><dt>Đánh trong</dt><dd>{duration(r.ta.giay * 1000)}</dd></>}
        </dl>
      )}
      {r.doi?.map((d) => <p key={d.id}>{d.phai ? `${d.ten}, phái ${sectName(d.phai)}` : d.cap ? `Sơn tặc cấp ${d.cap}` : d.ten}: từ {num(d.n0)} còn {num(d.n)} người.</p>)}
      {r.luan && <p>Luận võ: {r.luan.thang === null ? "hòa, không ai được thưởng" : r.luan.thang ? <span class="good">thắng, quân bạn {plus(DUEL.attack)} công</span> : <span class="bad">thua, quân địch {plus(DUEL.attack)} công</span>}. Bạn ra {stances(r.luan.ta)}; đối phương ra {stances(r.luan.dich)}.</p>}
      {r.manh && <p class="good">Được {r.manh.so} mảnh {MARTIALS[r.manh.mon].ten}. Xem trong Tổng đàn, mục Võ học.</p>}
      {r.thuong && <p class="good">Được {lootText(r.thuong)}.</p>}
      {r.mat && <p class="bad">Mất {lootText(r.mat)}.</p>}
      {r.chu && r.loai !== "su_kien" && <p class="note">{r.chu}</p>}
      {r.tham && (
        <>
          {r.tham.quan && <p>{countTroops(r.tham.quan) ? TROOP_IDS.filter((h) => r.tham!.quan![h].some(Boolean)).map((h) => `${TROOPS[h].name} ${r.tham!.quan![h].map(num).join(" / ")}`).join("; ") : "Không có quân"}<small> (theo ba bậc)</small></p>}
          {r.tham.taiNguyen && <p>Tài nguyên: {lootText(r.tham.taiNguyen) || "trống kho"}.</p>}
          <p>{r.tham.bay ? `Tìm ra ${r.tham.bay} cái bẫy quanh đó.` : "Không có bẫy quanh đó."}</p>
        </>
      )}
      <button type="button" class="link" onClick={() => onGo(r.o)}>Xem chỗ này: {where(...r.o)}</button>
    </div>
  );
}

/** Báo cáo gần nhất. Bấm vào một dòng để xem kỹ. */
export function Reports({ list, readUpTo, now, onClose, onGo }: { list: Report[]; readUpTo: number; now: number; onClose: () => void; onGo: (o: Point) => void }) {
  const [open, set] = useState<number | null>(list[0]?.id ?? null);
  return (
    <section class="dialog reports" role="dialog" aria-label="Báo cáo">
      <header><h2>Báo cáo</h2><button type="button" class="close" aria-label="Đóng" onClick={onClose}>×</button></header>
      {!list.length && <p>Chưa có gì. Hãy đi dẹp một trại sơn tặc cấp 1 gần tổng đàn.</p>}
      <ul>
        {list.map((r) => (
          <li key={r.id} class={r.id > readUpTo ? "unread" : undefined}>
            <button type="button" aria-expanded={open === r.id} onClick={() => set(open === r.id ? null : r.id)}>
              <span class={`result ${r.thang === null ? "" : r.thang ? "win" : "lose"}`} aria-hidden="true">{r.thang === null ? "·" : r.thang ? "✓" : "✕"}</span>
              <span>{headline(r)}<small>{KIND[r.loai]}, {ago(now - r.luc)}</small></span>
            </button>
            {open === r.id && <Detail r={r} onGo={onGo} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

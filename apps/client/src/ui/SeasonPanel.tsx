import {
  CONFIG, COSTUMES, SEASON, SEASON_RULES, SEASON_RULE_IDS, SEASON_TITLES, SEASON_WEEKS, SIDES, seasonTime,
  type CostumeId, type SeasonRuleId, type SeasonView, type SeasonViewRow, type SideId, type TitleId,
} from "@giang-ho/core";
import { useState } from "preact/hooks";
import { Bang, De, Dong, Hoi, ResRow, Thanh, type The } from "./Bang";
import { Icon } from "./Icon";
import { span } from "./time";
import "./panels.css";
import "./season.css";

export interface SeasonPanelProps {
  view: SeasonView;
  /** Giờ máy chủ lúc vẽ */
  now: number;
  /** Đang chờ máy chủ trả lời */
  busy?: boolean;
  onSide: (phe: SideId) => void;
  onDefect: () => void;
  onRule: (luat: SeasonRuleId) => void;
  onWear: (o: { mac?: CostumeId | null; deo?: TitleId | null }) => void;
  /** Đưa bản đồ tới chỗ một người, dùng cho lệnh truy nã */
  onFind: (nguoi: number) => void;
  onClose: () => void;
}

type P = SeasonPanelProps;
const nf = new Intl.NumberFormat("vi-VN");
const day = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "numeric" });
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
/** Hình của hai phe: hoa sen và mặt nạ quỷ, khác hẳn nhau nên không phải dựa vào màu */
const SIDE_ICON: Record<SideId, string> = { chinh: "phe-chinh", ta: "phe-ta" };
const SideMark = ({ side }: { side: SideId | null }) => (side ? <Icon ten={SIDE_ICON[side]} co={20} chu={`Phe ${SIDES[side].name}`} /> : null);

/** Bốn tuần nối nhau bằng một thanh, tuần này có quầng sáng. */
function Timeline({ v, now }: { v: SeasonView; now: number }) {
  const at = (w: number) => seasonTime(v, w * SEASON.week), n = SEASON_WEEKS.length;
  const passed = Math.min(n - 1, SEASON_WEEKS.reduce((s, _, i) => s + Math.min(1, Math.max(0, (now - at(i)) / (at(i + 1) - at(i)))), 0));
  return (
    <div class="tuan">
      <Thanh value={passed} max={n - 1} nhan="Mùa đã qua" />
      <ol>
        {SEASON_WEEKS.map((w, i) => (
          <li key={w.name} class={v.pha.tuan === i + 1 ? "nay" : now >= at(i + 1) ? "qua" : ""} aria-current={v.pha.tuan === i + 1 ? "step" : undefined}>
            <b class="hat">{i + 1}</b><strong>{w.name}</strong><small class="nhat">{day.format(at(i))}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

function RulePicker({ p }: { p: P }) {
  const list = SEASON_RULE_IDS.filter((id) => id !== p.view.luat), [pick, setPick] = useState<SeasonRuleId>(list[0]!);
  return (
    <div class="bao-cao">
      <ul class="cuon">{list.map((id) => <Dong key={id} icon="hd-chi-tiet" ten={SEASON_RULES[id].name} mo={pick === id} onClick={() => setPick(id)} />)}</ul>
      <div class="chi-tiet">
        <p class="tot">Bạn là Võ Lâm Minh Chủ</p>
        <h3 class="to">{SEASON_RULES[pick].name}</h3>
        <p>{SEASON_RULES[pick].about}</p>
        <button type="button" class="nut" disabled={p.busy} aria-label={`Ban luật ${SEASON_RULES[pick].name}`} onClick={() => p.onRule(pick)}>Ban luật mùa sau</button>
        <p class="nhat nho-chu">Còn {span(p.view.hanChonLuat! - p.now)}, quá hạn thì trời định</p>
      </div>
    </div>
  );
}

function Calendar({ p }: { p: P }) {
  const v = p.view, w = v.pha.tuan ? SEASON_WEEKS[v.pha.tuan - 1]! : null, c = v.pha.co, final = seasonTime(v, SEASON.finalOpen), rule = v.luatSau ?? v.luat;
  if (v.hanChonLuat && v.minhChu?.toi) return <RulePicker p={p} />;
  const open: [boolean, string, string][] = [[c.danhTongDan, "hd-danh", "Đánh tổng đàn"], [c.vungTrong, "sk-nam-bac", "Vùng trong"], [c.biKip, "sk-bi-kip", "Bí kíp"], [c.danhSon, "hd-giu", "Danh sơn"], [c.chinhTa, "phe-chinh", "Chính Tà"]];
  return (
    <div class="lich cuon">
      <Timeline v={v} now={p.now} />
      <div class="canh-giua">
        <h3 class="to">{w ? <>Tuần {v.pha.tuan}, {w.name}<span class="sr">.</span></> : "Nghỉ giữa mùa"}</h3>
        <p>{w ? w.about : "Tổng kết, trao danh hiệu. Hiệp khách ở lại với bạn."}</p>
        <p class="nhat nho-chu">{v.pha.tuan && v.pha.tuan < 4 ? "Sang tuần sau" : v.pha.tuan ? "Hết mùa" : "Mùa mới"} trong {span(v.pha.den - p.now)}</p>
      </div>
      {v.minhChu && <p class="canh-giua"><span class="nhat">Võ Lâm Minh Chủ</span> <b class="vua-chu">{v.minhChu.ten}{v.minhChu.toi && " (bạn)"}</b></p>}
      {v.pha.tuan === 4 && !v.minhChu ? (
        <div class="canh-giua">
          <p class={c.luanKiem ? "thieu" : "tot"} title="Chỉ người đã ở bang từ lúc bắt đầu mới được chọn làm Minh Chủ">{c.luanKiem ? `Đang luận kiếm ở danh sơn trung tâm, còn ${span(seasonTime(v, SEASON.finalClose) - p.now)}` : p.now < final ? `Luận kiếm ở danh sơn trung tâm sau ${span(final - p.now)}` : "Luận kiếm đã xong"}</p>
          {v.luanKiem.length > 0 && <ol class="hang-nhat">{v.luanKiem.slice(0, 5).map((k, i) => <li key={k.ten}><span class="cap">{i + 1}</span><b>{k.ten}</b><span class={k.giu && c.luanKiem ? "tot" : "nhat"}>{k.giu && c.luanKiem ? "đang giữ" : "đã giữ"}</span><b>{span(k.ms)}</b></li>)}</ol>}
        </div>
      ) : w && <ul class="cua">{open.map(([ok, icon, text]) => <li key={text} class={ok ? "" : "dong-cua"}><Icon ten={icon} co={28} /><small>{text}</small><small class={ok ? "tot" : "nhat"}>{ok ? "đã mở" : "chưa mở"}</small></li>)}</ul>}
      {rule && <p class="canh-giua nho-chu"><span class="nhat">{v.luatSau ? "Luật mùa sau" : "Luật mùa này"}</span> <b>{SEASON_RULES[rule].name}</b> <span class="nhat">{SEASON_RULES[rule].about}</span></p>}
      {!v.luatSau && v.hanChonLuat && <p class="canh-giua nhat nho-chu">Minh Chủ đang chọn luật cho mùa sau</p>}
    </div>
  );
}

function Sides({ p }: { p: P }) {
  const v = p.view, me = v.toi, lean = me?.nghieng ?? 0, total = v.phe.chinh.diem + v.phe.ta.diem;
  const [look, setLook] = useState<SideId>(me?.phe ?? "chinh"), other: SideId = me?.phe === "chinh" ? "ta" : "chinh", choose = v.pha.co.chinhTa && me && !me.phe;
  return (
    <div class="hai-phe">
      {(["ta", "chinh"] as const).map((id) => (
        <section key={id} class={id} aria-label={`Phe ${SIDES[id].name}`}>
          <button type="button" aria-pressed={look === id} aria-label={`Xem kỹ năng phe ${SIDES[id].name}`} onClick={() => setLook(id)}><De ten={SIDE_ICON[id]} co={56} /><span class="co">{SIDES[id].name}</span></button>
          <p class="nhat nho-chu">{v.phe[id].nguoi} người{total > 0 && `, ${nf.format(v.phe[id].diem)} điểm`}</p>
          {me?.phe === id ? <p class="tot">phe bạn</p> : choose && me.quyen && <button type="button" class="nut" disabled={p.busy} onClick={() => p.onSide(id)}>{me.bang ? "Cả bang theo" : "Theo"} {SIDES[id].name}</button>}
        </section>
      ))}
      <div class="nghieng" title={`Chạm vạch ${SEASON.skillAt[1]} và ${SEASON.skillAt[2]} bên phe mình thì mở kỹ năng 2 và 3.`}>
        <div class="can" style={{ "--at": `${50 + lean / 2}%` }}>{SEASON.skillAt.slice(1).flatMap((k) => [50 - k / 2, 50 + k / 2]).map((x) => <u key={x} style={{ left: `${x}%` }} />)}<i /></div>
        <p><b>{lean === 0 ? "Danh tiếng trung lập" : `Danh tiếng ${lean > 0 ? "Chính" : "Tà"} ${nf.format(Math.round(Math.abs(lean)))}`}</b></p>
        <p class="nhat nho-chu">Cướp tổng đàn thì về Tà. Dẹp trại, cứu viện thì về Chính.</p>
      </div>
      <ol class="ky-nang" aria-label={`Kỹ năng phe ${SIDES[look].name}`}>
        {SIDES[look].skills.map((k, i) => {
          const on = me?.phe === look && i < me.kyNang;
          return <li key={k.name}><b>{k.name}</b><span>{k.about}</span><small class={on ? "tot" : "nhat"}>{on ? "đang có" : i ? `cần danh tiếng ${SEASON.skillAt[i]}` : "có ngay"}</small></li>;
        })}
      </ol>
      <div class="chan-phe">
        {!v.pha.co.chinhTa && <p class="nhat">Tuần 3 mới chọn phe. Danh tiếng tính từ bây giờ.</p>}
        {me && me.khoa > p.now && <p class="thieu">Vừa phản phái, kỹ năng khóa thêm {span(me.khoa - p.now)}</p>}
        {choose && !me.quyen && <p class="nhat">Bang chủ {me.bang} chưa chọn. Quá một ngày thì theo danh tiếng cả bang.</p>}
        {v.pha.co.chinhTa && me?.phe && me.quyen && me.conPhan > 0 && <Hoi label={`Phản phái sang ${SIDES[other].name}`} yes="Phản phái" onYes={p.onDefect} ask={`${me.bang ? "Cả bang" : "Bạn"} mất ${SEASON.defect.points * 100}% điểm mùa, danh tiếng về 0, kỹ năng khóa một ngày. Mỗi mùa một lần.`} />}
      </div>
    </div>
  );
}

function Wanted({ p }: { p: P }) {
  const l = p.view.truyNa, B = SEASON.bounty, [pick, setPick] = useState<number | null>(null), b = l.find((k) => k.nguoi === pick) ?? l[0];
  const rule = `Cướp ${B.raids} lần trong một ngày thì bị treo thưởng. Người cùng bang không được lĩnh, đạo quân dưới ${CONFIG.combat.realMen} người không tính.`;
  if (!b) return <div class="chua-co"><Icon ten="hd-do-tham" co={56} /><p class="to">Giang hồ đang yên</p><p class="nhat">{rule}</p></div>;
  return (
    <div class="bao-cao">
      <ul class="cuon">{l.map((k) => <Dong key={k.nguoi} icon={k.phe ? SIDE_ICON[k.phe] : "hd-do-tham"} ten={`${k.ten}${k.toi ? " (bạn)" : ""}`} phu={`cướp ${k.lan} lần`} mo={k === b} onClick={() => setPick(k.nguoi)} cuoi={<span class="res"><Icon ten="res-danh-vong" co={20} chu="Danh Vọng" /><b>{k.thuong}</b></span>} />)}</ul>
      <div class="chi-tiet">
        <h3 class="to">{b.ten}</h3>
        <p class="nhat">Cướp {b.lan} lần, lệnh còn {span(b.den - p.now)}</p>
        <ResRow gia={{ danhVong: b.thuong }} dau="+" />
        {b.toi ? <p class="thieu">Bạn đang bị truy nã. Ai hạ được quân bạn thì lĩnh thưởng.</p> : <button type="button" class="nut" onClick={() => p.onFind(b.nguoi)}>Tìm</button>}
        <p class="nhat nho-chu">{rule} Mỗi ngày lĩnh tối đa {B.daily}.</p>
      </div>
    </div>
  );
}

function Rank({ p }: { p: P }) {
  const [kind, setKind] = useState<"nguoi" | "bang">("nguoi"), rows: SeasonViewRow[] = kind === "nguoi" ? p.view.hangNguoi : p.view.hangBang;
  return (
    <div class="xep-hang">
      <div class="bac-hang" role="group" aria-label="Xếp hạng theo">
        <button type="button" class="co" aria-pressed={kind === "nguoi"} onClick={() => setKind("nguoi")}>Người</button>
        <button type="button" class="co" aria-pressed={kind === "bang"} onClick={() => setKind("bang")}>Bang</button>
      </div>
      {rows.length ? (
        <ol class="cuon">{rows.map((r) => (
          <li key={r.id} class={`dong-tin co-cuoi${r.toi ? " chon" : ""}`}><span class="cap">{r.hang}</span><span><b>{r.ten}</b>{r.deo && <small>{SEASON_TITLES[r.deo].name}</small>}</span><span class="cuoi hang"><SideMark side={r.phe} /><b>{nf.format(r.diem)}</b><span class="sr">điểm</span></span></li>
        ))}</ol>
      ) : <p class="nhat canh-giua">Chưa có bang nào</p>}
    </div>
  );
}

const Robe = ({ ma }: { ma: CostumeId }) => <i class="ao" style={{ background: hex(COSTUMES[ma].robe), borderColor: hex(COSTUMES[ma].trim) }} aria-hidden="true" />;

function Honors({ p }: { p: P }) {
  const me = p.view.toi, [pick, setPick] = useState<string | null>(null);
  if (!me) return <div class="chua-co"><p class="to">Lập môn phái rồi danh hiệu sẽ hiện ở đây</p></div>;
  const mine = new Set(me.danhHieu.map((d) => d.ma)), all = (Object.keys(SEASON_TITLES) as TitleId[]).sort((a, b) => Number(mine.has(b)) - Number(mine.has(a)));
  const robe = me.trangPhuc.find((c) => `ao-${c}` === pick), title = robe ? null : all.find((t) => t === pick) ?? all[0]!;
  return (
    <div class="bao-cao">
      <ul class="cuon">
        {all.map((t) => <Dong key={t} icon="res-danh-vong" lop={mine.has(t) ? "" : "chua"} ten={SEASON_TITLES[t].name} phu={mine.has(t) ? (me.deo === t ? "đang đeo" : "đã có") : "trao cuối mùa"} mo={t === title} onClick={() => setPick(t)} />)}
        {me.trangPhuc.map((c) => <Dong key={c} icon={<Robe ma={c} />} ten={COSTUMES[c].name} phu={me.mac === c ? "đang mặc" : "trang phục"} mo={c === robe} onClick={() => setPick(`ao-${c}`)} />)}
      </ul>
      {robe ? (
        <div class="chi-tiet">
          <span class="ao-to"><Robe ma={robe} /></span>
          <h3 class="to">{COSTUMES[robe].name}</h3>
          <p class="nhat">Chỉ đổi màu áo, không thêm sức mạnh</p>
          <button type="button" class={`nut${me.mac === robe ? " kim" : ""}`} disabled={p.busy} onClick={() => p.onWear({ mac: me.mac === robe ? null : robe })}>{me.mac === robe ? "Cởi ra" : "Mặc"}</button>
        </div>
      ) : title && (
        <div class="chi-tiet">
          <De ten="res-danh-vong" co={56} />
          <h3 class="to">{SEASON_TITLES[title].name}</h3>
          <p>{SEASON_TITLES[title].about}</p>
          {mine.has(title) ? <><p class="nhat">Mùa {me.danhHieu.filter((d) => d.ma === title).map((d) => d.mua).join(", ")}</p><button type="button" class={`nut${me.deo === title ? " kim" : ""}`} disabled={p.busy} onClick={() => p.onWear({ deo: me.deo === title ? null : title })}>{me.deo === title ? "Cất đi" : "Đeo"}</button></> : <p class="nhat">Trao cuối mùa, kèm trang phục</p>}
        </div>
      )}
    </div>
  );
}

type Tab = "lich" | "phe" | "truy" | "hang" | "danh";
const BODY = { lich: Calendar, phe: Sides, truy: Wanted, hang: Rank, danh: Honors };

/** Bảng mùa giải: lịch, phe, truy nã, xếp hạng, danh hiệu. */
export function SeasonPanel(p: SeasonPanelProps) {
  const [tab, setTab] = useState<Tab>("lich"), v = p.view, Body = BODY[tab];
  const the: The<Tab>[] = [{ id: "lich", ten: "Lịch mùa", icon: "sk-mua-giai" }, { id: "phe", ten: "Chính Tà", icon: "phe-ta" }, { id: "truy", ten: "Truy nã", icon: "hd-do-tham", bao: v.truyNa.length }, { id: "hang", ten: "Xếp hạng", icon: "res-danh-vong" }, { id: "danh", ten: "Danh hiệu", icon: "menu-hiep-khach" }];
  return (
    <Bang ten={`Mùa ${v.so}`} nhan="Mùa giải" lop="season" tab the={the} dang={tab} onThe={setTab} onClose={p.onClose} phu={v.toi && `Bạn hạng ${v.toi.hang}, ${nf.format(v.toi.diem)} điểm`}>
      <Body p={p} />
    </Bang>
  );
}

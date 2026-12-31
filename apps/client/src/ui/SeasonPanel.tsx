import {
  CONFIG, COSTUMES, SEASON, SEASON_RULES, SEASON_RULE_IDS, SEASON_TITLES, SEASON_WEEKS, SIDES, SIDE_IDS, seasonTime,
  type CostumeId, type SeasonRuleId, type SeasonView, type SeasonViewRow, type SideId, type TitleId,
} from "@giang-ho/core";
import { useState } from "preact/hooks";
import { span } from "./time";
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

/** Chính là vòng tròn, Tà là hình thoi, để không phải chỉ dựa vào màu. */
function SideMark({ side }: { side: SideId | null }) {
  return side ? <i class={`smark ${side}`} role="img" aria-label={SIDES[side].name} /> : null;
}

function Timeline({ v, now }: { v: SeasonView; now: number }) {
  const at = (w: number) => seasonTime(v, w * SEASON.week);
  return (
    <ol class="weeks">
      {SEASON_WEEKS.map((w, i) => {
        const done = Math.min(1, Math.max(0, (now - at(i)) / (at(i + 1) - at(i))));
        return (
          <li key={w.name} class={v.pha.tuan === i + 1 ? "now" : done === 1 ? "done" : ""} style={{ "--n": done }} aria-current={v.pha.tuan === i + 1 ? "step" : undefined}>
            <span>Tuần {i + 1}</span><strong>{w.name}</strong><small>từ {day.format(at(i))}</small>
          </li>
        );
      })}
    </ol>
  );
}

function RulePicker({ p }: { p: P }) {
  const [pick, setPick] = useState<SeasonRuleId | null>(null);
  return (
    <div class="rules">
      <h3>Minh Chủ ban luật</h3>
      <p>Chọn một luật cho cả giang hồ mùa sau. Còn {span(p.view.hanChonLuat! - p.now)}, để quá hạn thì trời định.</p>
      <div class="rule-list" role="group" aria-label="Luật mùa sau">
        {SEASON_RULE_IDS.filter((id) => id !== p.view.luat).map((id) => (
          <button type="button" key={id} aria-pressed={pick === id} onClick={() => setPick(id)}><strong>{SEASON_RULES[id].name}</strong>{SEASON_RULES[id].about}</button>
        ))}
      </div>
      <button type="button" class="solid" disabled={!pick || p.busy} onClick={() => pick && p.onRule(pick)}>{pick ? `Ban luật ${SEASON_RULES[pick].name}` : "Chọn một luật ở trên"}</button>
    </div>
  );
}

function Calendar({ p }: { p: P }) {
  const v = p.view, w = v.pha.tuan ? SEASON_WEEKS[v.pha.tuan - 1]! : null, c = v.pha.co;
  const open: [boolean, string][] = [[c.danhTongDan, "Đánh tổng đàn người khác"], [c.vungTrong, "Vào vùng trong"], [c.biKip, "Tranh bí kíp"], [c.danhSon, "Tranh danh sơn"], [c.chinhTa, "Chọn Chính hay Tà"]];
  const final = seasonTime(v, SEASON.finalOpen);
  return (
    <>
      {v.hanChonLuat && v.minhChu?.toi && <RulePicker p={p} />}
      <Timeline v={v} now={p.now} />
      <p><strong>{w ? `Tuần ${v.pha.tuan}, ${w.name}.` : "Nghỉ giữa mùa."}</strong> {w ? w.about : "Tổng kết, trao danh hiệu. Công trình và quân sẽ làm lại từ đầu, hiệp khách ở lại với bạn."}</p>
      <p class="note">{v.pha.tuan && v.pha.tuan < 4 ? "Sang tuần sau" : v.pha.tuan ? "Hết mùa" : "Mùa mới"} trong {span(v.pha.den - p.now)}.</p>
      {w && <ul class="gates">{open.map(([ok, text]) => <li key={text} class={ok ? "ok" : ""}>{text}<b>{ok ? "đã mở" : "chưa mở"}</b></li>)}</ul>}
      {v.luat && <p>Luật mùa này: <strong>{SEASON_RULES[v.luat].name}.</strong> {SEASON_RULES[v.luat].about}</p>}
      {v.pha.tuan === 4 && !v.minhChu && (
        <div class="peak">
          <h3>Luận kiếm ở danh sơn trung tâm</h3>
          <p>{c.luanKiem ? `Đang diễn ra, còn ${span(seasonTime(v, SEASON.finalClose) - p.now)}.` : p.now < final ? `Bắt đầu sau ${span(final - p.now)}.` : "Đã xong."} Bang nào giữ đỉnh lâu nhất thì thắng. Chỉ người đã ở bang từ lúc bắt đầu mới được chọn làm Minh Chủ.</p>
          {v.luanKiem.length > 0 && <ol>{v.luanKiem.slice(0, 5).map((k) => <li key={k.ten}>{k.ten}{k.giu && c.luanKiem && <em> đang giữ</em>}<b>{span(k.ms)}</b></li>)}</ol>}
        </div>
      )}
      {v.minhChu && <p class="crown">Võ Lâm Minh Chủ: <strong>{v.minhChu.ten}</strong>{v.minhChu.toi && " (bạn)"}</p>}
      {v.luatSau ? <p>Luật mùa sau: <strong>{SEASON_RULES[v.luatSau].name}.</strong> {SEASON_RULES[v.luatSau].about}</p> : v.hanChonLuat && !v.minhChu?.toi && <p class="note">Minh Chủ đang chọn luật cho mùa sau.</p>}
    </>
  );
}

function Sides({ p }: { p: P }) {
  const v = p.view, me = v.toi, [sure, setSure] = useState(false);
  const lean = me?.nghieng ?? 0, total = v.phe.chinh.diem + v.phe.ta.diem, locked = me && me.khoa > p.now;
  const other: SideId = me?.phe === "chinh" ? "ta" : "chinh";
  return (
    <>
      {!v.pha.co.chinhTa && <p>Từ tuần 3, mỗi bang chọn Chính hoặc Tà, người không có bang chọn riêng. Việc bạn làm từ bây giờ đã tính vào danh tiếng.</p>}
      {me && (
        <div class="lean">
          <p><span><SideMark side="ta" />Tà</span><strong>{lean === 0 ? "Danh tiếng trung lập" : `Danh tiếng ${lean > 0 ? "Chính" : "Tà"} ${nf.format(Math.round(Math.abs(lean)))}`}</strong><span>Chính<SideMark side="chinh" /></span></p>
          <div class="lean-bar" style={{ "--at": `${50 + lean / 2}%` }}>{SEASON.skillAt.slice(1).flatMap((k) => [50 - k / 2, 50 + k / 2]).map((x) => <u key={x} style={{ left: `${x}%` }} />)}<i /></div>
          <p class="note">Cứu viện, dẹp trại nghiêng về Chính. Cướp tổng đàn nghiêng về Tà. Chạm vạch {SEASON.skillAt[1]} và {SEASON.skillAt[2]} bên phe mình thì mở kỹ năng 2 và 3.</p>
        </div>
      )}
      {locked && <p class="bad">Bạn vừa phản phái. Kỹ năng phe bị khóa thêm {span(me.khoa - p.now)}.</p>}
      <div class="sides">
        {SIDE_IDS.map((id) => (
          <section key={id} class={`side-card ${id}${me?.phe === id ? " mine" : ""}`} aria-label={`Phe ${SIDES[id].name}`}>
            <h3><SideMark side={id} />{SIDES[id].name}{me?.phe === id && <small>phe bạn</small>}</h3>
            <p class="note">{SIDES[id].about}</p>
            <ol>
              {SIDES[id].skills.map((k, i) => {
                const on = me?.phe === id && i < me.kyNang;
                return <li key={k.name} class={on ? "on" : ""}><strong>{k.name}</strong> {k.about}<small>{on ? "đang có" : i ? `cần danh tiếng ${SEASON.skillAt[i]}` : "có ngay"}</small></li>;
              })}
            </ol>
            <p class="note">{v.phe[id].nguoi} người{total > 0 && `, ${nf.format(v.phe[id].diem)} điểm`}</p>
            {v.pha.co.chinhTa && me && !me.phe && me.quyen && <button type="button" class="solid" disabled={p.busy} onClick={() => p.onSide(id)}>{me.bang ? "Cả bang theo" : "Theo"} {SIDES[id].name}</button>}
          </section>
        ))}
      </div>
      {v.pha.co.chinhTa && me && !me.phe && !me.quyen && <p class="note">Bang chủ {me.bang} chưa chọn. Quá một ngày thì chọn theo danh tiếng của cả bang.</p>}
      {v.pha.co.chinhTa && me?.phe && me.quyen && me.conPhan > 0 && (sure ? (
        <div class="defect">
          <p>{me.bang ? "Cả bang" : "Bạn"} sang phe {SIDES[other].name}: mất {SEASON.defect.points * 100}% điểm mùa, danh tiếng về 0, kỹ năng phe khóa một ngày. Mỗi mùa chỉ được một lần.</p>
          <div class="row"><button type="button" class="ghost" onClick={() => setSure(false)}>Thôi</button><button type="button" class="ghost danger" disabled={p.busy} onClick={() => { setSure(false); p.onDefect(); }}>Phản phái</button></div>
        </div>
      ) : <button type="button" class="link tall" onClick={() => setSure(true)}>Phản phái sang {SIDES[other].name}…</button>)}
    </>
  );
}

function Wanted({ p }: { p: P }) {
  const l = p.view.truyNa, B = SEASON.bounty;
  return (
    <>
      {l.some((b) => b.toi) && <p class="bad"><strong>Bạn đang bị truy nã.</strong> Ai hạ được quân của bạn thì lĩnh thưởng.</p>}
      {l.length ? (
        <ul class="wanted">
          {l.map((b) => (
            <li key={b.nguoi}>
              <div><strong>{b.ten}<SideMark side={b.phe} /></strong><small>Cướp {b.lan} lần, lệnh còn {span(b.den - p.now)}</small></div>
              <b>{b.thuong}<small>Danh Vọng</small></b>
              {!b.toi && <button type="button" class="ghost" onClick={() => p.onFind(b.nguoi)}>Tìm</button>}
            </li>
          ))}
        </ul>
      ) : <p>Giang hồ đang yên. Chưa ai bị truy nã.</p>}
      <p class="note">Cướp từ {B.raids} lần trong một ngày thì bị treo thưởng. Hạ được quân của người đó thì lĩnh Danh Vọng, do quan phủ trả, mỗi ngày tối đa {B.daily}. Người cùng bang, hay vừa cùng bang trong 24 giờ qua, không được lĩnh. Đạo quân dưới {CONFIG.combat.realMen} người không tính.</p>
    </>
  );
}

function Rank({ p }: { p: P }) {
  const [kind, setKind] = useState<"nguoi" | "bang">("nguoi"), rows: SeasonViewRow[] = kind === "nguoi" ? p.view.hangNguoi : p.view.hangBang;
  return (
    <>
      <div class="seg" role="group" aria-label="Xếp hạng theo">
        <button type="button" aria-pressed={kind === "nguoi"} onClick={() => setKind("nguoi")}>Người</button>
        <button type="button" aria-pressed={kind === "bang"} onClick={() => setKind("bang")}>Bang</button>
      </div>
      {rows.length ? (
        <table class="srank">
          <thead><tr><th>Hạng</th><th class="l">{kind === "nguoi" ? "Chưởng môn" : "Bang"}</th><th>Điểm mùa</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} class={r.toi ? "me" : ""}><td>{r.hang}</td><td class="l"><SideMark side={r.phe} />{r.ten}{r.deo && <small> {SEASON_TITLES[r.deo].name}</small>}</td><td>{nf.format(r.diem)}</td></tr>)}</tbody>
        </table>
      ) : <p>Chưa có bang nào.</p>}
    </>
  );
}

function Honors({ p }: { p: P }) {
  const me = p.view.toi;
  if (!me) return <p>Lập môn phái rồi danh hiệu của bạn sẽ hiện ở đây.</p>;
  const titles = [...new Set(me.danhHieu.map((d) => d.ma))];
  return (
    <>
      <h3>Danh hiệu của bạn</h3>
      {titles.length ? (
        <div class="honors" role="group" aria-label="Danh hiệu">
          {titles.map((ma) => (
            <button type="button" key={ma} aria-pressed={me.deo === ma} disabled={p.busy} onClick={() => p.onWear({ deo: me.deo === ma ? null : ma })}>
              <strong>{SEASON_TITLES[ma].name}</strong><small>{SEASON_TITLES[ma].about}. Mùa {me.danhHieu.filter((d) => d.ma === ma).map((d) => d.mua).join(", ")}</small>
            </button>
          ))}
        </div>
      ) : <p>Chưa có. Chơi trọn mùa này là có danh hiệu đầu tiên.</p>}
      <h3>Trang phục</h3>
      {me.trangPhuc.length ? (
        <div class="honors" role="group" aria-label="Trang phục">
          {me.trangPhuc.map((ma) => (
            <button type="button" key={ma} class="robe" aria-pressed={me.mac === ma} disabled={p.busy} onClick={() => p.onWear({ mac: me.mac === ma ? null : ma })}>
              <i style={{ background: hex(COSTUMES[ma].robe), borderColor: hex(COSTUMES[ma].trim) }} aria-hidden="true" /><strong>{COSTUMES[ma].name}</strong><small>{me.mac === ma ? "đang mặc" : "chạm để mặc"}</small>
            </button>
          ))}
        </div>
      ) : <p>Trang phục đi kèm danh hiệu cuối mùa. Chỉ đổi màu áo, không thêm sức mạnh.</p>}
      <h3>Danh hiệu trao cuối mùa</h3>
      <ul class="plain">{(Object.keys(SEASON_TITLES) as TitleId[]).map((ma) => <li key={ma}><strong>{SEASON_TITLES[ma].name}:</strong> {SEASON_TITLES[ma].about.replace(/^./u, (c) => c.toLocaleLowerCase("vi"))}.</li>)}</ul>
    </>
  );
}

const TABS = [["lich", "Lịch mùa", Calendar], ["phe", "Chính Tà", Sides], ["truy", "Truy nã", Wanted], ["hang", "Xếp hạng", Rank], ["danh", "Danh hiệu", Honors]] as const;

/** Bảng mùa giải: lịch, phe, truy nã, xếp hạng, danh hiệu. */
export function SeasonPanel(p: SeasonPanelProps) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("lich"), v = p.view, Body = TABS.find(([id]) => id === tab)![2];
  return (
    <section class="join season-box season" aria-label="Mùa giải">
      <header>
        <h2>Mùa {v.so}</h2>
        {v.toi && <p class="note">Bạn hạng {v.toi.hang}, {nf.format(v.toi.diem)} điểm</p>}
        <button type="button" class="close" aria-label="Đóng" onClick={p.onClose}>×</button>
      </header>
      <nav role="tablist" aria-label="Mục">
        {TABS.map(([id, name]) => <button type="button" key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}{id === "truy" && v.truyNa.length > 0 && <b>{v.truyNa.length}</b>}</button>)}
      </nav>
      <div class="body" role="tabpanel" key={tab}><Body p={p} /></div>
    </section>
  );
}

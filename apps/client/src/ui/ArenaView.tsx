import { ARENA, ARENA_SIDES, TROOPS, TROOP_IDS, type ArenaOrder, type ArenaResult, type ArenaSide, type ArenaTarget, type ArenaViewData, type TroopId } from "@giang-ho/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { ArenaScene } from "../scene/arena";
import { Bang, De, HE, ResRow, Thanh } from "./Bang";
import { Icon } from "./Icon";
import { appoint, clock, span } from "./time";
import "./panels.css";
import "./season.css";

export interface ArenaViewProps {
  view: ArenaViewData;
  /** Giờ máy chủ lúc vẽ */
  now: number;
  /** Đang chờ máy chủ trả lời lệnh đăng ký */
  busy?: boolean;
  onJoin: (he: TroopId) => void;
  onLeave: () => void;
  onOrder: (o: ArenaOrder) => void;
  onClose: () => void;
  /** Sân đang phủ kín màn hình hay vừa đóng, để bên ngoài ngừng vẽ bản đồ */
  onStage?: (on: boolean) => void;
  /** Mở trận ngay, không chờ giờ. Chỉ có ở bản chơi thử */
  onOpenNow?: (he: TroopId) => void;
}

type Match = NonNullable<ArenaViewData["tran"]>;
const nf = new Intl.NumberFormat("vi-VN");

/** Ký hiệu phe: Nam là tam giác, Bắc là hình vuông, chưa ai giữ là vòng rỗng. Giống hình lá cờ trong sân. */
function Mark({ side, label }: { side: ArenaSide | null; label?: string }) {
  return <i class={`smark ${side === null ? "none" : side ? "bac" : "nam"}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} />;
}

/** Ba hệ. Trong sân thì chỉ có hình cho gọn. */
function TroopPicker({ value, onPick, legend, gon }: { value: TroopId; onPick: (he: TroopId) => void; legend: string; gon?: boolean }) {
  if (gon) return <div class="hang" role="group" aria-label={legend}>{TROOP_IDS.map((h) => <button type="button" key={h} class="chon-he" aria-label={`${TROOPS[h].name}, khắc ${TROOPS[TROOPS[h].beats].name}`} aria-pressed={h === value} onClick={() => onPick(h)}><Icon ten={HE[h]} co={32} /></button>)}</div>;
  return (
    <div class="ba-mon" role="group" aria-label={legend}>
      {TROOP_IDS.map((h) => <button type="button" key={h} aria-pressed={h === value} onClick={() => onPick(h)}><De ten={HE[h]} co={56} /><span class="co">{TROOPS[h].name}</span><span class="hang nho-chu"><span class="nhat">khắc</span><Icon ten={HE[TROOPS[h].beats]} co={20} chu={TROOPS[TROOPS[h].beats].name} /></span></button>)}
    </div>
  );
}

function orderText(o: ArenaTarget | null, m: Match): string {
  if (!o) return "Chạm vào cứ điểm, quân địch hoặc bãi trống để điều quân.";
  if (o.loai === "di") return "Đang tới chỗ bạn chọn.";
  if (o.loai === "danh") return `Đang đuổi đánh quân ${m.quan[o.id]!.ten}.`;
  const me = m.quan[m.toi!.id]!, p = ARENA.points[o.id]!, there = Math.hypot(me.x - p.x, me.z - p.z) < ARENA.capture, c = m.cuDiem[o.id]!;
  return !there ? `Đang tới ${p.name}.` : c.giu === me.phe ? `Đang giữ ${p.name}.` : `Đang chiếm ${p.name}.`;
}

function Board({ m, now }: { m: Match; now: number }) {
  const mine = m.toi ? m.quan[m.toi.id]!.phe : null, left = Math.max(0, m.het - now);
  const side = (s: ArenaSide) => <p class={s ? "bac" : "nam"}><Mark side={s} /><span>{ARENA_SIDES[s].name}{mine === s && <small> phe bạn</small>}</span><b>{nf.format(m.diem[s])}</b></p>;
  return (
    <section class="aboard troi" aria-label="Bảng điểm">
      <span class="dai" />
      {side(0)}
      <div><time class={left < 60_000 ? "gap" : ""}>{clock(left)}</time><span class="hang">{m.cuDiem.map((c, i) => <Mark key={i} side={c.giu} label={`${ARENA.points[i]!.name}: ${c.giu === null ? "chưa ai giữ" : ARENA_SIDES[c.giu].name}`} />)}</span></div>
      {side(1)}
    </section>
  );
}

function Mine({ m, now, onOrder }: { m: Match; now: number; onOrder: (o: ArenaOrder) => void }) {
  const t = m.toi!, me = m.quan[t.id]!, dead = me.n <= 0;
  return (
    <section class="amine troi" aria-label="Đạo quân của bạn">
      <span class="dai" />
      <Icon ten={HE[me.he]} co={56} chu={TROOPS[me.he].name} />
      <div class="suc">
        <p class="hang"><b>{dead ? "Đang hồi sinh" : TROOPS[me.he].name}</b><b>{dead ? span(me.song - now) : nf.format(me.n)}</b></p>
        <Thanh value={dead ? 1 - (me.song - now) / (ARENA.respawn * 1000) : me.n / ARENA.troops} max={1} nhan={dead ? "Hồi sinh" : "Quân số"} />
        <Thanh value={dead ? 0 : me.noi} max={1} nhan="Nội lực" kim />
        <p class={t.tuDong ? "gap" : ""} role="status">{t.tuDong ? "Máy đang điều quân thay bạn. Chạm sân để tự điều." : dead ? "Ra trận lại ở doanh trại phe mình." : orderText(t.lenh, m)}</p>
      </div>
      <div class="he-sau"><small>{t.heSau === me.he && !dead ? "Hệ khi hồi sinh" : `Hồi sinh là ${TROOPS[t.heSau].name}`}</small><TroopPicker gon value={t.heSau} legend="Hệ khi hồi sinh" onPick={(he) => onOrder({ loai: "he", he })} /></div>
    </section>
  );
}

function Stage({ m, now, onOrder, onClose, onStage }: Pick<ArenaViewProps, "now" | "onOrder" | "onClose" | "onStage"> & { m: Match }) {
  const canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null), scene = useRef<ArenaScene | null>(null), send = useRef(onOrder), playing = useRef(false);
  send.current = onOrder;
  playing.current = !!m.toi;
  useEffect(() => {
    const s = (scene.current = new ArenaScene(canvas.current!, labels.current!));
    s.onPick = (t) => playing.current && send.current(t);
    onStage?.(true);
    return () => { s.dispose(); scene.current = null; onStage?.(false); };
  }, []);
  useEffect(() => scene.current?.set(m), [m]);
  return (
    <>
      <canvas ref={canvas} aria-label="Sân chiến trường. Kéo để di chuyển, chụm hai ngón hoặc lăn chuột để phóng to thu nhỏ, chạm để điều quân." />
      <div ref={labels} class="alabels" aria-hidden="true" />
      <Board m={m} now={now} />
      <button type="button" class="dong cham aclose" aria-label="Thoát" onClick={onClose} />
      {m.toi ? <Mine m={m} now={now} onOrder={onOrder} /> : <p class="amine troi"><span class="dai" />Bạn đang đứng xem</p>}
      <div class="acam">
        {m.toi && <button type="button" class="nut kim" onClick={() => scene.current?.focus()}>Quân tôi</button>}
        <button type="button" class="nut kim" onClick={() => scene.current?.focus(true)}>Toàn sân</button>
      </div>
    </>
  );
}

function Result({ r }: { r: ArenaResult & { toi: number } }) {
  const me = r.hang[r.toi];
  const title = r.thang === null ? "Hai phe hòa nhau" : me ? (me.phe === r.thang ? "Phe bạn thắng" : "Phe bạn thua") : `Phe ${ARENA_SIDES[r.thang].name} thắng`;
  return (
    <>
      <div class="ket-san"><p class="nam"><Mark side={0} />Nam <b class="so-to">{nf.format(r.diem[0])}</b></p><h3 class="to">{title}</h3><p><b class="so-to">{nf.format(r.diem[1])}</b> Bắc<Mark side={1} /></p></div>
      {me && <div class="hang giua">Bạn hạng {r.toi + 1} trên {r.hang.length}<ResRow gia={{ danhVong: me.danhVong }} dau="+" /></div>}
      <div class="cuon">
        <table class="bang-diem">
          <thead><tr><th>Hạng</th><th>Đạo quân</th><th>Hạ</th><th>Bị hạ</th><th>Công</th></tr></thead>
          <tbody>
            {r.hang.map((h, i) => (
              <tr key={i} class={i === r.toi ? "toi" : ""}><td>{i + 1}</td><td><Mark side={h.phe} label={ARENA_SIDES[h.phe].name} />{h.ten}{h.nguoi === null && <small class="nhat"> máy</small>}</td><td>{h.ha}</td><td>{h.thua}</td><td>{h.cong}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}


function Lobby({ p, onWatch }: { p: ArenaViewProps; onWatch: () => void }) {
  const { view: v, now } = p, [he, setHe] = useState<TroopId>("quyen"), [seen, setSeen] = useState(0);
  // Trận vừa xong thì cho xem kết quả trước
  const fresh = v.ketQua && v.ketQua.so !== seen && now - v.ketQua.luc < 600_000 ? v.ketQua : null;
  return (
    <Bang ten="Nam - Bắc" nhan="Chiến trường Nam - Bắc" lop="arena-lobby vua" onClose={p.onClose}>
      {fresh ? <div class="san ket"><Result r={fresh} /><button type="button" class="nut giua" onClick={() => setSeen(fresh.so)}>Trận sau</button></div> : (
        <div class="san">
          <div class="hen">
            <De ten="sk-nam-bac" co={112} />
            <p class="to">{v.vaoDuoc && !v.dangKy ? "Đang có trận" : appoint(v.tiep, now)}</p>
            <p class="nhat">{v.vaoDuoc && !v.dangKy ? "còn chỗ trống" : `còn ${span(v.tiep - now)}`}</p>
            <p><b class="so-to">{v.soDangKy}</b> <span class="nhat">người đã ghi tên</span></p>
          </div>
          <div class="ghi">
            {v.dangKy ? <p class="to canh-giua">Bạn đã ghi tên</p> : <TroopPicker value={he} onPick={setHe} legend="Chọn hệ ra trận" />}
            <ul class="diem-so"><li><b class="so-to">{ARENA.team}</b><small>đạo mỗi phe</small></li><li><b class="so-to">{ARENA.minutes}</b><small>phút</small></li><li><b class="so-to">×2</b><small>điểm Trung Đài</small></li><li><b class="so-to">{ARENA.killPoints}</b><small>điểm mỗi lần hạ</small></li></ul>
            <p class="nhat canh-giua nho-chu">Quân mượn, thua không mất gì. Thắng thua đều có Danh Vọng.</p>
            <div class="hang giua">
              {v.dangKy ? <button type="button" class="nut kim" disabled={p.busy} onClick={p.onLeave}>Rút tên</button> : <button type="button" class="nut" disabled={p.busy} onClick={() => p.onJoin(he)}>{v.vaoDuoc ? "Vào trận ngay" : "Đăng ký"}</button>}
              {p.onOpenNow && !v.tran && <button type="button" class="chu-nut" onClick={() => p.onOpenNow!(he)}>Mở trận ngay để thử</button>}
              {v.tran && !v.tran.toi && <button type="button" class="chu-nut" onClick={onWatch}>Đứng xem trận đang đánh</button>}
            </div>
          </div>
        </div>
      )}
    </Bang>
  );
}

/** Chiến trường Nam - Bắc: chưa tới giờ thì là phòng chờ, có trận thì phủ kín màn hình. */
export function ArenaView(p: ArenaViewProps) {
  const [watch, setWatch] = useState(false), m = p.view.tran;
  return m && (m.toi || watch) ? <div class="arena tp"><Stage key={m.so} m={m} now={p.now} onOrder={p.onOrder} onClose={p.onClose} onStage={p.onStage} /></div> : <Lobby p={p} onWatch={() => setWatch(true)} />;
}

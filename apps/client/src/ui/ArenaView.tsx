import { ARENA, ARENA_SIDES, TROOPS, TROOP_IDS, type ArenaOrder, type ArenaResult, type ArenaSide, type ArenaTarget, type ArenaViewData, type TroopId } from "@giang-ho/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { ArenaScene } from "../scene/arena";
import { clock, span } from "./time";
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

function TroopPicker({ value, onPick, legend }: { value: TroopId; onPick: (he: TroopId) => void; legend: string }) {
  return (
    <div class="tpick" role="group" aria-label={legend}>
      <p class="note">{legend}</p>
      {TROOP_IDS.map((h) => (
        <button type="button" key={h} aria-pressed={h === value} onClick={() => onPick(h)}>{TROOPS[h].name}<small>khắc {TROOPS[TROOPS[h].beats].name}</small></button>
      ))}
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
  const side = (s: ArenaSide) => (
    <p class={`side-score ${s ? "bac" : "nam"}`}>
      <span><Mark side={s} />{ARENA_SIDES[s].name}{mine === s && <small>phe bạn</small>}</span>
      <strong>{nf.format(m.diem[s])}</strong>
    </p>
  );
  return (
    <section class="aboard" aria-label="Bảng điểm">
      {side(0)}
      <div class="amid">
        <time class={left < 60_000 ? "bad" : ""}>{clock(left)}</time>
        <span class="pips">{m.cuDiem.map((c, i) => <Mark key={i} side={c.giu} label={`${ARENA.points[i]!.name}: ${c.giu === null ? "chưa ai giữ" : ARENA_SIDES[c.giu].name}`} />)}</span>
      </div>
      {side(1)}
    </section>
  );
}

function Mine({ m, now, onOrder }: { m: Match; now: number; onOrder: (o: ArenaOrder) => void }) {
  const t = m.toi!, me = m.quan[t.id]!, dead = me.n <= 0;
  return (
    <section class="amine" aria-label="Đạo quân của bạn">
      <p class="ahead"><strong>{dead ? "Đang hồi sinh" : TROOPS[me.he].name}</strong><span>{dead ? span(me.song - now) : `${nf.format(me.n)} quân`}</span></p>
      <div class="abar" style={{ "--n": dead ? 1 - (me.song - now) / (ARENA.respawn * 1000) : me.n / ARENA.troops }}><i /></div>
      <div class="abar noi" style={{ "--n": dead ? 0 : me.noi }} title="Nội lực"><i /></div>
      <p class={`note${t.tuDong ? " bad" : ""}`} role="status">{t.tuDong ? "Máy đang điều quân thay bạn. Chạm vào sân để tự điều." : dead ? "Ra trận lại ở doanh trại phe mình." : orderText(t.lenh, m)}</p>
      <TroopPicker value={t.heSau} legend={t.heSau === me.he && !dead ? "Hệ khi hồi sinh" : `Hồi sinh sẽ là ${TROOPS[t.heSau].name}`} onPick={(he) => onOrder({ loai: "he", he })} />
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
      <button type="button" class="pill aclose" onClick={onClose}>Thoát</button>
      {m.toi ? <Mine m={m} now={now} onOrder={onOrder} /> : <p class="amine note">Bạn đang đứng xem.</p>}
      <div class="acam">
        {m.toi && <button type="button" class="pill" onClick={() => scene.current?.focus()}>Quân tôi</button>}
        <button type="button" class="pill" onClick={() => scene.current?.focus(true)}>Toàn sân</button>
      </div>
    </>
  );
}

function Result({ r }: { r: ArenaResult & { toi: number } }) {
  const me = r.hang[r.toi];
  const title = r.thang === null ? "Hai phe hòa nhau" : me ? (me.phe === r.thang ? "Phe bạn thắng" : "Phe bạn thua") : `Phe ${ARENA_SIDES[r.thang].name} thắng`;
  return (
    <>
      <p class="final"><Mark side={0} />Nam <strong>{nf.format(r.diem[0])}</strong><span>{title}</span><strong>{nf.format(r.diem[1])}</strong> Bắc<Mark side={1} /></p>
      {me && <p>Bạn đứng thứ {r.toi + 1} trong 20 đạo quân, nhận <strong>{me.danhVong} Danh Vọng</strong>.</p>}
      <div class="scroll">
        <table class="srank">
          <thead><tr><th>Hạng</th><th class="l">Đạo quân</th><th>Hạ</th><th>Bị hạ</th><th>Công</th></tr></thead>
          <tbody>
            {r.hang.map((h, i) => (
              <tr key={i} class={i === r.toi ? "me" : ""}><td>{i + 1}</td><td class="l"><Mark side={h.phe} label={ARENA_SIDES[h.phe].name} />{h.ten}{h.nguoi === null && <small> máy</small>}</td><td>{h.ha}</td><td>{h.thua}</td><td>{h.cong}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const hour = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });

function Lobby({ p, onWatch }: { p: ArenaViewProps; onWatch: () => void }) {
  const { view: v, now } = p, [he, setHe] = useState<TroopId>("quyen"), [seen, setSeen] = useState(0);
  // Trận vừa xong thì cho xem kết quả trước
  const fresh = v.ketQua && v.ketQua.so !== seen && now - v.ketQua.luc < 600_000 ? v.ketQua : null;
  return (
    <section class="join season-box arena-lobby" aria-label="Chiến trường Nam - Bắc">
      <header><h2>Chiến trường Nam - Bắc</h2><button type="button" class="close" aria-label="Đóng" onClick={p.onClose}>×</button></header>
      {fresh ? <Result r={fresh} /> : !v.dangKy && (
        <ul class="plain">
          <li>Hai phe, mỗi phe {ARENA.team} đạo quân, đánh {ARENA.minutes} phút. Thiếu người thì máy điền vào.</li>
          <li>Giữ cứ điểm thì phe có điểm mỗi giây, Trung Đài được gấp đôi. Hạ một đạo quân được {ARENA.killPoints} điểm.</li>
          <li>Quân mượn, ai cũng như ai. Thua không mất gì, thắng thua đều có Danh Vọng.</li>
        </ul>
      )}
      {fresh ? <button type="button" class="solid" onClick={() => setSeen(fresh.so)}>Trận sau</button> : v.dangKy ? (
        <>
          <p><strong>Bạn đã đăng ký.</strong> Trận mở lúc {hour.format(v.tiep)}, còn {span(v.tiep - now)}. Đã có {v.soDangKy} người.</p>
          {p.onOpenNow && <button type="button" class="solid" onClick={() => p.onOpenNow!(he)}>Mở trận ngay để thử</button>}
          <button type="button" class="ghost" disabled={p.busy} onClick={p.onLeave}>Rút tên</button>
        </>
      ) : (
        <>
          <TroopPicker value={he} onPick={setHe} legend="Chọn hệ ra trận" />
          <p class="note">{v.vaoDuoc ? "Đang có trận, còn chỗ trống. Vào ngay thì bạn nhận một đạo quân của máy." : `Trận tới lúc ${hour.format(v.tiep)}, còn ${span(v.tiep - now)}. Đã có ${v.soDangKy} người đăng ký.`}</p>
          <button type="button" class="solid" disabled={p.busy} onClick={() => p.onJoin(he)}>{v.vaoDuoc ? "Vào trận ngay" : "Đăng ký"}</button>
          {p.onOpenNow && !v.tran && <button type="button" class="ghost" onClick={() => p.onOpenNow!(he)}>Mở trận ngay để thử</button>}
        </>
      )}
      {v.tran && !v.tran.toi && <button type="button" class="ghost" onClick={onWatch}>Đứng xem trận đang đánh</button>}
    </section>
  );
}

/** Chiến trường Nam - Bắc: chưa tới giờ thì là phòng chờ, có trận thì phủ kín màn hình. */
export function ArenaView(p: ArenaViewProps) {
  const [watch, setWatch] = useState(false), m = p.view.tran;
  return m && (m.toi || watch) ? <div class="arena"><Stage key={m.so} m={m} now={p.now} onOrder={p.onOrder} onClose={p.onClose} onStage={p.onStage} /></div> : <Lobby p={p} onWatch={() => setWatch(true)} />;
}

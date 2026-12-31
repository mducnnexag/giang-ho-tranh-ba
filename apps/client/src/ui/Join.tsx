import { SECTS, SECT_IDS, cleanName, type SectId } from "@giang-ho/core";
import { normalizeCode, type ErrorCode } from "@giang-ho/protocol";
import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { prettyCode } from "../game/account";
import { errorText } from "../net/net";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

export function SectMark({ sect }: { sect: SectId }) {
  return <span class="mark" style={{ background: hex(SECTS[sect].color) }} aria-hidden="true">{SECTS[sect].name[0]}</span>;
}

export interface JoinProps {
  demo: boolean;
  ready: boolean;
  invite: string;
  onJoin: (name: string, sect: SectId, invite: string) => Promise<ErrorCode | null>;
  onLogin: (code: string) => Promise<ErrorCode | null>;
}

/** Màn đầu tiên: lập phái mới, hoặc vào lại bằng mã khôi phục. */
export function Join({ demo, ready, invite, onJoin, onLogin }: JoinProps) {
  const [mode, setMode] = useState<"new" | "code">("new");
  const [name, setName] = useState("");
  const [sect, setSect] = useState<SectId>("thieu_lam");
  const [moi, setMoi] = useState(invite);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    const clean = normalizeCode(code);
    if (mode === "new" && !cleanName(name)) return setError(errorText("ten_khong_hop_le"));
    if (mode === "code" && !clean) return setError("Mã khôi phục gồm 26 chữ và số. Hãy kiểm tra lại.");
    setBusy(true);
    setError(null);
    const bad = await (mode === "new" ? onJoin(name, sect, moi) : onLogin(clean!));
    setBusy(false);
    if (bad) setError(errorText(bad));
  };

  return (
    <form class="join" onSubmit={submit} aria-label={mode === "new" ? "Lập môn phái" : "Vào lại bằng mã khôi phục"}>
      {/* key khác nhau để hai màn không dùng chung ô nhập, nếu không ô mã sẽ giữ giới hạn độ dài của ô tên */}
      {mode === "new" ? (
        <Fragment key="new">
          <h2>Lập môn phái</h2>
          <div class="fields">
            <label>Tên chưởng môn<input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" required /></label>
            {!demo && <label>Mã mời<input value={moi} onInput={(e) => setMoi(e.currentTarget.value)} maxLength={64} autocomplete="off" autocapitalize="none" required /></label>}
          </div>
          <fieldset>
            <legend>Chọn phái</legend>
            {SECT_IDS.map((id) => (
              <label key={id} class="sect">
                <input type="radio" name="sect" value={id} checked={sect === id} onChange={() => setSect(id)} />
                <SectMark sect={id} />
                <strong>{SECTS[id].name}</strong>
                <span>{SECTS[id].style}</span>
              </label>
            ))}
          </fieldset>
        </Fragment>
      ) : (
        <Fragment key="code">
          <h2>Vào lại môn phái cũ</h2>
          <div class="fields">
            <label>Mã khôi phục<input class="code" value={code} onInput={(e) => setCode(e.currentTarget.value)} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" maxLength={60} required /></label>
          </div>
        </Fragment>
      )}
      {demo && <p class="note">Bản xem thử chạy riêng trên máy bạn và không lưu lại. Các môn phái khác do máy điều khiển.</p>}
      {error && <p class="bad" role="alert">{error}</p>}
      <button type="submit" class="solid" disabled={busy || !ready}>{!ready ? "Đang nối máy chủ…" : busy ? "Đang vào…" : mode === "new" ? "Lập phái" : "Vào game"}</button>
      {!demo && (
        <button type="button" class="link" onClick={() => { setMode(mode === "new" ? "code" : "new"); setError(null); }}>
          {mode === "new" ? "Tôi đã có môn phái và mã khôi phục" : "Lập môn phái mới"}
        </button>
      )}
    </form>
  );
}

/** Bắt lưu mã trước khi chơi: mất mã là mất tài khoản. */
export function SaveCode({ code, first, onDone }: { code: string; first: boolean; onDone: () => void }) {
  const [kept, setKept] = useState(!first);
  const [note, setNote] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prettyCode(code));
      setKept(true);
      setNote("Đã chép. Hãy dán vào chỗ chỉ mình bạn xem được.");
    } catch {
      setNote("Trình duyệt không cho chép. Hãy lưu thành tệp hoặc ghi ra giấy.");
    }
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`Giang Hồ Tranh Bá\nMã khôi phục: ${prettyCode(code)}\nĐịa chỉ game: ${location.origin}\n\nAi có mã này đều vào được môn phái của bạn. Đừng gửi cho ai.\n`], { type: "text/plain" }));
    a.download = "ma-khoi-phuc-giang-ho.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setKept(true);
    setNote("Đã lưu tệp ma-khoi-phuc-giang-ho.txt.");
  };
  return (
    <section class="join" aria-label="Mã khôi phục">
      <h2>Mã khôi phục</h2>
      <p>Dùng mã này để vào lại môn phái trên máy khác, hoặc khi trình duyệt xóa dữ liệu. Mất mã thì không ai lấy lại giúp được. Đừng gửi mã cho ai.</p>
      <p class="code big">{prettyCode(code)}</p>
      <div class="row">
        <button type="button" class="ghost" onClick={copy}>Chép mã</button>
        <button type="button" class="ghost" onClick={save}>Lưu thành tệp</button>
        {first && <button type="button" class="ghost" onClick={() => { setKept(true); setNote("Hãy đối chiếu lại từng ký tự với bản bạn ghi."); }}>Tôi đã ghi ra giấy</button>}
      </div>
      <p role="status" class="note">{note}</p>
      <button type="button" class="solid" disabled={!kept} onClick={onDone}>{first ? "Vào giang hồ" : "Đóng"}</button>
    </section>
  );
}

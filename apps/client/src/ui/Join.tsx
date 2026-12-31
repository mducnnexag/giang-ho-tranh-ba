import { HEROES, HERO_IDS, SECTS, SECT_IDS, cleanName, type SectId } from "@giang-ho/core";
import { normalizeCode, type ErrorCode } from "@giang-ho/protocol";
import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { prettyCode } from "../game/account";
import { errorText } from "../net/net";
import { Bang, HE, Mat } from "./Bang";
import { Icon } from "./Icon";
import "./panels.css";

export { SectMark } from "./Bang";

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
    <Bang ten={mode === "new" ? "Lập môn phái" : "Vào lại môn phái"} lop="join vua">
      <form class="lap" onSubmit={submit} aria-label={mode === "new" ? "Lập môn phái" : "Vào lại bằng mã khôi phục"}>
        {/* key khác nhau để hai màn không dùng chung ô nhập, nếu không ô mã sẽ giữ giới hạn độ dài của ô tên */}
        {mode === "new" ? (
          <Fragment key="new">
            <div class="nhap">
              <label class="dai-ten-nhap"><span class="sr">Tên chưởng môn</span><input value={name} placeholder="Đặt tên chưởng môn" onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" required /></label>
              {!demo && <label class="dai-ten-nhap"><span class="sr">Mã mời</span><input value={moi} placeholder="Mã mời" onInput={(e) => setMoi(e.currentTarget.value)} maxLength={64} autocomplete="off" autocapitalize="none" required /></label>}
            </div>
            <div class="phai" role="radiogroup" aria-label="Chọn phái">
              {SECT_IDS.map((id) => (
                <label key={id}>
                  <input type="radio" name="sect" value={id} checked={sect === id} onChange={() => setSect(id)} />
                  <span class="doi">{HERO_IDS.filter((h) => HEROES[h].sect === id).map((h) => <Mat key={h} id={h} />)}<Icon ten={HE[SECTS[id].troop]} co={28} /></span><span class="co">{SECTS[id].name}</span><span class="nhat nho-chu">{SECTS[id].style}</span>
                </label>
              ))}
            </div>
          </Fragment>
        ) : (
          <div class="nhap" key="code">
            <label class="dai-ten-nhap rong-ma"><span class="sr">Mã khôi phục</span><input class="code" value={code} onInput={(e) => setCode(e.currentTarget.value)} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" maxLength={60} required /></label>
          </div>
        )}
        {error ? <p class="thieu" role="alert">{error}</p> : demo && <p class="nhat">Bản chơi thử chạy trên máy bạn, tải lại là chơi từ đầu.</p>}
        <div class="hang giua">
          <button type="submit" class="nut" disabled={busy || !ready}>{!ready ? "Đang nối máy chủ…" : busy ? "Đang vào…" : mode === "new" ? "Lập phái" : "Vào game"}</button>
          {!demo && <button type="button" class="chu-nut" aria-label={mode === "new" ? "Tôi đã có môn phái và mã khôi phục" : "Lập môn phái mới"} onClick={() => { setMode(mode === "new" ? "code" : "new"); setError(null); }}>{mode === "new" ? "Tôi đã có môn phái" : "Lập môn phái mới"}</button>}
        </div>
      </form>
    </Bang>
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
    <Bang ten="Mã khôi phục" lop="join vua" onClose={first ? undefined : onDone}>
      <div class="lap">
        <p class="canh-giua">Mã này là chìa khóa của môn phái. Mất mã thì không ai lấy lại giúp được, và đừng gửi cho ai.</p>
        <p class="code big">{prettyCode(code)}</p>
        <div class="hang giua">
          <button type="button" class="nut kim hep" onClick={copy}>Chép mã</button>
          <button type="button" class="nut kim hep" onClick={save}>Lưu thành tệp</button>
          {first && <button type="button" class="nut kim hep" onClick={() => { setKept(true); setNote("Hãy đối chiếu lại từng ký tự với bản bạn ghi."); }}>Tôi đã ghi ra giấy</button>}
        </div>
        <p role="status" class="nhat canh-giua cho-tin">{note}</p>
        <button type="button" class="nut giua" disabled={!kept} onClick={onDone}>{first ? "Vào giang hồ" : "Đóng"}</button>
      </div>
    </Bang>
  );
}

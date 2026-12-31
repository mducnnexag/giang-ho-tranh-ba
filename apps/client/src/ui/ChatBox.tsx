import { CHAT, vnTime, type ChatChannel, type ChatLine } from "@giang-ho/core";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon";

export interface ChatBoxProps {
  me: number;
  /** Tin hai kênh, từ chatFor */
  lines: Record<ChatChannel, readonly ChatLine[]>;
  hasGuild: boolean;
  /** Vừa mở ra: khung chat chiếm chỗ của thẻ mục tiêu */
  onOpen: () => void;
  /** Gửi một tin. Trả về câu lỗi để hiện, hoặc null nếu xong */
  onSay: (channel: ChatChannel, text: string) => Promise<string | null>;
}

const NAMES: [ChatChannel, string][] = [["the_gioi", "Thế giới"], ["bang", "Bang"]];
const two = (n: number) => String(n).padStart(2, "0");
const clock = (at: number) => { const t = vnTime(at); return `${two(t.hour)}:${two(t.minute)}`; };
const newest = (l: readonly ChatLine[]) => l.at(-1)?.id ?? 0;

/** Trò chuyện: một dòng ở góc trái dưới, chạm thì mở khung. Tin luôn hiện như chữ thuần. */
export function ChatBox({ me, lines, hasGuild, onOpen, onSay }: ChatBoxProps) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<ChatChannel>("the_gioi");
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  // Tin có sẵn lúc mới vào thì không tính là tin mới
  const [read, setRead] = useState(() => ({ the_gioi: newest(lines.the_gioi), bang: newest(lines.bang) }));
  const log = useRef<HTMLDivElement>(null), stick = useRef(true);
  const channel: ChatChannel = hasGuild ? tab : "the_gioi", shown = lines[channel], last = newest(shown);
  const fresh = (c: ChatChannel) => (open && c === channel ? 0 : lines[c].filter((l) => l.id > read[c] && l.from !== me).length);
  const total = fresh("the_gioi") + (hasGuild ? fresh("bang") : 0);

  useEffect(() => { if (open) setRead((r) => ({ ...r, [channel]: last })); }, [open, channel, last]);
  useEffect(() => { stick.current = true; }, [open, channel]);
  // Đang đọc tin cũ thì không kéo xuống
  useLayoutEffect(() => { if (open && stick.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [open, channel, last]);

  if (!open) {
    // Một dòng: câu mới nhất trong hai kênh. Chạm thì mở đúng kênh đó
    const heard = [...lines.the_gioi.slice(-1).map((l) => ({ l, c: "the_gioi" as const })), ...(hasGuild ? lines.bang.slice(-1).map((l) => ({ l, c: "bang" as const })) : [])].sort((x, y) => y.l.at - x.l.at)[0];
    return (
      <button type="button" class="chat-pill troi" aria-label={`Trò chuyện${total ? `, ${total} tin mới` : ""}`} aria-expanded={false} onClick={() => { if (heard) setTab(heard.c); setOpen(true); onOpen(); }}>
        <span class="dai" /><Icon ten="menu-tro-chuyen" co={20} />{total > 0 && <b class="bao">{total}</b>}
        <span class="cau">{heard ? <><span class="kenh">{heard.c === "bang" ? "[Bang]" : "[Thế giới]"}</span> {heard.l.name}: {heard.l.text}</> : "Trò chuyện"}</span>
      </button>
    );
  }
  const send = async (e: Event) => {
    e.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    const bad = await onSay(channel, text);
    setBusy(false);
    setError(bad);
    if (!bad) { setText(""); stick.current = true; }
  };
  return (
    <section class="chat the" aria-label="Trò chuyện">
      <div class="tabs" role="group" aria-label="Kênh">
        {NAMES.map(([c, name]) => (
          <button type="button" key={c} class="co" aria-pressed={channel === c} disabled={c === "bang" && !hasGuild} onClick={() => { setTab(c); setError(null); }}>
            {name}{fresh(c) > 0 && (c !== "bang" || hasGuild) && <b class="bao" aria-label={`${fresh(c)} tin mới`}>{fresh(c)}</b>}
          </button>
        ))}
        <button type="button" class="dong-the" aria-label="Thu gọn" onClick={() => setOpen(false)}><span class="nut-x" /></button>
      </div>
      <div class="log" role="log" tabIndex={0} ref={log} onScroll={(e) => { const k = e.currentTarget; stick.current = k.scrollHeight - k.scrollTop - k.clientHeight < 40; }}>
        {shown.length === 0 && <p class="nhat">Chưa ai nói gì.</p>}
        {shown.map((l) => <p key={l.id} class={l.from === me ? "own" : ""}><time>{clock(l.at)}</time> <strong>{l.name}:</strong> {l.text}</p>)}
      </div>
      {error && <p class="do" role="alert">{error}</p>}
      <form class="inline" onSubmit={send}>
        <input value={text} onInput={(e) => setText(e.currentTarget.value)} maxLength={CHAT.maxChars} autocomplete="off" enterkeyhint="send" aria-label={channel === "bang" ? "Nói với bang" : "Nói với mọi người"} placeholder={channel === "bang" ? "Nói với bang" : "Nói với mọi người"} />
        <button type="submit" class="nut" disabled={busy}>Gửi</button>
      </form>
    </section>
  );
}

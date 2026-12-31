import { HEROES, isQuestDone, questGoal, questProgress } from "@giang-ho/core";
import type { NetState } from "../net/net";
import { economyAt, num, questTitle } from "./economy-text";
import type { HudActions, HudState } from "./Hud";
import { Icon } from "./Icon";
import { SectMark } from "./Join";
import { bestHero, power } from "./power";

/** Bình thường thì mạng chỉ là một chấm nhỏ. Có chuyện mới hiện chữ. */
function netText(n: NetState): { text: string; loud: boolean } {
  switch (n.status) {
    case "demo": return { text: "Chơi thử với máy", loud: false };
    case "connecting": return { text: "Đang nối máy chủ…", loud: true };
    case "online": return { text: `${n.online} người online${n.latency === null ? "" : `, trễ ${n.latency} ms`}`, loud: false };
    case "lost": return { text: `Mất kết nối, thử lại sau ${n.retryIn} giây`, loud: true };
    case "outdated": return { text: "Có bản mới, hãy tải lại trang", loud: true };
    case "locked": return { text: "Tài khoản này đã bị khóa. Hãy liên hệ chủ máy chủ", loud: true };
  }
}

/** Góc trái trên: chân dung, tên, lực chiến. Chạm thì mở hồ sơ và cài đặt. */
export function Medal({ s, a }: { s: HudState; a: HudActions }) {
  const g = s.game, me = g.me, net = netText(s.net), dot = <i class={`cham-mang ${s.net.status}`} aria-hidden="true" />;
  if (!me) return <div class="top khach"><span class="dai" /><h1>Giang Hồ Tranh Bá</h1><p class="net troi" role="status">{dot}{net.text}</p></div>;
  const hero = bestHero(g), strong = num(power(g, s.now)), cap = me.eco.cap.tong_dan;
  return (
    <div class="top troi">
      <span class="dai" /><span class="chi" />
      <button type="button" aria-label={`${me.name}, Tổng Đàn cấp ${cap}, lực chiến ${strong}. Mở hồ sơ và cài đặt`} onClick={a.openSettings}>
        <span class="cd"><span class="mat">{hero ? <img src={`${import.meta.env.BASE_URL}portraits/${hero}.png`} alt={HEROES[hero].name} /> : <SectMark sect={me.sect} />}</span><span class="vong" /><span class="cap">{cap}</span></span>
      </button>
      <h1>{me.name}{dot}</h1>
      <p class={`net${net.loud ? " gap" : " sr"}`} role="status">{net.text}</p>
      {!net.loud && <p class="luc"><Icon ten="he-kiem" co={16} chu="Lực chiến" />{strong}</p>}
    </div>
  );
}

/** Việc Kỳ Nhân đang giao, một dòng. Xong thì sáng lên, chạm để nhận thưởng. */
export function QuestLine({ s, a }: { s: HudState; a: HudActions }) {
  const e = economyAt(s.game.me!.eco, s.now), done = isQuestDone(e), goal = questGoal(e.viec.dang), title = questTitle(e.viec.dang), count = goal > 1 ? `${num(questProgress(e))}/${num(goal)}` : "";
  return (
    <button type="button" class={`viec troi lui${done ? " gap" : ""}`} aria-label={`Việc Kỳ Nhân: ${title}${count && `, ${count}`}${done ? ". Đã xong, chạm để nhận thưởng" : ""}`} onClick={a.doQuest}>
      <span class="dai" />{done && <span class="quang" />}<Icon ten="sk-ky-nhan" co={28} /><span class="chu">{done ? `Xong: ${title}` : title}</span>{!done && count && <span>{count}</span>}
    </button>
  );
}

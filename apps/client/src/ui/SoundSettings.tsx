import { useState } from "preact/hooks";
import { sound } from "../audio/sound";
import { Keo } from "./Bang";

/** Bật tắt âm thanh và hai thanh trượt. Nằm trong bảng Cài đặt. */
export function SoundSettings() {
  const [now, setNow] = useState({ ...sound.settings });
  const change = (act: () => void) => {
    act();
    setNow({ ...sound.settings });
  };
  const slider = (label: string, key: "music" | "effects") => {
    const v = Math.round(now[key] * 100);
    return (
      <div class="so-hang">
        <span>{label}</span>
        <Keo
          nhan={label} value={v} max={100} buoc={5} khoa={!now.on}
          onChange={(n) => change(() => (key === "music" ? sound.setVolume(n / 100, now.effects) : sound.setVolume(now.music, n / 100)))}
          // Buông tay thì nghe thử một tiếng cho biết to nhỏ
          onXong={() => key === "effects" && sound.play("tinNhan")}
        />
        <output><b>{v}</b></output>
      </div>
    );
  };
  return (
    <div>
      <div class="dau-muc"><h3 class="vua-chu">Âm thanh</h3><button type="button" class="nut" onClick={() => change(() => sound.toggle())}>{now.on ? "Tắt âm thanh" : "Bật âm thanh"}</button></div>
      {slider("Nhạc nền", "music")}
      {slider("Hiệu ứng", "effects")}
    </div>
  );
}

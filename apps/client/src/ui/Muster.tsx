import { HEROES, SECTS, TIER_NAMES, TROOPS, TROOP_IDS, armyCapacity, autoMuster, type HeroId, type Muster as Draft, type Tiers } from "@giang-ho/core";
import { useState } from "preact/hooks";
import type { Game } from "../game/game";
import { Portrait } from "./Portrait";
import { num, sum } from "./text";

/** Chọn quân trước khi xuất phát: một hệ, số người mỗi bậc, hai hiệp khách. */
export function MusterDialog({ g, now, verb, onGo, onClose }: { g: Game; now: number; verb: string; onGo: (m: Draft) => void; onClose: () => void }) {
  const e = g.economy(now)!, busy = g.busyHeroes(), room = armyCapacity(e);
  const [m, set] = useState<Draft>(() => autoMuster(e, (id) => busy.has(id)));
  const total = sum(m.quan), own = SECTS[e.phai].troop;
  const count = (i: number, v: number) => {
    const quan = [...m.quan] as Tiers, others = total - m.quan[i]!;
    quan[i] = Math.max(0, Math.min(v, e.quan[m.he][i]!, room - others));
    set({ ...m, quan });
  };
  const hero = (i: 0 | 1, id: string) => {
    const tuong = [...m.tuong] as Draft["tuong"], v = (id || null) as HeroId | null;
    // Chọn trùng người thì hai chỗ đổi cho nhau
    if (v && tuong[1 - i] === v) tuong[1 - i] = tuong[i]!;
    tuong[i] = v;
    set({ ...m, tuong });
  };
  return (
    <section class="dialog muster" role="dialog" aria-label="Chọn quân">
      <header><h2>Chọn quân</h2><button type="button" class="close" aria-label="Đóng" onClick={onClose}>×</button></header>
      <div class="segments" role="group" aria-label="Hệ quân">
        {TROOP_IDS.map((h) => (
          <button type="button" key={h} aria-pressed={m.he === h} onClick={() => set(autoMuster(e, (id) => busy.has(id), h))}>
            {TROOPS[h].name}<small>{num(sum(e.quan[h]))} người{h === own ? ", hệ của phái" : ""}</small>
          </button>
        ))}
      </div>
      <p class="note">Khắc {TROOPS[TROOPS[m.he].beats].name}.</p>
      {TIER_NAMES.map((name, i) => {
        const have = e.quan[m.he][i]!;
        return (
          <label class="slider" key={name}>
            <span>{name}</span>
            <input type="range" min={0} max={have} step={1} value={m.quan[i]} disabled={!have} onInput={(ev) => count(i, Number(ev.currentTarget.value))} />
            <output>{num(m.quan[i]!)} / {num(have)}</output>
          </label>
        );
      })}
      <div class="fields">
        {(["Chủ tướng", "Người đồng hành"] as const).map((name, i) => (
          <div class="with-portrait" key={name}><Portrait id={m.tuong[i]!} small /><label>{name}
            <select value={m.tuong[i] ?? ""} onChange={(ev) => hero(i as 0 | 1, ev.currentTarget.value)}>
              <option value="">Không có</option>
              {e.hiepKhach.map((h) => <option key={h.id} value={h.id} disabled={busy.has(h.id)}>{HEROES[h.id].name}, cấp {h.cap}{busy.has(h.id) ? " (đang đi)" : ""}</option>)}
            </select>
          </label></div>
        ))}
      </div>
      <button type="button" class="solid" disabled={!total} onClick={() => onGo(m)}>{verb}<small>{num(total)} / {num(room)} người</small></button>
    </section>
  );
}

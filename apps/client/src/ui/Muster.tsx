import { HEROES, TIER_NAMES, TROOPS, TROOP_IDS, armyCapacity, autoMuster, type HeroId, type Muster as Draft, type Tiers } from "@giang-ho/core";
import { useState } from "preact/hooks";
import type { Game } from "../game/game";
import { Bang, De, HE, Keo, Mat } from "./Bang";
import { Icon } from "./Icon";
import { num, sum } from "./text";
import "./panels.css";

const SEATS = ["Chủ tướng", "Người đồng hành"] as const;

/** Chọn quân trước khi xuất phát: một hệ, số người mỗi bậc, hai hiệp khách. */
export function MusterDialog({ g, now, verb, onGo, onClose }: { g: Game; now: number; verb: string; onGo: (m: Draft) => void; onClose: () => void }) {
  const e = g.economy(now)!, busy = g.busyHeroes(), room = armyCapacity(e);
  const [m, set] = useState<Draft>(() => autoMuster(e, (id) => busy.has(id)));
  /** Đang chọn người cho chỗ nào. Mở thì danh sách hiệp khách thay cho phần số quân */
  const [seat, setSeat] = useState<0 | 1 | null>(null);
  const total = sum(m.quan);
  const count = (i: number, v: number) => {
    const quan = [...m.quan] as Tiers, others = total - m.quan[i]!;
    quan[i] = Math.max(0, Math.min(v, e.quan[m.he][i]!, room - others));
    set({ ...m, quan });
  };
  const hero = (i: 0 | 1, v: HeroId | null) => {
    const tuong = [...m.tuong] as Draft["tuong"];
    // Chọn trùng người thì hai chỗ đổi cho nhau
    if (v && tuong[1 - i] === v) tuong[1 - i] = tuong[i]!;
    tuong[i] = v;
    set({ ...m, tuong });
    setSeat(null);
  };
  const cap = (id: HeroId | null) => e.hiepKhach.find((h) => h.id === id)?.cap;
  return (
    <Bang ten="Chọn quân" lop="muster" vai="dialog" onClose={onClose}>
      <div class="chon-quan">
        <div class="ba-mon" role="group" aria-label="Hệ quân">
          {TROOP_IDS.map((h) => (
            <button type="button" key={h} aria-pressed={m.he === h} onClick={() => { setSeat(null); set(autoMuster(e, (id) => busy.has(id), h)); }}>
              <De ten={HE[h]} co={56} /><span class="co">{TROOPS[h].name}</span>
              <span class="hang nho-chu"><b>{num(sum(e.quan[h]))}</b><span class="nhat"><span class="nguoi">người, </span>khắc</span><Icon ten={HE[TROOPS[h].beats]} co={20} chu={TROOPS[TROOPS[h].beats].name} /></span>
            </button>
          ))}
        </div>
        <div class="tuong" role="group" aria-label="Hiệp khách dẫn quân">
          {SEATS.map((name, i) => (
            <button type="button" key={name} aria-expanded={seat === i} aria-label={`${name}: ${m.tuong[i] ? HEROES[m.tuong[i]!].name : "chưa có"}`} onClick={() => setSeat(seat === i ? null : (i as 0 | 1))}>
              <Mat id={m.tuong[i]!} cap={cap(m.tuong[i]!)} /><span><small class="nhat">{name}</small><b>{m.tuong[i] ? HEROES[m.tuong[i]!].name : "Chọn người"}</b></span>
            </button>
          ))}
        </div>
        {seat !== null ? (
          <div class="chon-tuong" role="group" aria-label={`Chọn ${SEATS[seat].toLocaleLowerCase("vi")}`}>
            {e.hiepKhach.map(({ id }) => (
              <button type="button" key={id} aria-pressed={m.tuong[seat] === id} disabled={busy.has(id)} onClick={() => hero(seat, id)}><Mat id={id} cap={cap(id)} mo={busy.has(id)} /><small>{busy.has(id) ? "đang đi" : HEROES[id].name}</small></button>
            ))}
            {!e.hiepKhach.length && <p class="nhat">Chưa có hiệp khách. Mời ở Tổng đàn.</p>}
            {m.tuong[seat] && <button type="button" onClick={() => hero(seat, null)}><Mat id={null} /><small>Bỏ trống</small></button>}
          </div>
        ) : (
          <div class="bac-keo">
            {TIER_NAMES.map((name, i) => {
              const have = e.quan[m.he][i]!;
              return <div class="so-hang" key={name}><span class={have ? "" : "nhat"}>{name}</span><Keo nhan={name} value={m.quan[i]!} max={have} onChange={(v) => count(i, v)} /><output><b>{num(m.quan[i]!)}</b> <small class="nhat">/ {num(have)}</small></output></div>;
            })}
          </div>
        )}
        <div class="chot">
          <p><b class="so-to">{num(total)}</b> <span class="nhat">/ {num(room)} người</span></p>
          <button type="button" class="nut son" disabled={!total} onClick={() => onGo(m)}>{verb}</button>
        </div>
      </div>
    </Bang>
  );
}

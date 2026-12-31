import { CONFIG, TROOP_IDS, autoMuster, type HeroId, type Tiers } from "@giang-ho/core";
import type { Game } from "../game/game";

const weigh = (q: Tiers): number => q.reduce<number>((s, n, bac) => s + n * (1 + CONFIG.combat.tierBonus * bac), 0);

/**
 * Lực chiến: số quân khỏe đang có, ở nhà lẫn ở ngoài, mỗi bậc mạnh hơn 20% như trong trận đánh,
 * nhân với phần công và thủ mà cặp hiệp khách giỏi nhất đem lại.
 */
export function power(g: Game, now: number): number {
  const e = g.economy(now);
  if (!e) return 0;
  const home = TROOP_IDS.reduce((s, he) => s + weigh(e.quan[he]), 0), away = g.myArmies(now).reduce((s, a) => s + (a.owner === g.me!.id && a.quan ? weigh(a.quan) : 0), 0);
  const { mods } = g.power(autoMuster(e, () => false).tuong);
  return Math.round((home + away) * (1 + mods.cong) * (1 + mods.thu));
}

/** Hiệp khách giỏi nhất, để treo chân dung. */
export const bestHero = (g: Game): HeroId | null => g.me?.eco.hiepKhach.reduce<{ id: HeroId; cap: number } | null>((b, h) => (!b || h.cap > b.cap ? h : b), null)?.id ?? null;

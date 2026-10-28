import { getAli213Upcoming } from "./ali213";
import { getGamerskyUpcoming } from "./gamersky";
import { mergeReleaseGame, type ReleaseGame, type GameSource } from "./release-game";

export interface UpcomingResult {
  games: ReleaseGame[];
  sources: Record<GameSource, boolean>;
}

/**
 * 多源合并：游侠网（精选大作）+ 游民星空（按月发售表）。
 * - 两个源都失败时才整体失败；单个源失败不影响另一个，并在 sources 中标出。
 * - 按游戏名跨源去重（同一个游戏在两边都出现时取长补短、sources 合并）。
 * - 结果按发售时间升序（最临近的排前面）。
 */
export async function getUpcomingGames(): Promise<UpcomingResult> {
  const [ali213, gamersky] = await Promise.allSettled([
    getAli213Upcoming(),
    getGamerskyUpcoming(3),
  ]);

  const sources: Record<GameSource, boolean> = {
    ali213: ali213.status === "fulfilled",
    gamersky: gamersky.status === "fulfilled",
  };

  const all: ReleaseGame[] = [];
  if (ali213.status === "fulfilled") all.push(...ali213.value);
  if (gamersky.status === "fulfilled") all.push(...gamersky.value);

  const byTitle = new Map<string, ReleaseGame>();
  for (const g of all) {
    const key = g.title.trim().toLowerCase();
    const prev = byTitle.get(key);
    if (!prev) {
      byTitle.set(key, g);
    } else {
      byTitle.set(key, mergeReleaseGame(prev, g));
    }
  }

  const games = Array.from(byTitle.values());
  games.sort((a, b) => a.releaseTs - b.releaseTs);
  return { games, sources };
}

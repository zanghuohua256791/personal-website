import { parseReleaseTs, type ReleaseGame } from "./release-game";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const CACHE_TTL = 24 * 60 * 60 * 1000;

let cache: { at: number; games: ReleaseGame[] } | null = null;

/**
 * 拉取游侠网「即将上市大作」列表，转换为统一的 ReleaseGame 结构。
 * 页面结构固定、单页加载，用正则直接解析（避免引入 cheerio）。
 */
export async function getAli213Upcoming(): Promise<ReleaseGame[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL) {
    return cache.games;
  }

  const url = "https://3g.ali213.net/yxk/list/9.html";
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://3g.ali213.net/" },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Ali213 responded ${res.status}`);
  }
  const html = await res.text();

  const blocks = html.split('<div class="yxk-li">').slice(1);
  const games: ReleaseGame[] = [];

  for (const block of blocks) {
    const imgMatch = block.match(/<img\s+src="([^"]+)"\s+alt="([^"]*)"/);
    const imageUrl = imgMatch ? imgMatch[1] : "";

    const nameMatch = block.match(
      /class="game-name">\s*<b>([^<]+)<\/b>\s*(?:<span>([^<]*)<\/span>)?/,
    );
    const hrefMatch = block.match(/<a\s+href="([^"]+)"\s+class="game-name">/);
    const detailUrl = hrefMatch ? "https://3g.ali213.net" + hrefMatch[1] : "";
    const title = nameMatch ? nameMatch[1].trim() : "";
    const titleEn = nameMatch && nameMatch[2] ? nameMatch[2].trim() : "";

    const scoreMatch = block.match(/class="game-score"[\s\S]*?<span>([^<]+)<\/span>/);
    const score = scoreMatch ? scoreMatch[1].trim() : null;

    const timeMatch = block.match(/class="game-time">([^<]*)<span>([^<]*)<\/span>/);
    let releaseDate = "";
    let platform = "";
    let genre = "";
    if (timeMatch) {
      const raw = timeMatch[1].trim();
      const m = raw.match(/(\d{4}年\d{1,2}月(?:\d{1,2}日)?)(?:\((\w+)\))?/);
      releaseDate = m ? m[1] : raw;
      platform = m && m[2] ? m[2] : "";
      genre = timeMatch[2].trim();
    }

    const langMatch = block.match(/class="game-lang">([^<]*)<\/div>/);
    const languages = langMatch
      ? langMatch[1].split(",").map((s) => s.trim()).filter(Boolean)
      : [];

    if (title) {
      games.push({
        id: `ali213:${title}`,
        title,
        titleEn,
        releaseDate,
        releaseTs: parseReleaseTs(releaseDate),
        platform,
        genre,
        publisher: "",
        intro: "",
        imageUrl,
        detailUrl,
        score,
        languages,
        sources: ["ali213"],
      });
    }
  }

  games.sort((a, b) => a.releaseTs - b.releaseTs);

  cache = { at: Date.now(), games };
  return games;
}

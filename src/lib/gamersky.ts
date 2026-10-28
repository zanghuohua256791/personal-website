import { parseReleaseTs, type ReleaseGame } from "./release-game";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const CACHE_TTL = 24 * 60 * 60 * 1000;

let cache: { at: number; games: ReleaseGame[] } | null = null;

function monthKey(d: Date): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonths(count: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < count; i++) {
    out.push(monthKey(d));
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

/**
 * 解析游民星空发售表单月页面，返回该月「尚未发售」的游戏。
 * 页面结构（每个游戏一个 <li class="lx1">）：
 *   .img > a[href] + img[src]   封面 + 详情
 *   .tit > a                     游戏名
 *   .txt 「发行日期：2026-11-17」
 *   .txt 「游戏类型：冒险游戏」
 *   .txt 「制作发行： Binary Lunar 」
 *   .Intr > p                    简介
 */
function parseMonth(html: string): ReleaseGame[] {
  const blocks = html.split('<li class="lx1">').slice(1);
  const now = Date.now();
  const games: ReleaseGame[] = [];
  const seen = new Set<string>();

  for (const b of blocks) {
    const titleM = b.match(/class="tit"><a[^>]*>([^<]+)</);
    if (!titleM) continue;
    const title = titleM[1].trim();
    if (!title || seen.has(title)) continue;

    const dateM = b.match(/发行日期：([^<\n]+)/);
    const dateStr = dateM ? dateM[1].trim() : "";
    const ts = parseReleaseTs(dateStr);
    // 只保留尚未发售（含当天）的游戏
    if (ts < now - 24 * 3600 * 1000) continue;

    seen.add(title);

    const imgM = b.match(/class="img">\s*<a[^>]*href="([^"]+)"[^>]*>\s*<img\s+src="([^"]+)"/);
    const detailUrl = imgM ? imgM[1] : "";
    const imageUrl = imgM ? imgM[2] : "";

    const genreM = b.match(/游戏类型：<a[^>]*>([^<]+)</);
    const genre = genreM ? genreM[1].trim() : "";

    const pubM = b.match(/制作发行：\s*([^<\n]+)/);
    const publisher = pubM ? pubM[1].trim() : "";

    const introM = b.match(/<div class="Intr">[\s\S]*?<p>([\s\S]*?)<\/p>/);
    const intro = introM ? introM[1].replace(/\s+/g, " ").trim() : "";

    games.push({
      id: `gamersky:${title}`,
      title,
      titleEn: "",
      releaseDate: dateStr,
      releaseTs: ts,
      platform: "PC",
      genre,
      publisher,
      intro,
      imageUrl,
      detailUrl: detailUrl.startsWith("http") ? detailUrl : `https://ku.gamersky.com${detailUrl}`,
      score: null,
      languages: [],
      sources: ["gamersky"],
    });
  }
  return games;
}

export async function getGamerskyUpcoming(months = 3): Promise<ReleaseGame[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL) {
    return cache.games;
  }

  const keys = nextMonths(months);
  const results = await Promise.all(
    keys.map(async (k) => {
      const url = `https://ku.gamersky.com/release/pc_${k}/`;
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": UA, Referer: "https://ku.gamersky.com/" },
          cache: "no-store",
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) return [] as ReleaseGame[];
        const html = await res.text();
        return parseMonth(html);
      } catch {
        return [] as ReleaseGame[];
      }
    }),
  );

  const games = results.flat();
  games.sort((a, b) => a.releaseTs - b.releaseTs);

  cache = { at: Date.now(), games };
  return games;
}

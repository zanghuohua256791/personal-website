export type GameSource = "ali213" | "gamersky";

export interface ReleaseGame {
  id: string;
  title: string;
  titleEn: string;
  releaseDate: string; // 原始展示文本，如 "2026-11-17" 或 "2026年12月"
  releaseTs: number; // 解析后的时间戳，用于排序/筛选；无法解析为 Infinity
  platform: string;
  genre: string;
  publisher: string;
  intro: string;
  imageUrl: string;
  detailUrl: string;
  score: string | null;
  languages: string[];
  sources: GameSource[]; // 来自哪些源（去重后可能多个）
}

/**
 * 把各种日期文本解析成可比较的时间戳。
 * 支持：
 *   - "2026-11-17"          （游民星空 ISO 格式）
 *   - "2026年12月31日"      （游侠网中文，带日）
 *   - "2026年12月"          （仅到月，按当月 1 日处理）
 *   - "2026年11月"          （同上）
 * 解析失败返回 Infinity，排在最后。
 */
export function parseReleaseTs(dateStr: string): number {
  if (!dateStr) return Infinity;
  const iso = dateStr.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  }
  const cn = dateStr.match(/(\d{4})年(\d{1,2})月(?:(\d{1,2})日)?/);
  if (cn) {
    return new Date(Number(cn[1]), Number(cn[2]) - 1, cn[3] ? Number(cn[3]) : 1).getTime();
  }
  return Infinity;
}

/**
 * 把两个同源游戏记录合并（用于跨源去重时取长补短）。
 * 优先保留非空字段，sources 取并集，releaseTs 取有效值。
 */
export function mergeReleaseGame(a: ReleaseGame, b: ReleaseGame): ReleaseGame {
  const sources = Array.from(new Set([...a.sources, ...b.sources])) as GameSource[];
  return {
    id: a.id,
    title: a.title,
    titleEn: a.titleEn || b.titleEn,
    releaseDate: a.releaseDate || b.releaseDate,
    releaseTs: a.releaseTs === Infinity ? b.releaseTs : a.releaseTs,
    platform: a.platform || b.platform,
    genre: a.genre || b.genre,
    publisher: a.publisher || b.publisher,
    intro: a.intro || b.intro,
    imageUrl: a.imageUrl || b.imageUrl,
    detailUrl: a.detailUrl || b.detailUrl,
    score: a.score ?? b.score,
    languages: a.languages.length ? a.languages : b.languages,
    sources,
  };
}

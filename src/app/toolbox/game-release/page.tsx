"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Input, message } from "antd";
import { ArrowLeft, ExternalLink, RefreshCw, Search } from "lucide-react";
import type { ReleaseGame, GameSource } from "@/lib/release-game";

const SOURCE_LABEL: Record<GameSource, string> = {
  ali213: "游侠网",
  gamersky: "游民星空",
};

type SourceFilter = "all" | GameSource;

const WINDOW_OPTIONS: { key: string; label: string; days: number | null }[] = [
  { key: "30", label: "30 天", days: 30 },
  { key: "90", label: "90 天", days: 90 },
  { key: "180", label: "180 天", days: 180 },
  { key: "365", label: "1 年", days: 365 },
  { key: "all", label: "全部", days: null },
];

const PAGE_SIZE = 60;

const CJK_RE = /[一-龥]/;

/**
 * 大作权重：游侠网「即将上市大作」列表本身就是精选大作（+1000），
 * 有评分的游戏再按分数加权，信息完整（有简介）的轻微加权。
 * 用于「大作优先」排序时把重磅游戏浮到前面。
 */
function gameWeight(g: ReleaseGame): number {
  let w = 0;
  if (g.sources.includes("ali213")) w += 1000;
  if (g.score) w += parseFloat(g.score) * 50;
  if (g.intro) w += 10;
  return w;
}

export default function GameReleasePage() {
  const [games, setGames] = useState<ReleaseGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [windowKey, setWindowKey] = useState<string>("30");
  const [onlyChinese, setOnlyChinese] = useState(false);
  const [onlyScored, setOnlyScored] = useState(false);
  const [featuredFirst, setFeaturedFirst] = useState(true);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [sources, setSources] = useState<Record<string, boolean>>({});

  const load = async (showTip = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/upcoming-games");
      const data = await res.json();
      if (data.success && Array.isArray(data.items)) {
        setGames(data.items);
        setSources(data.sources || {});
        setVisible(PAGE_SIZE);
        if (showTip) message.success(`已刷新，共 ${data.items.length} 款`);
        if (data.items.length === 0) {
          setError("两个数据源都未返回数据，可能是网络不通或页面结构变化。可稍后重试。");
        }
      } else {
        setError(data.error || "获取失败，接口可能不可用");
      }
    } catch {
      setError("网络错误，无法连接数据源");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const opt = WINDOW_OPTIONS.find((w) => w.key === windowKey);
    const now = Date.now();
    const upper = opt && opt.days !== null ? now + opt.days * 86400000 : Infinity;
    const list = games.filter((g) => {
      if (source !== "all" && !g.sources.includes(source)) return false;
      if (g.releaseTs < now - 86400000 || g.releaseTs > upper) return false;
      if (onlyChinese && !CJK_RE.test(g.title)) return false;
      if (onlyScored && !g.score) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.titleEn.toLowerCase().includes(q) ||
        g.genre.toLowerCase().includes(q) ||
        g.publisher.toLowerCase().includes(q)
      );
    });
    if (featuredFirst) {
      list.sort((a, b) => gameWeight(b) - gameWeight(a) || a.releaseTs - b.releaseTs);
    }
    return list;
  }, [games, query, source, windowKey, onlyChinese, onlyScored, featuredFirst]);

  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-6">
      <Link
        href="/toolbox"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
      >
        <ArrowLeft className="h-4 w-4" />
        返回工具箱
      </Link>

      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-[#1A1A1A]">游戏发售表</h1>
          <p className="mt-1 text-lg text-gray-500">
            多源合并 · 游侠网大作 + 游民星空发售表
          </p>
        </div>
        <Button
          icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
          onClick={() => load(true)}
          disabled={loading}
        >
          刷新
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索游戏名 / 类型 / 发行商..."
            className="pl-10"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(["all", "ali213", "gamersky"] as SourceFilter[]).map((s) => (
            <button
              key={s}
              onClick={() => setSource(s)}
              className={`rounded-full px-3 py-1 text-sm transition-colors ${
                source === s
                  ? "bg-[#1A1A1A] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {s === "all" ? "全部" : SOURCE_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {WINDOW_OPTIONS.map((w) => (
            <button
              key={w.key}
              onClick={() => {
                setWindowKey(w.key);
                setVisible(PAGE_SIZE);
              }}
              className={`rounded-full px-3 py-1 text-sm transition-colors ${
                windowKey === w.key
                  ? "bg-[#1A1A1A] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={featuredFirst}
            onChange={(e) => setFeaturedFirst(e.target.checked)}
            className="h-4 w-4 accent-[#1A1A1A]"
          />
          大作优先
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={onlyChinese}
            onChange={(e) => {
              setOnlyChinese(e.target.checked);
              setVisible(PAGE_SIZE);
            }}
            className="h-4 w-4 accent-[#1A1A1A]"
          />
          仅中文
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={onlyScored}
            onChange={(e) => {
              setOnlyScored(e.target.checked);
              setVisible(PAGE_SIZE);
            }}
            className="h-4 w-4 accent-[#1A1A1A]"
          />
          仅有评分
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400">
        <span>满足筛选 {filtered.length} 款，已显示前 {shown.length} 款</span>
        <span className="flex items-center gap-1">
          数据源：
          {(["ali213", "gamersky"] as GameSource[]).map((s) => (
            <span
              key={s}
              className={sources[s] ? "text-emerald-600" : "text-rose-500"}
              title={sources[s] ? "可用" : "不可用"}
            >
              {SOURCE_LABEL[s]}
              {sources[s] ? "●" : "○"}
            </span>
          ))}
        </span>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-[#1A1A1A]" />
        </div>
      ) : error ? (
        <div className="py-16 text-center">
          <p className="text-gray-400">{error}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-gray-400">没有匹配的游戏</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((g) => (
            <div
              key={g.id}
              className="group overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md"
            >
              <div className="aspect-[16/9] overflow-hidden bg-gray-100">
                {g.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={g.imageUrl}
                    alt={g.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-3xl">🎮</div>
                )}
              </div>
              <div className="space-y-1.5 p-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-tight text-[#1A1A1A]">{g.title}</h3>
                  <a href={g.detailUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 flex-shrink-0 text-gray-300 hover:text-gray-500" />
                  </a>
                </div>
                {g.titleEn && (
                  <p className="truncate text-xs uppercase tracking-wide text-gray-400">
                    {g.titleEn}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="font-medium text-gray-700">{g.releaseDate || "待定"}</span>
                  {g.platform && (
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
                      {g.platform}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-xs text-gray-400">
                  {g.genre && <span>{g.genre}</span>}
                  {g.publisher && <span>· {g.publisher}</span>}
                  {g.score && <span className="text-amber-500">★ {g.score}</span>}
                </div>
                {g.intro && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-gray-400">{g.intro}</p>
                )}
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {g.sources.map((s) => (
                    <span
                      key={s}
                      className="rounded bg-[#1A1A1A]/5 px-1.5 py-0.5 text-[10px] text-gray-500"
                    >
                      {SOURCE_LABEL[s]}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
          </div>

          {visible < filtered.length && (
            <div className="flex justify-center pt-4">
              <Button onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                加载更多（剩余 {filtered.length - visible} 款）
              </Button>
            </div>
          )}
        </>
      )}

      <p className="pt-2 text-center text-xs text-gray-400">
        数据来源：
        <a
          href="https://3g.ali213.net/yxk/list/9.html"
          target="_blank"
          rel="noopener noreferrer"
          className="text-gray-500 underline hover:text-gray-700"
        >
          游侠网游戏库
        </a>
        {" · "}
        <a
          href="https://ku.gamersky.com/release/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-gray-500 underline hover:text-gray-700"
        >
          游民星空发售表
        </a>
      </p>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { GameTransaction } from "@/lib/game-transactions";

type Group = { key: string; label: string; buy: number; sell: number; net: number };

const fmt = (v: number) => `¥${v.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`;

function makeGroups(records: GameTransaction[], mode: "month" | "year"): Group[] {
  const map = new Map<string, Group>();
  records.forEach((r) => {
    const key = mode === "month" ? r.transaction_date.slice(0, 7) : r.transaction_date.slice(0, 4);
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: mode === "month" ? `${key.slice(0, 4)}年${key.slice(5)}月` : `${key}年`,
        buy: 0,
        sell: 0,
        net: 0,
      });
    }
    const g = map.get(key)!;
    if (r.type === "buy") g.buy += r.amount;
    else g.sell += r.amount;
    g.net += r.type === "buy" ? r.amount : -r.amount;
  });
  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export default function GameLedgerChart({ records }: { records: GameTransaction[] }) {
  const [mode, setMode] = useState<"month" | "year">("month");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const groups = useMemo(() => makeGroups(records, mode), [records, mode]);

  const bar = useMemo(() => {
    if (groups.length === 0) return null;
    const w = 760;
    const h = 240;
    const padL = 56;
    const padR = 16;
    const padT = 16;
    const padB = 36;
    const max = Math.max(...groups.map((g) => Math.max(g.buy, g.sell)), 1) * 1.15;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const step = plotW / groups.length;
    const barW = Math.min(24, step * 0.35);
    const y = (v: number) => padT + (1 - v / max) * plotH;
    const ticks = Array.from({ length: 5 }, (_, i) => {
      const val = (max * i) / 4;
      return { val, py: y(val) };
    });
    return { w, h, padL, padR, padT, padB, plotW, plotH, step, barW, y, ticks };
  }, [groups]);

  const line = useMemo(() => {
    if (groups.length === 0) return null;
    const w = 760;
    const h = 200;
    const padL = 56;
    const padR = 16;
    const padT = 16;
    const padB = 36;
    let cum = 0;
    const values = groups.map((g) => (cum += g.net));
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    const span = max - min || 1;
    const padSpan = span * 0.12;
    const lo = min - padSpan;
    const hi = max + padSpan;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const x = (i: number) => padL + (i / Math.max(1, groups.length - 1)) * plotW;
    const y = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;
    const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    const ticks = Array.from({ length: 5 }, (_, i) => {
      const val = lo + ((hi - lo) * i) / 4;
      return { val, py: y(val) };
    });
    return { w, h, padL, padR, padT, plotW, plotH, x, y, values, points, ticks };
  }, [groups]);

  // 每个 label 至少需要约 44px 水平空间，按可用宽度决定隔几个画一个
  const labelEvery = bar ? Math.max(1, Math.ceil(44 / bar.step)) : 1;
  const showLabel = (i: number) =>
    i % labelEvery === 0 || i === groups.length - 1 || hoverIndex === i;

  const hovered = hoverIndex !== null ? groups[hoverIndex] : null;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="flex items-center gap-1">
          {(["month", "year"] as const).map((m) => (
            <button
              key={m}
              onClick={() => { setMode(m); setHoverIndex(null); }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                mode === m ? "bg-[#1A1A1A] text-white" : "bg-gray-100 text-gray-500 hover:bg-gray-200"
              }`}
            >
              {m === "month" ? "按月" : "按年"}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-400">暂无收支数据</p>
      ) : (
        <>
          <div className="relative">
            <svg viewBox={`0 0 ${bar!.w} ${bar!.h}`} className="w-full" preserveAspectRatio="xMidYMid meet">
              {bar!.ticks.map((t, i) => (
                <g key={i}>
                  <line x1={bar!.padL} y1={t.py} x2={bar!.w - bar!.padR} y2={t.py} stroke="#e5e7eb" strokeWidth="1" />
                  <text x={bar!.padL - 8} y={t.py + 4} textAnchor="end" fontSize="11" fill="#9ca3af">
                    {fmt(t.val)}
                  </text>
                </g>
              ))}
              {groups.map((g, i) => {
                const cx = bar!.padL + bar!.step * i + bar!.step / 2;
                const bh = (g.buy / (bar!.ticks[4].val || 1)) * bar!.plotH;
                const sh = (g.sell / (bar!.ticks[4].val || 1)) * bar!.plotH;
                return (
                  <g key={g.key}>
                    <rect x={cx - bar!.barW - 1} y={bar!.y(g.buy)} width={bar!.barW} height={Math.max(0, bh)} fill="#1A1A1A" rx="2" />
                    <rect x={cx + 1} y={bar!.y(g.sell)} width={bar!.barW} height={Math.max(0, sh)} fill="#10b981" rx="2" />
                    {showLabel(i) && (
                      <text
                        x={cx}
                        y={bar!.h - 12}
                        textAnchor="middle"
                        fontSize="10"
                        fill={hoverIndex === i ? "#1A1A1A" : "#9ca3af"}
                        fontWeight={hoverIndex === i ? 600 : 400}
                      >
                        {mode === "month" ? g.key.slice(2) : g.key}
                      </text>
                    )}
                    <rect
                      x={cx - bar!.step / 2}
                      y={bar!.padT}
                      width={bar!.step}
                      height={bar!.plotH}
                      fill="transparent"
                      onMouseEnter={() => setHoverIndex(i)}
                      onMouseLeave={() => setHoverIndex(null)}
                    />
                  </g>
                );
              })}
            </svg>
            {hovered && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-black/85 px-3 py-2 text-xs text-white shadow-lg"
                style={{
                  left: `${((bar!.padL + bar!.step * hoverIndex + bar!.step / 2) / bar!.w) * 100}%`,
                  top: "0%",
                  transform: "translate(-50%, -10%)",
                }}
              >
                <div className="font-medium">{hovered.label}</div>
                <div>买入 {fmt(hovered.buy)} · 卖出 {fmt(hovered.sell)}</div>
                <div className={hovered.net >= 0 ? "text-rose-300" : "text-emerald-300"}>
                  净 {hovered.net >= 0 ? "支出" : "回收"} {fmt(Math.abs(hovered.net))}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <p className="mb-1 text-sm font-medium text-gray-600">累计净投入</p>
            <svg viewBox={`0 0 ${line!.w} ${line!.h}`} className="w-full" preserveAspectRatio="xMidYMid meet">
              {line!.ticks.map((t, i) => (
                <g key={i}>
                  <line x1={line!.padL} y1={t.py} x2={line!.w - line!.padR} y2={t.py} stroke="#e5e7eb" strokeWidth="1" />
                  <text x={line!.padL - 8} y={t.py + 4} textAnchor="end" fontSize="11" fill="#9ca3af">
                    {fmt(t.val)}
                  </text>
                </g>
              ))}
              <polyline points={line!.points} fill="none" stroke="#1A1A1A" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {groups.map((g, i) => (
                <g key={g.key}>
                  <circle cx={line!.x(i)} cy={line!.y(line!.values[i])} r="3" fill="#fff" stroke="#1A1A1A" strokeWidth="2" />
                  {showLabel(i) && (
                    <text x={line!.x(i)} y={line!.h - 10} textAnchor="middle" fontSize="10" fill="#9ca3af">
                      {mode === "month" ? g.key.slice(2) : g.key}
                    </text>
                  )}
                  <rect
                    x={line!.x(i) - line!.plotW / groups.length / 2}
                    y={line!.padT}
                    width={line!.plotW / groups.length}
                    height={line!.plotH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIndex(i)}
                    onMouseLeave={() => setHoverIndex(null)}
                  />
                </g>
              ))}
            </svg>
            {hovered && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-black/85 px-3 py-2 text-xs text-white shadow-lg"
                style={{
                  left: `${(line!.x(hoverIndex) / line!.w) * 100}%`,
                  top: `${(line!.y(line!.values[hoverIndex]) / line!.h) * 100}%`,
                  transform: "translate(-50%, -120%)",
                }}
              >
                <div className="font-medium">{hovered.label}</div>
                <div>累计净投入 {fmt(line!.values[hoverIndex])}</div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-400">
            <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#1A1A1A]" />买入支出</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />卖出收入</span>
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, DatePicker, Input, InputNumber, Modal, message } from "antd";
import dayjs, { Dayjs } from "dayjs";
import { ArrowLeft, Plus, Trash2, TrendingDown } from "lucide-react";
import type { WeightRecord } from "@/lib/types";

type RangeKey = "all" | "30" | "90" | "365";

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "30", label: "近30天" },
  { key: "90", label: "近90天" },
  { key: "365", label: "近一年" },
];

export default function WeightPage() {
  const [records, setRecords] = useState<WeightRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [weight, setWeight] = useState<number | null>(null);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [range, setRange] = useState<RangeKey>("all");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const load = useCallback(() => {
    fetch("/api/weights")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setRecords(data);
        } else if (data?.error) {
          message.error(data.error);
        }
      })
      .catch(() => message.error("加载失败"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addRecord = async () => {
    if (!weight || weight <= 0) {
      message.warning("请输入有效的体重");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/weights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight,
          recorded_at: date.format("YYYY-MM-DD"),
          note: note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        message.error(data.error || "保存失败");
        return;
      }
      message.success("已记录");
      setModalOpen(false);
      setWeight(null);
      setNote("");
      setDate(dayjs());
      load();
    } catch {
      message.error("保存失败");
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (id: string) => {
    try {
      const res = await fetch("/api/weights", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        message.error("删除失败");
        return;
      }
      setRecords((prev) => prev.filter((r) => r.id !== id));
      message.success("已删除");
    } catch {
      message.error("删除失败");
    }
  };

  const stats = useMemo(() => {
    if (records.length === 0) return null;
    const weights = records.map((r) => r.weight);
    const min = Math.min(...weights);
    const max = Math.max(...weights);
    const latest = records[records.length - 1].weight;
    const first = records[0].weight;
    const change = latest - first;
    return { min, max, latest, change };
  }, [records]);

  const visibleRecords = useMemo(() => {
    if (range === "all") return records;
    const days = Number(range);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return records.filter((r) => new Date(r.recorded_at).getTime() >= cutoff);
  }, [records, range]);

  const chart = useMemo(() => {
    if (visibleRecords.length < 2) return null;
    const w = 760;
    const h = 280;
    const padL = 52;
    const padR = 16;
    const padT = 16;
    const padB = 36;

    const weights = visibleRecords.map((r) => r.weight);
    let min = Math.min(...weights);
    let max = Math.max(...weights);
    const rawRange = max - min || 1;
    // 上下各留 10% 余量，避免曲线贴边
    min = min - rawRange * 0.15;
    max = max + rawRange * 0.15;
    const span = max - min;

    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const x = (i: number) =>
      padL + (i / (visibleRecords.length - 1)) * plotW;
    const y = (v: number) => padT + ((max - v) / span) * plotH;

    // Y 轴刻度：取 4 个整数刻度
    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const val = min + (span * i) / tickCount;
      return { val, py: y(val) };
    });

    // X 轴标签：抽最多 6 个日期
    const n = visibleRecords.length;
    const xLabelStep = Math.ceil(n / 6);
    const xLabels = visibleRecords
      .map((r, i) => ({ r, i }))
      .filter(({ i }) => i % xLabelStep === 0 || i === n - 1);

    const points = visibleRecords
      .map((r, i) => `${x(i)},${y(r.weight)}`)
      .join(" ");

    return { w, h, padL, padT, x, y, yTicks, xLabels, points, n };
  }, [visibleRecords]);

  const hovered = hoverIndex !== null ? visibleRecords[hoverIndex] : null;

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
          <h1 className="text-4xl font-bold tracking-tight text-[#1A1A1A]">体重记录</h1>
          <p className="mt-1 text-lg text-gray-500">记录每日体重，追踪变化趋势</p>
        </div>
        <Button type="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
          记录体重
        </Button>
      </div>

      {stats && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">当前体重</p>
            <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
              {stats.latest.toFixed(1)} <span className="text-sm font-normal text-gray-400">kg</span>
            </p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">历史最低</p>
            <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
              {stats.min.toFixed(1)} <span className="text-sm font-normal text-gray-400">kg</span>
            </p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">历史最高</p>
            <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
              {stats.max.toFixed(1)} <span className="text-sm font-normal text-gray-400">kg</span>
            </p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">累计变化</p>
            <p
              className={`mt-1 flex items-center gap-1 text-2xl font-bold ${
                stats.change <= 0 ? "text-green-600" : "text-red-500"
              }`}
            >
              <TrendingDown className={`h-5 w-5 ${stats.change > 0 ? "rotate-180" : ""}`} />
              {stats.change > 0 ? "+" : ""}
              {stats.change.toFixed(1)}
              <span className="text-sm font-normal text-gray-400">kg</span>
            </p>
          </Card>
        </div>
      )}

      {chart && (
        <Card className="shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium text-gray-600">趋势</p>
            <div className="flex items-center gap-1">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setRange(opt.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    range === opt.key
                      ? "bg-[#1A1A1A] text-white"
                      : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <svg
              viewBox={`0 0 ${chart.w} ${chart.h}`}
              className="w-full"
              preserveAspectRatio="xMidYMid meet"
            >
              {/* 横向网格线 + Y 轴刻度 */}
              {chart.yTicks.map((t, i) => (
                <g key={i}>
                  <line
                    x1={chart.padL}
                    y1={t.py}
                    x2={chart.w - 16}
                    y2={t.py}
                    stroke="#e5e7eb"
                    strokeWidth="1"
                  />
                  <text
                    x={chart.padL - 8}
                    y={t.py + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#9ca3af"
                  >
                    {t.val.toFixed(1)}
                  </text>
                </g>
              ))}

              {/* 折线 */}
              <polyline
                points={chart.points}
                fill="none"
                stroke="#1A1A1A"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* 面积填充 */}
              {chart.points && (
                <polygon
                  points={`${chart.padL},${chart.h - 36} ${chart.points} ${chart.x(
                    chart.n - 1
                  )},${chart.h - 36}`}
                  fill="#1A1A1A"
                  opacity="0.04"
                />
              )}

              {/* 数据点 */}
              {visibleRecords.map((r, i) => (
                <circle
                  key={r.id}
                  cx={chart.x(i)}
                  cy={chart.y(r.weight)}
                  r={hoverIndex === i ? 5 : 3.5}
                  fill={hoverIndex === i ? "#1A1A1A" : "#fff"}
                  stroke="#1A1A1A"
                  strokeWidth="2"
                />
              ))}

              {/* X 轴日期标签 */}
              {chart.xLabels.map(({ r, i }) => (
                <text
                  key={r.id}
                  x={chart.x(i)}
                  y={chart.h - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#9ca3af"
                >
                  {r.recorded_at?.slice(5, 10)}
                </text>
              ))}

              {/* 悬停透明捕获区 */}
              {visibleRecords.map((r, i) => {
                const half = i === 0 || i === chart.n - 1 ? 0 : (chart.x(i + 1) - chart.x(i)) / 2;
                const left = i === 0 ? chart.padL : chart.x(i) - half;
                const right = i === chart.n - 1 ? chart.w - 16 : chart.x(i) + half;
                return (
                  <rect
                    key={`hit-${r.id}`}
                    x={left}
                    y={chart.padT}
                    width={right - left}
                    height={chart.h - chart.padT - 36}
                    fill="transparent"
                    onMouseEnter={() => setHoverIndex(i)}
                    onMouseLeave={() => setHoverIndex(null)}
                  />
                );
              })}
            </svg>

            {/* 悬停 tooltip */}
            {hovered && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg bg-black/85 px-3 py-2 text-xs text-white shadow-lg"
                style={{
                  left: `${(chart.x(hoverIndex) / chart.w) * 100}%`,
                  top: `${(chart.y(hovered.weight) / chart.h) * 100}%`,
                  transform: "translate(-50%, -120%)",
                }}
              >
                <div className="font-medium">{hovered.recorded_at?.slice(0, 10)}</div>
                <div className="text-lg font-bold">{hovered.weight.toFixed(1)} kg</div>
                {hovered.note && (
                  <div className="text-gray-300">{hovered.note}</div>
                )}
              </div>
            )}

            {/* 悬停竖线 */}
            {hoverIndex !== null && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-gray-300"
                style={{ left: `${(chart.x(hoverIndex) / chart.w) * 100}%` }}
              />
            )}
          </div>
        </Card>
      )}

      <Card className="shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-[#1A1A1A]" />
          </div>
        ) : records.length === 0 ? (
          <div className="py-16 text-center text-gray-400">
            还没有体重记录，点击右上角「记录体重」开始
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {[...records].reverse().map((r) => (
              <div key={r.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-400">{r.recorded_at?.slice(0, 10)}</span>
                  <span className="text-lg font-semibold text-[#1A1A1A]">
                    {r.weight.toFixed(1)} kg
                  </span>
                  {r.note && <span className="text-sm text-gray-400">{r.note}</span>}
                </div>
                <button
                  onClick={() => deleteRecord(r.id)}
                  className="text-gray-300 transition-colors hover:text-red-500"
                  aria-label="删除"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        title="记录体重"
        open={modalOpen}
        onOk={addRecord}
        onCancel={() => setModalOpen(false)}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
      >
        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">体重（kg）</label>
            <InputNumber
              className="w-full"
              min={1}
              max={500}
              step={0.1}
              value={weight}
              onChange={setWeight}
              placeholder="如 65.5"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">日期</label>
            <DatePicker
              className="w-full"
              value={date}
              onChange={(d) => d && setDate(d)}
              allowClear={false}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">备注（可选）</label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="如 今天没吃晚饭"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

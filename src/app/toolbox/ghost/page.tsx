"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Button,
  Card,
  Divider,
  InputNumber,
  Radio,
  Select,
  message,
} from "antd";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crosshair,
  Ghost,
  Info,
  MapPin,
  RotateCcw,
  Ruler,
} from "lucide-react";
import { getDirectionHint, getGhostCorners, type GhostCorner } from "@/lib/ghost";
import {
  DEFAULT_MAP_ID,
  GHOST_MAPS,
  calibrateFromPoints,
  getGhostMap,
  isValidMapCoordinate,
  type MapCalibration,
} from "@/lib/ghost-maps";
import GhostMapView, { type MapPick } from "@/components/ghost/GhostMapView";

const RADIUS_OPTIONS = [
  { label: "±50（推荐）", value: 50 },
  { label: "±60", value: 60 },
  { label: "±70", value: 70 },
];

const RADIUS_STORAGE_KEY = "ghost-tool-radius";
const MAP_STORAGE_KEY = "ghost-tool-map";
const CALIBRATION_STORAGE_KEY = "ghost-tool-calibration";
const HISTORY_STORAGE_KEY = "ghost-tool-history";
const HISTORY_LIMIT = 8;

interface HistoryEntry {
  mapId: string;
  x: number;
  y: number;
  at: number;
}

interface CalibrationDraft {
  ax: number | null;
  ay: number | null;
  bx: number | null;
  by: number | null;
  a: { px: number; py: number } | null;
  b: { px: number; py: number } | null;
  picking: "a" | "b" | null;
}

const EMPTY_DRAFT: CalibrationDraft = {
  ax: null,
  ay: null,
  bx: null,
  by: null,
  a: null,
  b: null,
  picking: null,
};

export default function GhostToolPage() {
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID);
  const [radius, setRadius] = useState(50);

  const [coordX, setCoordX] = useState<number | null>(null);
  const [coordY, setCoordY] = useState<number | null>(null);

  const [submitted, setSubmitted] = useState<{ x: number; y: number } | null>(null);

  const [calibrations, setCalibrations] = useState<Record<string, MapCalibration>>({});
  const [showCalibration, setShowCalibration] = useState(false);
  const [draft, setDraft] = useState<CalibrationDraft>(EMPTY_DRAFT);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const resultRef = useRef<HTMLDivElement | null>(null);

  const map = getGhostMap(mapId);
  const calibration = calibrations[mapId] ?? null;
  const isCalibrated = Boolean(calibrations[mapId]);

  /* ---------- 本地存储 ---------- */

  useEffect(() => {
    const savedRadius = Number(window.localStorage.getItem(RADIUS_STORAGE_KEY));
    if (RADIUS_OPTIONS.some((opt) => opt.value === savedRadius)) {
      setRadius(savedRadius);
    }

    const savedMap = window.localStorage.getItem(MAP_STORAGE_KEY);
    if (savedMap && GHOST_MAPS.some((item) => item.id === savedMap)) {
      setMapId(savedMap);
    }

    try {
      const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, MapCalibration>;
        if (parsed && typeof parsed === "object") setCalibrations(parsed);
      }
    } catch {
      // 存储损坏时忽略，回退到默认换算
    }

    try {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as HistoryEntry[];
        if (Array.isArray(parsed)) {
          setHistory(
            parsed
              .filter(
                (item) =>
                  item &&
                  typeof item.mapId === "string" &&
                  Number.isFinite(item.x) &&
                  Number.isFinite(item.y)
              )
              .slice(0, HISTORY_LIMIT)
          );
        }
      }
    } catch {
      // 历史记录损坏时直接忽略
    }
  }, []);

  const handleMapChange = (value: string) => {
    setMapId(value);
    setSubmitted(null);
    setDraft(EMPTY_DRAFT);
    window.localStorage.setItem(MAP_STORAGE_KEY, value);
  };

  const handleRadiusChange = (value: number) => {
    setRadius(value);
    window.localStorage.setItem(RADIUS_STORAGE_KEY, String(value));
  };

  const saveCalibration = (value: MapCalibration) => {
    setCalibrations((prev) => {
      const next = { ...prev, [mapId]: value };
      window.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const resetCalibration = () => {
    setCalibrations((prev) => {
      const next = { ...prev };
      delete next[mapId];
      window.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    setDraft(EMPTY_DRAFT);
    message.success("已恢复默认换算");
  };

  /* ---------- 历史记录 ---------- */

  const pushHistory = useCallback((nextMapId: string, x: number, y: number) => {
    setHistory((prev) => {
      const rest = prev.filter(
        (item) => !(item.mapId === nextMapId && item.x === x && item.y === y)
      );
      const next = [{ mapId: nextMapId, x, y, at: Date.now() }, ...rest].slice(
        0,
        HISTORY_LIMIT
      );
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const applyHistory = (entry: HistoryEntry) => {
    const targetMap = getGhostMap(entry.mapId);
    setMapId(targetMap.id);
    window.localStorage.setItem(MAP_STORAGE_KEY, targetMap.id);
    setCoordX(entry.x);
    setCoordY(entry.y);
    setSubmitted({ x: entry.x, y: entry.y });
    setDraft(EMPTY_DRAFT);
    pushHistory(targetMap.id, entry.x, entry.y);
  };

  const clearHistory = () => {
    setHistory([]);
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  };

  /* ---------- 生成 ---------- */

  const generate = () => {
    if (!isValidMapCoordinate(map, coordX, coordY)) {
      message.warning(`请输入 0 - ${map.maxX} 范围内的有效坐标`);
      return;
    }
    const x = Math.round(coordX as number);
    const y = Math.round(coordY as number);
    setSubmitted({ x, y });
    pushHistory(mapId, x, y);
  };

  /** 输入框里按回车直接确认，方向键可微调坐标（InputNumber 自带） */
  const handleEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      generate();
    }
  };

  useEffect(() => {
    if (submitted) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [submitted]);

  const reset = () => {
    setCoordX(null);
    setCoordY(null);
    setSubmitted(null);
    setDraft(EMPTY_DRAFT);
  };

  /* ---------- 地图点击 ---------- */

  const handleMapPick = (pick: MapPick) => {
    if (draft.picking === "a" || draft.picking === "b") {
      const key = draft.picking;
      setDraft((prev) => ({
        ...prev,
        [key]: { px: pick.px, py: pick.py },
        picking: null,
      }));
      return;
    }

    const x = Math.round(pick.x);
    const y = Math.round(pick.y);
    if (!isValidMapCoordinate(map, x, y)) {
      message.warning("点击位置超出该地图坐标范围");
      return;
    }
    setCoordX(x);
    setCoordY(y);
    // 点地图就是「选好了目标」，直接出标记，不用再点确认
    setSubmitted({ x, y });
  };

  const startPicking = (key: "a" | "b") => {
    const x = key === "a" ? draft.ax : draft.bx;
    const y = key === "a" ? draft.ay : draft.by;
    if (!isValidMapCoordinate(map, x, y)) {
      message.warning("先填写这个点的游戏坐标");
      return;
    }
    setDraft((prev) => ({ ...prev, picking: key }));
  };

  useEffect(() => {
    if (!draft.a || !draft.b) return;
    if (draft.ax === null || draft.ay === null || draft.bx === null || draft.by === null) return;

    const result = calibrateFromPoints(
      { ...draft.a, x: draft.ax, y: draft.ay },
      { ...draft.b, x: draft.bx, y: draft.by }
    );

    if (!result) {
      message.error("两个点的坐标差太小，换两个相距更远的点");
      return;
    }

    saveCalibration(result);
    setDraft(EMPTY_DRAFT);
    setShowCalibration(false);
    message.success("校准完成，标记已对齐");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.a, draft.b]);

  /* ---------- 复制 ---------- */

  const copyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success("已复制");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (ok) message.success("已复制");
      else message.error("复制失败，请手动复制");
    }
  }, []);

  const corners: GhostCorner[] = submitted
    ? getGhostCorners(submitted.x, submitted.y, radius, {
        minX: 0,
        minY: 0,
        maxX: map.maxX,
        maxY: map.maxY,
      })
    : [];
  const hint = submitted ? getDirectionHint(submitted.x, submitted.y) : null;

  const mapOptions = ["城镇", "野外"].map((group) => ({
    label: group,
    options: GHOST_MAPS.filter((item) => item.group === group).map((item) => ({
      label: item.name,
      value: item.id,
    })),
  }));

  const calibrationMarks = [
    draft.a ? { ...draft.a, label: "A" } : null,
    draft.b ? { ...draft.b, label: "B" } : null,
  ].filter((item): item is { px: number; py: number; label: string } => item !== null);

  return (
    <div className="space-y-6">
      <Link
        href="/toolbox"
        className="inline-flex items-center gap-1 text-sm font-medium text-gray-400 transition-colors hover:text-[#1A1A1A]"
      >
        <ArrowLeft className="h-4 w-4" />
        返回工具箱
      </Link>

      <div className="flex items-center gap-3">
        <Ghost className="h-8 w-8 text-accent-500" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[#1A1A1A]">梦幻捉鬼</h1>
          <p className="text-sm text-gray-500">
            选择地点，输入任务面板坐标，在地图上标出候选出鬼位置
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl bg-accent-50 px-4 py-3 text-sm text-accent-700">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
        <p>
          本工具仅根据坐标规律辅助计算候选位置，不涉及自动操作、内存读写或任何外挂行为。偏移半径为经验值，非官方数据。
        </p>
      </div>

      <Card className="shadow-sm ring-1 ring-black/5">
        <div className="space-y-5">
          <div className="space-y-2">
            <label className="text-sm font-medium text-[#1A1A1A]">地点</label>
            <Select
              value={mapId}
              onChange={handleMapChange}
              options={mapOptions}
              showSearch
              optionFilterProp="label"
              className="w-full sm:w-64"
              placeholder="选择地图"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[#1A1A1A]">
              目标坐标（任务面板显示）
            </label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <span className="text-xs text-gray-400">X 坐标</span>
                <InputNumber
                  min={0}
                  max={map.maxX}
                  precision={0}
                  placeholder="如 233"
                  value={coordX}
                  onChange={(value) => setCoordX(value)}
                  onKeyDown={handleEnter}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <span className="text-xs text-gray-400">Y 坐标</span>
                <InputNumber
                  min={0}
                  max={map.maxY}
                  precision={0}
                  placeholder="如 123"
                  value={coordY}
                  onChange={(value) => setCoordY(value)}
                  onKeyDown={handleEnter}
                  className="w-full"
                />
              </div>
            </div>
            <p className="text-xs text-gray-400">
              回车确认，方向键 ±1 微调；也可以直接点下面的地图取点。
            </p>
          </div>

          {history.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-xs font-medium text-gray-400">
                  <Clock className="h-3 w-3" />
                  最近查询
                </span>
                <button
                  type="button"
                  onClick={clearHistory}
                  className="text-xs text-gray-300 transition-colors hover:text-gray-500"
                >
                  清空
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.map((entry) => (
                  <button
                    key={`${entry.mapId}-${entry.x}-${entry.y}`}
                    type="button"
                    onClick={() => applyHistory(entry)}
                    className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-200"
                  >
                    {getGhostMap(entry.mapId).name}{" "}
                    <span className="font-mono tabular-nums">
                      {entry.x},{entry.y}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <Divider className="!my-4" />

          <div className="space-y-2">
            <label className="text-sm font-medium text-[#1A1A1A]">偏移半径</label>
            <Radio.Group
              value={radius}
              onChange={(event) => handleRadiusChange(event.target.value as number)}
              options={RADIUS_OPTIONS}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="primary" onClick={generate} className="flex-1">
              确认并查看地图
            </Button>
            <Button icon={<RotateCcw className="h-4 w-4" />} onClick={reset}>
              重置
            </Button>
          </div>
        </div>
      </Card>

      <div ref={resultRef}>
        <Card className="shadow-sm ring-1 ring-black/5" aria-live="polite">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-accent-500" />
                <span className="text-sm font-medium text-[#1A1A1A]">
                  {map.name}
                  {submitted ? ` · 目标坐标 (${submitted.x}, ${submitted.y})` : " · 未选择坐标"}
                </span>
                {isCalibrated && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-600">
                    已校准
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  size="small"
                  icon={<Ruler className="h-3 w-3" />}
                  onClick={() => setShowCalibration((prev) => !prev)}
                >
                  {showCalibration ? "收起校准" : "校准地图"}
                </Button>
                {submitted && (
                  <Button
                    size="small"
                    icon={<Copy className="h-3 w-3" />}
                    onClick={() => copyText(`${submitted.x},${submitted.y}`)}
                  >
                    复制
                  </Button>
                )}
              </div>
            </div>

            <GhostMapView
              map={map}
              calibration={calibration}
              target={submitted}
              radius={radius}
              interactive
              calibrationMarks={calibrationMarks}
              onPick={handleMapPick}
            />

            {showCalibration && (
              <div className="space-y-3 rounded-xl bg-gray-50 p-4">
                <div className="flex items-start gap-2 text-xs text-gray-500">
                  <Crosshair className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  <span>
                    底图和游戏坐标不是天然对齐的。在地图上找两个你能确定坐标的位置（比如传送点、NPC
                    脚下），填上它们的游戏坐标，再点「在地图上点选」点到对应位置，就能把标记校准到准确位置。每个地图只需校准一次，结果保存在本机。
                  </span>
                </div>

                {(["a", "b"] as const).map((key) => {
                  const isPicking = draft.picking === key;
                  const picked = key === "a" ? draft.a : draft.b;
                  const x = key === "a" ? draft.ax : draft.bx;
                  const y = key === "a" ? draft.ay : draft.by;
                  return (
                    <div key={key} className="flex flex-wrap items-center gap-2">
                      <span className="w-14 text-xs font-medium text-gray-500">
                        点 {key.toUpperCase()}
                      </span>
                      <InputNumber
                        min={0}
                        max={map.maxX}
                        precision={0}
                        placeholder="X"
                        value={x}
                        onChange={(value) =>
                          setDraft((prev) => ({
                            ...prev,
                            [key === "a" ? "ax" : "bx"]: value,
                          }))
                        }
                        className="!w-24"
                      />
                      <InputNumber
                        min={0}
                        max={map.maxY}
                        precision={0}
                        placeholder="Y"
                        value={y}
                        onChange={(value) =>
                          setDraft((prev) => ({
                            ...prev,
                            [key === "a" ? "ay" : "by"]: value,
                          }))
                        }
                        className="!w-24"
                      />
                      <Button
                        size="small"
                        type={isPicking ? "primary" : "default"}
                        icon={
                          picked ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Crosshair className="h-3 w-3" />
                          )
                        }
                        onClick={() => startPicking(key)}
                      >
                        {picked ? "已点选，可重选" : isPicking ? "请点击地图" : "在地图上点选"}
                      </Button>
                    </div>
                  );
                })}

                <div className="flex gap-2 pt-1">
                  <Button size="small" onClick={resetCalibration}>
                    恢复默认换算
                  </Button>
                  <Button size="small" onClick={() => setDraft(EMPTY_DRAFT)}>
                    清空取点
                  </Button>
                </div>
              </div>
            )}

            {submitted && (
              <>
                <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
                  鬼可能出现在以目标坐标为基准、半径 ±{radius} 格的范围内。
                  {hint && (
                    <span className="ml-1 font-medium text-accent-600">建议{hint}。</span>
                  )}
                </div>

                <div className="space-y-2">
                  <span className="text-sm font-medium text-[#1A1A1A]">四个高概率角点</span>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {corners.map((corner) => (
                      <button
                        key={corner.label}
                        onClick={() => copyText(`${corner.x},${corner.y}`)}
                        className="group rounded-xl bg-white p-4 text-left shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md"
                      >
                        <div className="text-xs text-gray-400">{corner.label}</div>
                        <div className="mt-1 font-mono text-sm font-medium text-[#1A1A1A]">
                          {corner.x}, {corner.y}
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-xs text-gray-300 group-hover:text-accent-500">
                          <Copy className="h-3 w-3" />
                          点击复制
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

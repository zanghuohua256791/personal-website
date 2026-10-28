"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageOff, Crosshair, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import {
  coordToPixel,
  pixelToCoord,
  type GhostMapDef,
  type MapCalibration,
} from "@/lib/ghost-maps";
import { getGhostCorners, type GhostCorner } from "@/lib/ghost";

export interface MapPick {
  px: number;
  py: number;
  x: number;
  y: number;
}

interface GhostMapViewProps {
  map: GhostMapDef;
  /** 用户校准结果；为空时按「底图刚好覆盖整张地图」推导 */
  calibration?: MapCalibration | null;
  /** 目标坐标，null 时不画标记 */
  target: { x: number; y: number } | null;
  /** 偏移半径（格） */
  radius: number;
  /** 是否允许点击取点 */
  interactive?: boolean;
  /** 校准过程中已拾取的点，用于显示 */
  calibrationMarks?: { px: number; py: number; label: string }[];
  onPick?: (pick: MapPick) => void;
}

interface ViewState {
  k: number;
  tx: number;
  ty: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
/** 指针移动超过这个距离就当作平移，不再触发取点 */
const DRAG_THRESHOLD = 4;

const CORNER_STYLES = [
  "bg-sky-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-violet-500",
];

const IDENTITY_VIEW: ViewState = { k: 1, tx: 0, ty: 0 };

/** 缩放后把视图限制在图片范围内，避免拖飞 */
function clampView(view: ViewState, width: number, height: number): ViewState {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k));
  const tx = Math.min(0, Math.max(width - width * k, view.tx));
  const ty = Math.min(0, Math.max(height - height * k, view.ty));
  return { k, tx, ty };
}

interface Gesture {
  mode: "pan" | "pinch";
  startTx: number;
  startTy: number;
  startK: number;
  /** 单指起始位置（相对容器） */
  originX: number;
  originY: number;
  /** 双指起始间距 */
  startDist: number;
  /** 双指起始中点 */
  midX: number;
  midY: number;
  moved: boolean;
}

export default function GhostMapView({
  map,
  calibration,
  target,
  radius,
  interactive = false,
  calibrationMarks = [],
  onPick,
}: GhostMapViewProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [size, setSize] = useState({ w: map.imageWidth, h: map.imageHeight });
  const [imageBroken, setImageBroken] = useState(false);

  /* 视图状态以 ref 为准，state 只负责触发渲染 —— 指针事件里读 state 会拿到旧值 */
  const viewRef = useRef<ViewState>(IDENTITY_VIEW);
  const [view, setView] = useState<ViewState>(IDENTITY_VIEW);

  const updateView = useCallback((next: ViewState) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<Gesture | null>(null);

  useEffect(() => {
    setImageBroken(false);
    setSize({ w: map.imageWidth, h: map.imageHeight });
    updateView(IDENTITY_VIEW);
  }, [map.id, map.imageWidth, map.imageHeight, updateView]);

  /**
   * 服务端直出的 <img> 会在 hydration 之前就 404，此时 onError 还没挂上，
   * 所以挂载后要主动检查一次加载结果。
   */
  useEffect(() => {
    const check = () => {
      const img = imgRef.current;
      if (!img || !img.complete) return false;
      if (img.naturalWidth === 0) {
        setImageBroken(true);
      } else {
        setSize({ w: img.naturalWidth, h: img.naturalHeight });
      }
      return true;
    };

    if (check()) return;

    const timer = window.setInterval(() => {
      if (check()) window.clearInterval(timer);
    }, 300);
    const stop = window.setTimeout(() => window.clearInterval(timer), 6000);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [map.id, map.image]);

  const toPixel = useCallback(
    (x: number, y: number) => {
      if (imageBroken) {
        return {
          px: (x / Math.max(map.maxX, 1)) * size.w,
          py: (y / Math.max(map.maxY, 1)) * size.h,
        };
      }
      const cal = calibration ?? {
        originX: 0,
        originY: 0,
        scaleX: size.w / Math.max(map.maxX, 1),
        scaleY: size.h / Math.max(map.maxY, 1),
      };
      return coordToPixel(cal, x, y);
    },
    [calibration, imageBroken, map.maxX, map.maxY, size.h, size.w]
  );

  const fromPixel = useCallback(
    (px: number, py: number) => {
      if (imageBroken) {
        return {
          x: (px / size.w) * Math.max(map.maxX, 1),
          y: (py / size.h) * Math.max(map.maxY, 1),
        };
      }
      const cal = calibration ?? {
        originX: 0,
        originY: 0,
        scaleX: size.w / Math.max(map.maxX, 1),
        scaleY: size.h / Math.max(map.maxY, 1),
      };
      return pixelToCoord(cal, px, py);
    },
    [calibration, imageBroken, map.maxX, map.maxY, size.h, size.w]
  );

  /* ---------- 缩放 ---------- */

  /** 以容器内某点为锚点缩放，锚点下的地图内容保持不动 */
  const zoomAt = useCallback(
    (factor: number, anchorX: number, anchorY: number) => {
      const rect = boxRef.current?.getBoundingClientRect();
      if (!rect) return;
      const current = viewRef.current;
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.k * factor));
      if (k === current.k) return;
      const ratio = k / current.k;
      updateView(
        clampView(
          {
            k,
            tx: anchorX - (anchorX - current.tx) * ratio,
            ty: anchorY - (anchorY - current.ty) * ratio,
          },
          rect.width,
          rect.height
        )
      );
    },
    [updateView]
  );

  const zoomByButton = (factor: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(factor, rect.width / 2, rect.height / 2);
  };

  /* 滚轮缩放要 preventDefault，React 的 onWheel 是 passive 的，只能挂原生监听 */
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(
        Math.exp(-event.deltaY * 0.0015),
        event.clientX - rect.left,
        event.clientY - rect.top
      );
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [zoomAt]);

  /* ---------- 拖动 / 双指缩放 / 取点 ---------- */

  const localPoint = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, rect };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const local = localPoint(event);
    if (!local) return;
    pointersRef.current.set(event.pointerId, { x: local.x, y: local.y });
    event.currentTarget.setPointerCapture(event.pointerId);

    const current = viewRef.current;
    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: "pan",
        startTx: current.tx,
        startTy: current.ty,
        startK: current.k,
        originX: local.x,
        originY: local.y,
        startDist: 0,
        midX: local.x,
        midY: local.y,
        moved: false,
      };
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      gestureRef.current = {
        mode: "pinch",
        startTx: current.tx,
        startTy: current.ty,
        startK: current.k,
        originX: 0,
        originY: 0,
        startDist: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1,
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
        moved: true,
      };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    const local = localPoint(event);
    if (!local) return;
    pointersRef.current.set(event.pointerId, { x: local.x, y: local.y });

    const gesture = gestureRef.current;
    if (!gesture) return;

    if (gesture.mode === "pinch" && pointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
      const k = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, gesture.startK * (dist / gesture.startDist))
      );
      const ratio = k / gesture.startK;
      updateView(
        clampView(
          {
            k,
            tx: gesture.midX - (gesture.midX - gesture.startTx) * ratio,
            ty: gesture.midY - (gesture.midY - gesture.startTy) * ratio,
          },
          local.rect.width,
          local.rect.height
        )
      );
      return;
    }

    const dx = local.x - gesture.originX;
    const dy = local.y - gesture.originY;
    if (!gesture.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      gesture.moved = true;
    }
    updateView(
      clampView(
        {
          k: gesture.startK,
          tx: gesture.startTx + dx,
          ty: gesture.startTy + dy,
        },
        local.rect.width,
        local.rect.height
      )
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    const local = localPoint(event);
    const wasTracked = pointersRef.current.delete(event.pointerId);

    if (wasTracked && gesture && gesture.mode === "pan" && !gesture.moved) {
      if (interactive && onPick && local) {
        const current = viewRef.current;
        const px = ((local.x - current.tx) / current.k / local.rect.width) * size.w;
        const py = ((local.y - current.ty) / current.k / local.rect.height) * size.h;
        const coord = fromPixel(px, py);
        onPick({ px, py, x: coord.x, y: coord.y });
      }
    }

    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      return;
    }
    // 双指松开一根后继续用剩下的手指平移，且不再触发取点
    if (pointersRef.current.size === 1 && gesture) {
      const [rest] = Array.from(pointersRef.current.values());
      const current = viewRef.current;
      gestureRef.current = {
        ...gesture,
        mode: "pan",
        originX: rest.x,
        originY: rest.y,
        startTx: current.tx,
        startTy: current.ty,
        startK: current.k,
        moved: true,
      };
    }
  };

  const percent = (value: number, total: number) =>
    `${Math.max(0, Math.min(100, (value / Math.max(total, 1)) * 100))}%`;

  const corners: GhostCorner[] = target
    ? getGhostCorners(target.x, target.y, radius, {
        minX: 0,
        minY: 0,
        maxX: map.maxX,
        maxY: map.maxY,
      })
    : [];

  const radiusBox = (() => {
    if (!target) return null;
    const left = Math.max(0, target.x - radius);
    const top = Math.max(0, target.y - radius);
    const right = Math.min(map.maxX, target.x + radius);
    const bottom = Math.min(map.maxY, target.y + radius);
    const a = toPixel(left, top);
    const b = toPixel(right, bottom);
    return {
      left: percent(Math.min(a.px, b.px), size.w),
      top: percent(Math.min(a.py, b.py), size.h),
      width: percent(Math.abs(b.px - a.px), size.w),
      height: percent(Math.abs(b.py - a.py), size.h),
    };
  })();

  const targetPoint = target ? toPixel(target.x, target.y) : null;
  const counterScale = 1 / view.k;
  const zoomed = view.k > 1.001;

  return (
    <div className="space-y-2">
      <div
        ref={boxRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full select-none overflow-hidden rounded-xl bg-gray-100 ring-1 ring-black/5 ${
          interactive ? "cursor-crosshair" : "cursor-grab"
        }`}
        style={{
          aspectRatio: `${size.w} / ${size.h}`,
          touchAction: "none",
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})`,
            transformOrigin: "0 0",
            willChange: "transform",
          }}
        >
          {imageBroken ? (
            <GridFallback map={map} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              src={map.image}
              alt={`${map.name}地图`}
              draggable={false}
              className="block h-full w-full select-none"
              onLoad={(event) => {
                const img = event.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setSize({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              onError={() => setImageBroken(true)}
            />
          )}

          {radiusBox && (
            <div
              className="pointer-events-none absolute rounded-md border-dashed border-rose-400/80 bg-rose-400/10"
              style={{ ...radiusBox, borderWidth: `${2 / view.k}px` }}
            />
          )}

          {corners.map((corner, index) => {
            const point = toPixel(corner.x, corner.y);
            return (
              <Marker
                key={corner.label}
                left={percent(point.px, size.w)}
                top={percent(point.py, size.h)}
                scale={counterScale}
              >
                <div className="flex items-center gap-1">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                      CORNER_STYLES[index % CORNER_STYLES.length]
                    }`}
                  />
                  <span className="whitespace-nowrap rounded bg-white/85 px-1 text-[10px] font-medium text-gray-600">
                    {corner.label}
                  </span>
                </div>
              </Marker>
            );
          })}

          {target && targetPoint && (
            <Marker
              left={percent(targetPoint.px, size.w)}
              top={percent(targetPoint.py, size.h)}
              scale={counterScale}
            >
              <div className="relative flex flex-col items-center">
                <span className="absolute h-6 w-6 animate-ping rounded-full bg-rose-500/40" />
                <span className="h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white" />
                <span className="mt-1 whitespace-nowrap rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  {target.x}, {target.y}
                </span>
              </div>
            </Marker>
          )}

          {calibrationMarks.map((mark) => (
            <Marker
              key={mark.label}
              left={percent(mark.px, size.w)}
              top={percent(mark.py, size.h)}
              scale={counterScale}
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white ring-2 ring-white">
                {mark.label}
              </div>
            </Marker>
          ))}
        </div>

        {/* 缩放控件 */}
        <div
          className="absolute right-2 top-2 flex flex-col gap-1 rounded-lg bg-white/90 p-1 shadow-sm ring-1 ring-black/5 backdrop-blur"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-label="放大"
            onClick={() => zoomByButton(1.5)}
            disabled={view.k >= MAX_ZOOM - 1e-6}
            className="flex h-9 w-9 items-center justify-center rounded text-gray-600 transition-colors hover:bg-gray-100 disabled:opacity-30 sm:h-7 sm:w-7"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="text-center text-[10px] font-medium tabular-nums text-gray-400">
            {view.k.toFixed(1)}×
          </span>
          <button
            type="button"
            aria-label="缩小"
            onClick={() => zoomByButton(1 / 1.5)}
            disabled={view.k <= MIN_ZOOM + 1e-6}
            className="flex h-9 w-9 items-center justify-center rounded text-gray-600 transition-colors hover:bg-gray-100 disabled:opacity-30 sm:h-7 sm:w-7"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="重置视图"
            onClick={() => updateView(IDENTITY_VIEW)}
            disabled={!zoomed}
            className="flex h-9 w-9 items-center justify-center rounded text-gray-600 transition-colors hover:bg-gray-100 disabled:opacity-30 sm:h-7 sm:w-7"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {interactive && !zoomed && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1 text-xs text-white">
            <Crosshair className="mr-1 inline h-3 w-3" />
            点击取点 · 滚轮/双指缩放 · 拖动平移
          </div>
        )}
      </div>

      {imageBroken && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          <ImageOff className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>
            还没有「{map.name}」的底图，当前显示的是坐标网格图。把游戏内截图放到{" "}
            <code className="rounded bg-white/70 px-1">{map.image}</code>{" "}
            即可自动切换为真实地图（建议整张地图截图，尺寸不限）。
          </span>
        </div>
      )}
    </div>
  );
}

/** 地图标记：定位点跟随缩放，图标本身保持原始大小 */
function Marker({
  left,
  top,
  scale,
  children,
}: {
  left: string;
  top: string;
  scale: number;
  children: React.ReactNode;
}) {
  return (
    <div
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left, top }}
    >
      <div style={{ transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}

/** 底图缺失时的降级视图：按坐标范围画网格 */
function GridFallback({ map }: { map: GhostMapDef }) {
  const stepX = map.maxX > 500 ? 100 : 50;
  const stepY = map.maxY > 500 ? 100 : 50;
  const verticals: number[] = [];
  const horizontals: number[] = [];

  for (let x = stepX; x < map.maxX; x += stepX) verticals.push(x);
  for (let y = stepY; y < map.maxY; y += stepY) horizontals.push(y);

  return (
    <svg
      viewBox={`0 0 ${map.maxX} ${map.maxY}`}
      preserveAspectRatio="none"
      className="block h-full w-full"
      aria-label={`${map.name}坐标网格`}
    >
      <rect x={0} y={0} width={map.maxX} height={map.maxY} fill="#F7F7F5" />
      {verticals.map((x) => (
        <line
          key={`v-${x}`}
          x1={x}
          y1={0}
          x2={x}
          y2={map.maxY}
          stroke="#E2E2DE"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {horizontals.map((y) => (
        <line
          key={`h-${y}`}
          x1={0}
          y1={y}
          x2={map.maxX}
          y2={y}
          stroke="#E2E2DE"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <rect
        x={0}
        y={0}
        width={map.maxX}
        height={map.maxY}
        fill="none"
        stroke="#CFCFC9"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

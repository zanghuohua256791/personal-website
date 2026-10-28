/**
 * @file 梦幻西游抓鬼坐标计算（纯算法，无浏览器依赖，可单测）
 * @author RoccoLiang
 * @date 2026-10-23
 */

export interface GhostCorner {
  x: number;
  y: number;
  label: string;
}

/** 四个高概率出鬼角点的偏移方向（游戏坐标原点在左上，X 向右、Y 向下递增） */
const CORNER_DEFS: { label: string; dx: number; dy: number }[] = [
  { label: "左上", dx: -1, dy: -1 },
  { label: "右上", dx: 1, dy: -1 },
  { label: "左下", dx: -1, dy: 1 },
  { label: "右下", dx: 1, dy: 1 },
];

/** 梦幻西游地图坐标有效上限（各地图不同，取常见最大值） */
export const MAX_COORDINATE = 999;

/** 坐标推断的阈值：小于下限值时真实坐标更小，大于上限值时真实坐标更大（经验值） */
const DIRECTION_LOW = 50;
const DIRECTION_HIGH = 150;

/** 坐标范围 */
export interface CoordinateBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 将坐标限制在有效范围内 */
function clampCoordinate(value: number, min = 0, max = MAX_COORDINATE): number {
  return Math.min(max, Math.max(min, value));
}

/** 校验坐标是否在有效范围内 */
export function isValidCoordinate(
  value: number | null | undefined
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_COORDINATE
  );
}

/**
 * 计算四个高概率出鬼角点（以目标坐标为基准，偏移 radius 格）
 * 结果已限制在有效坐标范围内
 * @param x 目标坐标 X
 * @param y 目标坐标 Y
 * @param radius 偏移半径（格）
 * @param bounds 所在地图的坐标范围，缺省为 0 - MAX_COORDINATE
 */
export function getGhostCorners(
  x: number,
  y: number,
  radius = 50,
  bounds?: CoordinateBounds
): GhostCorner[] {
  const minX = bounds?.minX ?? 0;
  const minY = bounds?.minY ?? 0;
  const maxX = bounds?.maxX ?? MAX_COORDINATE;
  const maxY = bounds?.maxY ?? MAX_COORDINATE;

  return CORNER_DEFS.map(({ label, dx, dy }) => ({
    x: clampCoordinate(x + dx * radius, minX, maxX),
    y: clampCoordinate(y + dy * radius, minY, maxY),
    label,
  }));
}

/**
 * 根据目标坐标推断搜索方向
 * 规律：坐标 < 50 时真实坐标更小（靠左上）；> 150 时真实坐标更大（靠右下）
 * @returns 方向提示文本，无法推断时返回 null
 */
export function getDirectionHint(x: number, y: number): string | null {
  const horizontal = x < DIRECTION_LOW ? "左" : x > DIRECTION_HIGH ? "右" : "";
  const vertical = y < DIRECTION_LOW ? "上" : y > DIRECTION_HIGH ? "下" : "";
  const direction = horizontal + vertical;
  if (!direction) return null;
  return `往${direction}方向找`;
}

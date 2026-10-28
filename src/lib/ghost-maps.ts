/**
 * @file 梦幻捉鬼地图配置与像素/游戏坐标换算
 * @author RoccoLiang
 * @date 2026-10-28
 *
 * 底图放在 public/maps/ 下，文件名与 GhostMapDef.image 一致。
 * 图片缺失时组件会自动降级为坐标网格图，不影响使用。
 */

/** 底图像素 → 游戏坐标的换算关系：coord = origin + pixel / scale */
export interface MapCalibration {
  /** 底图左上角 (0,0) 对应的游戏 X 坐标 */
  originX: number;
  /** 底图左上角 (0,0) 对应的游戏 Y 坐标 */
  originY: number;
  /** X 方向每格对应的像素数 */
  scaleX: number;
  /** Y 方向每格对应的像素数 */
  scaleY: number;
}

export interface GhostMapDef {
  id: string;
  name: string;
  group: string;
  /** 底图路径（public 目录下） */
  image: string;
  /** 底图名义尺寸，仅用于加载前的占位比例；加载后以图片真实尺寸为准 */
  imageWidth: number;
  imageHeight: number;
  /** 该地图游戏坐标上限，用于默认校准、网格回退与输入校验 */
  maxX: number;
  maxY: number;
}

export interface CalibrationPoint {
  px: number;
  py: number;
  x: number;
  y: number;
}

/**
 * 地图列表。
 * 注意：maxX / maxY 是占位值（统一 0-999），真实坐标范围请在拿到底图后用
 * 「校准地图」功能确定，校准结果会覆盖默认换算。
 */
export const GHOST_MAPS: GhostMapDef[] = [
  { id: "changan", name: "长安城", group: "城镇", image: "/maps/changan.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "jianye", name: "建邺城", group: "城镇", image: "/maps/jianye.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "aolaiguo", name: "傲来国", group: "城镇", image: "/maps/aolaiguo.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "changshoucun", name: "长寿村", group: "城镇", image: "/maps/changshoucun.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "zhuziguo", name: "朱紫国", group: "城镇", image: "/maps/zhuziguo.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "xiliang", name: "西梁女国", group: "城镇", image: "/maps/xiliang.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "baoxiang", name: "宝象国", group: "城镇", image: "/maps/baoxiang.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "nvercun", name: "女儿村", group: "城镇", image: "/maps/nvercun.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "datang", name: "大唐境内", group: "野外", image: "/maps/datang.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "jiangnan", name: "江南野外", group: "野外", image: "/maps/jiangnan.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "donghaiwan", name: "东海湾", group: "野外", image: "/maps/donghaiwan.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "beijuluzhou", name: "北俱芦洲", group: "野外", image: "/maps/beijuluzhou.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "changshoujiaowai", name: "长寿郊外", group: "野外", image: "/maps/changshoujiaowai.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
  { id: "datangjingwai", name: "大唐境外", group: "野外", image: "/maps/datangjingwai.jpg", imageWidth: 1600, imageHeight: 1200, maxX: 999, maxY: 999 },
];

export const DEFAULT_MAP_ID = GHOST_MAPS[0].id;

export function getGhostMap(id: string): GhostMapDef {
  return GHOST_MAPS.find((item) => item.id === id) ?? GHOST_MAPS[0];
}

/** 游戏坐标 → 底图像素 */
export function coordToPixel(
  calibration: MapCalibration,
  x: number,
  y: number
): { px: number; py: number } {
  return {
    px: (x - calibration.originX) * calibration.scaleX,
    py: (y - calibration.originY) * calibration.scaleY,
  };
}

/** 底图像素 → 游戏坐标（保留一位小数，由调用方决定取整） */
export function pixelToCoord(
  calibration: MapCalibration,
  px: number,
  py: number
): { x: number; y: number } {
  return {
    x: calibration.originX + px / calibration.scaleX,
    y: calibration.originY + py / calibration.scaleY,
  };
}

/**
 * 由两个已知点（像素 + 游戏坐标）反解换算关系。
 * 两点在 X、Y 方向都必须有足够区分度，否则返回 null。
 */
export function calibrateFromPoints(
  a: CalibrationPoint,
  b: CalibrationPoint
): MapCalibration | null {
  const dGameX = b.x - a.x;
  const dGameY = b.y - a.y;
  const dPixelX = b.px - a.px;
  const dPixelY = b.py - a.py;

  if (Math.abs(dGameX) < 1 || Math.abs(dGameY) < 1) return null;

  const scaleX = dPixelX / dGameX;
  const scaleY = dPixelY / dGameY;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return null;
  if (scaleX <= 0 || scaleY <= 0) return null;

  return {
    originX: a.x - a.px / scaleX,
    originY: a.y - a.py / scaleY,
    scaleX,
    scaleY,
  };
}

/** 校验坐标是否在该地图范围内 */
export function isValidMapCoordinate(
  map: GhostMapDef,
  x: number | null | undefined,
  y: number | null | undefined
): boolean {
  if (typeof x !== "number" || typeof y !== "number") return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return x >= 0 && x <= map.maxX && y >= 0 && y <= map.maxY;
}

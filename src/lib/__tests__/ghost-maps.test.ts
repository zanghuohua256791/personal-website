/**
 * @file 地图配置与坐标换算单测（node:test，零依赖）
 * 运行：npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MAP_ID,
  GHOST_MAPS,
  calibrateFromPoints,
  coordToPixel,
  getGhostMap,
  isValidMapCoordinate,
  pixelToCoord,
} from "../ghost-maps.ts";

test("GHOST_MAPS: id 唯一且都能查到", () => {
  const ids = GHOST_MAPS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.equal(getGhostMap(id).id, id);
  }
});

test("getGhostMap: 未知 id 回退到第一张图", () => {
  assert.equal(getGhostMap("not-exist").id, DEFAULT_MAP_ID);
});

test("coordToPixel / pixelToCoord: 互为逆运算", () => {
  const calibration = { originX: 50, originY: 20, scaleX: 2, scaleY: 3 };
  const pixel = coordToPixel(calibration, 150, 120);
  assert.deepEqual(pixel, { px: 200, py: 300 });
  const coord = pixelToCoord(calibration, pixel.px, pixel.py);
  assert.equal(coord.x, 150);
  assert.equal(coord.y, 120);
});

test("calibrateFromPoints: 由两点反解换算关系", () => {
  const result = calibrateFromPoints(
    { px: 100, py: 100, x: 100, y: 100 },
    { px: 300, py: 400, x: 200, y: 200 }
  );
  assert.ok(result);
  assert.equal(result.scaleX, 2);
  assert.equal(result.scaleY, 3);
  assert.equal(result.originX, 50);
  assert.ok(Math.abs(result.originY - (100 - 100 / 3)) < 1e-9);
});

test("calibrateFromPoints: 反解结果能还原原始两点", () => {
  const a = { px: 120, py: 900, x: 30, y: 300 };
  const b = { px: 1500, py: 40, x: 600, y: 20 };
  const calibration = calibrateFromPoints(a, b);
  assert.ok(calibration);
  const back = coordToPixel(calibration, a.x, a.y);
  assert.ok(Math.abs(back.px - a.px) < 1e-6);
  assert.ok(Math.abs(back.py - a.py) < 1e-6);
});

test("calibrateFromPoints: 坐标差不足时返回 null", () => {
  assert.equal(
    calibrateFromPoints({ px: 0, py: 0, x: 100, y: 100 }, { px: 100, py: 100, x: 100, y: 200 }),
    null
  );
  assert.equal(
    calibrateFromPoints({ px: 0, py: 0, x: 100, y: 100 }, { px: 100, py: 100, x: 200, y: 100 }),
    null
  );
});

test("calibrateFromPoints: 像素方向与坐标方向相反时返回 null", () => {
  assert.equal(
    calibrateFromPoints({ px: 500, py: 500, x: 100, y: 100 }, { px: 100, py: 100, x: 200, y: 200 }),
    null
  );
});

test("isValidMapCoordinate: 受地图范围限制", () => {
  const map = getGhostMap(DEFAULT_MAP_ID);
  assert.equal(isValidMapCoordinate(map, 0, 0), true);
  assert.equal(isValidMapCoordinate(map, map.maxX, map.maxY), true);
  assert.equal(isValidMapCoordinate(map, map.maxX + 1, 0), false);
  assert.equal(isValidMapCoordinate(map, 0, map.maxY + 1), false);
  assert.equal(isValidMapCoordinate(map, null, 0), false);
  assert.equal(isValidMapCoordinate(map, 0, Number.NaN), false);
});

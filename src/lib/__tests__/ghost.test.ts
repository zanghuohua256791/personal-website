/**
 * @file 抓鬼坐标算法单测（node:test，零依赖）
 * 运行：npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_COORDINATE,
  getDirectionHint,
  getGhostCorners,
  isValidCoordinate,
} from "../ghost.ts";

test("getGhostCorners: 默认半径 50 的四个角点", () => {
  const corners = getGhostCorners(500, 500);
  assert.deepEqual(
    corners.map((c) => [c.label, c.x, c.y]),
    [
      ["左上", 450, 450],
      ["右上", 550, 450],
      ["左下", 450, 550],
      ["右下", 550, 550],
    ]
  );
});

test("getGhostCorners: 半径 0 时四点重合于目标", () => {
  const corners = getGhostCorners(233, 123, 0);
  for (const corner of corners) {
    assert.equal(corner.x, 233);
    assert.equal(corner.y, 123);
  }
});

test("getGhostCorners: 按地图 bounds 夹紧，不越界", () => {
  const corners = getGhostCorners(10, 10, 50, { minX: 0, minY: 0, maxX: 100, maxY: 100 });
  assert.deepEqual(
    corners.map((c) => [c.x, c.y]),
    [
      [0, 0],
      [60, 0],
      [0, 60],
      [60, 60],
    ]
  );
});

test("getGhostCorners: 缺省 bounds 用 MAX_COORDINATE 夹紧", () => {
  const corners = getGhostCorners(990, 990, 50);
  assert.deepEqual(
    corners.map((c) => [c.x, c.y]),
    [
      [940, 940],
      [MAX_COORDINATE, 940],
      [940, MAX_COORDINATE],
      [MAX_COORDINATE, MAX_COORDINATE],
    ]
  );
});

test("getDirectionHint: 四个方向与中心区", () => {
  assert.equal(getDirectionHint(30, 30), "往左上方向找");
  assert.equal(getDirectionHint(200, 30), "往右上方向找");
  assert.equal(getDirectionHint(30, 200), "往左下方向找");
  assert.equal(getDirectionHint(200, 200), "往右下方向找");
  assert.equal(getDirectionHint(100, 100), null);
  assert.equal(getDirectionHint(30, 100), "往左方向找");
  assert.equal(getDirectionHint(100, 200), "往下方向找");
});

test("getDirectionHint: 阈值是开区间（50 和 150 本身不触发）", () => {
  assert.equal(getDirectionHint(50, 50), null);
  assert.equal(getDirectionHint(150, 150), null);
  assert.equal(getDirectionHint(49, 49), "往左上方向找");
  assert.equal(getDirectionHint(151, 151), "往右下方向找");
});

test("isValidCoordinate: 合法与非法值", () => {
  assert.equal(isValidCoordinate(0), true);
  assert.equal(isValidCoordinate(MAX_COORDINATE), true);
  assert.equal(isValidCoordinate(MAX_COORDINATE + 1), false);
  assert.equal(isValidCoordinate(-1), false);
  assert.equal(isValidCoordinate(null), false);
  assert.equal(isValidCoordinate(undefined), false);
  assert.equal(isValidCoordinate(Number.NaN), false);
  assert.equal(isValidCoordinate(Number.POSITIVE_INFINITY), false);
});

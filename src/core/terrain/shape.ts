import { isIsolated, twinPeaks } from "./classify.ts";
import type { TerrainType } from "./painters.ts";

/**
 * 轮廓整形：一串行数进去，按地貌类型整成"这种地貌该有的样子"出来。
 * 只看内容（行数、柱子的绝对序号、窗口宽度），不看屏幕位置 —— 滚动时结果不变。
 * 高度是数据的，形状是类型的：同一个窗口不论滚到哪里都是同一个轮廓。
 */

/**
 * 台地化（相邻高度取整）：和当前台地相差不到 step 行的柱子并入当前台地，
 * 相差达到 step 行才换台地。一行上下的抖动被抹平，轮廓只剩看得清的台阶。
 * 空柱把台地断开。从窗口的第一根柱子起算，所以结果不随滚动变。
 */
export function terrace(heights: readonly number[], step: number): number[] {
  let level = 0;
  return heights.map((h) => {
    if (h <= 0) {
      level = 0;
      return 0;
    }
    if (level <= 0 || Math.abs(h - level) >= step) level = h;
    return level;
  });
}

export interface ShapeOptions {
  /** heights[0] 的绝对柱序号：周期性的形状按它定相位。 */
  anchor: number;
  /** 窗口的完整宽度（柱数）。heights 可以比它短（最右的窗口还在进柱子）。 */
  slot: number;
  /** 建筑最多多少行。 */
  maxRows: number;
}

/** 台地的走向只看这一阵开头几根有分量的柱子。 */
const DIRECTION_COLUMNS = 5;

/** 矮地貌（灌木、花园）至少几行：再矮就只是一道颜色，认不出形状。 */
export const LOW_MIN_ROWS = 2;

const atLeast =
  (min: number) =>
  (h: number): number =>
    h <= 0 ? 0 : Math.max(min, h);

const median = (values: readonly number[]): number => {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return s[s.length >> 1] ?? 0;
};

/**
 * 把一个窗口的行数整成它的地貌类型的轮廓：
 *   灌木   起伏的绿篱：2 行一级的台地，至少 2 行
 *   排屋   2 行一级的台阶屋顶线
 *   工坊   锯齿：每 3 根柱子从台地升到台地 + 振幅再落回，相位按绝对柱序号
 *   宫殿   左右对称：镜像的两根柱子取较高的一根（按完整宽度找镜像）
 *   城堡   两端是角楼，中间是一段等高的城墙
 *   台地   一路向上的台阶（或一路向下）：偶数行一级，中间不断开
 *   高塔   孤零零一座尖塔：最高柱以外的柱子压到峰值的四成左右
 *   大桥   两座塔，其余柱子压到桥面高度
 *   风车   孤立的小峰保留，其余柱子压成两行高的田垄
 *   巨型   3 行一级的宽大板楼
 */
export function shapeHeights(
  type: TerrainType,
  heights: readonly number[],
  o: ShapeOptions,
): number[] {
  const n = heights.length;
  switch (type) {
    case "shrub":
      return terrace(heights, 2).map(atLeast(LOW_MIN_ROWS));
    case "rowhouses":
      return terrace(heights, 2);
    case "mega":
      return terrace(heights, 3);
    case "workshop": {
      const base = terrace(heights, 2);
      return base.map((h, i) => {
        if (h <= 0) return 0;
        const amp = Math.min(Math.max(2, Math.round(h * 0.35)), o.maxRows - h);
        const phase = (((o.anchor + i) % 3) + 3) % 3;
        return h + Math.round((amp * phase) / 2);
      });
    }
    case "terrace": {
      if (!heights.some((h) => h > 0)) return heights.slice();
      // 走向看开头几根有分量的柱子的相关系数：向上的台阶一路不降，向下一路不升
      let slope = 0;
      const sign: number[] = [];
      heights.forEach((h) => {
        if (h > 0 && sign.length < DIRECTION_COLUMNS) sign.push(h);
      });
      if (sign.length >= 3) {
        const mx = (sign.length - 1) / 2;
        const my = sign.reduce((a, b) => a + b, 0) / sign.length;
        let sxy = 0;
        let sxx = 0;
        let syy = 0;
        sign.forEach((v, i) => {
          sxy += (i - mx) * (v - my);
          sxx += (i - mx) ** 2;
          syy += (v - my) ** 2;
        });
        if (sxx > 0 && syy > 0) slope = sxy / Math.sqrt(sxx * syy);
      }
      const up = slope >= 0;
      const out = heights.slice();
      let prev = 0;
      heights.forEach((h, i) => {
        if (h <= 0) return;
        const v = up ? Math.max(h, prev) : prev > 0 ? Math.min(h, prev) : h;
        out[i] = v;
        prev = v;
      });
      // 偶数行一级
      return out.map((h) => (h <= 0 ? 0 : Math.max(2, Math.round(h / 2) * 2)));
    }
    case "palace": {
      const t = terrace(heights, 2);
      const out = t.slice();
      for (let i = 0; i < n; i++) {
        const j = o.slot - 1 - i;
        if (j >= n) continue;
        const a = t[i] ?? 0;
        const b = t[j] ?? 0;
        if (a > 0 && b > 0) out[i] = out[j] = Math.max(a, b);
      }
      return out;
    }
    case "castle": {
      const t = terrace(heights, 2);
      const out = t.slice();
      const first = t.findIndex((h) => h > 0);
      let last = -1;
      for (let i = n - 1; i >= 0; i--) {
        if ((t[i] ?? 0) > 0) {
          last = i;
          break;
        }
      }
      // 至少要 4 根柱子才摆得下"角楼 + 城墙 + 角楼"
      const top = Math.max(...t);
      if (first < 0 || last - first < 3 || top < 6) return t;
      const wall = Math.min(
        Math.max(3, median(t.slice(first + 1, last).filter((h) => h > 0))),
        top - 3,
      );
      for (let i = first + 1; i < last; i++) {
        if ((out[i] ?? 0) > 0) out[i] = Math.max(3, wall);
      }
      return out;
    }
    case "tower": {
      const peak = heights.indexOf(Math.max(...heights));
      const cap = Math.max(2, Math.round((heights[peak] ?? 0) * 0.4));
      return heights.map((h, i) => (i === peak ? h : Math.min(h, cap)));
    }
    case "bridge": {
      const pair = twinPeaks(heights);
      const hi = pair ? (heights[pair.i] ?? 0) : 0;
      const hj = pair ? (heights[pair.j] ?? 0) : 0;
      const low = Math.min(hi, hj);
      // 桥面：较矮那座塔的一半；比塔矮不了 4 行就不设桥面，其余柱子留空。
      // 有分量的柱子一律抬到桥面高度当桥墩，桥面才不是悬空的一条线。
      const deck = Math.min(Math.max(3, Math.round(low * 0.5)), low - 4);
      return heights.map((h, i) => {
        if (pair && (i === pair.i || i === pair.j)) {
          return Math.max(h, Math.round(Math.max(hi, hj) * 0.75));
        }
        return deck >= 3 && h > 0 ? deck : 0;
      });
    }
    case "windmill":
      return heights.map((h, i) => (isIsolated(heights, i) ? h : Math.min(h, 2)));
  }
}

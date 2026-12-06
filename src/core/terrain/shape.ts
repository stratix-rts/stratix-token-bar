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
 *   高塔   孤零零一座尖塔：最高柱以外的柱子压到峰值的四成左右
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
  }
}

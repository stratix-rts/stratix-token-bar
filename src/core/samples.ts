import type { Cluster } from "./render.ts";
import type { TerrainType } from "./terrain/painters.ts";
import { TERRAIN_TYPES } from "./terrain/painters.ts";

/**
 * 渲染测试与画廊用的"标准轮廓"：每种地貌一段典型高度序列（单位：行）。
 * 这只是形状样本，用于验证绘制；组件运行时永远不使用它 —— 没有数据源就是空草地。
 */
export const SAMPLE_HEIGHTS: Readonly<Record<TerrainType, readonly number[]>> = {
  shrub: [3, 0, 0, 2, 0, 4, 0, 3, 0, 2],
  garden: [2, 2, 2, 2, 2, 2, 2, 2],
  rowhouses: [8, 8, 8, 8, 8, 8, 8],
  workshop: [5, 8, 4, 7, 9, 5, 8, 6, 7],
  palace: [5, 6, 8, 10, 13, 17, 13, 10, 8, 6, 5],
  castle: [14, 14, 14, 5, 5, 5, 5, 5, 13, 13, 13],
  tower: [6, 6, 6, 6, 15, 6, 6, 6, 6, 6],
  mega: [15, 15, 15, 15, 15, 15, 15, 15, 15],
};

/** 八类地貌各一段，按需求映射表顺序排列。 */
export const SAMPLE_CLUSTERS: readonly Cluster[] = TERRAIN_TYPES.map((type) => ({
  type,
  heights: SAMPLE_HEIGHTS[type],
}));

/** 一条接近真实使用的长条：各类地貌交错出现，用于看整体节奏。 */
export const SHOWCASE_CLUSTERS: readonly Cluster[] = [
  { type: "garden", heights: [2, 2, 2, 2, 2, 2] },
  { type: "rowhouses", heights: [7, 7, 7, 7, 7, 7, 7, 7] },
  { type: "workshop", heights: [5, 8, 4, 7, 9, 5, 8, 6] },
  { type: "garden", heights: [2, 2, 2, 2] },
  { type: "palace", heights: [5, 6, 8, 10, 13, 17, 13, 10, 8, 6, 5] },
  { type: "shrub", heights: [3, 0, 0, 2, 0, 4, 0, 3] },
  { type: "rowhouses", heights: [9, 9, 9, 9, 9, 9] },
  { type: "tower", heights: [6, 6, 6, 6, 15, 6, 6, 6, 6] },
  { type: "workshop", heights: [7, 5, 9, 6, 8, 4, 7] },
  { type: "castle", heights: [14, 14, 14, 5, 5, 5, 5, 5, 13, 13, 13] },
  { type: "garden", heights: [2, 2, 2, 2, 2, 2, 2] },
  { type: "mega", heights: [15, 15, 15, 15, 15, 15, 15, 15, 15] },
  { type: "workshop", heights: [6, 9, 5, 8, 4, 7] },
];

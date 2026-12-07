import type { Cluster } from "./render.ts";
import type { TerrainType } from "./terrain/painters.ts";
import { TERRAIN_TYPES } from "./terrain/painters.ts";
import { STYLE_COUNT } from "./terrain/styles.ts";

/**
 * 渲染测试与画廊用的"标准轮廓"：每种地貌一段典型高度序列（单位：行）。
 * 这只是形状样本，用于验证绘制；组件运行时永远不使用它 —— 没有数据源就是空草地。
 */
export const SAMPLE_HEIGHTS: Readonly<Record<TerrainType, readonly number[]>> = {
  shrub: [2, 2, 3, 3, 4, 2, 2, 3, 3, 2],
  rowhouses: [8, 8, 8, 8, 8, 8, 8],
  workshop: [5, 8, 4, 7, 9, 5, 8, 6, 7],
  terrace: [2, 2, 4, 4, 6, 6, 8, 8, 10, 10, 12],
  palace: [5, 6, 8, 10, 13, 17, 13, 10, 8, 6, 5],
  castle: [14, 14, 14, 5, 5, 5, 5, 5, 13, 13, 13],
  bridge: [6, 6, 12, 0, 6, 6, 0, 6, 11, 6, 6],
  tower: [6, 6, 6, 6, 15, 6, 6, 6, 6, 6],
  windmill: [8, 1, 1, 7, 2, 1, 9, 1],
  mega: [15, 15, 15, 15, 15, 15, 15, 15, 15],
};

/** 十类地貌各一段排列（都是风格 0）。 */
export const SAMPLE_CLUSTERS: readonly Cluster[] = TERRAIN_TYPES.map((type) => ({
  type,
  heights: SAMPLE_HEIGHTS[type],
}));

/** 每类地貌的每种风格各一段：先按类型、再按风格排。 */
export const STYLE_CLUSTERS: readonly Cluster[] = TERRAIN_TYPES.flatMap((type) =>
  Array.from({ length: STYLE_COUNT }, (_, style) => ({
    type,
    heights: SAMPLE_HEIGHTS[type],
    style,
  })),
);

/** 一条接近真实使用的长条：各类地貌、各种风格交错出现，用于看整体节奏。 */
export const SHOWCASE_CLUSTERS: readonly Cluster[] = [
  { type: "shrub", heights: [2, 2, 3, 3, 2, 2], style: 0 },
  { type: "rowhouses", heights: [7, 7, 7, 7, 7, 7, 7, 7], style: 1 },
  { type: "workshop", heights: [5, 8, 4, 7, 9, 5, 8, 6], style: 2 },
  { type: "shrub", heights: [3, 2, 2, 3], style: 1 },
  { type: "palace", heights: [5, 6, 8, 10, 13, 17, 13, 10, 8, 6, 5], style: 0 },
  { type: "shrub", heights: [2, 3, 3, 4, 4, 3, 3, 2], style: 2 },
  { type: "terrace", heights: [2, 2, 4, 4, 6, 6, 8, 8, 10, 10, 12], style: 0 },
  { type: "rowhouses", heights: [9, 9, 9, 9, 9, 9], style: 2 },
  { type: "tower", heights: [6, 6, 6, 6, 15, 6, 6, 6, 6], style: 1 },
  { type: "windmill", heights: [8, 1, 1, 7, 2, 1, 9, 1], style: 0 },
  { type: "workshop", heights: [7, 5, 9, 6, 8, 4, 7], style: 1 },
  { type: "castle", heights: [14, 14, 14, 5, 5, 5, 5, 5, 13, 13, 13], style: 1 },
  { type: "shrub", heights: [2, 2, 2, 3, 3, 3, 2], style: 0 },
  { type: "bridge", heights: [6, 6, 12, 0, 6, 6, 0, 6, 11, 6, 6], style: 0 },
  { type: "mega", heights: [15, 15, 15, 15, 15, 15, 15, 15, 15], style: 1 },
  { type: "workshop", heights: [6, 9, 5, 8, 4, 7], style: 0 },
  { type: "palace", heights: [5, 6, 8, 10, 13, 17, 13, 10, 8, 6, 5], style: 1 },
  { type: "terrace", heights: [12, 10, 10, 8, 8, 6, 6, 4, 4, 2, 2], style: 2 },
  { type: "shrub", heights: [3, 3, 2, 2, 3, 3], style: 1 },
  { type: "windmill", heights: [8, 1, 1, 7, 2, 1, 9, 1], style: 1 },
  { type: "tower", heights: [6, 6, 6, 6, 15, 6, 6, 6, 6], style: 2 },
  { type: "castle", heights: [14, 14, 14, 5, 5, 5, 5, 5, 13, 13, 13], style: 2 },
  { type: "rowhouses", heights: [7, 7, 7, 7, 7, 7, 7, 7], style: 0 },
  { type: "bridge", heights: [6, 6, 12, 0, 6, 6, 0, 6, 11, 6, 6], style: 2 },
  { type: "mega", heights: [15, 15, 15, 15, 15, 15, 15, 15, 15], style: 2 },
  { type: "workshop", heights: [6, 9, 5, 8, 4, 7], style: 2 },
];

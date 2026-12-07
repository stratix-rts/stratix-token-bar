import type { TerrainType } from "./painters.ts";

/** 每类地貌有几种风格。 */
export const STYLE_COUNT = 3;

/** 每类地貌的风格名（下标即风格序号）。 */
export const STYLE_NAMES: Readonly<Record<TerrainType, readonly string[]>> = {
  shrub: ["花篱", "树丛", "田垄"],
  rowhouses: ["红顶排屋", "平顶公寓", "灰墙村舍"],
  workshop: ["锯齿屋顶", "烟囱厂房", "拱顶仓库"],
  terrace: ["石阶山城", "梯田", "吊脚楼"],
  palace: ["尖顶宫殿", "穹顶宫殿", "双塔宫殿"],
  castle: ["城垛城堡", "尖顶城堡", "要塞"],
  bridge: ["悬索桥", "石拱桥", "水坝"],
  tower: ["石塔", "灯塔", "观光塔"],
  windmill: ["风车", "小教堂", "谷仓"],
  mega: ["板楼", "玻璃幕墙", "阶梯巨构"],
};

/**
 * 一个窗口用哪种风格：按窗口序号轮换，相邻的窗口必然不是同一种。
 * 只看窗口序号（不看它滚到了哪里），所以同一个窗口滚动时风格不变。
 */
export function styleOfWindow(windowIndex: number): number {
  return ((windowIndex % STYLE_COUNT) + STYLE_COUNT) % STYLE_COUNT;
}

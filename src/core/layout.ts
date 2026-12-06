/** 版面常量：逻辑像素层面的一条地貌条有多高、地面在哪、一根时间柱多宽。 */
export interface Layout {
  /** 逻辑行数（标准落地 40 CSS px ÷ 像素单元 2 = 20 行）。 */
  rows: number;
  /** 土壤线所在行（建筑踩在它的上一行）。 */
  soilRow: number;
  /** 地面（草地）占多少行；其余在上面的行都是天空。 */
  groundRows: number;
  /** 建筑最多占多少行（含屋顶与尖顶）。 */
  maxRows: number;
  /** 一根时间柱的宽度（逻辑像素）。 */
  columnWidth: number;
  /** 群落之间空出的列数。 */
  clusterGap: number;
}

export const DEFAULT_LAYOUT: Layout = {
  rows: 20,
  soilRow: 19,
  groundRows: 6,
  maxRows: 17,
  columnWidth: 4,
  clusterGap: 1,
};

/** 建筑落地的最后一行。 */
export function groundRow(layout: Layout): number {
  return layout.soilRow - 1;
}

/** 地平线所在行：这一行及其以下是地面，上面是天空。 */
export function horizonRow(layout: Layout): number {
  return layout.rows - layout.groundRows;
}

/** 高 h 行的建筑的顶行。 */
export function topRow(layout: Layout, h: number): number {
  return groundRow(layout) - h + 1;
}

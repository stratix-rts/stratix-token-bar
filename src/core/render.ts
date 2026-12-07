import { PixelGrid } from "./grid.ts";
import { DEFAULT_LAYOUT, type Layout } from "./layout.ts";
import {
  PAINTERS,
  type Painter,
  type PaintOptions,
  paintGrass,
  type TerrainType,
} from "./terrain/painters.ts";

/** 一个建筑群落：类型 + 每根时间柱的行数（0 = 空柱）。 */
export interface Cluster {
  type: TerrainType;
  heights: readonly number[];
  /** 风格序号（见 terrain/styles.ts）。缺省 0。 */
  style?: number;
  /** heights[0] 的绝对柱序号：纹理按它排布。缺省时按群落在这串里的位置累计。 */
  anchor?: number;
}

export interface RenderContext {
  layout: Layout;
  opt: PaintOptions;
}

export function clusterWidth(cluster: Cluster, layout: Layout): number {
  return cluster.heights.length * layout.columnWidth;
}

export function clustersWidth(clusters: readonly Cluster[], layout: Layout): number {
  const columns = clusters.reduce((n, c) => n + c.heights.length, 0);
  const gaps = clusters.length > 1 ? (clusters.length - 1) * layout.clusterGap : 0;
  return (columns + gaps) * layout.columnWidth;
}

export function painterFor(type: TerrainType): Painter {
  return PAINTERS[type];
}

/** 从 x0 起依次画出一串群落，群落之间留空。返回画到的右边界。 */
export function paintClusters(
  g: PixelGrid,
  clusters: readonly Cluster[],
  x0: number,
  layout: Layout,
  opt: PaintOptions,
): number {
  let x = x0;
  let column = 0;
  clusters.forEach((c, i) => {
    if (i > 0) x += layout.clusterGap * layout.columnWidth;
    PAINTERS[c.type](g, x, c.heights, layout, opt, c.anchor ?? column, c.style ?? 0);
    x += clusterWidth(c, layout);
    column += c.heights.length;
  });
  return x;
}

/** 画一条完整的地貌条：天空 + 草地基底 + 从 x0 起的群落。 */
export function renderStrip(
  width: number,
  clusters: readonly Cluster[],
  ctx: RenderContext,
  x0 = 0,
): PixelGrid {
  const g = new PixelGrid(width, ctx.layout.rows);
  paintGrass(g, ctx.layout, ctx.opt);
  paintClusters(g, clusters, x0, ctx.layout, ctx.opt);
  return g;
}

export function defaultContext(): RenderContext {
  return { layout: DEFAULT_LAYOUT, opt: { night: false } };
}

import type { PixelGrid } from "./grid.ts";
import { DEFAULT_LAYOUT, type Layout } from "./layout.ts";
import type { Cluster } from "./render.ts";
import { classify, toRows } from "./terrain/classify.ts";
import { PAINTERS, type PaintOptions, paintGrass } from "./terrain/painters.ts";

/**
 * 时序数据流 → 一条地貌条。
 * 这是组件的数据模型：柱子按时间从右往左滚动，每 windowColumns 根柱判一次地貌类型，
 * 新柱子按动效令牌长高，归一化用的峰值会缓动衰减。它不碰 Canvas，也不认识颜色。
 */

/** 一根时间柱：这段时间窗里聚合后的 token 数，和它诞生的时间戳（ms）。 */
export interface StreamColumn {
  value: number;
  at: number;
}

/** 生长动效：时长 + 曲线。 */
export interface GrowStep {
  duration: number;
  ease: (t: number) => number;
}

export interface ViewOptions {
  /** 当前时间（ms）。 */
  now: number;
  /** 视窗宽度（逻辑像素）。最新的柱子从右边缘进来。 */
  width: number;
  /** 一根柱子代表多长时间（ms）。滚动速度 = 柱宽 ÷ 柱间隔。 */
  columnMs: number;
  /** 每多少根柱判一次地貌类型。窗口按柱子的序号对齐，滚动时不会漂。 */
  windowColumns: number;
  grow: GrowStep;
  /** 峰值的衰减时间常数（ms）：峰值离开视窗后按它慢慢降下来；0 表示不衰减。 */
  peakTau: number;
}

export interface PlacedCluster extends Cluster {
  /** 左边缘的逻辑像素 x。 */
  x: number;
}

export interface StreamView {
  clusters: readonly PlacedCluster[];
  /** 归一化用的峰值（视窗最大值，带缓动衰减）。 */
  peak: number;
  /** 视窗里最大的一根柱子（没有数据时是 undefined）。 */
  top: StreamColumn | undefined;
}

/** 把目标行数按生长进度换算成当前行数；进度满了就是目标值。 */
function growRows(target: number, age: number, grow: GrowStep): number {
  if (target <= 0) return 0;
  const t = Math.min(1, Math.max(0, age / Math.max(1, grow.duration)));
  if (t >= 1) return target;
  return Math.min(target, Math.round(target * grow.ease(t)));
}

export class TerrainStream {
  private columns: StreamColumn[] = [];
  private first = 0;
  private peakValue = 0;
  private peakAt = 0;
  private readonly maxRows: number;

  constructor(private readonly layout: Layout = DEFAULT_LAYOUT) {
    this.maxRows = layout.maxRows;
  }

  get count(): number {
    return this.columns.length;
  }

  /** 追加一根柱子。时间必须递增；value 是这段时间窗里的 token 总数。 */
  push(value: number, at: number): void {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`column value must be a non-negative finite number, got ${value}`);
    }
    const last = this.columns.at(-1);
    if (last && at <= last.at) {
      throw new RangeError(`columns must be pushed in time order: ${at} <= ${last.at}`);
    }
    this.columns.push({ value, at });
  }

  /** 丢掉某个时间点之前的柱子（已经滚出视窗的历史）。 */
  prune(before: number): void {
    let n = 0;
    while (n < this.columns.length && (this.columns[n]?.at ?? Infinity) < before) n++;
    if (n > 0) {
      this.columns.splice(0, n);
      this.first += n;
    }
  }

  clear(): void {
    this.columns = [];
    this.first = 0;
    this.peakValue = 0;
    this.peakAt = 0;
  }

  /** 算出某一时刻、某个宽度的视窗里要画的群落。纯计算，可以每帧调用。 */
  view(o: ViewOptions): StreamView {
    const { columnWidth } = this.layout;
    const pxPerMs = columnWidth / Math.max(1, o.columnMs);
    const xOf = (at: number): number => o.width - (o.now - at) * pxPerMs;

    // 峰值：视窗内的最大值；峰值滚出视窗后按时间常数缓动衰减
    let visibleMax = 0;
    let top: StreamColumn | undefined;
    for (const c of this.columns) {
      const x = xOf(c.at);
      if (x < 0 || x >= o.width) continue;
      if (c.value > visibleMax) {
        visibleMax = c.value;
        top = c;
      }
    }
    const decayed =
      o.peakTau > 0 ? this.peakValue * Math.exp(-(o.now - this.peakAt) / o.peakTau) : 0;
    const peak = Math.max(visibleMax, decayed);
    if (visibleMax >= decayed) {
      this.peakValue = visibleMax;
      this.peakAt = o.now;
    }

    const windows = new Map<number, StreamColumn[]>();
    this.columns.forEach((c, i) => {
      if (xOf(c.at) < -columnWidth) return;
      const k = Math.floor((this.first + i) / Math.max(1, o.windowColumns));
      const list = windows.get(k);
      if (list) list.push(c);
      else windows.set(k, [c]);
    });

    const clusters: PlacedCluster[] = [];
    for (const list of windows.values()) {
      const head = list[0];
      if (!head) continue;
      const values = list.map((c) => c.value);
      const targets = toRows(values, peak, 0, this.maxRows);
      clusters.push({
        type: classify(values, peak),
        heights: list.map((c, j) => growRows(targets[j] ?? 0, o.now - c.at, o.grow)),
        x: Math.floor(xOf(head.at)),
      });
    }
    clusters.sort((a, b) => a.x - b.x);
    return { clusters, peak, top };
  }
}

/** 把一个视窗画到网格上：天空 + 草地 + 各个群落。 */
export function paintStream(
  g: PixelGrid,
  view: StreamView,
  layout: Layout = DEFAULT_LAYOUT,
  opt: PaintOptions = { night: false },
): void {
  paintGrass(g, layout, opt);
  for (const c of view.clusters) PAINTERS[c.type](g, c.x, c.heights, layout, opt);
}

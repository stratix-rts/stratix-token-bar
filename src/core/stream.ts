import type { PixelGrid } from "./grid.ts";
import { DEFAULT_LAYOUT, type Layout } from "./layout.ts";
import type { Cluster } from "./render.ts";
import { classify, type HeightCurve, toRows } from "./terrain/classify.ts";
import {
  type BackgroundOffsets,
  PAINTERS,
  type PaintOptions,
  paintGrass,
  type TerrainType,
} from "./terrain/painters.ts";
import { shapeHeights } from "./terrain/shape.ts";

/**
 * 时序数据流 → 一条地貌条。
 * 这是组件的数据模型：柱子按时间从右往左滚动，从左往右每 windowColumns 根柱分成一个窗口、各判一次地貌类型，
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
  /** 峰值离开视窗后的衰减时间常数（ms）：峰值离开视窗后按它慢慢降下来；0 表示不衰减。 */
  peakTau: number;
  /**
   * 空地阈值：柱子的值低于 峰值 × 这个比例时，什么都不画，露出草地。
   * 安静的时段就是空的，不铺矮地貌。0 表示只要大于 0 就画。
   */
  floor: number;
  /** 高度曲线：行数怎么由"占峰值的比例"换算来。默认开方。 */
  heightCurve?: HeightCurve;
  /** 按地貌类型整出固定轮廓（台地化、锯齿、对称……）。默认开。 */
  shape?: boolean;
  /**
   * 背景视差：天空、地面相对地貌滚动速度的比例（0 = 钉在屏幕上，1 = 同速）。
   */
  parallax: Readonly<BackgroundOffsets>;
}

export interface PlacedCluster extends Cluster {
  /** 左边缘的逻辑像素 x。 */
  x: number;
  /** heights[0] 的绝对柱序号：纹理按它排布，滚动时才不会闪。 */
  anchor: number;
}

export interface StreamView {
  clusters: readonly PlacedCluster[];
  /** 归一化用的峰值（视窗最大值，带缓动衰减）。 */
  peak: number;
  /** 视窗里最大的一根柱子（没有数据时是 undefined）。 */
  top: StreamColumn | undefined;
  /** 地貌累计滚过的距离（逻辑像素）。切时间尺度、清空数据时归零。 */
  scroll: number;
  /** 背景两层此刻的滚动偏移（逻辑像素），直接交给 paintGrass。 */
  background: BackgroundOffsets;
}

/** 把目标行数按生长进度换算成当前行数；进度满了就是目标值。 */
function growRows(target: number, age: number, grow: GrowStep): number {
  if (target <= 0) return 0;
  const t = Math.min(1, Math.max(0, age / Math.max(1, grow.duration)));
  if (t >= 1) return target;
  return Math.min(target, Math.round(target * grow.ease(t)));
}

/** 凑够这么多根柱子以后，一个非矮地貌的类型就定下来，不再随新柱子改判。 */
const EARLY_LOCK_COLUMNS = 3;

export class TerrainStream {
  private columns: StreamColumn[] = [];
  private first = 0;
  private peakValue = 0;
  private peakAt = 0;
  /** 上一次 view() 的时刻：两次之间的时间差 × 滚动速度，累加成滚动距离。 */
  private lastNow: number | undefined;
  /** 地貌累计滚过的距离（逻辑像素），背景视差按它算。 */
  private scroll = 0;
  /** 已经凑满柱子的窗口锁定的地貌类型：窗口滚出去之前不再改判。 */
  private readonly locked = new Map<number, TerrainType>();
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

  /** 某个时刻落在哪根柱子上（at ≤ time < at + columnMs）。悬停读数用；不在任何柱子上返回 undefined。 */
  columnAt(time: number, columnMs: number): (StreamColumn & { index: number }) | undefined {
    let lo = 0;
    let hi = this.columns.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = this.columns[mid];
      if (!c) break;
      if (c.at <= time) lo = mid + 1;
      else hi = mid - 1;
    }
    const c = this.columns[hi];
    if (!c || time >= c.at + columnMs) return undefined;
    return { ...c, index: this.first + hi };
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
    this.lastNow = undefined;
    this.scroll = 0;
    this.locked.clear();
  }

  /** 算出某一时刻、某个宽度的视窗里要画的群落。纯计算，可以每帧调用。 */
  view(o: ViewOptions): StreamView {
    const { columnWidth } = this.layout;
    const pxPerMs = columnWidth / Math.max(1, o.columnMs);
    const xOf = (at: number): number => o.width - (o.now - at) * pxPerMs;
    const wc = Math.max(1, o.windowColumns);

    // 滚动距离：按真实经过的时间累加（不看帧率）；时间倒退说明是另一条时间线，从零重记
    if (this.lastNow === undefined || o.now < this.lastNow) {
      this.lastNow = o.now;
      this.scroll = 0;
    } else if (o.now > this.lastNow) {
      this.scroll += (o.now - this.lastNow) * pxPerMs;
      this.lastNow = o.now;
    }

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

    // 从左往右分窗口：anchor 是窗口最左边那根柱子的绝对序号，新柱子从右边一根根进到最右的窗口里。
    // 窗口左边的柱子滚出视窗以后，items 从中间开始，head 记下跳过了几根。
    interface Win {
      anchor: number;
      head: number;
      items: StreamColumn[];
    }
    const windows = new Map<number, Win>();
    // 窗口要整组留着：左边滚出屏幕的柱子还参与判型和整形，整形的起点才是窗口的第一根柱子
    const keepX = -(wc + 1) * columnWidth;
    this.columns.forEach((c, i) => {
      if (xOf(c.at) < keepX) return;
      const index = this.first + i;
      const k = Math.floor(index / wc);
      const w = windows.get(k);
      if (w) w.items.push(c);
      else windows.set(k, { anchor: k * wc, head: index - k * wc, items: [c] });
    });
    for (const k of this.locked.keys()) if (!windows.has(k)) this.locked.delete(k);

    const isLow = (t: TerrainType): boolean => t === "shrub";
    const clusters: PlacedCluster[] = [];
    for (const [k, w] of windows) {
      const head = w.items[0];
      if (!head) continue;
      const anchor = w.anchor + w.head;
      const values = w.items.map((c) => c.value);

      // 地貌类型按窗口的完整宽度判（没到的柱子算未知）。
      // 锁定：矮地貌之间不来回跳；一旦判成非矮地貌且已有 EARLY_LOCK_COLUMNS 根柱子，就定下来；
      // 凑满以后更是不再改判 —— 否则一个形态会"刚出现就消失"，或者峰值柱滚出去时整片突然换建筑。
      const fresh = classify(values, peak, wc);
      const held = this.locked.get(k);
      const full = w.anchor + wc <= this.first + this.columns.length;
      const settled = held !== undefined && !isLow(held) && w.items.length >= EARLY_LOCK_COLUMNS;
      let type = fresh;
      if (held !== undefined && (full || settled || (isLow(held) && isLow(fresh)))) type = held;
      this.locked.set(k, type);

      // 行数：按高度曲线换算，不到空地阈值的柱子留空；再按类型整出轮廓
      let rows = toRows(values, peak, 0, this.maxRows, {
        curve: o.heightCurve ?? "sqrt",
        floor: o.floor,
      });
      if (o.shape ?? true)
        rows = shapeHeights(type, rows, { anchor, slot: wc, maxRows: this.maxRows });
      clusters.push({
        type,
        heights: w.items.map((c, j) => growRows(rows[j] ?? 0, o.now - c.at, o.grow)),
        x: Math.floor(xOf(head.at)),
        anchor,
      });
    }
    clusters.sort((p, q) => p.x - q.x);
    return {
      clusters,
      peak,
      top,
      scroll: this.scroll,
      background: {
        sky: this.scroll * Math.min(1, Math.max(0, o.parallax.sky)),
        ground: this.scroll * Math.min(1, Math.max(0, o.parallax.ground)),
      },
    };
  }
}

/** 把一个视窗画到网格上：天空 + 草地 + 各个群落。 */
export function paintStream(
  g: PixelGrid,
  view: StreamView,
  layout: Layout = DEFAULT_LAYOUT,
  opt: PaintOptions = { night: false },
): void {
  paintGrass(g, layout, opt, view.background);
  for (const c of view.clusters) PAINTERS[c.type](g, c.x, c.heights, layout, opt, c.anchor);
}

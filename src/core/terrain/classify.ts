import type { TerrainType } from "./painters.ts";

/** 一个群落的轮廓特征。除 level 外都与绝对量级无关（尺度不变）。 */
export interface ClusterFeatures {
  /** 非空柱占比。 */
  fill: number;
  /** 群落峰值 ÷ 视窗峰值（唯一与量级有关的特征）。 */
  level: number;
  /** 非空柱的变异系数（标准差 ÷ 均值）。 */
  cv: number;
  /** 中段均值 ÷ 两端均值。 */
  centerRatio: number;
  /** 两端均值 ÷ 中段均值。 */
  edgeRatio: number;
  /** 峰值 ÷ 其余柱的均值（剔除峰值左右各一柱）。 */
  spike: number;
  /** 峰值是否落在中三分之一。 */
  peakCentered: boolean;
  /** 峰值是否落在两端三分之一。 */
  peakAtEdge: boolean;
}

const EPS = 1e-9;

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function argmax(values: readonly number[]): number {
  let best = 0;
  values.forEach((v, i) => {
    if (v > (values[best] ?? 0)) best = i;
  });
  return best;
}

/** 把原始消耗量（单柱总量）按"视窗相对极值"换算成建筑行数。0 表示空柱。 */
export function toRows(
  values: readonly number[],
  viewportMax: number,
  viewportMin: number,
  maxRows: number,
): number[] {
  const span = viewportMax - viewportMin;
  // 视窗内全相等：没有起伏可言，给一个中低高度的平整地貌。
  if (span <= EPS) {
    const flat = Math.max(2, Math.round(maxRows * 0.35));
    return values.map((v) => (v > 0 ? flat : 0));
  }
  return values.map((v) => {
    if (v <= 0) return 0;
    const t = (v - viewportMin) / span;
    return Math.max(1, Math.min(maxRows, 1 + Math.round(t * (maxRows - 1))));
  });
}

/**
 * 算一个群落的轮廓特征。
 * slot 是这个群落的完整宽度（柱数）；values 可以比 slot 短 —— 最右边那个群落还在往里进柱子。
 * 没到的柱子算"未知"而不是 0：位置类特征（峰在左沿 / 居中 / 右沿、两端 ÷ 中段）按完整宽度来量，
 * 有一边还没有数据时不下结论（记 1）。这样一个群落凑满的过程中判出来的类型和凑满以后是同一个，
 * 不会"城墙刚冒头就变成别的"。
 */
export function features(
  values: readonly number[],
  viewportMax: number,
  slot = values.length,
): ClusterFeatures {
  const n = values.length;
  const width = Math.max(slot, n);
  const nonzero = values.filter((v) => v > 0);
  const max = Math.max(0, ...values);
  const mu = mean(nonzero);
  const sd = Math.sqrt(mean(nonzero.map((v) => (v - mu) ** 2)));
  const k = Math.max(1, Math.floor(width / 3));
  const left = values.slice(0, k);
  const right = values.slice(width - k);
  const center = values.slice(k, width - k);
  const avg = (g: readonly number[]): number | undefined => (g.length === 0 ? undefined : mean(g));
  const l = avg(left);
  const r = avg(right);
  const edges = [l, r].filter((v): v is number => v !== undefined);
  const edge = edges.length === 0 ? undefined : mean(edges);
  const c = avg(center);
  /** a ÷ b。有一边未知 → 1（不下结论）；b 为 0 而 a 不为 0 → 无穷大。 */
  const ratio = (a: number | undefined, b: number | undefined): number => {
    if (a === undefined || b === undefined) return 1;
    if (b <= EPS) return a > EPS ? Number.POSITIVE_INFINITY : 1;
    return a / b;
  };
  const peak = n > 0 ? argmax(values) : 0;
  const rest = values.filter((_, i) => Math.abs(i - peak) > 1 && (values[i] ?? 0) > 0);
  return {
    fill: n === 0 ? 0 : nonzero.length / n,
    level: viewportMax > EPS ? max / viewportMax : 0,
    cv: mu > EPS ? sd / mu : 0,
    centerRatio: ratio(c, edge),
    edgeRatio: ratio(edge, c),
    // 剩下的柱子还没到：不下结论；凑满了也没有"其余柱"可比：无穷大
    spike: rest.length > 0 ? max / mean(rest) : n < width ? 1 : Number.POSITIVE_INFINITY,
    peakCentered: peak >= k && peak < width - k,
    peakAtEdge: peak < k || peak >= width - k,
  };
}

/** 由轮廓特征判定地貌类型。规则顺序即优先级。 */
export function classify(
  values: readonly number[],
  viewportMax: number,
  slot = values.length,
): TerrainType {
  const f = features(values, viewportMax, slot);
  if (f.fill === 0) return "garden";
  if (f.level < 0.15 && f.fill < 0.6) return "shrub";
  if (f.level < 0.15) return "garden";
  if (f.spike >= 2.5 && f.cv > 0.3) return "tower";
  if (f.centerRatio >= 1.5 && f.peakCentered) return "palace";
  if (f.edgeRatio >= 1.5 && f.peakAtEdge) return "castle";
  if (f.level >= 0.75 && f.cv < 0.2) return "mega";
  if (f.cv < 0.15) return "rowhouses";
  return "workshop";
}

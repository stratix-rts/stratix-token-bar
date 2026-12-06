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

export function features(values: readonly number[], viewportMax: number): ClusterFeatures {
  const n = values.length;
  const nonzero = values.filter((v) => v > 0);
  const max = Math.max(0, ...values);
  const mu = mean(nonzero);
  const sd = Math.sqrt(mean(nonzero.map((v) => (v - mu) ** 2)));
  const k = Math.max(1, Math.floor(n / 3));
  const left = mean(values.slice(0, k));
  const right = mean(values.slice(n - k));
  const center = mean(values.slice(k, n - k));
  const edge = (left + right) / 2;
  const peak = n > 0 ? argmax(values) : 0;
  const rest = values.filter((_, i) => Math.abs(i - peak) > 1 && (values[i] ?? 0) > 0);
  return {
    fill: n === 0 ? 0 : nonzero.length / n,
    level: viewportMax > EPS ? max / viewportMax : 0,
    cv: mu > EPS ? sd / mu : 0,
    centerRatio: edge > EPS ? center / edge : center > EPS ? Number.POSITIVE_INFINITY : 1,
    edgeRatio: center > EPS ? edge / center : edge > EPS ? Number.POSITIVE_INFINITY : 1,
    spike: mean(rest) > EPS ? max / mean(rest) : Number.POSITIVE_INFINITY,
    peakCentered: peak >= k && peak < n - k,
    peakAtEdge: peak < k || peak >= n - k,
  };
}

/** 由轮廓特征判定地貌类型。规则顺序即优先级。 */
export function classify(values: readonly number[], viewportMax: number): TerrainType {
  const f = features(values, viewportMax);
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

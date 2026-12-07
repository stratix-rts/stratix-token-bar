import type { TerrainType } from "./painters.ts";

/** 一个群落的轮廓特征。除 level 外都与绝对量级无关（尺度不变）。 */
export interface ClusterFeatures {
  /** 非空柱占比。 */
  fill: number;
  /** 峰值 ÷ 视窗峰值（唯一与量级有关的特征）。 */
  level: number;
  /** 非空柱的变异系数（标准差 ÷ 均值）。 */
  cv: number;
  /** 中段均值 ÷ 两端均值。 */
  centerRatio: number;
  /** 两端均值 ÷ 中段均值。 */
  edgeRatio: number;
  /** 峰值 ÷ 其余柱的均值（空柱算在内）。 */
  spike: number;
  /**
   * 峰值 ÷ 其余柱的最高值：明显大于 1 才是一座"孤塔"，而不是噪声里的一个尖峰。
   * 这一阵还没过去时不下结论，记 1；过去了却只有一根柱子，记无穷大。
   */
  lone: number;
  /** 峰值是否落在中三分之一。 */
  peakCentered: boolean;
  /** 峰值是否落在两端三分之一。 */
  peakAtEdge: boolean;
  /** 柱序号与高度的相关系数：+1 是一路爬升，-1 是一路回落。 */
  slope: number;
  /** 孤立尖峰的个数：一根柱子至少是左右邻柱（空的那侧不算）两倍高。 */
  isolated: number;
  /** 起伏幅度：1 − 最矮的非空柱 ÷ 峰值。0 是一条平线，接近 1 是从很低爬到很高。 */
  spread: number;
  /**
   * 最佳的一对分离尖峰的突出度：两峰中较矮的 ÷ 两峰之间及之外的最高柱。
   * 明显大于 1 才是"两座塔"，而不是一整片高地带两个锯齿。
   */
  twin: number;
  /** 这一对尖峰之间空柱的占比：桥是"两座塔之间是空的"，城堡是"两座塔之间连着墙"。 */
  twinGap: number;
  /** 这一对尖峰里较矮的 ÷ 较高的：两座塔高矮相当才像桥，差得远就是一座塔旁边的一个小峰。 */
  twinBalance: number;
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

/**
 * 一对分离的尖峰：i、j 是它们的柱序号，score 同 ClusterFeatures.twin，
 * gap 同 twinGap，balance 同 twinBalance。
 */
export interface TwinPeaks {
  i: number;
  j: number;
  score: number;
  gap: number;
  balance: number;
}

/**
 * 找最像"两座塔"的一对柱子：隔着至少一根，两峰之间和之外的柱子都明显更矮。
 * 按突出度（较矮的峰 ÷ 周围最高柱）取最大；并列时取间隙更空的一对。
 */
export function twinPeaks(values: readonly number[]): TwinPeaks | undefined {
  const n = values.length;
  let best: TwinPeaks | undefined;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      const low = Math.min(values[i] ?? 0, values[j] ?? 0);
      if (low <= EPS) continue;
      let around = 0;
      let filled = 0;
      values.forEach((v, m) => {
        if (m === i || m === j) return;
        if (m > i && m < j && v > EPS) filled++;
        if (v > around) around = v;
      });
      const score = low / Math.max(around, EPS);
      const gap = 1 - filled / (j - i - 1);
      const balance = low / Math.max(Math.max(values[i] ?? 0, values[j] ?? 0), EPS);
      if (!best || score > best.score || (score === best.score && gap > best.gap)) {
        best = { i, j, score, gap, balance };
      }
    }
  }
  return best;
}

/** 一根柱子要有分量（到这段峰值的 MIN_SHARE）才算一座建筑：几个 token 的凸起不是。 */
const MIN_SHARE = 0.25;

/** 第 i 根柱子是不是孤立尖峰：至少是左右邻柱（空的那侧不算）的两倍高，而且有分量。 */
export function isIsolated(values: readonly number[], i: number): boolean {
  const v = values[i] ?? 0;
  if (v <= EPS || v < Math.max(...values) * MIN_SHARE) return false;
  const before = i > 0 ? (values[i - 1] ?? 0) : 0;
  const after = i < values.length - 1 ? (values[i + 1] ?? 0) : 0;
  const rises = (nb: number): boolean => nb <= EPS || v >= 2 * nb;
  return rises(before) && rises(after);
}

/** 高度曲线。linear：行数和占比成正比；sqrt：开方，把矮的拉高。 */
export type HeightCurve = "sqrt" | "linear";

export interface HeightScale {
  curve: HeightCurve;
  /** 空地阈值：占比低于它的柱子留空（0 = 只要大于 0 就画）。 */
  floor: number;
}

export const DEFAULT_HEIGHT_SCALE: Readonly<HeightScale> = { curve: "sqrt", floor: 0.04 };

/**
 * 把原始消耗量（单柱总量）按"视窗相对极值"换算成建筑行数。0 表示空柱。
 * token 消耗是突发的：一个大尖峰就把其余柱子压成一两行，什么都认不出来。
 * 所以默认用开方曲线 —— 占峰值 10% 的柱子占约 1/4 的高度，而不是 1/10；
 * 曲线从空地阈值起步，刚过阈值的柱子只有 1 行，越过阈值不会突然跳高。
 */
export function toRows(
  values: readonly number[],
  viewportMax: number,
  viewportMin: number,
  maxRows: number,
  scale: Readonly<HeightScale> = DEFAULT_HEIGHT_SCALE,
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
    if (scale.floor > 0 && t < scale.floor) return 0;
    const f =
      scale.curve === "linear" ? t : Math.sqrt(Math.max(0, (t - scale.floor) / (1 - scale.floor)));
    return Math.max(1, Math.min(maxRows, 1 + Math.round(f * (maxRows - 1))));
  });
}

/**
 * 算一段柱子的轮廓特征。
 * 没到的柱子算"未知"：这一阵还没过去（values 的长度不到 slot）时，位置类特征不下结论（记 1）。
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
  const min = nonzero.length > 0 ? Math.min(...nonzero) : 0;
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
  const others = values.filter((_, i) => i !== peak);
  const restMax = others.length > 0 ? Math.max(...others) : 0;

  // 趋势：柱序号与高度的皮尔逊相关系数。没有起伏时记 0。
  let slope = 0;
  if (n >= 3) {
    const mx = (n - 1) / 2;
    const my = mean(values);
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    values.forEach((v, i) => {
      sxy += (i - mx) * (v - my);
      sxx += (i - mx) ** 2;
      syy += (v - my) ** 2;
    });
    if (sxx > EPS && syy > EPS) slope = sxy / Math.sqrt(sxx * syy);
  }

  let isolated = 0;
  for (let i = 0; i < n; i++) if (isIsolated(values, i)) isolated++;
  const pair = twinPeaks(values);

  return {
    fill: n === 0 ? 0 : nonzero.length / n,
    level: viewportMax > EPS ? max / viewportMax : 0,
    cv: mu > EPS ? sd / mu : 0,
    centerRatio: ratio(c, edge),
    edgeRatio: ratio(edge, c),
    // 剩下的柱子还没到：不下结论；都到齐了也没有"其余柱"可比：无穷大
    spike: others.length > 0 ? max / mean(others) : n < width ? 1 : Number.POSITIVE_INFINITY,
    lone:
      n < width ? 1 : others.length === 0 ? Number.POSITIVE_INFINITY : max / Math.max(restMax, EPS),
    peakCentered: peak >= k && peak < width - k,
    peakAtEdge: peak < k || peak >= width - k,
    slope,
    isolated,
    spread: max > EPS ? 1 - min / max : 0,
    twin: pair?.score ?? 0,
    twinGap: pair?.gap ?? 0,
    twinBalance: pair?.balance ?? 0,
  };
}

export interface ClassifyOptions {
  /**
   * 只在"简单"的类型里选（高塔、排屋、工坊、巨构）。这一阵还没过去的时候用：
   * 形状还没长成，先用普通的房子画，等这一阵过去了一次定型。
   */
  simple?: boolean;
}

/**
 * 由轮廓特征判定地貌类型。规则顺序即优先级。
 * 调用方应当传"一阵完整的流量"（slot = values.length，空柱也在内）：位置类特征才有意义。
 */
export function classify(
  values: readonly number[],
  viewportMax: number,
  slot = values.length,
  o: ClassifyOptions = {},
): TerrainType {
  const f = features(values, viewportMax, slot);
  // 矮地貌只有一种：峰值不到视窗峰值 15% 的窗口都是绿篱（全空的也是它，什么都不画）
  if (f.fill === 0 || f.level < 0.15) return "shrub";
  // 双塔大桥（排在高塔前面）：恰好两座分开的塔，塔之间是空的，塔之间和两侧都矮得多，两座塔高矮相当。
  // 不先判它的话，两座塔只要高矮差到 2.5 倍就被下面当成"一根孤塔"。
  if (f.isolated === 2 && f.twin >= 2 && f.twinGap >= 0.5 && f.twinBalance >= 0.5) {
    return "bridge";
  }
  // 高塔是"平地上孤零零一座"：峰至少是其余任何一根柱子的 2.5 倍。
  // 只看"峰 ÷ 其余均值"不够 —— token 消耗是突发的，尖峰在噪声里也常见，那样判出来的塔到处都是。
  if (f.lone >= 2.5) return "tower";
  if (o.simple) {
    if (f.level >= 0.75 && f.cv < 0.2) return "mega";
    if (f.cv < 0.25) return "rowhouses";
    return "workshop";
  }
  // 风车田野：三座以上彼此分开的小峰
  if (f.isolated >= 3) return "windmill";
  // 台地山城：一路爬升或一路回落，而且确实爬了可观的一段
  if (Math.abs(f.slope) >= 0.9 && f.spread >= 0.4) return "terrace";
  if (f.centerRatio >= 1.5 && f.peakCentered) return "palace";
  if (f.edgeRatio >= 1.5 && f.peakAtEdge) return "castle";
  if (f.level >= 0.75 && f.cv < 0.2) return "mega";
  // 排屋：起伏很小的窗口。token 数据噪声大，卡到 0.15 的话排屋几乎永远不出现
  if (f.cv < 0.25) return "rowhouses";
  return "workshop";
}

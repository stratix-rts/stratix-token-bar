import type { PixelGrid } from "../grid.ts";
import { groundRow, horizonRow, type Layout, topRow } from "../layout.ts";
import { Px } from "../roles.ts";

/** 8 类像素地貌。顺序即需求文档的映射表顺序。 */
export type TerrainType =
  | "shrub"
  | "garden"
  | "rowhouses"
  | "workshop"
  | "palace"
  | "castle"
  | "tower"
  | "mega";

export const TERRAIN_TYPES: readonly TerrainType[] = [
  "shrub",
  "garden",
  "rowhouses",
  "workshop",
  "palace",
  "castle",
  "tower",
  "mega",
];

export const TERRAIN_LABELS: Readonly<Record<TerrainType, string>> = {
  shrub: "灌木 / 篱笆 / 小哨站",
  garden: "草坪花园",
  rowhouses: "像素排屋",
  workshop: "工坊群落",
  palace: "尖顶宫殿",
  castle: "复古城堡",
  tower: "通天高塔",
  mega: "巨型建筑群",
};

/** 绘制选项：核心层只接收"是否夜景"这类与颜色无关的开关。 */
export interface PaintOptions {
  /** 夜景：窗户点亮。 */
  night: boolean;
}

export type Painter = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  /** heights[0] 的绝对柱序号：纹理按它排布，滚动时才不会闪。 */
  anchor?: number,
) => void;

interface Material {
  light: number;
  base: number;
  shade: number;
}

const WALL: Material = { light: Px.WallLight, base: Px.Wall, shade: Px.WallShade };
const ROOF: Material = { light: Px.RoofLight, base: Px.Roof, shade: Px.RoofShade };
const STONE: Material = { light: Px.StoneLight, base: Px.Stone, shade: Px.StoneShade };

const FLOWERS = [Px.Roof, Px.WindowLit, Px.Accent] as const;

/** 稳定的二维散列（0…0xffffffff），用于草点、亮窗这类"固定随机"的纹理。 */
export function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function wall(g: PixelGrid, x: number, top: number, w: number, h: number, m: Material): void {
  if (w <= 0 || h <= 0) return;
  for (let y = top; y < top + h; y++) {
    if (w === 1) {
      g.set(x, y, m.base);
      continue;
    }
    g.set(x, y, m.light);
    for (let i = 1; i < w - 1; i++) g.set(x + i, y, m.base);
    g.set(x + w - 1, y, m.shade);
  }
}

/** 一行高的横带：左端受光、右端背光。 */
function band(g: PixelGrid, x: number, y: number, w: number, m: Material): void {
  wall(g, x, y, w, 1, m);
}

function windowColor(opt: PaintOptions): number {
  return opt.night ? Px.WindowLit : Px.Window;
}

// ---------- 草地 ----------

/**
 * 背景两层的滚动偏移（逻辑像素）。0 = 钉在屏幕上；和地貌滚得一样快 = 地貌的滚动距离。
 * 越远的层偏移越小：天空慢、地面快、地貌最快，三层速度拉开才有纵深。
 */
export interface BackgroundOffsets {
  sky: number;
  ground: number;
}

/** 不动的背景：静态出图用。 */
export const STILL_BACKGROUND: Readonly<BackgroundOffsets> = { sky: 0, ground: 0 };

/**
 * 背景：上半是天空，下半是草地，两层各自按 offsets 滚动（视差）。
 * 纹理按"世界坐标"散列（屏幕 x + 这一层已滚过的距离）：同一朵云、同一簇草每一帧都长一样，
 * 只是位置跟着层走，不会闪。
 *   天空    Sky；地平线上方两行是 SkyLow（薄霭，只做一级色阶，不做渐变）
 *           白天有稀疏的云，夜里没有云、只有稀疏的星（都画在点缀色上）
 *   地平线  一行 GrassDark，露几处主色
 *   草地    Grass 主色 + 受光的亮草 + 贴地短草，最下一行是土壤线
 */
export function paintGrass(
  g: PixelGrid,
  layout: Layout,
  opt: PaintOptions = { night: false },
  offsets: Readonly<BackgroundOffsets> = STILL_BACKGROUND,
): void {
  const ground = groundRow(layout);
  const horizon = horizonRow(layout);
  g.rect(0, 0, g.width, horizon, Px.Sky);
  g.rect(0, Math.max(0, horizon - 2), g.width, Math.min(2, horizon), Px.SkyLow);
  g.rect(0, horizon, g.width, layout.rows - horizon, Px.Grass);
  // 偏移取整：逻辑像素只走整格，放大后才是干净的像素画
  const skyX = Math.round(offsets.sky);
  const groundX = Math.round(offsets.ground);
  // 屏幕左边多扫几列：云最宽 4 格，种子还在屏幕外时右半截已经进了屏幕
  const PAD = 4;
  for (let x = -PAD; x < g.width; x++) {
    for (let y = 0; y < horizon - 2; y++) {
      const r = hash2(x + skyX, y) % 1000;
      if (opt.night) {
        // 星：只在天顶附近，贴着地平线的不画
        if (r < 3 && y > 0 && y < horizon - 3) g.set(x, y, Px.Accent);
      } else if (r < 5 && y > 1 && y < horizon - 3) {
        // 云：两行的扁块
        g.rect(x - 1, y, 4, 1, Px.Accent);
        g.rect(x, y - 1, 2, 1, Px.Accent);
      }
    }
    for (let y = horizon; y <= layout.soilRow; y++) {
      const r = hash2(x + groundX, y) % 1000;
      if (y === horizon) {
        // 地平线：深绿为主，露几处主色
        g.set(x, y, Px.GrassDark);
        if (r < 100) g.set(x, y, Px.Grass);
      } else if (y === layout.soilRow) {
        // 土壤线：深绿为主，露几处主色
        g.set(x, y, Px.GrassDark);
        if (r < 120) g.set(x, y, Px.Grass);
      } else if (y === ground && r < 300) {
        // 地面一行：贴地的短草
        g.set(x, y, Px.GrassLight);
      } else if (y < layout.soilRow - 1 && r >= 994) {
        // 稀疏的受光亮草。地面上不画深色草簇 —— 矮地貌（灌木、花园）就贴着这片地面，
        // 深色草簇会和它们混成一片。
        g.set(x, y, Px.GrassLight);
        g.set(x + 1, y, Px.GrassLight);
      }
    }
  }
}

// ---------- 1. 灌木 / 篱笆 / 小哨站 ----------

/**
 * 低地貌都画成"连续剪影"：相邻的柱子连成一整片，深色轮廓线只画在整片的上沿和右缘，
 * 台阶的立面才露背光。纹理一律按柱子的绝对序号（anchor + i）排布，不按屏幕 x ——
 * 滚动的时候它们跟着内容走，不会闪。
 *
 * 灌木：比草地亮的绿色灌木丛，上沿一道轮廓线，右缘背光 + 轮廓；每根柱子一朵花。
 * 篱笆：两行高的木篱笆，每根柱子一根桩（轮廓色），桩之间是受光的横杆。
 * 小哨站：灌木丛里最高的那根柱子换成带屋顶的小屋。
 */

/** 右邻的行数（不存在就是 0）。 */
function rightRows(heights: readonly number[], i: number): number {
  return heights[i + 1] ?? 0;
}

/** 右缘露出来的最后一行（含）：右邻更矮或是空的，从上到右邻的顶为止。 */
function sideEnd(heights: readonly number[], i: number, ground: number): number {
  return Math.min(ground, ground - rightRows(heights, i));
}

function fence(g: PixelGrid, x: number, layout: Layout, open: boolean): void {
  const ground = groundRow(layout);
  // 桩：轮廓色，两行高；横杆：受光的木色
  g.rect(x + 1, ground - 1, layout.columnWidth - 1, 2, Px.WallLight);
  g.set(x, ground - 1, Px.Outline);
  g.set(x, ground, Px.Outline);
  if (open) {
    // 片的末端：横杆收一道轮廓
    g.set(x + layout.columnWidth - 1, ground - 1, Px.Outline);
    g.set(x + layout.columnWidth - 1, ground, Px.Outline);
  }
}

function hut(g: PixelGrid, x: number, layout: Layout, opt: PaintOptions): void {
  const ground = groundRow(layout);
  const w = layout.columnWidth;
  band(g, x, ground - 2, w, ROOF);
  wall(g, x, ground - 1, w, 2, WALL);
  g.set(x + 2, ground - 1, Px.Outline);
  g.set(x + 2, ground, Px.Outline);
  // 夜里门边的窗亮着
  if (opt.night) g.set(x + 1, ground - 1, Px.WindowLit);
}

export const paintShrub = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
) => {
  const ground = groundRow(layout);
  const w = layout.columnWidth;
  let maxI = -1;
  let maxH = 0;
  let count = 0;
  heights.forEach((h, i) => {
    if (h > 0) {
      count++;
      if (h > maxH) {
        maxH = h;
        maxI = i;
      }
    }
  });
  heights.forEach((h, i) => {
    const x = x0 + i * w;
    // 空柱：什么都不画，露出草地（安静时段就是空的）
    if (h <= 0) return;
    // 1 行：篱笆；2 行以上：灌木
    if (h === 1) {
      fence(g, x, layout, rightRows(heights, i) < 1);
      return;
    }
    if (i === maxI && count >= 2 && maxH >= 3) {
      hut(g, x, layout, opt);
      return;
    }
    const rows = Math.min(5, h);
    // 轮廓行在上，灌木体是 rows 行受光的绿
    const top = ground - rows;
    g.rect(x, top + 1, w, rows, Px.GrassLight);
    g.rect(x, top, w, 1, Px.Outline);
    if (rows >= 4 && (heights[i - 1] ?? 0) < rows) {
      // 高灌木左上角收圆
      g.set(x, top, Px.Grass);
    }
    const end = sideEnd(heights, i, ground);
    if (end >= top + 1) {
      // 右缘露出来：一格背光 + 一竖轮廓线
      g.rect(x + 2, top + 1, 1, end - top, Px.GrassDark);
      g.rect(x + 3, top + 1, 1, end - top, Px.Outline);
    }
    // 花：每根柱子一朵，颜色按柱子的绝对序号轮换（滚动时跟着柱子走）
    g.set(x + 1, top + 1, FLOWERS[(anchor + i) % 3] ?? Px.Roof);
  });
};

// ---------- 2. 草坪花园 ----------

/**
 * 草坪花园（连续剪影）：底下是一条浅褐色的苗床，上面是深绿的树篱，树篱上沿一道轮廓线，
 * 每隔一根柱子在轮廓线上开一丛两格宽的花；相邻的柱子连成整片，背光和轮廓只画在露出的右缘。
 * 三根柱以上的花园在最高的柱子上立一座小喷泉：石槽 + 点缀色的水柱。
 */
export const paintGarden = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  _opt?: PaintOptions,
  anchor = 0,
) => {
  const ground = groundRow(layout);
  const w = layout.columnWidth;
  let maxI = -1;
  let maxH = 0;
  let count = 0;
  heights.forEach((h, i) => {
    if (h > 0) {
      count++;
      if (h > maxH) {
        maxH = h;
        maxI = i;
      }
    }
  });
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const x = x0 + i * w;
    const open = rightRows(heights, i) < 1;
    // 苗床：连续的一条，片头受光，片尾收轮廓
    g.rect(x, ground, w, 1, Px.WallShade);
    if ((heights[i - 1] ?? 0) < 1) g.set(x, ground, Px.Wall);
    if (open) g.set(x + 3, ground, Px.Outline);
    // 树篱：上沿轮廓线，下面是深绿
    const top = ground - h + 1;
    if (h >= 2) {
      g.rect(x, top + 1, w, ground - top - 1, Px.GrassDark);
      g.rect(x, top, w, 1, Px.Outline);
      const end = Math.min(ground - 1, sideEnd(heights, i, ground));
      if (end >= top + 1) g.rect(x + 3, top + 1, 1, end - top, Px.Outline);
    }
    // 花：每隔一根柱子一丛，两格宽；开在树篱上沿（只有苗床的就开在苗床上方）
    if ((anchor + i) % 2 === 0) {
      const bloom = FLOWERS[Math.floor((anchor + i) / 2) % 3] ?? Px.Roof;
      g.set(x + 1, top, bloom);
      g.set(x + 2, top, bloom);
    }
  });
  if (count >= 3 && maxI >= 0) {
    const fx = x0 + maxI * w + 1;
    g.rect(fx, ground, 3, 1, Px.Stone);
    g.set(fx, ground, Px.StoneLight);
    g.set(fx + 1, ground - 1, Px.Accent);
    g.set(fx + 1, ground - 2, Px.Accent);
  }
};

// ---------- 3. 像素排屋 / 4. 工坊群落 ----------

type RoofKind = "gable" | "shed" | "flat";

function house(
  g: PixelGrid,
  x: number,
  h: number,
  layout: Layout,
  roof: RoofKind,
  opt: PaintOptions,
): void {
  const ground = groundRow(layout);
  const w = layout.columnWidth;
  const top = topRow(layout, h);
  let bodyTop = top;
  if (h >= 3 && roof !== "flat") {
    if (roof === "gable") {
      g.set(x + 1, top, Px.RoofLight);
      g.set(x + 2, top, Px.Roof);
    } else {
      g.set(x, top, Px.RoofLight);
      g.set(x + 1, top, Px.Roof);
    }
    band(g, x, top + 1, w, ROOF);
    bodyTop = top + 2;
  } else if (h >= 2) {
    band(g, x, top, w, ROOF);
    bodyTop = top + 1;
  }
  wall(g, x, bodyTop, w, ground - bodyTop + 1, WALL);
  const win = windowColor(opt);
  const bh = ground - bodyTop + 1;
  if (w >= 3) {
    if (bh >= 2) g.set(x + 1, bodyTop, win);
    if (bh >= 6) g.set(x + 1, bodyTop + 3, win);
    if (bh >= 4) {
      g.set(x + 2, ground - 1, win);
      g.set(x + 2, ground, Px.Outline);
    } else if (bh >= 2) {
      g.set(x + 2, ground, win);
    }
  }
}

export const paintRowhouses = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
): void => {
  heights.forEach((h, i) => {
    if (h > 0) house(g, x0 + i * layout.columnWidth, h, layout, "gable", opt);
  });
};

export const paintWorkshop = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
): void => {
  const ground = groundRow(layout);
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const x = x0 + i * layout.columnWidth;
    house(g, x, h, layout, "shed", opt);
    const top = topRow(layout, h);
    if (h >= 4 && i % 2 === 0 && top - 1 >= 0) g.set(x + 1, top - 1, Px.RoofShade);
    if (h >= 4 && i % 2 === 1) {
      g.set(x + 1, ground, windowColor(opt));
      g.set(x + 1, ground - 1, Px.Outline);
      g.set(x + 2, ground - 1, Px.Outline);
    }
  });
};

interface Block {
  start: number;
  end: number;
  h: number;
}

/** 台地数：高度最多分几级。 */
const TERRACES = 4;
/** 每栋楼至少几根柱宽（太窄放不下窗与尖顶）。 */
const MIN_BLOCK_COLUMNS = 3;

type LeveledBlock = Block & { level: number };

/**
 * 把高度序列并成几栋楼：先按高度分台地，再把太窄的楼并进较矮的邻楼，
 * 得到"两翼低、中间高"的几栋宽楼。楼高取楼内最高柱。
 */
function terraces(heights: readonly number[]): Block[] {
  const nonzero = heights.filter((h) => h > 0);
  const lo = Math.min(...nonzero);
  const hi = Math.max(...nonzero);
  const blocks: LeveledBlock[] = [];
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const level = hi > lo ? Math.round(((h - lo) / (hi - lo)) * (TERRACES - 1)) : 0;
    const last = blocks[blocks.length - 1];
    if (last && last.level === level && last.end === i - 1) {
      last.end = i;
      last.h = Math.max(last.h, h);
    } else {
      blocks.push({ start: i, end: i, h, level });
    }
  });
  return mergeNarrow(blocks).map(({ start, end, h }) => ({ start, end, h }));
}

function mergeNarrow(input: LeveledBlock[]): LeveledBlock[] {
  const out = input.map((b) => ({ ...b }));
  let i = 0;
  while (i < out.length) {
    const b = out[i];
    if (!b) break;
    if (b.end - b.start + 1 >= MIN_BLOCK_COLUMNS || out.length === 1) {
      i++;
      continue;
    }
    // 并进较矮的那一侧（一样高并进左侧）
    const left = out[i - 1];
    const right = out[i + 1];
    const target = !left ? right : !right ? left : right.h < left.h ? right : left;
    if (!target) break;
    target.start = Math.min(target.start, b.start);
    target.end = Math.max(target.end, b.end);
    target.h = Math.max(target.h, b.h);
    out.splice(i, 1);
    i = Math.max(0, i - 1);
  }
  return out;
}

/** 尖顶：一格点缀，下面是逐层加宽的锥形屋顶。返回占用的行数。 */
function spire(g: PixelGrid, cx: number, top: number, w: number): number {
  g.set(cx, top, Px.Accent);
  const levels = Math.min(4, Math.floor((w - 1) / 2));
  for (let l = 1; l <= levels; l++) {
    for (let i = -(l - 1); i <= l - 1; i++) {
      g.set(cx + i, top + l, i < 0 ? Px.RoofLight : i > 0 ? Px.RoofShade : Px.Roof);
    }
  }
  return levels + 1;
}

export const paintPalace = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const blocks = terraces(heights);
  const win = windowColor(opt);
  let ci = 0;
  blocks.forEach((b, idx) => {
    if ((b.h ?? 0) > (blocks[ci]?.h ?? 0)) ci = idx;
  });
  blocks.forEach((b, idx) => {
    const x = x0 + b.start * cw;
    const w = (b.end - b.start + 1) * cw;
    let top = topRow(layout, b.h);
    const cx = x + Math.floor((w - 1) / 2);
    if (idx === ci) {
      const used = spire(g, cx, top, w);
      if (b.h >= used + 5) top += used;
    }
    // 屋檐：陶土色横带，两端各一格金饰
    band(g, x, top, w, ROOF);
    g.set(x, top, Px.WindowLit);
    g.set(x + w - 1, top, Px.WindowLit);
    wall(g, x, top + 1, w, ground - top, STONE);
    // 高窗：一格里宽、两格里高，每 3 像素一扇、每 3 行一层
    for (let wx = x + 2; wx <= x + w - 3; wx += 3) {
      for (let y = top + 3; y <= ground - 2; y += 3) {
        g.set(wx, y, win);
        g.set(wx, y + 1, win);
      }
    }
    // 中央大楼开拱门
    if (idx === ci) {
      g.set(cx, ground - 2, Px.WindowLit);
      g.set(cx, ground - 1, Px.Outline);
      g.set(cx, ground, Px.Outline);
    }
  });
};

// ---------- 6. 复古城堡 ----------

function castleTower(
  g: PixelGrid,
  x: number,
  w: number,
  h: number,
  layout: Layout,
  win: number,
  flag: boolean,
): void {
  const ground = groundRow(layout);
  const top = topRow(layout, h);
  const cx = x + Math.floor((w - 1) / 2);
  for (let i = 0; i < w; i += 2) g.set(x + i, top, Px.StoneLight);
  wall(g, x, top + 1, w, ground - top, STONE);
  // 箭窗：一格里宽、两格里高，每隔三行一层，左右错开
  for (let y = top + 3, k = 0; y <= ground - 3; y += 3, k++) {
    const wx = w >= 6 ? (k % 2 === 0 ? cx - 2 : cx + 2) : cx;
    g.set(wx, y, win);
    g.set(wx, y + 1, win);
  }
  if (flag && top - 2 >= 0) {
    g.set(x + 1, top - 1, Px.Outline);
    g.set(x + 1, top - 2, Px.Outline);
    g.set(x + 2, top - 2, Px.RoofLight);
    g.set(x + 3, top - 2, Px.Roof);
    g.set(x + 2, top - 1, Px.Roof);
    g.set(x + 3, top - 1, Px.RoofShade);
  }
}

export const paintCastle = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const n = heights.length;
  const max = Math.max(...heights);
  if (n === 0 || max <= 0) return;
  let lt = 0;
  while (lt < n && (heights[lt] ?? 0) >= max * 0.7) lt++;
  let rt = n - 1;
  while (rt >= 0 && (heights[rt] ?? 0) >= max * 0.7) rt--;
  if (lt > rt) {
    lt = Math.ceil(n / 2);
    rt = lt - 1;
  }
  const win = windowColor(opt);
  const leftH = Math.max(...heights.slice(0, lt));
  const rightH = Math.max(...heights.slice(rt + 1));
  castleTower(g, x0, lt * cw, leftH, layout, win, leftH >= rightH);
  castleTower(g, x0 + (rt + 1) * cw, (n - rt - 1) * cw, rightH, layout, win, rightH > leftH);
  if (lt <= rt) {
    const middle = heights
      .slice(lt, rt + 1)
      .filter((h) => h > 0)
      .slice()
      .sort((a, b) => a - b);
    const wallH = Math.min(Math.max(3, Math.round(middle[middle.length >> 1] ?? 3)), max - 4);
    if (wallH >= 3) {
      const x = x0 + lt * cw;
      const w = (rt - lt + 1) * cw;
      const top = topRow(layout, wallH);
      for (let i = 0; i < w; i += 2) g.set(x + i, top, Px.StoneLight);
      wall(g, x, top + 1, w, ground - top, STONE);
      const gx = x + Math.floor((w - 3) / 2);
      g.set(gx + 1, ground - 2, Px.Outline);
      g.rect(gx, ground - 1, 3, 2, Px.Outline);
    }
  }
};

// ---------- 7. 通天高塔 ----------

function argmax(values: readonly number[]): number {
  let best = -1;
  values.forEach((v, i) => {
    if (best < 0 || v > (values[best] ?? 0)) best = i;
  });
  return best;
}

export const paintTower = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const s = argmax(heights);
  if (s < 0 || (heights[s] ?? 0) <= 0) return;
  paintRowhouses(
    g,
    x0,
    heights.map((h, i) => (i === s ? 0 : h)),
    layout,
    opt,
  );
  const h = Math.min(heights[s] ?? 0, layout.maxRows - 2);
  const x = x0 + s * cw;
  const cx = x + 1;
  const top = topRow(layout, h);
  const win = windowColor(opt);
  // 塔房比柱宽，越界（整条的最左 / 最右）时裁掉
  const put = (px: number, y: number, c: number) => {
    if (px >= 0 && px < g.width && y >= 0) g.set(px, y, c);
  };
  // 信标
  put(cx, top - 2, Px.Accent);
  // 锥顶
  wall(g, x, top - 1, 3, 1, ROOF);
  wall(g, x - 1, top, 5, 1, ROOF);
  // 塔房：7 宽两行 + 一行檐
  wall(g, x - 2, top + 1, 7, 2, STONE);
  for (const wx of [x - 1, cx, x + 3]) {
    put(wx, top + 1, win);
    put(wx, top + 2, win);
  }
  wall(g, x - 1, top + 3, 5, 1, STONE);
  // 塔身
  wall(g, x, top + 4, 3, ground - 2 - (top + 4) + 1, STONE);
  for (let y = top + 6; y <= ground - 4; y += 3) put(cx, y, win);
  // 塔基与门
  wall(g, x, ground - 2, cw, 3, STONE);
  g.set(cx, ground - 1, Px.Outline);
  g.set(cx, ground, Px.Outline);
};

// ---------- 8. 巨型建筑群 ----------

export const paintMega = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const n = heights.length;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && heights[j + 1] === heights[i] && j - i < 2) j++;
    const h = heights[i] ?? 0;
    if (h > 0) {
      const x = x0 + i * cw;
      const w = (j - i + 1) * cw;
      const top = topRow(layout, h);
      if ((anchor + i) % 2 === 0 && top - 3 >= 0) {
        g.set(x + 2, top - 1, Px.Outline);
        g.set(x + 2, top - 2, Px.Outline);
        g.set(x + 2, top - 3, Px.Accent);
      }
      wall(g, x + 1, top, w - 2, 1, STONE);
      wall(g, x, top + 1, w, ground - top, STONE);
      g.set(x + w - 3, top, Px.StoneShade);
      g.set(x + w - 4, top, Px.StoneShade);
      for (let y = top + 3; y <= ground - 1; y += 2) {
        for (let cx = x + 2; cx <= x + w - 2; cx += 2) {
          // 亮窗按"离群落左边缘的像素 + 绝对柱序号"散列：跟着楼走，滚动时不闪
          const lit = opt.night && hash2(anchor * cw + (cx - x0), y) % 4 === 0;
          g.set(cx, y, lit ? Px.WindowLit : Px.Window);
        }
      }
    }
    i = j + 1;
  }
};

export const PAINTERS: Readonly<Record<TerrainType, Painter>> = {
  shrub: paintShrub,
  garden: paintGarden,
  rowhouses: paintRowhouses,
  workshop: paintWorkshop,
  palace: paintPalace,
  castle: paintCastle,
  tower: paintTower,
  mega: paintMega,
};

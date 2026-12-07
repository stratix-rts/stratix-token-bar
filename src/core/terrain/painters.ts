import type { PixelGrid } from "../grid.ts";
import { groundRow, horizonRow, type Layout, topRow } from "../layout.ts";
import { Px } from "../roles.ts";
import { twinPeaks } from "./classify.ts";

/** 10 类像素地貌（灌木和花园合成了一种矮地貌）。每种地貌又有若干种风格，见 styles.ts。 */
export type TerrainType =
  | "shrub"
  | "rowhouses"
  | "workshop"
  | "terrace"
  | "palace"
  | "castle"
  | "bridge"
  | "tower"
  | "windmill"
  | "mega";

export const TERRAIN_TYPES: readonly TerrainType[] = [
  "shrub",
  "rowhouses",
  "workshop",
  "terrace",
  "palace",
  "castle",
  "bridge",
  "tower",
  "windmill",
  "mega",
];

export const TERRAIN_LABELS: Readonly<Record<TerrainType, string>> = {
  shrub: "灌木 / 花园",
  rowhouses: "像素排屋",
  workshop: "工坊群落",
  terrace: "台地山城",
  palace: "宫殿",
  castle: "古城堡",
  bridge: "双塔大桥",
  tower: "高塔",
  windmill: "田野",
  mega: "巨型建筑群",
};

/** 绘制选项：核心层只接收"是否夜景"这类与颜色无关的开关。 */
export interface PaintOptions {
  /** 夜景：窗户点亮。 */
  night: boolean;
}

/**
 * 画一个群落。
 * anchor 是 heights[0] 的绝对柱序号：纹理按它排布，滚动时才不会闪。
 * style 是风格序号（见 styles.ts），缺省 0。
 */
export type Painter = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor?: number,
  style?: number,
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

/** 旗子：旗杆一格轮廓，旗面两格。 */
function flag(g: PixelGrid, x: number, y: number): void {
  g.set(x, y, Px.Outline);
  g.set(x + 1, y, Px.RoofLight);
  g.set(x + 2, y, Px.Roof);
}

/** 1 格宽、2 格高的窗。 */
function tallWindow(g: PixelGrid, x: number, y: number, win: number): void {
  g.set(x, y, win);
  g.set(x, y + 1, win);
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

// ---------- 矮地貌的共同件 ----------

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

/** 一棵树：树干两格，树冠上窄下宽，左上受光、右下背光。h ≥ 2。 */
function tree(g: PixelGrid, x: number, h: number, ground: number): void {
  const trunk = h >= 3 ? 2 : 0;
  const crown = h - trunk;
  const bottom = ground - trunk;
  const top = bottom - crown + 1;
  g.rect(x + 2, bottom + 1, 1, trunk, Px.Outline);
  g.set(x + 1, top, Px.Outline);
  g.set(x + 2, top, Px.Outline);
  for (let y = top + 1; y <= bottom; y++) {
    g.set(x, y, Px.GrassLight);
    g.set(x + 1, y, Px.GrassLight);
    g.set(x + 2, y, Px.Grass);
    g.set(x + 3, y, y === bottom ? Px.Outline : Px.GrassDark);
  }
  if (crown >= 3) g.set(x, top + 1, Px.Grass);
}

/** 一根柱子的田垄：顶上一行轮廓，下面亮一行、暗一行（按行号，整片田连成横条纹）。 */
function fieldRidge(g: PixelGrid, x: number, h: number, layout: Layout): void {
  const ground = groundRow(layout);
  const rows = Math.min(6, h);
  const top = ground - rows;
  g.rect(x, top, layout.columnWidth, 1, Px.Outline);
  for (let y = top + 1; y <= ground; y++) {
    g.rect(x, y, layout.columnWidth, 1, (ground - y) % 2 === 0 ? Px.GrassDark : Px.GrassLight);
  }
}

// ---------- 1. 灌木 / 花园（矮地貌） ----------

/**
 * 低地貌都画成"连续剪影"：相邻的柱子连成一整片，深色轮廓线只画在整片的上沿和右缘，
 * 台阶的立面才露背光。纹理一律按柱子的绝对序号（anchor + i）排布，不按屏幕 x ——
 * 滚动的时候它们跟着内容走，不会闪。
 * 数据流里矮地貌至少 2 行高（见 shape.ts 的 LOW_MIN_ROWS），所以读得出形状而不是一道颜色。
 * 1 行高的柱子（只有画廊样本里才有）画成篱笆。
 *   风格 0  花篱：受光的绿灌木，每根柱子一朵花，最高的那根是带屋顶的小哨站
 *   风格 1  树丛：每根柱子一棵树
 *   风格 2  田垄：亮暗相间的垄，每三根柱子一个干草垛
 */
export const paintShrub = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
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
    // 1 行：篱笆
    if (h === 1) {
      fence(g, x, layout, rightRows(heights, i) < 1);
      return;
    }
    if (style === 1) {
      tree(g, x, h, ground);
      // 最高的一棵树上挂一个鸟屋
      if (i === maxI && count >= 3) g.set(x + 1, ground - h + 2, Px.WindowLit);
      return;
    }
    if (style === 2) {
      fieldRidge(g, x, h, layout);
      const end = sideEnd(heights, i, ground);
      const top = ground - Math.min(6, h);
      if (end >= top + 1) g.rect(x + w - 1, top + 1, 1, end - top, Px.Outline);
      if ((anchor + i) % 3 === 1 && h >= 3) {
        g.set(x + 1, top, Px.WallLight);
        g.set(x + 2, top, Px.Wall);
      }
      return;
    }
    if (i === maxI && count >= 2 && maxH >= 3) {
      hut(g, x, layout, opt);
      return;
    }
    const rows = Math.min(6, h);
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
  // 三根柱以上的绿篱在最高的那根柱子上立一座小喷泉：石槽 + 点缀色的水柱
  if (style === 0 && count >= 3 && maxI >= 0 && maxH < 3) {
    const fx = x0 + maxI * w + 1;
    g.rect(fx, ground, 3, 1, Px.Stone);
    g.set(fx, ground, Px.StoneLight);
    g.set(fx + 1, ground - 1, Px.Accent);
    g.set(fx + 1, ground - 2, Px.Accent);
  }
};

// ---------- 2. 像素排屋 / 3. 工坊群落 ----------

type RoofKind = "gable" | "shed" | "shedRight" | "flat";

/** 一根柱子上的一栋房子：占 h 行，踩在 base 行上（缺省是地面）。返回墙顶所在的行。 */
function house(
  g: PixelGrid,
  x: number,
  h: number,
  layout: Layout,
  roof: RoofKind,
  opt: PaintOptions,
  body: Material = WALL,
  base = groundRow(layout),
): number {
  const w = layout.columnWidth;
  const top = base - h + 1;
  let bodyTop = top;
  if (h >= 3 && roof !== "flat") {
    if (roof === "gable") {
      g.set(x + 1, top, ROOF.light);
      g.set(x + 2, top, ROOF.base);
    } else if (roof === "shed") {
      g.set(x, top, ROOF.light);
      g.set(x + 1, top, ROOF.base);
    } else {
      g.set(x + 2, top, ROOF.base);
      g.set(x + 3, top, ROOF.shade);
    }
    band(g, x, top + 1, w, ROOF);
    bodyTop = top + 2;
  } else if (h >= 2) {
    band(g, x, top, w, roof === "flat" ? STONE : ROOF);
    bodyTop = top + 1;
  } else {
    band(g, x, top, w, roof === "flat" ? STONE : ROOF);
    return bodyTop;
  }
  wall(g, x, bodyTop, w, base - bodyTop + 1, body);
  const win = windowColor(opt);
  const bh = base - bodyTop + 1;
  if (bh >= 2) g.set(x + 1, bodyTop, win);
  if (bh >= 6) g.set(x + 1, bodyTop + 3, win);
  if (bh >= 4) {
    g.set(x + 2, base - 1, win);
    g.set(x + 2, base, Px.Outline);
  } else if (bh >= 2) {
    g.set(x + 2, base, win);
  }
  return bodyTop;
}

/** 平顶楼：顶上一行石檐，墙上是错格排的窗。返回墙顶所在的行。 */
function flatHouse(
  g: PixelGrid,
  x: number,
  h: number,
  layout: Layout,
  opt: PaintOptions,
  base = groundRow(layout),
): number {
  const w = layout.columnWidth;
  const top = base - h + 1;
  band(g, x, top, w, STONE);
  if (h < 2) return top;
  const bodyTop = top + 1;
  wall(g, x, bodyTop, w, base - bodyTop + 1, WALL);
  const win = windowColor(opt);
  for (let y = bodyTop; y <= base - 1; y += 3) g.set(x + 1, y, win);
  for (let y = bodyTop + 2; y <= base - 1; y += 3) g.set(x + 2, y, win);
  return bodyTop;
}

/**
 * 排屋：每根柱子一栋相连的小楼。
 *   风格 0  红顶排屋：人字顶、奶油墙
 *   风格 1  平顶公寓：石檐平顶，楼顶按柱子的绝对序号放楼梯间或天线，窗错格排
 *   风格 2  灰墙村舍：石墙、屋顶向右倾，每三根柱子一根烟囱，门口一盆花
 */
export const paintRowhouses = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
  const base = groundRow(layout);
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const x = x0 + i * layout.columnWidth;
    if (style === 1) {
      flatHouse(g, x, h, layout, opt);
      const top = base - h + 1;
      const r = hash2(anchor + i, 7) % 3;
      if (r === 0 && h >= 5 && top - 1 >= 0) {
        g.set(x + 1, top - 1, Px.StoneLight);
        g.set(x + 2, top - 1, Px.Stone);
      } else if (r === 1 && h >= 6 && top - 2 >= 0) {
        g.set(x + 2, top - 1, Px.Outline);
        g.set(x + 2, top - 2, Px.Accent);
      }
      return;
    }
    if (style === 2) {
      const bodyTop = house(g, x, h, layout, "shedRight", opt, STONE);
      const top = base - h + 1;
      if ((anchor + i) % 3 === 0 && h >= 4 && top - 1 >= 0) {
        g.set(x + 3, top - 1, Px.StoneShade);
      }
      if (base - bodyTop + 1 >= 2) g.set(x + 1, base, FLOWERS[(anchor + i) % 3] ?? Px.Roof);
      return;
    }
    house(g, x, h, layout, "gable", opt);
  });
};

/**
 * 工坊：有烟囱、有厂房门的楼群，轮廓是锯齿（见 shape.ts）。
 *   风格 0  锯齿屋顶：单坡顶，隔一根柱子一个烟囱或一扇厂门
 *   风格 1  烟囱厂房：石檐平顶、两格宽的厂门，隔一根柱子一根高烟囱
 *   风格 2  拱顶仓库：奶油墙、圆拱顶、拱形大门
 */
export const paintWorkshop = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
  const ground = groundRow(layout);
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const x = x0 + i * layout.columnWidth;
    const top = topRow(layout, h);
    if (style === 1) {
      const bodyTop = flatHouse(g, x, h, layout, opt);
      if (ground - bodyTop + 1 >= 4) g.rect(x + 1, ground - 1, 2, 2, Px.Outline);
      if ((anchor + i) % 2 === 0 && h >= 4 && top - 3 >= 0) {
        g.rect(x + 3, top - 3, 1, 3, Px.StoneShade);
        if (top - 4 >= 0) g.set(x + 3, top - 4, Px.Outline);
      }
      return;
    }
    if (style === 2) {
      if (h >= 3) {
        g.set(x + 1, top, ROOF.light);
        g.set(x + 2, top, ROOF.shade);
        band(g, x, top + 1, layout.columnWidth, ROOF);
        wall(g, x, top + 2, layout.columnWidth, ground - top - 1, WALL);
      } else {
        band(g, x, top, layout.columnWidth, ROOF);
        wall(g, x, top + 1, layout.columnWidth, ground - top, WALL);
      }
      const bodyTop = h >= 3 ? top + 2 : top + 1;
      const bh = ground - bodyTop + 1;
      if (bh >= 4) {
        g.rect(x + 1, ground - 1, 2, 2, Px.Outline);
        g.set(x + 1, ground - 2, Px.Outline);
      } else if (bh >= 2) {
        g.set(x + 1, bodyTop, windowColor(opt));
      }
      if (bh >= 5) g.set(x + 2, bodyTop, windowColor(opt));
      return;
    }
    house(g, x, h, layout, "shed", opt);
    if (h >= 4 && (anchor + i) % 2 === 0 && top - 1 >= 0) g.set(x + 1, top - 1, Px.RoofShade);
    if (h >= 4 && (anchor + i) % 2 === 1) {
      g.set(x + 1, ground, windowColor(opt));
      g.set(x + 1, ground - 1, Px.Outline);
      g.set(x + 2, ground - 1, Px.Outline);
    }
  });
};

// ---------- 4. 台地山城 ----------

/**
 * 台地：一路向上（或向下）的台阶（见 shape.ts）。
 *   风格 0  石阶山城：石墙上开窗，台阶的棱是轮廓线，最高处一面旗
 *   风格 1  梯田：土黄的埂，顶上一行庄稼，最低一级是水田
 *   风格 2  吊脚楼：台阶上各架一栋小楼，楼下一格一格的柱脚
 */
export const paintTerrace = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  _anchor = 0,
  style = 0,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const win = windowColor(opt);
  const low = Math.min(...heights.filter((h) => h > 0));
  let maxI = -1;
  heights.forEach((h, i) => {
    if (h > 0 && (maxI < 0 || h > (heights[maxI] ?? 0))) maxI = i;
  });
  heights.forEach((h, i) => {
    if (h <= 0) return;
    const x = x0 + i * cw;
    const top = topRow(layout, h);
    const left = heights[i - 1] ?? 0;
    const right = heights[i + 1] ?? 0;
    if (style === 1) {
      // 梯田
      const crops = h === low ? Px.Window : Px.GrassLight;
      g.rect(x, top, cw, 1, crops);
      g.set(x, top, Px.Outline);
      wall(g, x, top + 1, cw, ground - top, WALL);
      // 每一级的埂：隔一级开一道出水口
      if ((ground - top) % 4 === 1) g.set(x + 3, top, Px.WallShade);
      if (h > right) g.rect(x + cw - 1, top + 1, 1, Math.min(h - right, ground - top), Px.Outline);
      return;
    }
    if (style === 2) {
      // 吊脚楼：楼占顶部至多 5 行，下面的柱脚落到地面
      const hh = Math.min(5, h);
      const base = top + hh - 1;
      house(g, x, hh, layout, "gable", opt, WALL, base);
      if (base + 1 <= ground) g.rect(x + 1, base + 1, cw - 2, 1, Px.WallShade);
      g.rect(x, base + 1, 1, ground - base, Px.Outline);
      g.rect(x + cw - 1, base + 1, 1, ground - base, Px.Outline);
      return;
    }
    // 石阶山城
    wall(g, x, top, cw, ground - top + 1, STONE);
    if (h > left) g.rect(x, top, 1, h - left, Px.Outline);
    if (h > right) g.rect(x + cw - 1, top, 1, h - right, Px.Outline);
    g.set(x + 1, top, Px.StoneLight);
    g.set(x + 2, top, Px.StoneLight);
    for (let y = top + 3; y <= ground - 2; y += 3) tallWindow(g, x + 2, y, win);
    if (i === maxI && h >= 8 && top - 1 >= 0) flag(g, x + 1, top - 1);
  });
};

// ---------- 5. 宫殿 / 6. 城堡的共同件 ----------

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

/** 穹顶：顶上一格点缀的宝顶，下面是三行圆顶。返回占用的行数。 */
function dome(g: PixelGrid, cx: number, top: number): number {
  g.set(cx, top, Px.Accent);
  for (let i = -1; i <= 1; i++)
    g.set(cx + i, top + 1, i < 0 ? Px.RoofLight : i > 0 ? Px.RoofShade : Px.Roof);
  for (let i = -2; i <= 2; i++) {
    g.set(cx + i, top + 2, i < 0 ? Px.RoofLight : i > 0 ? Px.RoofShade : Px.Roof);
  }
  return 3;
}

/** 城垛：每隔一格一个垛口。 */
function battlement(g: PixelGrid, x: number, y: number, w: number): void {
  for (let i = 0; i < w; i += 2) g.set(x + i, y, Px.StoneLight);
}

// ---------- 5. 宫殿 ----------

/**
 * 宫殿：几栋宽楼，中间那栋最高（见 shape.ts 把轮廓整成左右对称）。
 *   风格 0  尖顶宫殿：石墙、陶土屋檐、两端的金饰，正中一座尖顶
 *   风格 1  穹顶宫殿：正中一个圆穹顶，两翼各一个小穹顶
 *   风格 2  双塔宫殿：奶油墙，正中那栋楼的两角各立一座小塔
 */
export const paintPalace = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  _anchor = 0,
  style = 0,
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
    if (idx === ci && style === 0) {
      const used = spire(g, cx, top, w);
      if (b.h >= used + 5) top += used;
    } else if (idx === ci && style === 1) {
      const used = dome(g, cx, top);
      if (b.h >= used + 5) top += used;
    } else if (style === 1 && top - 2 >= 0) {
      // 两翼的小穹顶
      g.set(cx, top - 2, Px.Accent);
      g.set(cx - 1, top - 1, Px.RoofLight);
      g.set(cx, top - 1, Px.Roof);
      g.set(cx + 1, top - 1, Px.RoofShade);
    }
    // 屋檐：陶土色横带，两端各一格金饰
    band(g, x, top, w, style === 2 ? STONE : ROOF);
    g.set(x, top, Px.WindowLit);
    g.set(x + w - 1, top, Px.WindowLit);
    wall(g, x, top + 1, w, ground - top, style === 2 ? WALL : STONE);
    if (idx === ci && style === 2 && b.h >= 8 && top - 2 >= 0) {
      // 正中那栋楼的两角各立一座小塔
      for (const tx of [x, x + w - 2]) {
        wall(g, tx, top - 2, 2, 2, STONE);
        g.set(tx, top - 3, Px.Accent);
      }
    }
    // 高窗：一格里宽、两格里高，每 3 像素一扇、每 3 行一层
    for (let wx = x + 2; wx <= x + w - 3; wx += 3) {
      for (let y = top + 3; y <= ground - 2; y += 3) {
        tallWindow(g, wx, y, win);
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

/** 塔顶：城垛 / 锥顶 / 旗台。 */
function castleCrown(g: PixelGrid, x: number, w: number, top: number, style: number): number {
  if (style === 1) {
    // 锥顶：三行的圆锥 + 一格旗尖
    const cx = x + Math.floor(w / 2);
    g.set(cx, top, Px.Accent);
    g.set(cx - 1, top + 1, Px.RoofLight);
    g.set(cx, top + 1, Px.Roof);
    g.set(cx + 1, top + 1, Px.RoofShade);
    for (let i = 0; i < w; i++) g.set(x + i, top + 2, i < w / 2 ? Px.RoofLight : Px.RoofShade);
    return 3;
  }
  battlement(g, x, top, w);
  return 1;
}

function castleTower(
  g: PixelGrid,
  x: number,
  w: number,
  h: number,
  layout: Layout,
  win: number,
  flagOn: boolean,
  style: number,
): void {
  const ground = groundRow(layout);
  const top = topRow(layout, h);
  const cx = x + Math.floor((w - 1) / 2);
  const used = castleCrown(g, x, w, top, style);
  // 楼体从塔顶下面一行起；塔够高的话锥顶占的是楼体自己的行
  const bodyTop = style === 1 && h >= used + 5 ? top + used : top + 1;
  if (style !== 1) g.rect(x, top + 1, w, 1, Px.Outline);
  wall(g, x, bodyTop + (style === 1 ? 0 : 1), w, ground - bodyTop + 1, STONE);
  const from = bodyTop + 3;
  // 箭窗：一格里宽、两格里高，每隔三行一层，左右错开
  for (let y = from, k = 0; y <= ground - 3; y += 3, k++) {
    const wx = w >= 6 ? (k % 2 === 0 ? cx - 2 : cx + 2) : cx;
    tallWindow(g, wx, y, win);
  }
  if (flagOn && top - 2 >= 0) {
    g.set(x + 1, top - 1, Px.Outline);
    g.set(x + 1, top - 2, Px.Outline);
    g.set(x + 2, top - 2, Px.RoofLight);
    g.set(x + 3, top - 2, Px.Roof);
    g.set(x + 2, top - 1, Px.Roof);
    g.set(x + 3, top - 1, Px.RoofShade);
  }
}

/**
 * 城堡：两端是角楼，中间是一段等高的城墙（见 shape.ts）。
 *   风格 0  城垛城堡：角楼带城垛和旗，城墙开一座门楼
 *   风格 1  尖顶城堡：角楼是圆锥顶，墙上有箭窗
 *   风格 2  要塞：城墙也带城垛，墙上每隔几格挂一面旗
 */
export const paintCastle = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  _anchor = 0,
  style = 0,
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
  castleTower(g, x0, lt * cw, leftH, layout, win, leftH >= rightH, style);
  castleTower(g, x0 + (rt + 1) * cw, (n - rt - 1) * cw, rightH, layout, win, rightH > leftH, style);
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
      battlement(g, x, top, w);
      wall(g, x, top + 1, w, ground - top, STONE);
      const gx = x + Math.floor((w - 3) / 2);
      g.set(gx + 1, ground - 2, Px.Outline);
      g.rect(gx, ground - 1, 3, 2, Px.Outline);
      if (style === 1) {
        for (let sx = x + 2; sx <= x + w - 3; sx += 4) {
          if (Math.abs(sx - (gx + 1)) > 2) tallWindow(g, sx, top + 2, win);
        }
      } else if (style === 2) {
        for (let bx = x + 2; bx <= x + w - 3; bx += 5) {
          if (Math.abs(bx - (gx + 1)) > 2) {
            g.set(bx, top + 1, Px.Roof);
            g.set(bx, top + 2, Px.RoofShade);
          }
        }
      }
    }
  }
};

// ---------- 7. 双塔大桥 ----------

/**
 * 大桥：两座塔（见 shape.ts 把其余柱子压到桥面高度）。
 *   风格 0  悬索桥：塔顶之间一根悬索，桥面下有桥墩
 *   风格 1  石拱桥：塔是门楼，桥面下一个圆拱
 *   风格 2  水坝：两座塔之间是一整面坝体，坝顶溢流
 */
export const paintBridge = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const pair = twinPeaks(heights);
  if (!pair) {
    paintRowhouses(g, x0, heights, layout, opt, anchor);
    return;
  }
  const win = windowColor(opt);
  const { i: pi, j: pj } = pair;
  const hi = heights[pi] ?? 0;
  const hj = heights[pj] ?? 0;
  const xi = x0 + pi * cw;
  const xj = x0 + pj * cw;
  let deckH = 0;
  heights.forEach((h, m) => {
    if (m !== pi && m !== pj && h > deckH) deckH = h;
  });
  const deckTop = topRow(layout, Math.max(1, deckH));

  // 塔
  for (const [x, h] of [
    [xi, hi],
    [xj, hj],
  ] as const) {
    const top = topRow(layout, h);
    if (style === 0) {
      g.set(x, top, Px.StoneLight);
      g.set(x + 2, top, Px.StoneLight);
      g.rect(x, top + 1, cw, 1, Px.Outline);
      wall(g, x, top + 2, cw, ground - top - 1, STONE);
      if (top - 1 >= 0) g.set(x + 1, top - 1, Px.Accent);
    } else if (style === 1) {
      band(g, x, top, cw, ROOF);
      if (top - 1 >= 0) {
        g.set(x + 1, top - 1, Px.RoofLight);
        g.set(x + 2, top - 1, Px.Roof);
      }
      wall(g, x, top + 1, cw, ground - top, STONE);
    } else {
      g.rect(x, top, cw, 1, Px.Outline);
      wall(g, x, top + 1, cw, ground - top, STONE);
      for (let y = top + 2; y <= ground - 3; y += 3) {
        g.set(x + 1, y, win);
        g.set(x + 2, y, win);
      }
    }
  }

  const left = xi + cw;
  const right = xj;
  // 桥面下的柱子
  heights.forEach((h, m) => {
    if (h <= 0 || m === pi || m === pj) return;
    const x = x0 + m * cw;
    const top = topRow(layout, h);
    if (style === 1 && m > pi && m < pj) return; // 拱下面不画桥墩
    g.rect(x, top, cw, 1, Px.Outline);
    wall(g, x, top + 1, cw, ground - top, STONE);
  });

  // 桥面
  const deckRows = deckH > 0 ? 1 : 0;
  if (deckRows > 0) {
    g.rect(xi, deckTop, right - xi + cw, 1, Px.Outline);
    g.rect(xi, deckTop + 1, right - xi + cw, 1, Px.StoneLight);
    g.rect(xi, deckTop + 2, right - xi + cw, 1, Px.Stone);
  }
  if (style === 1) {
    // 圆拱：桥面下一段半圆的轮廓，拱和桥面之间填石，拱里面露出来
    const mid = (left + right) / 2;
    const half = Math.max(1, (right - left) / 2);
    const amp = ground - deckTop - 2;
    if (amp < 1) return;
    for (let px = left; px < right; px++) {
      const t = (px + 0.5 - mid) / half;
      // 拱顶在正中（紧贴桥面），两端落到地面
      const arc = deckTop + 2 + Math.round(amp * (1 - Math.sqrt(Math.max(0, 1 - t * t))));
      if (arc > deckTop + 2) g.set(px, deckTop + 2, Px.StoneLight);
      if (arc <= ground) {
        g.set(px, arc, Px.Outline);
        // 拱里面：背光的石面
        g.rect(px, arc + 1, 1, ground - arc, Px.StoneShade);
      }
    }
    return;
  }
  if (style === 2) {
    // 坝体：两座塔之间从桥面一直填到地面，坝顶溢流
    g.rect(left, deckTop + 3, right - left, ground - deckTop - 2, Px.Stone);
    for (let px = left + 1; px < right; px += 3) {
      g.set(px, deckTop + 1, Px.Accent);
      g.set(px, deckTop + 2, Px.Window);
      g.set(px, deckTop + 3, Px.Window);
    }
    return;
  }
  // 悬索：从两座塔顶垂到桥面上方
  const yi = topRow(layout, hi) + 2;
  const yj = topRow(layout, hj) + 2;
  const sag = Math.min(deckTop - 2 - yi, deckTop - 2 - yj);
  if (sag <= 0) return;
  for (let px = xi + 1; px <= xj + 2; px++) {
    const t = (px - xi - 1) / Math.max(1, xj + 1 - xi);
    const y = yi + (yj - yi) * t + sag * 4 * t * (1 - t);
    const ry = Math.round(y);
    g.set(px, ry, Px.Outline);
    // 吊杆：每隔两格一根
    if ((px - xi) % 2 === 0 && ry + 1 < deckTop) g.set(px, ry + 1, Px.Outline);
  }
};

// ---------- 8. 通天高塔 ----------

function argmax(values: readonly number[]): number {
  let best = -1;
  values.forEach((v, i) => {
    if (best < 0 || v > (values[best] ?? 0)) best = i;
  });
  return best;
}

/**
 * 高塔：平地上孤零零一座（见 shape.ts 把其余柱子压矮）。
 *   风格 0  石塔：信标、锥顶、比柱宽的塔房
 *   风格 1  灯塔：红白相间的塔身，顶上一盏灯
 *   风格 2  观光塔：细塔身，上半截一个观景盘，顶上一根天线
 */
export const paintTower = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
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
    anchor,
    style === 0 ? 0 : 1,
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
  if (style === 1) {
    // 灯塔
    put(cx, top - 1, Px.Accent);
    put(cx, top, Px.Outline);
    put(cx + 1, top, Px.Outline);
    for (let y = top + 1; y <= ground - 2; y++) {
      const stripes = Math.floor((y - top) / 3) % 2 === 0 ? ROOF : WALL;
      put(cx, y, stripes.light);
      put(cx + 1, y, stripes.shade);
    }
    put(cx, ground - 1, Px.StoneLight);
    put(cx + 1, ground - 1, Px.StoneLight);
    put(cx + 2, ground - 1, Px.StoneShade);
    put(cx, ground, Px.Outline);
    put(cx + 1, ground, Px.Outline);
    put(cx + 2, ground, Px.StoneShade);
    return;
  }
  if (style === 2) {
    // 观光塔
    put(cx, top - 1, Px.Accent);
    put(cx, top, Px.Outline);
    put(cx, top + 1, Px.Outline);
    for (let i = 0; i < cw; i++) put(x + i, top + 2, Px.StoneLight);
    for (let i = 0; i < cw; i++) put(x + i, top + 3, win);
    for (let i = 0; i < cw; i++) put(x + i, top + 4, Px.Outline);
    const mid = Math.floor((top + 5 + ground) / 2);
    for (let y = top + 5; y <= ground - 2; y++) {
      const wide = y > mid;
      put(cx, y, Px.StoneLight);
      put(cx + 1, y, Px.StoneShade);
      if (wide) put(cx + 2, y, Px.StoneShade);
    }
    put(cx, ground - 1, Px.Outline);
    put(cx, ground, Px.Outline);
    return;
  }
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

// ---------- 9. 风车田野 ----------

/** 风车：两行的帽、方身子，帽前一个十字风翼。 */
function mill(g: PixelGrid, x: number, h: number, layout: Layout, opt: PaintOptions): void {
  const ground = groundRow(layout);
  const top = topRow(layout, h);
  if (h >= 3) {
    g.set(x + 1, top, Px.RoofLight);
    g.set(x + 2, top, Px.RoofShade);
    wall(g, x, top + 2, layout.columnWidth, ground - top - 1, WALL);
  } else {
    band(g, x, top, layout.columnWidth, ROOF);
    wall(g, x, top + 1, layout.columnWidth, ground - top, WALL);
  }
  g.set(x + 2, ground, Px.Outline);
  if (h >= 6) g.set(x + 1, ground - 2, windowColor(opt));
  // 风翼：一根横杆穿过帽檐、上下各一截，轴在正中（比柱子宽，翼尖伸到两侧的田垄上空）
  const hubY = top + 1;
  if (hubY - 2 >= 0) g.set(x + 2, hubY - 2, Px.Outline);
  g.set(x + 2, hubY - 1, Px.Outline);
  for (let i = -2; i <= 2; i++) g.set(x + 2 + i, hubY, Px.Outline);
  g.set(x + 2, hubY + 1, Px.Outline);
  g.set(x + 2, hubY + 2, Px.Outline);
  g.set(x + 2, hubY, Px.Accent);
}

/** 小教堂：石墙人字顶，顶上一个十字。 */
function chapel(g: PixelGrid, x: number, h: number, layout: Layout, opt: PaintOptions): void {
  const top = topRow(layout, h);
  const cx = x + 2;
  if (h >= 5 && top - 2 >= 0) {
    g.set(cx, top - 2, Px.Accent);
    g.set(cx - 1, top - 1, Px.Accent);
    g.set(cx, top - 1, Px.Accent);
  }
  const bodyTop = house(g, x, h, layout, "gable", opt, STONE);
  if (groundRow(layout) - bodyTop >= 3) g.set(x + 1, bodyTop + 2, Px.WindowLit);
}

/** 谷仓：奶油墙、单坡顶，一扇两格宽的大门，门边堆着干草。 */
function barn(g: PixelGrid, x: number, h: number, layout: Layout, opt: PaintOptions): void {
  const ground = groundRow(layout);
  const bodyTop = house(g, x, h, layout, "shed", opt, WALL);
  if (ground - bodyTop + 1 >= 4) {
    g.rect(x + 1, ground - 2, 2, 3, Px.Outline);
    g.set(x + 1, ground - 2, Px.WallLight);
    g.set(x + 2, ground - 2, Px.WallLight);
  }
  g.set(x, ground, Px.WindowLit);
}

/**
 * 风车田野：稀疏的几根小峰，其余是两行高的田垄（见 shape.ts）。
 *   风格 0  风车
 *   风格 1  小教堂
 *   风格 2  谷仓
 */
export const paintWindmill = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
  const cw = layout.columnWidth;
  paintShrub(
    g,
    x0,
    heights.map((h) => (h > 2 ? 0 : h)),
    layout,
    opt,
    anchor,
    2,
  );
  heights.forEach((h, i) => {
    if (h <= 2) return;
    const x = x0 + i * cw;
    if (style === 1) chapel(g, x, h, layout, opt);
    else if (style === 2) barn(g, x, h, layout, opt);
    else mill(g, x, h, layout, opt);
  });
};

// ---------- 10. 巨型建筑群 ----------

/** 把高度序列并成几栋楼：相邻且等高的柱子并成一栋，每栋至多 3 根柱宽。 */
function slabBlocks(heights: readonly number[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < heights.length) {
    let j = i;
    while (j + 1 < heights.length && heights[j + 1] === heights[i] && j - i < 2) j++;
    if ((heights[i] ?? 0) > 0) blocks.push({ start: i, end: j, h: heights[i] ?? 0 });
    i = j + 1;
  }
  return blocks;
}

/**
 * 巨型建筑群：几栋宽大的板楼（见 shape.ts 按 3 行一级整成平台）。
 *   风格 0  板楼：石面、成格的窗，隔一栋一根天线
 *   风格 1  玻璃幕墙：一列窗一列石面相间，每隔三行一道楼板
 *   风格 2  阶梯巨构：楼顶一级一级收进去，陶土色的踏步
 */
export const paintMega = (
  g: PixelGrid,
  x0: number,
  heights: readonly number[],
  layout: Layout,
  opt: PaintOptions,
  anchor = 0,
  style = 0,
): void => {
  const ground = groundRow(layout);
  const cw = layout.columnWidth;
  const win = windowColor(opt);
  slabBlocks(heights).forEach((b) => {
    const x = x0 + b.start * cw;
    const w = (b.end - b.start + 1) * cw;
    const h = b.h;
    const top = topRow(layout, h);
    if (style === 1) {
      // 玻璃幕墙
      g.rect(x, top, w, 1, Px.Outline);
      for (let px = 0; px < w; px++) {
        const glass = (anchor * cw + b.start * cw + px) % 2 === 0;
        for (let y = top + 1; y <= ground; y++) {
          if ((ground - y) % 4 === 0) {
            g.set(x + px, y, Px.StoneShade);
          } else if (!glass) {
            g.set(x + px, y, Px.StoneLight);
          } else {
            const lit = opt.night && hash2(anchor * cw + b.start * cw + px, y) % 3 === 0;
            g.set(x + px, y, lit ? Px.WindowLit : Px.Window);
          }
        }
      }
      return;
    }
    let bodyTop = top + 1;
    if (style === 2) {
      // 阶梯楼顶：宽楼收两级，窄楼收一级
      const steps = Math.min(3, Math.max(1, Math.floor(w / cw)));
      for (let s = 0; s < steps; s++) {
        const inset = Math.floor(((steps - 1 - s) * w) / (2 * steps + 1));
        wall(g, x + inset, top + s, w - 2 * inset, 1, ROOF);
      }
      bodyTop = top + steps;
      wall(g, x, bodyTop, w, ground - bodyTop + 1, STONE);
      for (let y = bodyTop + 2; y <= ground - 1; y += 3) {
        for (let cx = x + 1; cx <= x + w - 2; cx += 2) g.set(cx, y, win);
      }
      return;
    }
    if ((anchor + b.start) % 2 === 0 && top - 3 >= 0) {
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
  });
};

export const PAINTERS: Readonly<Record<TerrainType, Painter>> = {
  shrub: paintShrub,
  rowhouses: paintRowhouses,
  workshop: paintWorkshop,
  terrace: paintTerrace,
  palace: paintPalace,
  castle: paintCastle,
  bridge: paintBridge,
  tower: paintTower,
  windmill: paintWindmill,
  mega: paintMega,
};

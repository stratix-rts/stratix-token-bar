import { mkdirSync, writeFileSync } from "node:fs";
import { PixelGrid } from "../src/core/grid.ts";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import { paintStream, TerrainStream } from "../src/core/stream.ts";
import {
  type BackgroundOffsets,
  paintGrass,
  TERRAIN_LABELS,
} from "../src/core/terrain/painters.ts";
import {
  type DesignTokens,
  darkTokens,
  easings,
  lightTokens,
  paletteFromTokens,
} from "../src/theme/index.ts";
import { encodePng } from "./png.ts";
import { Raster } from "./sheet.ts";

/**
 * 放大看一条滚动的地貌条，并量两件事：
 *   闪烁  相隔 dx 像素的两帧，重叠区域里地貌画过的像素应当一个不变，变了的就是闪。
 *   视差  背景的天空、地面两层各自挪了多少像素（贴着内容走的要挪 dx，钉住的是 0）。
 * 上下叠 FRAMES 帧，每帧地貌滚过 dx 像素。
 *   npx tsx tools/stream-zoom.ts [light|dark] [zoom] [滚动像素数] [帧数]
 */
const [, , themeName = "light", zoomArg = "14", dxArg = "4", framesArg = "2"] = process.argv;
const zoom = Number(zoomArg);
const dx = Number(dxArg);
const FRAMES = Math.max(2, Number(framesArg) || 2);
/** 视差系数，和令牌默认值一致。 */
const PARALLAX = { sky: 0.2, ground: 0.5 };
const tokens: DesignTokens = themeName === "dark" ? darkTokens : lightTokens;
const palette = parsePalette(paletteFromTokens(tokens.color));
const layout = DEFAULT_LAYOUT;
const opt = { night: tokens.shading.night };

const COLUMN_MS = 300;
const WIDTH = 400;
// 一段精心排过的数据：空地、篱笆、灌木、花园、楼群、矮地貌、楼群
const DATA = [
  // 空地（低于 4%）
  ...[30, 20, 0, 10, 25, 15, 0, 20, 35, 5],
  // 矮灌木 + 篱笆 + 空柱
  ...[100, 118, 0, 0, 125, 140, 0, 0, 118, 0],
  // 花园：连续的低值
  ...[80, 95, 70, 110, 100, 85, 120, 90, 105, 75],
  // 楼群
  ...[500, 800, 650, 900, 700, 850, 600, 950, 750, 880],
  // 矮地貌贴着楼群
  ...[140, 60, 130, 90, 150, 100, 125, 70, 145, 110],
  // 楼群
  ...[700, 600, 900, 1000, 750, 850, 950, 650, 800, 720],
  // 再来一段灌木
  ...[100, 128, 0, 112, 0, 140, 0, 130, 118, 0],
];

const s = new TerrainStream(layout);
for (const [i, v] of DATA.entries()) s.push(v, i * COLUMN_MS);
const grow = { duration: tokens.motion.grow.duration, ease: easings[tokens.motion.grow.easing] };

function frame(
  now: number,
  bgOnly = false,
): { g: PixelGrid; types: string; background: BackgroundOffsets } {
  const view = s.view({
    now,
    width: WIDTH,
    columnMs: COLUMN_MS,
    windowColumns: 10,
    grow,
    peakTau: 8000,
    floor: 0.04,
    parallax: PARALLAX,
  });
  const g = new PixelGrid(WIDTH, layout.rows);
  if (bgOnly) paintGrass(g, layout, opt, view.background);
  else paintStream(g, view, layout, opt);
  return {
    g,
    background: view.background,
    types: view.clusters.map((c) => `${c.x}:${TERRAIN_LABELS[c.type] ?? c.type}`).join(" | "),
  };
}

// 让最右边一组柱子都长完；之后每帧地貌滚过 dx 像素
const T0 = DATA.length * COLUMN_MS + 2000;
const DT = (dx * COLUMN_MS) / layout.columnWidth;
// 按时间顺序出帧（滚动距离是累加的）；每帧再出一张同一时刻的纯背景，用来认出哪些像素是地貌
const shots: PixelGrid[] = [];
const backs: PixelGrid[] = [];
const offsets: BackgroundOffsets[] = [];
let types = "";
for (let k = 0; k < FRAMES; k++) {
  const a = frame(T0 + k * DT);
  shots.push(a.g);
  types = a.types;
  offsets.push(a.background);
  backs.push(frame(T0 + k * DT, true).g);
}

// 闪烁：a 的 (x + dx) 和 b 的 (x) 是同一块地貌。两帧里都等于各自背景的像素不是地貌画的，跳过
let compared = 0;
let diff = 0;
const diffCols = new Map<number, number>();
const [a, b] = [shots[0], shots[1]];
const [ba, bb] = [backs[0], backs[1]];
if (!a || !b || !ba || !bb) throw new Error("frames");
const X1 = 400 - 60;
for (let x = 0; x < X1; x++) {
  for (let y = 0; y < layout.rows; y++) {
    if (a.get(x + dx, y) === ba.get(x + dx, y) && b.get(x, y) === bb.get(x, y)) continue;
    compared++;
    if (a.get(x + dx, y) !== b.get(x, y)) {
      diff++;
      diffCols.set(x, (diffCols.get(x) ?? 0) + 1);
    }
  }
}
console.log(
  `flicker: ${diff} px differ over ${compared} compared (${((diff / compared) * 100).toFixed(2)}%); columns with diffs: ${[...diffCols.keys()].length}`,
);
if (diff > 0) console.log(`cols: ${[...diffCols.keys()].join(",")}`);
console.log(`a: ${types}`);

// 视差：两帧背景在同一个屏幕位置比，变了多少像素（0 = 这层钉在屏幕上）
const horizon = layout.rows - layout.groundRows;
let skyMoved = 0;
let groundMoved = 0;
for (let x = 0; x < WIDTH; x++) {
  for (let y = 0; y < layout.rows; y++) {
    if (ba.get(x, y) === bb.get(x, y)) continue;
    if (y < horizon) skyMoved++;
    else groundMoved++;
  }
}
const last = offsets.at(-1);
const first = offsets[0];
if (!last || !first) throw new Error("offsets");
console.log(
  `parallax (地貌滚 ${(FRAMES - 1) * dx} px): 天空 ${first.sky.toFixed(1)} → ${last.sky.toFixed(1)} px，${skyMoved} px 变了；地面 ${first.ground.toFixed(1)} → ${last.ground.toFixed(1)} px，${groundMoved} px 变了`,
);

const r = new Raster(WIDTH * zoom, (layout.rows + 2) * zoom * FRAMES);
r.fill(tokens.shading.night ? [21, 25, 28] : [244, 241, 234]);
shots.forEach((g, k) => {
  r.blitGrid(g, palette, 0, k * (layout.rows + 2) * zoom, zoom);
});
mkdirSync("/tmp", { recursive: true });
const file = `/tmp/ttb-stream-${tokens.name}-${Date.now().toString(36)}.png`;
writeFileSync(file, encodePng(r.width, r.height, r.data));
console.log(`${file} ${r.width}x${r.height}`);

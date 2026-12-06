import { mkdirSync, writeFileSync } from "node:fs";
import { PixelGrid } from "../src/core/grid.ts";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import { paintStream, TerrainStream } from "../src/core/stream.ts";
import { paintGrass, TERRAIN_LABELS } from "../src/core/terrain/painters.ts";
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
 * 放大看一条滚动的地貌条，并量"闪烁"：
 * 相隔 dx 像素的两帧，重叠区域里跟着内容走的像素应当一个不变，变了的就是闪。
 *   npx tsx tools/stream-zoom.ts [light|dark] [zoom] [滚动像素数]
 */
const [, , themeName = "light", zoomArg = "14", dxArg = "4"] = process.argv;
const zoom = Number(zoomArg);
const dx = Number(dxArg);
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

function frame(now: number, bgOnly = false): { g: PixelGrid; types: string } {
  const view = s.view({
    now,
    width: WIDTH,
    columnMs: COLUMN_MS,
    windowColumns: 10,
    grow,
    peakTau: 8000,
    floor: 0.04,
  });
  const g = new PixelGrid(WIDTH, layout.rows);
  if (bgOnly) paintGrass(g, layout, opt);
  else paintStream(g, view, layout, opt);
  return {
    g,
    types: view.clusters.map((c) => `${c.x}:${TERRAIN_LABELS[c.type] ?? c.type}`).join(" | "),
  };
}

// 让最右边一组柱子都长完
const T0 = DATA.length * COLUMN_MS + 2000;
const a = frame(T0);
const b = frame(T0 + (dx * COLUMN_MS) / layout.columnWidth);
// 背景是钉在屏幕上的（不随内容滚），比的时候把它扣掉
const ba = frame(T0, true).g;
const bb = frame(T0, true).g;

let compared = 0;
let diff = 0;
const diffCols = new Map<number, number>();
const X1 = WIDTH - 60;
for (let x = 0; x < X1; x++) {
  for (let y = 0; y < layout.rows; y++) {
    if (ba.get(x + dx, y) !== bb.get(x, y)) continue;
    compared++;
    const pa = a.g.get(x + dx, y);
    const pb = b.g.get(x, y);
    if (pa !== pb) {
      diff++;
      diffCols.set(x, (diffCols.get(x) ?? 0) + 1);
    }
  }
}
console.log(
  `flicker: ${diff} px differ over ${compared} compared (${((diff / compared) * 100).toFixed(2)}%); columns with diffs: ${[...diffCols.keys()].length}`,
);
console.log(`cols: ${[...diffCols.keys()].join(",")}`);
console.log(`a: ${a.types}`);
console.log(`b: ${b.types}`);

const r = new Raster(WIDTH * zoom, layout.rows * zoom * 2 + zoom * 2);
r.fill(tokens.shading.night ? [21, 25, 28] : [244, 241, 234]);
r.blitGrid(a.g, palette, 0, 0, zoom);
r.blitGrid(b.g, palette, 0, (layout.rows + 2) * zoom, zoom);
mkdirSync("/tmp", { recursive: true });
const file = `/tmp/ttb-stream-${tokens.name}-${Date.now().toString(36)}.png`;
writeFileSync(file, encodePng(r.width, r.height, r.data));
console.log(`${file} ${r.width}x${r.height}`);

import { mkdirSync, writeFileSync } from "node:fs";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import { type Cluster, renderStrip } from "../src/core/render.ts";
import { SAMPLE_CLUSTERS, SHOWCASE_CLUSTERS } from "../src/core/samples.ts";
import { TERRAIN_TYPES } from "../src/core/terrain/painters.ts";
import {
  type DesignTokens,
  darkTokens,
  lightTokens,
  paletteFromTokens,
} from "../src/theme/index.ts";
import { encodePng } from "./png.ts";
import { Raster } from "./sheet.ts";

/**
 * 放大细看某一类地貌（审美迭代时逐张看）。
 *   node tools/zoom.ts <all|showcase|类型名> [light|dark] [zoom] [只看前几根柱]
 * 输出到 /tmp，文件名带时间戳 —— 同名文件看图时会被缓存，改完再看会看成旧图。
 */
const [, , what = "all", themeName = "light", zoomArg = "24", colsArg = ""] = process.argv;
const zoom = Number(zoomArg);
const maxColumns = colsArg ? Number(colsArg) : Number.POSITIVE_INFINITY;
const tokens: DesignTokens = themeName === "dark" ? darkTokens : lightTokens;
const layout = DEFAULT_LAYOUT;
const palette = parsePalette(paletteFromTokens(tokens.color));
const opt = { night: tokens.shading.night };
const margin = 2;
const columnWidth = layout.columnWidth;

const fallback = SAMPLE_CLUSTERS[0];
if (!fallback) throw new Error("no samples");
const at = (i: number): Cluster => SAMPLE_CLUSTERS[i] ?? fallback;

let groups: readonly (readonly Cluster[])[];
if (what === "showcase") groups = [SHOWCASE_CLUSTERS];
else if (what === "all") groups = TERRAIN_TYPES.map((_, i) => [at(i)]);
else groups = [[at(TERRAIN_TYPES.indexOf(what as (typeof TERRAIN_TYPES)[number]))]];

const strips = groups.map((clusters) => {
  const columns = clusters.reduce((n, c) => n + c.heights.length + layout.clusterGap, 0);
  const width = columns * columnWidth + margin * 2;
  return { width, grid: renderStrip(width, clusters, { layout, opt }, margin) };
});
// 两列排布，方便一眼看完
const cols = strips.length > 1 ? 2 : 1;
const cellW = Math.min(
  Math.max(...strips.map((s) => s.width)),
  maxColumns * columnWidth + margin * 2,
);
const cellH = layout.rows + margin * 2;
const r = new Raster(cellW * cols * zoom, Math.ceil(strips.length / cols) * cellH * zoom);
r.fill(tokens.shading.night ? [21, 25, 28] : [244, 241, 234]);
strips.forEach((s, i) => {
  r.blitGrid(s.grid, palette, (i % cols) * cellW * zoom, Math.floor(i / cols) * cellH * zoom, zoom);
});
mkdirSync("/tmp", { recursive: true });
const stamp = Date.now().toString(36);
const file = `/tmp/ttb-zoom-${what}-${tokens.name}-${stamp}.png`;
writeFileSync(file, encodePng(r.width, r.height, r.data));
console.log(`${file} ${r.width}x${r.height}`);

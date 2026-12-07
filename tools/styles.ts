import { mkdirSync, writeFileSync } from "node:fs";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import { renderStrip } from "../src/core/render.ts";
import { SAMPLE_HEIGHTS } from "../src/core/samples.ts";
import { STYLE_COUNT, STYLE_NAMES, styleOfWindow } from "../src/core/terrain/styles.ts";
import {
  type DesignTokens,
  darkTokens,
  lightTokens,
  paletteFromTokens,
} from "../src/theme/index.ts";
import { encodePng } from "./png.ts";
import { Raster } from "./sheet.ts";

/**
 * 风格总览：每类地貌一行，三种风格并排（左起 0、1、2）。
 *   npx tsx tools/styles.ts [light|dark] [zoom] [页码，一页 5 类]
 * 输出到 /tmp，文件名带时间戳。
 */
const [, , themeName = "light", zoomArg = "8", pageArg = "0"] = process.argv;
const zoom = Number(zoomArg);
const page = Number(pageArg);
const tokens: DesignTokens = themeName === "dark" ? darkTokens : lightTokens;
const layout = DEFAULT_LAYOUT;
const palette = parsePalette(paletteFromTokens(tokens.color));
const opt = { night: tokens.shading.night };
const margin = 2;
const types = Object.keys(SAMPLE_HEIGHTS);
const perPage = 5;
const rows = types.slice(page * perPage, (page + 1) * perPage);
if (rows.length === 0) throw new Error(`page ${page} is empty`);
const cellColumns = 12;
const cellW = (cellColumns * layout.columnWidth + margin * 2) * zoom;
const cellH = (layout.rows + margin * 2) * zoom;
const r = new Raster(cellW * STYLE_COUNT, cellH * rows.length);
r.fill(tokens.shading.night ? [21, 25, 28] : [244, 241, 234]);
rows.forEach((type, row) => {
  for (let style = 0; style < STYLE_COUNT; style++) {
    const heights = SAMPLE_HEIGHTS[type as keyof typeof SAMPLE_HEIGHTS] ?? [];
    const grid = renderStrip(
      cellColumns * layout.columnWidth,
      [{ type: type as keyof typeof SAMPLE_HEIGHTS, heights, style }],
      { layout, opt },
      margin,
    );
    r.blitGrid(grid, palette, style * cellW, row * cellH, zoom);
  }
});
mkdirSync("/tmp", { recursive: true });
const stamp = Date.now().toString(36);
const file = `/tmp/ttb-styles-${tokens.name}-${page}-${stamp}.png`;
writeFileSync(file, encodePng(r.width, r.height, r.data));
console.log(
  `${file} ${r.width}x${r.height}`,
  rows
    .map((t) => `${t}: ${(STYLE_NAMES[t as keyof typeof STYLE_NAMES] ?? []).join(" / ")}`)
    .join("; "),
  `styleOfWindow(0..5)=${[0, 1, 2, 3, 4, 5].map(styleOfWindow).join("")}`,
);

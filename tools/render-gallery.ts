import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette, rasterize } from "../src/core/raster.ts";
import { type Cluster, clustersWidth, clusterWidth, renderStrip } from "../src/core/render.ts";
import { Px } from "../src/core/roles.ts";
import { SHOWCASE_CLUSTERS, STYLE_CLUSTERS } from "../src/core/samples.ts";
import { STYLE_COUNT } from "../src/core/terrain/styles.ts";
import {
  type DesignTokens,
  darkTokens,
  hexToRgb,
  lightTokens,
  paletteFromTokens,
} from "../src/theme/index.ts";
import { encodePng } from "./png.ts";
import { Raster } from "./sheet.ts";

/**
 * 无头渲染画廊：同一套渲染代码，在 Node 里直接出 PNG。
 * 用途是"渲染成图 → 肉眼看 → 改"的审美迭代循环；也是看图测试的基图来源。
 *   node tools/render-gallery.ts   →  out/gallery-<theme>.png
 */
const WIDTH = 1920;
// 头部（标题 + 1x/2x 通栏）约 240，十类地貌各一行 × ROW_H，调色板行约 130。
const HEIGHT = 2460;
const EN: readonly string[] = [
  "SHRUB",
  "ROWHOUSES",
  "WORKSHOP",
  "TERRACE",
  "PALACE",
  "CASTLE",
  "BRIDGE",
  "TOWER",
  "WINDMILL",
  "MEGA",
];
const repeat = (clusters: readonly Cluster[], n: number): Cluster[] =>
  Array.from({ length: n }, () => [...clusters]).flat();
const MARGIN = 40;
const OUT_DIR = new URL("../out/", import.meta.url);

type RgbTuple = readonly [number, number, number];

function toTuple(hex: string): RgbTuple {
  const { r, g, b } = hexToRgb(hex);
  return [r, g, b];
}

function sheet(tokens: DesignTokens): Raster {
  const night = tokens.shading.night;
  const bg: RgbTuple = night ? [21, 25, 28] : [244, 241, 234];
  const inkIdx = night ? Px.WallLight : Px.Outline;
  const layout = DEFAULT_LAYOUT;
  const palette = parsePalette(paletteFromTokens(tokens.color));
  const opt = { night };
  const wide1x = renderStrip(
    clustersWidth(repeat(SHOWCASE_CLUSTERS, 5), layout),
    repeat(SHOWCASE_CLUSTERS, 5),
    { layout, opt },
  );
  const wide2x = renderStrip(
    clustersWidth(repeat(SHOWCASE_CLUSTERS, 2), layout),
    repeat(SHOWCASE_CLUSTERS, 2),
    { layout, opt },
  );

  const r = new Raster(WIDTH, HEIGHT);
  r.fill(bg);
  let y = MARGIN;
  const label = (text: string) => {
    r.text(text, MARGIN, y, 2, inkIdx, palette);
    y += 10 + 8;
  };

  r.text(`TOKEN TERRAIN BAR - ${tokens.name.toUpperCase()}`, MARGIN, y, 4, inkIdx, palette);
  y += 20 + 28;

  label("REAL SIZE 1X");
  r.blitGrid(wide1x, palette, MARGIN, y, 1);
  y += 20 + 24;

  label("2X");
  r.blitGrid(wide2x, palette, MARGIN, y, 2);
  y += 40 + 32;

  // 十类地貌各占一行，一行里是它的三种风格
  label("TERRAIN TYPES X STYLES 8X");
  const cardW = 560;
  const cardGap = 80;
  const ROW_H = 20 * 8 + 44;
  const zoom = 8;
  const pad = 6;
  STYLE_CLUSTERS.forEach((sample, i) => {
    const col = i % STYLE_COUNT;
    const row = Math.floor(i / STYLE_COUNT);
    const cx = MARGIN + col * (cardW + cardGap);
    const cy = y + row * ROW_H;
    const w = clusterWidth(sample, layout) + pad * 2;
    const no = String(row + 1).padStart(2, "0");
    r.text(col === 0 ? `${no} ${EN[row] ?? ""}` : `${no}.${col + 1}`, cx, cy, 2, inkIdx, palette);
    r.blitGrid(
      renderStrip(w, [sample], { layout, opt }, pad),
      palette,
      cx,
      cy + ROW_H - 20 * zoom - 8,
      zoom,
    );
  });
  y += 10 * ROW_H + 16;

  label(`PALETTE 1-${(paletteFromTokens(tokens.color).length - 1).toString(16).toUpperCase()}`);
  const gap = 10;
  const sw = Math.floor(
    (WIDTH - MARGIN * 2 - gap * (paletteFromTokens(tokens.color).length - 2)) /
      (paletteFromTokens(tokens.color).length - 1),
  );
  paletteFromTokens(tokens.color).forEach((hex, i) => {
    if (i === 0) return;
    const sx = MARGIN + (i - 1) * (sw + gap);
    r.rect(sx, y, sw, 36, toTuple(hex));
    r.text(i.toString(16).toUpperCase(), sx + 6, y + 44, 2, inkIdx, palette);
  });

  return r;
}

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const tokens of [lightTokens, darkTokens]) {
    const r = sheet(tokens);
    const file = new URL(`gallery-${tokens.name}.png`, OUT_DIR);
    writeFileSync(file, encodePng(r.width, r.height, r.data));
    console.log(`${fileURLToPath(file)}  ${r.width}x${r.height}`);
  }
  // rasterize 走一遍，保证上屏路径（色号 → RGBA）在 Node 里也能跑通。
  const g = renderStrip(452, SHOWCASE_CLUSTERS, { layout: DEFAULT_LAYOUT, opt: { night: false } });
  console.log(
    `rasterized ${rasterize(g, parsePalette(paletteFromTokens(lightTokens.color))).length} bytes`,
  );
}

main();

import type { PixelGrid } from "./core/grid.ts";
import { rasterize } from "./core/raster.ts";

/**
 * 上屏：把色号网格画到 Canvas 2D。
 * 这是整个库唯一碰 Canvas API 的地方；明暗、提亮都只体现为"换一张调色板"。
 */

/** 把调色板朝白色混合（悬浮提亮）。brighten ≤ 0 时原样返回。透明度不动。 */
export function brightenPalette(palette: Uint8ClampedArray, brighten: number): Uint8ClampedArray {
  if (brighten <= 0) return palette;
  const out = new Uint8ClampedArray(palette.length);
  for (let i = 0; i < palette.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const v = palette[i + c] ?? 0;
      out[i + c] = v + (255 - v) * brighten;
    }
    out[i + 3] = palette[i + 3] ?? 0;
  }
  return out;
}

/** 色号网格 → 1:1 的离屏画布（每个逻辑像素占一个画布像素）。 */
export function gridToCanvas(
  grid: PixelGrid,
  palette: Uint8ClampedArray,
  brighten = 0,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = grid.width;
  canvas.height = grid.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  const image = ctx.createImageData(grid.width, grid.height);
  image.data.set(rasterize(grid, brightenPalette(palette, brighten)));
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * 把色号网格放大 scale 倍画到 ctx 的 (x, y)。
 * scale 必须是正整数，且关闭平滑 —— 像素画的边缘不能被插值糊掉。
 */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  grid: PixelGrid,
  palette: Uint8ClampedArray,
  x: number,
  y: number,
  scale: number,
  brighten = 0,
): void {
  if (!Number.isInteger(scale) || scale <= 0) {
    throw new RangeError(`scale must be a positive integer, got ${scale}`);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    gridToCanvas(grid, palette, brighten),
    x,
    y,
    grid.width * scale,
    grid.height * scale,
  );
}

/**
 * 让一张画布正好装下"网格 × scale"：画布像素与 CSS 像素 1:1，
 * 这样在高分屏上每个逻辑像素仍是整数个设备像素，不会发虚。
 */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  grid: PixelGrid,
  scale: number,
): CanvasRenderingContext2D {
  canvas.width = grid.width * scale;
  canvas.height = grid.height * scale;
  canvas.style.width = `${canvas.width}px`;
  canvas.style.height = `${canvas.height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  return ctx;
}

/** 能放进 availableCssPx 宽度的最大整数倍缩放（不小于 min）。 */
export function scaleToFit(cells: number, availableCssPx: number, min = 1, max = 16): number {
  const fit = Math.floor(availableCssPx / Math.max(1, cells));
  return Math.min(max, Math.max(min, fit));
}

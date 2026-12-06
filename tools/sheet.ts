import { drawText, GLYPH_HEIGHT, textWidth } from "../src/core/font.ts";
import { PixelGrid } from "../src/core/grid.ts";

type RgbTuple = readonly [number, number, number];

/** 一张 RGBA 大图，用来把多块色号网格拼成画廊。 */
export class Raster {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;

  constructor(width: number, height: number, data?: Uint8ClampedArray) {
    this.width = width;
    this.height = height;
    this.data = data ?? new Uint8ClampedArray(width * height * 4);
  }

  fill([r, g, b]: RgbTuple): void {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = 0xff;
    }
  }

  /** 把色号网格放大 zoom 倍画到 (dx, dy)。超出画布的部分裁掉。 */
  blitGrid(
    grid: PixelGrid,
    palette: Uint8ClampedArray,
    dx: number,
    dy: number,
    zoom: number,
  ): void {
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const p = grid.get(x, y) * 4;
        if ((palette[p + 3] ?? 0) === 0) continue;
        const sx = dx + x * zoom;
        if (sx >= this.width) continue;
        const fit = Math.min(zoom, this.width - sx);
        for (let j = 0; j < zoom; j++) {
          const sy = dy + y * zoom + j;
          if (sy >= this.height) break;
          const o = (sy * this.width + sx) * 4;
          this.data[o] = palette[p] ?? 0;
          this.data[o + 1] = palette[p + 1] ?? 0;
          this.data[o + 2] = palette[p + 2] ?? 0;
          this.data[o + 3] = 0xff;
          for (let i = 1; i < fit; i++) this.data.copyWithin(o + i * 4, o, o + 4);
        }
      }
    }
  }

  /** 画一段 3×5 像素文字（value 为调色板色号）。 */
  text(
    text: string,
    x: number,
    y: number,
    scale: number,
    value: number,
    palette: Uint8ClampedArray,
  ): void {
    const g = new PixelGrid(Math.max(1, textWidth(text, scale)), GLYPH_HEIGHT * scale);
    drawText(g, text, 0, 0, value, scale);
    this.blitGrid(g, palette, x, y, 1);
  }

  /** 纯色矩形（不透明）。 */
  rect(x: number, y: number, w: number, h: number, [r, g, b]: RgbTuple): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const o = ((y + j) * this.width + x + i) * 4;
        this.data[o] = r;
        this.data[o + 1] = g;
        this.data[o + 2] = b;
        this.data[o + 3] = 0xff;
      }
    }
  }
}

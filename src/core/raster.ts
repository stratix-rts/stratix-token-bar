import type { PixelGrid } from "./grid.ts";

/** 解析调色板为 RGBA 字节（每色 4 字节）。支持 #rgb、#rrggbb、#rrggbbaa。 */
export function parsePalette(colors: readonly string[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colors.length * 4);
  colors.forEach((hex, i) => {
    let s = hex.trim();
    if (s.startsWith("#")) s = s.slice(1);
    if (s.length === 3) s = [...s].map((c) => c + c).join("");
    if (s.length !== 6 && s.length !== 8) throw new Error(`bad color "${hex}"`);
    const v = Number.parseInt(s, 16);
    if (Number.isNaN(v)) throw new Error(`bad color "${hex}"`);
    // 6 位没有透明度通道：整体右移一个字节后按 8 位解析。
    const n = s.length === 8 ? v : v << 8;
    out[i * 4] = (n >>> 24) & 0xff;
    out[i * 4 + 1] = (n >>> 16) & 0xff;
    out[i * 4 + 2] = (n >>> 8) & 0xff;
    out[i * 4 + 3] = s.length === 8 ? n & 0xff : 0xff;
  });
  return out;
}

/** 把色号网格按调色板换成 RGBA 像素（行优先，可直接作为 ImageData.data）。 */
export function rasterize(grid: PixelGrid, palette: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(grid.width * grid.height * 4);
  const { data } = grid;
  for (let i = 0; i < data.length; i++) {
    const p = (data[i] ?? 0) * 4;
    out[i * 4] = palette[p] ?? 0;
    out[i * 4 + 1] = palette[p + 1] ?? 0;
    out[i * 4 + 2] = palette[p + 2] ?? 0;
    out[i * 4 + 3] = palette[p + 3] ?? 0;
  }
  return out;
}

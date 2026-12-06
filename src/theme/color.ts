export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** 解析 #rgb / #rrggbb；带透明度的颜色请走 palette 层的 #rrggbbaa 解析。 */
export function hexToRgb(hex: string): Rgb {
  let s = hex.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (s.length === 3) s = [...s].map((c) => c + c).join("");
  if (s.length !== 6) throw new Error(`expected "#rrggbb", got "${hex}"`);
  const v = Number.parseInt(s, 16);
  if (Number.isNaN(v)) throw new Error(`expected "#rrggbb", got "${hex}"`);
  return { r: (v >>> 16) & 0xff, g: (v >>> 8) & 0xff, b: v & 0xff };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** 线性插值：t=0 得 a，t=1 得 b。 */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

/** 相对亮度（WCAG 定义），用于判断一组颜色的明暗关系。 */
export function luminance({ r, g, b }: Rgb): number {
  const f = (n: number) => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

import { hexToRgb, mix, type Rgb, rgbToHex } from "../src/theme/color.ts";
import type { DesignTokens } from "../src/theme/tokens.ts";

/** 画廊与演示页共用：主题名的存取，以及"页面配色从令牌推导"。 */

export type ThemeName = "light" | "dark";

export const THEME_KEY = "ttb-gallery-theme";

export function readTheme(): ThemeName | undefined {
  const v = localStorage.getItem(THEME_KEY);
  return v === "light" || v === "dark" ? v : undefined;
}

export function saveTheme(theme: ThemeName): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // 隐私模式下写不进去，不影响使用
  }
}

/** 主题优先级：地址栏 ?theme=light|dark > 上次选择 > 系统偏好。 */
export function initialTheme(): ThemeName {
  const param = new URLSearchParams(location.search).get("theme");
  if (param === "light" || param === "dark") return param;
  return (
    readTheme() ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
  );
}

/** 页面配色：从天空主色朝白 / 黑推，文字用轮廓色（夜景用墙的受光色）。 */
export function pageOf(t: DesignTokens): Record<string, string> {
  const base = hexToRgb(t.color.sky);
  const toward: Rgb = t.shading.night ? { r: 10, g: 13, b: 15 } : { r: 255, g: 253, b: 247 };
  const bg = mix(base, toward, 0.92);
  const ink = hexToRgb(t.shading.night ? t.color.wall.light : t.color.outline);
  return {
    "--bg": rgbToHex(bg),
    "--panel": rgbToHex(mix(base, toward, 0.84)),
    "--ink": rgbToHex(ink),
    "--muted": rgbToHex(mix(ink, bg, 0.4)),
    "--line": rgbToHex(mix(base, bg, 0.5)),
    "--accent": t.color.roof.base,
    "--focus": t.shading.night ? t.color.windowLit : t.color.window,
  };
}

export function applyTheme(t: DesignTokens): void {
  const root = document.documentElement;
  root.dataset.theme = t.name;
  for (const [name, value] of Object.entries(pageOf(t))) root.style.setProperty(name, value);
}

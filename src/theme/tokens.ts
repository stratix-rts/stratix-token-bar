import { DEFAULT_LAYOUT, type Layout } from "../core/layout.ts";
import type { ColorTokens } from "./palette.ts";

/** 动效曲线的名字。实现见 easings。 */
export type EasingName = "linear" | "outQuad" | "outCubic" | "outBack" | "inOutQuad" | "stepEnd";

export type Easing = (t: number) => number;

/** 把 0…1 的进度映射为 0…1 的完成度。 */
export const easings: Readonly<Record<EasingName, Easing>> = {
  linear: (t) => t,
  outQuad: (t) => 1 - (1 - t) * (2 - t),
  outCubic: (t) => 1 - (1 - t) ** 3,
  outBack: (t) => {
    const c = 1.70158;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  stepEnd: (t) => (t >= 1 ? 1 : 0),
};

export interface StepTokens {
  /** 时长（毫秒）。 */
  duration: number;
  easing: EasingName;
}

/**
 * 动效令牌。像素画的动效是"逐格"的：曲线决定每一格在什么时候出现，
 * 所以这里只有时长和曲线，没有位移、模糊这类连续量。
 */
export interface MotionTokens {
  /** 新柱子长高到目标高度。 */
  grow: StepTokens;
  /** 归一化基准变化时，已有建筑的高度过渡。 */
  rescale: StepTokens;
  /** 实时模式向左滚动的速度（逻辑像素 / 秒）。 */
  scrollPixelsPerSecond: number;
  /**
   * 背景视差：天空、地面各自相对地貌滚动速度的比例。0 = 钉在屏幕上，1 = 同速。
   * 天空最远所以最慢，地面近一些，地貌（内容）最快。
   */
  parallax: { sky: number; ground: number };
  /** 峰值闪烁：一个周期多长、切几帧。 */
  twinkle: { period: number; frames: number };
  /** 悬浮提亮 / 取消提亮。 */
  hover: StepTokens;
  /** 点击锁定时的一次闪烁。 */
  lockFlash: StepTokens;
  /** 切换时间尺度时地貌的重塑过渡。 */
  rescaleTier: StepTokens;
  /** 动画帧率上限（静止时不出帧）。 */
  maxFrameRate: number;
}

export interface ShadingTokens {
  /** 受光方向。所有三阶材质按它排布：左 / 上受光。 */
  lightFrom: "top-left";
  /** 悬浮时整体提亮多少（0…1，朝白色混合）。 */
  hoverBrighten: number;
  /** 夜景：窗户点亮、点缀色更亮。 */
  night: boolean;
}

/** 像素令牌：逻辑像素与 CSS 像素的关系。 */
export interface PixelTokens {
  /** 一个逻辑像素占多少 CSS 像素。 */
  scale: number;
  /** 一条地貌条占多少行（默认 20 行 × 2 = 40 CSS px）。 */
  rows: number;
}

/** 一整套设计令牌：颜色、动效、明暗规则、像素规格。宿主可整体替换，也可只覆盖一部分。 */
export interface DesignTokens {
  name: string;
  color: ColorTokens;
  motion: MotionTokens;
  shading: ShadingTokens;
  pixel: PixelTokens;
}

/** 日间配色：低饱和清新 —— 雾蓝天、草绿、奶油墙、陶土顶、暖灰石。 */
export const lightColorTokens: ColorTokens = {
  grass: "#6b9361",
  grassLight: "#8fb47a",
  grassDark: "#4a6d4b",
  outline: "#3b3a36",
  wall: { light: "#efdfb4", base: "#dcc694", shade: "#b79f72" },
  roof: { light: "#d98a6a", base: "#b96a4f", shade: "#8c4a3a" },
  window: "#55606b",
  windowLit: "#f3d27e",
  stone: { light: "#e2ddd0", base: "#c3bdae", shade: "#958f83" },
  accent: "#f7f1da",
  sky: "#9ec7dc",
  skyLow: "#c6dde3",
};

/** 夜间配色：同一组色相整体压暗，天换深蓝，窗户换暖光，点缀更亮。 */
export const darkColorTokens: ColorTokens = {
  grass: "#2f4a3f",
  grassLight: "#44634f",
  grassDark: "#1f332e",
  outline: "#12171a",
  wall: { light: "#b7a58a", base: "#94826a", shade: "#6b5d4c" },
  roof: { light: "#a55a48", base: "#83433a", shade: "#5a2d29" },
  window: "#2a3340",
  windowLit: "#ffd98a",
  stone: { light: "#a9adb3", base: "#868b93", shade: "#5c6169" },
  accent: "#fff3c4",
  sky: "#1a2735",
  skyLow: "#26384c",
};

/** 默认动效令牌：克制、偏快出慢收，不做弹跳。 */
export const defaultMotionTokens: MotionTokens = {
  grow: { duration: 650, easing: "outCubic" },
  rescale: { duration: 380, easing: "outCubic" },
  scrollPixelsPerSecond: DEFAULT_LAYOUT.columnWidth,
  parallax: { sky: 0.2, ground: 0.5 },
  twinkle: { period: 1400, frames: 4 },
  hover: { duration: 120, easing: "outQuad" },
  lockFlash: { duration: 220, easing: "inOutQuad" },
  rescaleTier: { duration: 450, easing: "outQuad" },
  maxFrameRate: 30,
};

export const lightShadingTokens: ShadingTokens = {
  lightFrom: "top-left",
  hoverBrighten: 0.22,
  night: false,
};

export const darkShadingTokens: ShadingTokens = {
  lightFrom: "top-left",
  hoverBrighten: 0.3,
  night: true,
};

export const defaultPixelTokens: PixelTokens = { scale: 2, rows: DEFAULT_LAYOUT.rows };

export const lightTokens: DesignTokens = {
  name: "light",
  color: lightColorTokens,
  motion: defaultMotionTokens,
  shading: lightShadingTokens,
  pixel: defaultPixelTokens,
};

export const darkTokens: DesignTokens = {
  name: "dark",
  color: darkColorTokens,
  motion: defaultMotionTokens,
  shading: darkShadingTokens,
  pixel: defaultPixelTokens,
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** 宿主给的覆盖项：每一层都可以只写要改的字段。 */
export type DesignTokensOverride = DeepPartial<DesignTokens>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function merge<T>(base: T, patch: unknown): T {
  if (!isRecord(patch)) return (patch === undefined ? base : patch) as T;
  if (!isRecord(base)) return patch as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = merge(base[k], v);
  return out as T;
}

/** 以某套令牌为底，叠加覆盖项，得到一套新令牌。 */
export function defineTokens(
  base: DesignTokens,
  override: DesignTokensOverride = {},
): DesignTokens {
  return merge(base, override);
}

/** 由令牌推导版面：行数来自像素令牌，其余沿用默认版面。 */
export function layoutOf(tokens: DesignTokens): Layout {
  return { ...DEFAULT_LAYOUT, rows: tokens.pixel.rows };
}

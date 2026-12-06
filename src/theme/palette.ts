import { PALETTE_SIZE, Px } from "../core/roles.ts";

/** 三阶材质：受光面 / 本色 / 背光面。 */
export interface ShadeTokens {
  light: string;
  base: string;
  shade: string;
}

/**
 * 颜色令牌（语义命名，全部是 #rrggbb）。
 * 每个令牌对应调色板里的一个色号；图案层只引用色号，所以换主题 = 换这张表。
 */
export interface ColorTokens {
  /** 草地主色（下半部的地面）。 */
  grass: string;
  /** 草点（受光的草叶）。 */
  grassLight: string;
  /** 草地暗部（土壤线、灌木、树篱）。 */
  grassDark: string;
  /** 轮廓线（篱笆、门、天线）。 */
  outline: string;
  /** 砖墙 / 木墙（排屋、工坊、哨站）。 */
  wall: ShadeTokens;
  /** 屋顶（陶土红系）。 */
  roof: ShadeTokens;
  /** 窗（白天）。 */
  window: string;
  /** 窗（点亮）/ 金色饰边 / 花朵。 */
  windowLit: string;
  /** 石材（宫殿、城堡、高塔、巨构）。 */
  stone: ShadeTokens;
  /** 最亮的点缀：塔尖、旗尖灯、天线灯；白天是云，夜里是星。 */
  accent: string;
  /** 天空主色（上半部的背景）。 */
  sky: string;
  /** 地平线上两行的薄霭，比天空略亮；只做色阶，不做渐变。 */
  skyLow: string;
}

export type ColorTokenKey =
  | "sky"
  | "skyLow"
  | "grass"
  | "grassLight"
  | "grassDark"
  | "outline"
  | "wall.light"
  | "wall.base"
  | "wall.shade"
  | "roof.light"
  | "roof.base"
  | "roof.shade"
  | "window"
  | "windowLit"
  | "stone.light"
  | "stone.base"
  | "stone.shade"
  | "accent";

/** 色号 → 颜色令牌的对应表（顺序即调色板顺序）。 */
export const PX_COLOR_KEY: Readonly<Record<number, ColorTokenKey>> = {
  [Px.Grass]: "grass",
  [Px.GrassLight]: "grassLight",
  [Px.GrassDark]: "grassDark",
  [Px.Outline]: "outline",
  [Px.WallLight]: "wall.light",
  [Px.Wall]: "wall.base",
  [Px.WallShade]: "wall.shade",
  [Px.RoofLight]: "roof.light",
  [Px.Roof]: "roof.base",
  [Px.RoofShade]: "roof.shade",
  [Px.Window]: "window",
  [Px.WindowLit]: "windowLit",
  [Px.StoneLight]: "stone.light",
  [Px.Stone]: "stone.base",
  [Px.StoneShade]: "stone.shade",
  [Px.Accent]: "accent",
  [Px.Sky]: "sky",
  [Px.SkyLow]: "skyLow",
};

export const COLOR_TOKEN_KEYS: readonly ColorTokenKey[] = Object.values(PX_COLOR_KEY);

function pick(tokens: ColorTokens, key: ColorTokenKey): string {
  const [group, part] = key.split(".") as [keyof ColorTokens, string | undefined];
  const value = tokens[group];
  if (typeof value === "string") return value;
  const shade = part === "light" || part === "shade" ? part : "base";
  return value[shade];
}

/** 由颜色令牌生成调色板：索引即色号，0 为全透明。 */
export function paletteFromTokens(tokens: ColorTokens): string[] {
  const out = new Array<string>(PALETTE_SIZE).fill("#00000000");
  for (const [index, key] of Object.entries(PX_COLOR_KEY)) out[Number(index)] = pick(tokens, key);
  return out;
}

/** 按"令牌路径"读取一个颜色，如 "roof.light"。 */
export function colorOf(tokens: ColorTokens, key: ColorTokenKey): string {
  return pick(tokens, key);
}

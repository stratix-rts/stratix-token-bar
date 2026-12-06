/**
 * 调色板角色（色号）。核心层只认色号，不认具体颜色 —— 颜色由主题层按色号供给。
 * 0 固定为透明；新增角色只能追加在末尾（已有色号的含义不可变更）。
 */
export const Px = {
  Transparent: 0,
  Grass: 1,
  GrassLight: 2,
  GrassDark: 3,
  Outline: 4,
  WallLight: 5,
  Wall: 6,
  WallShade: 7,
  RoofLight: 8,
  Roof: 9,
  RoofShade: 10,
  Window: 11,
  WindowLit: 12,
  StoneLight: 13,
  Stone: 14,
  StoneShade: 15,
  Accent: 16,
  Sky: 17,
  SkyLow: 18,
} as const;

export type RoleName = keyof typeof Px;

/** 调色板长度（含透明位）。 */
export const PALETTE_SIZE = 19;

/** 不透明色号的个数。 */
export const COLOR_COUNT = PALETTE_SIZE - 1;

export const ROLE_NAMES = Object.keys(Px) as readonly RoleName[];

export function roleOf(index: number): RoleName | undefined {
  return ROLE_NAMES[index];
}

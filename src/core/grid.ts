import { ROLE_NAMES } from "./roles.ts";

/**
 * 逻辑像素网格：一张只存色号的小图。
 * 坐标以左上为原点，越界写入会被静默裁掉（绘制代码不必处处判边界）。
 */
export class PixelGrid {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;

  constructor(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`PixelGrid needs positive integer size, got ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): number {
    return this.inBounds(x, y) ? (this.data[y * this.width + x] ?? 0) : 0;
  }

  set(x: number, y: number, value: number): void {
    if (this.inBounds(x, y)) this.data[y * this.width + x] = value;
  }

  fill(value: number): void {
    this.data.fill(value);
  }

  rect(x: number, y: number, w: number, h: number, value: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, value);
  }

  /** 把字符图案画到 (x, y)；map 给不出的字符视为透明。 */
  blit(rows: readonly string[], x: number, y: number, map: Record<string, number>): void {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const value = map[row[i] ?? ""];
        if (value !== undefined) this.set(x + i, y + j, value);
      }
    });
  }

  /** 每个像素的色号，按行优先顺序。 */
  [Symbol.iterator](): IterableIterator<number> {
    return this.data[Symbol.iterator]();
  }

  /** 转成可读文本（色号 → 0-9、A-G），用于测试快照与调试。 */
  toText(): string {
    const out: string[] = [];
    for (let y = 0; y < this.height; y++) {
      let row = "";
      for (let x = 0; x < this.width; x++) row += this.digit(x, y);
      out.push(row);
    }
    return out.join("\n");
  }

  private digit(x: number, y: number): string {
    return (this.data[y * this.width + x] ?? 0).toString(16).toUpperCase();
  }

  /** 统计每种色号出现的次数（索引即色号）。 */
  countRoles(): number[] {
    const counts = new Array<number>(ROLE_NAMES.length).fill(0);
    for (const v of this.data) counts[v] = (counts[v] ?? 0) + 1;
    return counts;
  }
}

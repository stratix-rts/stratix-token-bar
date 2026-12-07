import { mkdirSync, writeFileSync } from "node:fs";
import { TokenSim } from "../gallery/demo/sim.ts";
import { PixelGrid } from "../src/core/grid.ts";
import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import { paintStream, TerrainStream } from "../src/core/stream.ts";
import { TERRAIN_LABELS } from "../src/core/terrain/painters.ts";
import {
  type DesignTokens,
  darkTokens,
  easings,
  lightTokens,
  paletteFromTokens,
} from "../src/theme/index.ts";
import { encodePng } from "./png.ts";
import { Raster } from "./sheet.ts";

/**
 * 用演示站的模拟流量跑一遍实时流，把每个场景 × 时间尺度的地貌条上下叠成一张图，
 * 看判型在真实形状（而不是排好的样本）上画得怎么样。模拟数据只在 gallery/demo/sim.ts。
 *   npx tsx tools/stream-sim.ts [light|dark] [zoom] [场景,…] [每根柱子的毫秒数,…]
 */
const [, , themeName = "light", zoomArg = "3", scenariosArg = "", msArg = ""] = process.argv;
const zoom = Number(zoomArg);
const tokens: DesignTokens = themeName === "dark" ? darkTokens : lightTokens;
const palette = parsePalette(paletteFromTokens(tokens.color));
const layout = DEFAULT_LAYOUT;
const opt = { night: tokens.shading.night };
const WIDTH = 400;
const grow = { duration: tokens.motion.grow.duration, ease: easings[tokens.motion.grow.easing] };
const scenarios = (scenariosArg || "mixed,burst,steady,idle").split(",") as (
  | "mixed"
  | "burst"
  | "steady"
  | "idle"
)[];
const speeds = (msArg || "300,1500").split(",").map(Number);

const LABEL_W = 70;
const rowH = (layout.rows + 2) * zoom;
const r = new Raster(LABEL_W + WIDTH * zoom, rowH * scenarios.length * speeds.length);
r.fill(tokens.shading.night ? [21, 25, 28] : [244, 241, 234]);
let y = 0;
for (const sc of scenarios) {
  for (const ms of speeds) {
    // 固定种子：同一个场景每次跑出来一样
    let seed = 11;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const sim = new TokenSim(sc, rnd);
    const s = new TerrainStream(layout);
    const N = 260;
    let view: ReturnType<TerrainStream["view"]> | undefined;
    for (let i = 0; i < N; i++) {
      s.push(sim.next(ms), i * ms);
      view = s.view({
        now: i * ms + ms,
        width: WIDTH,
        columnMs: ms,
        windowColumns: 20,
        grow,
        peakTau: 8000,
        floor: 0.04,
        parallax: { sky: 0.2, ground: 0.5 },
      });
    }
    if (!view) throw new Error("view");
    const g = new PixelGrid(WIDTH, layout.rows);
    paintStream(g, view, layout, opt);
    r.blitGrid(g, palette, LABEL_W, y, zoom);
    r.text(`${sc} ${ms}ms`, 6, y + 6, 2, tokens.shading.night ? 15 : 0, palette);
    const counts = new Map<string, number>();
    for (const c of view.clusters) {
      const k = TERRAIN_LABELS[c.type] ?? c.type;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    console.log(
      `${sc.padEnd(7)} ${String(ms).padStart(4)}ms`,
      [...counts].map(([k, v]) => `${k}×${v}`).join(" "),
    );
    y += rowH;
  }
}
mkdirSync("/tmp", { recursive: true });
const out = `/tmp/ttb-sim-${tokens.name}-${Date.now().toString(36)}.png`;
writeFileSync(out, encodePng(r.width, r.height, r.data));
console.log(`${out} ${r.width}x${r.height}`);

import { DEFAULT_LAYOUT } from "../src/core/layout.ts";
import { renderStrip } from "../src/core/render.ts";
import { SAMPLE_CLUSTERS } from "../src/core/samples.ts";

const idx = Number(process.argv[2] ?? 0);
const cluster = SAMPLE_CLUSTERS[idx];
if (!cluster) throw new Error("no sample");
const g = renderStrip(
  cluster.heights.length * 4 + 6,
  [cluster],
  { layout: DEFAULT_LAYOUT, opt: { night: false } },
  3,
);
console.log("heights", JSON.stringify(cluster.heights), "grid", g.width, g.height);
const chars = ".glDowWsrtu#W+%~";
for (let y = 0; y < g.height; y++) {
  let line = "";
  for (let x = 0; x < g.width; x++) {
    const v = g.get(x, y);
    line += v === 0 ? " " : (chars[v] ?? "?");
  }
  console.log(String(y).padStart(2, " "), line);
}

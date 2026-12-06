/**
 * 实时滚动演示：模拟数据 → TerrainStream → 每帧上屏。
 * 横轴是时间：最新的柱子从右边缘进来，按动效令牌长高，然后随时间向左滚出去。
 */
import { drawGrid, fitCanvas } from "../../src/canvas.ts";
import { PixelGrid } from "../../src/core/grid.ts";
import { DEFAULT_LAYOUT } from "../../src/core/layout.ts";
import { parsePalette } from "../../src/core/raster.ts";
import {
  type PlacedCluster,
  paintStream,
  type StreamView,
  TerrainStream,
} from "../../src/core/stream.ts";
import {
  TERRAIN_LABELS,
  TERRAIN_TYPES,
  type TerrainType,
} from "../../src/core/terrain/painters.ts";
import {
  type DesignTokens,
  darkTokens,
  easings,
  lightTokens,
  paletteFromTokens,
} from "../../src/theme/index.ts";
import { applyTheme, initialTheme, saveTheme, type ThemeName } from "../page.ts";
import { SCENARIO_LABELS, SCENARIOS, type Scenario, TokenSim } from "./sim.ts";
import {
  attachColumnTip,
  type ColumnRenderer,
  type ColumnTip,
  customColumnRenderer,
  defaultColumnRenderer,
} from "./tooltip.ts";

const LAYOUT = DEFAULT_LAYOUT;
/** 每多少根柱判一次地貌类型。 */
const WINDOW_COLUMNS = 20;
/** 峰值离开视窗后的衰减时间常数（ms）。 */
/** 空地阈值：柱子的值不到峰值的这个比例时留空（露出草地）。 */
const FLOOR = 0.04;
const PEAK_TAU = 8000;
/** 5 档时间尺度：一根柱子代表多长时间。 */
const TIERS = [150, 300, 600, 1500, 3000] as const;
/** 放大条固定用这个倍率。 */
const ZOOM_SCALE = Math.max(
  1,
  Math.min(12, Number(new URLSearchParams(location.search).get("zoom")) || 6),
);

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 地址栏 ?scenario= 指定数据场景（方便分享某个场景的画面）。 */
function scenarioParam(): Scenario {
  const v = new URLSearchParams(location.search).get("scenario");
  return SCENARIOS.includes(v as Scenario) ? (v as Scenario) : "mixed";
}

const state = {
  playing: !reducedMotion,
  tier: 1,
  scenario: scenarioParam(),
  theme: initialTheme() as ThemeName,
  scale: 2,
};

const tokens = (): DesignTokens => (state.theme === "dark" ? darkTokens : lightTokens);
const LIGHT_PALETTE = parsePalette(paletteFromTokens(lightTokens.color));
const DARK_PALETTE = parsePalette(paletteFromTokens(darkTokens.color));
const palette = (): Uint8ClampedArray => (state.theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE);

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.querySelector<T>(`#${id}`);
  if (!el) throw new Error(`#${id} is missing`);
  return el;
};

const stream = new TerrainStream(LAYOUT);
let sim = new TokenSim(state.scenario);
/** 组件自己的时钟：只在播放时前进，暂停时不走。 */
let clock = 0;
let nextAt = 0;
let lastValue = 0;
let dirty = true;
/** 指着的那根柱子（在哪个条上、逻辑像素 x）。指着的时候滚动暂停。 */
let hover: { host: HTMLElement; x: number } | undefined;
/** 提示框用哪个渲染函数。 */
let tipRenderer: ColumnRenderer = defaultColumnRenderer;
/** 主条最近一次的视窗：悬停时按它查一根柱子的行数和地貌类型。 */
let latestView: StreamView | undefined;

/** 切时间尺度或数据场景后：用模拟历史把一屏填满，免得从空白开始。 */
function rebuild(): void {
  stream.clear();
  sim = new TokenSim(state.scenario);
  const ms = TIERS[state.tier] ?? 300;
  const columns =
    Math.ceil(byId("live").clientWidth / state.scale / LAYOUT.columnWidth) + WINDOW_COLUMNS * 2;
  nextAt = Math.ceil(clock / ms) * ms + ms;
  for (let at = nextAt - columns * ms; at < nextAt; at += ms) {
    lastValue = sim.next(ms);
    stream.push(lastValue, at);
  }
}

/** 到点的柱子推进数据流。 */
function pump(): void {
  const ms = TIERS[state.tier] ?? 300;
  while (nextAt <= clock) {
    lastValue = sim.next(ms);
    stream.push(lastValue, nextAt);
    nextAt += ms;
  }
  const columns =
    Math.ceil(byId("live").clientWidth / state.scale / LAYOUT.columnWidth) + WINDOW_COLUMNS * 2;
  stream.prune(clock - columns * ms);
}

function canvasIn(host: HTMLElement, label: string): HTMLCanvasElement {
  const found = host.querySelector<HTMLCanvasElement>("canvas");
  if (found) return found;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  host.replaceChildren(canvas);
  return canvas;
}

/** 一条在某个缩放下有多少逻辑像素宽。 */
function barWidth(host: HTMLElement, scale: number): number {
  return Math.max(LAYOUT.columnWidth * 4, Math.floor(host.clientWidth / scale));
}

/** 鼠标的视口 x 落在哪根柱子上（不在柱子上返回 undefined）。 */
function locate(host: HTMLElement, scale: number, clientX: number): ColumnTip | undefined {
  const ms = TIERS[state.tier] ?? 300;
  const width = barWidth(host, scale);
  const lx = (clientX - host.getBoundingClientRect().left) / scale;
  if (!latestView || lx < 0 || lx >= width) return undefined;
  const col = stream.columnAt(clock - ((width - lx) * ms) / LAYOUT.columnWidth, ms);
  if (!col) return undefined;
  const cluster = latestView.clusters.find(
    (c) => col.index >= c.anchor && col.index < c.anchor + c.heights.length,
  );
  const j = cluster ? col.index - cluster.anchor : 0;
  return {
    index: col.index,
    at: col.at,
    end: col.at + ms,
    value: col.value,
    rows: cluster?.heights[j] ?? 0,
    share: latestView.peak > 0 ? col.value / latestView.peak : 0,
    type: cluster?.type,
    x: cluster ? cluster.x + j * LAYOUT.columnWidth : Math.floor(lx),
  };
}

/** 画一条：返回这个视窗里的群落（放大条和读数共用主条的那一份）。 */
function drawBar(host: HTMLElement, scale: number, label: string): StreamView {
  const t = tokens();
  const width = barWidth(host, scale);
  const view = stream.view({
    now: clock,
    width,
    columnMs: TIERS[state.tier] ?? 300,
    windowColumns: WINDOW_COLUMNS,
    grow: { duration: t.motion.grow.duration, ease: easings[t.motion.grow.easing] },
    peakTau: PEAK_TAU,
    floor: FLOOR,
    parallax: t.motion.parallax,
  });
  const grid = new PixelGrid(width, LAYOUT.rows);
  paintStream(grid, view, LAYOUT, { night: t.shading.night });
  const ctx = fitCanvas(canvasIn(host, label), grid, scale);
  drawGrid(ctx, grid, palette(), 0, 0, scale);
  // 指着的那一柱提亮：只重画这一柱宽的一条
  if (hover && hover.host === host) {
    const w = LAYOUT.columnWidth * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(hover.x * scale, 0, w, grid.height * scale);
    ctx.clip();
    drawGrid(ctx, grid, palette(), 0, 0, scale, t.shading.hoverBrighten);
    ctx.restore();
  }
  return view;
}

function renderReadout(view: StreamView): void {
  const ms = TIERS[state.tier] ?? 300;
  const t = tokens();
  const latest = view.clusters.at(-1)?.heights.at(-1) ?? 0;
  const rows: readonly (readonly [string, string])[] = [
    ["时间尺度", `每柱 ${ms / 1000} 秒 · 每秒 ${(1000 / ms).toFixed(1)} 根`],
    ["滚动速度", `每秒 ${Math.round((LAYOUT.columnWidth * state.scale * 1000) / ms)} CSS 像素`],
    ["视窗峰值", `${Math.round(view.peak)} tokens`],
    ["最新一柱", `${lastValue} tokens → ${latest} 行`],
    [
      "背景视差",
      `天空 ×${t.motion.parallax.sky} · 地面 ×${t.motion.parallax.ground}（相对地貌滚动速度）`,
    ],
    ["生长", `${t.motion.grow.duration} ms · ${t.motion.grow.easing}`],
    ["状态", state.playing ? (hover ? "指着柱子：滚动暂停" : "播放中") : "已暂停"],
  ];
  byId("readout").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

  const counts = new Map<TerrainType, number>();
  for (const c of view.clusters as readonly PlacedCluster[]) {
    counts.set(c.type, (counts.get(c.type) ?? 0) + c.heights.length);
  }
  const order = TERRAIN_TYPES.filter((type) => counts.has(type));
  byId("types").innerHTML = order
    .map(
      (type) =>
        `<li><b>${TERRAIN_LABELS[type]}</b> <span class="key">${type}</span> ×${counts.get(type) ?? 0} 柱</li>`,
    )
    .join("");
}

function render(): void {
  const view = drawBar(byId("live"), state.scale, "实时地貌条：随时间从右向左滚动的像素城镇");
  latestView = view;
  drawBar(byId("zoom"), ZOOM_SCALE, "最新一段地貌的放大图");
  renderReadout(view);
}

let lastFrame = 0;
let lastTs = 0;
function frame(ts: number): void {
  requestAnimationFrame(frame);
  // 指着柱子的时候不推进时钟：滚动停住，指的那一柱不会从鼠标底下溜走
  if (state.playing && !hover) {
    clock += Math.min(100, Math.max(0, ts - lastTs));
    pump();
    dirty = true;
  }
  lastTs = ts;
  if (!dirty || ts - lastFrame < 1000 / tokens().motion.maxFrameRate) return;
  lastFrame = ts;
  dirty = false;
  render();
}

function syncPlayButton(): void {
  const b = byId<HTMLButtonElement>("play");
  b.textContent = state.playing ? "暂停" : "播放";
  b.setAttribute("aria-pressed", String(state.playing));
}

// ---------- 控件 ----------

byId<HTMLButtonElement>("play").addEventListener("click", () => {
  state.playing = !state.playing;
  syncPlayButton();
  dirty = true;
});

byId<HTMLSelectElement>("tier").addEventListener("change", (e) => {
  state.tier = Number((e.currentTarget as HTMLSelectElement).value) || 0;
  rebuild();
  dirty = true;
});

const scenarioSelect = byId<HTMLSelectElement>("scenario");
scenarioSelect.value = state.scenario;
scenarioSelect.innerHTML = SCENARIOS.map(
  (s) => `<option value="${s}">${SCENARIO_LABELS[s]}</option>`,
).join("");
scenarioSelect.addEventListener("change", (e) => {
  const v = (e.currentTarget as HTMLSelectElement).value as Scenario;
  if (SCENARIOS.includes(v)) state.scenario = v;
  rebuild();
  dirty = true;
});

byId<HTMLSelectElement>("scale").addEventListener("change", (e) => {
  state.scale = Number((e.currentTarget as HTMLSelectElement).value) || 2;
  dirty = true;
});

const themeRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="theme"]')];
const setTheme = (theme: ThemeName): void => {
  state.theme = theme;
  for (const r of themeRadios) r.checked = r.value === theme;
  applyTheme(tokens());
  saveTheme(theme);
  dirty = true;
};
for (const r of themeRadios) r.addEventListener("change", () => setTheme(r.value as ThemeName));

const tipSelect = byId<HTMLSelectElement>("tip");
tipSelect.addEventListener("change", (e) => {
  tipRenderer =
    (e.currentTarget as HTMLSelectElement).value === "custom"
      ? customColumnRenderer
      : defaultColumnRenderer;
  dirty = true;
});

// 两条都能指：指上去滚动暂停、那一柱提亮、出提示框
for (const [host, scale] of [
  [byId("live"), () => state.scale],
  [byId("zoom"), () => ZOOM_SCALE],
] as const) {
  attachColumnTip(host, {
    locate: (clientX) => locate(host, scale(), clientX),
    render: (tip, el) => tipRenderer(tip, el),
    onHover: (tip) => {
      hover = tip ? { host, x: tip.x } : undefined;
      dirty = true;
    },
  });
}
window.addEventListener("resize", () => {
  dirty = true;
});

// ---------- 启动 ----------

setTheme(state.theme);
byId<HTMLSelectElement>("scale").value = String(state.scale);
tipSelect.value = "default";
byId<HTMLSelectElement>("tier").value = String(state.tier);
syncPlayButton();
rebuild();
requestAnimationFrame(frame);

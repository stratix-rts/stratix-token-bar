/**
 * 画廊页：把设计令牌摊开给人看。
 * 页面自身的配色也从令牌推导（pageOf），不另起一套常量。
 */
import { drawGrid, fitCanvas, scaleToFit } from "../src/canvas.ts";
import { PixelGrid } from "../src/core/grid.ts";
import { DEFAULT_LAYOUT, horizonRow } from "../src/core/layout.ts";
import { parsePalette } from "../src/core/raster.ts";
import {
  type Cluster,
  clustersWidth,
  clusterWidth,
  paintClusters,
  renderStrip,
} from "../src/core/render.ts";
import { Px, ROLE_NAMES } from "../src/core/roles.ts";
import { SAMPLE_CLUSTERS, SHOWCASE_CLUSTERS } from "../src/core/samples.ts";
import { TERRAIN_LABELS, TERRAIN_TYPES } from "../src/core/terrain/painters.ts";
import { contrast, hexToRgb, mix, type Rgb, rgbToHex } from "../src/theme/color.ts";
import {
  COLOR_TOKEN_KEYS,
  type ColorTokenKey,
  colorOf,
  PX_COLOR_KEY,
  paletteFromTokens,
} from "../src/theme/palette.ts";
import {
  type DesignTokens,
  darkTokens,
  type EasingName,
  easings,
  lightTokens,
  type StepTokens,
} from "../src/theme/tokens.ts";

type ThemeName = "light" | "dark";

const LAYOUT = DEFAULT_LAYOUT;
const STORAGE_KEY = "ttb-gallery-theme";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const state = { theme: "light" as ThemeName, scale: 2 };

const tokens = (): DesignTokens => (state.theme === "dark" ? darkTokens : lightTokens);

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.querySelector<T>(`#${id}`);
  if (!el) throw new Error(`#${id} is missing`);
  return el;
};

function makeCanvas(label: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  return canvas;
}

// ---------- 绘制 ----------

function paint(
  canvas: HTMLCanvasElement,
  t: DesignTokens,
  clusters: readonly Cluster[],
  scale: number,
  brighten = 0,
): PixelGrid {
  const grid = renderStrip(clustersWidth(clusters, LAYOUT), clusters, {
    layout: LAYOUT,
    opt: { night: t.shading.night },
  });
  const ctx = fitCanvas(canvas, grid, scale);
  drawGrid(ctx, grid, parsePalette(paletteFromTokens(t.color)), 0, 0, scale, brighten);
  return grid;
}

/** 页面配色：从天空主色朝白 / 黑推，文字用轮廓色（夜景用墙的受光色）。 */
function pageOf(t: DesignTokens): Record<string, string> {
  const base = hexToRgb(t.color.sky);
  const grass = base;
  const toward: Rgb = t.shading.night ? { r: 10, g: 13, b: 15 } : { r: 255, g: 253, b: 247 };
  const bg = mix(grass, toward, 0.92);
  const ink = hexToRgb(t.shading.night ? t.color.wall.light : t.color.outline);
  return {
    "--bg": rgbToHex(bg),
    "--panel": rgbToHex(mix(grass, toward, 0.84)),
    "--ink": rgbToHex(ink),
    "--muted": rgbToHex(mix(ink, bg, 0.4)),
    "--line": rgbToHex(mix(grass, bg, 0.5)),
    "--accent": t.color.roof.base,
    "--focus": t.shading.night ? t.color.windowLit : t.color.window,
  };
}

function applyTheme(t: DesignTokens): void {
  const root = document.documentElement;
  root.dataset.theme = t.name;
  for (const [name, value] of Object.entries(pageOf(t))) root.style.setProperty(name, value);
}

// ---------- 真实尺寸 ----------

function renderHero(brighten = 0): void {
  const t = tokens();
  const host = byId("hero");
  const clusters: Cluster[] = [...SHOWCASE_CLUSTERS];
  const need = Math.ceil(host.clientWidth / state.scale);
  while (clustersWidth(clusters, LAYOUT) < need && clusters.length < 600) {
    clusters.push(...SHOWCASE_CLUSTERS);
  }
  const canvas = makeCanvas("地貌条示例：各类地貌交错出现的一条像素城镇");
  host.replaceChildren(canvas);
  paint(canvas, t, clusters, state.scale, brighten);
}

// ---------- 八类地貌 ----------

const BG_ROLES: ReadonlySet<number> = new Set([
  Px.Grass,
  Px.GrassLight,
  Px.GrassDark,
  Px.Sky,
  Px.SkyLow,
]);

/** 图案用到的颜色令牌（不含天空与草地这类背景色），按色号排序。 */
export function rolesUsed(grid: PixelGrid): Array<{ px: number; count: number }> {
  const counts = new Map<number, number>();
  for (const v of grid.data) {
    if (v === Px.Transparent || BG_ROLES.has(v)) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()].map(([px, count]) => ({ px, count })).sort((a, b) => a.px - b.px);
}

function renderTypes(): void {
  const t = tokens();
  const host = byId("types");
  host.replaceChildren();
  const palette = paletteFromTokens(t.color);
  TERRAIN_TYPES.forEach((type, i) => {
    const sample = SAMPLE_CLUSTERS[i];
    const label = TERRAIN_LABELS[type];
    if (!sample) return;
    const no = String(i + 1).padStart(2, "0");
    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `<div><span class="no">${no}</span><b>${label}</b> <span class="key">${type}</span></div>`;
    const canvas = makeCanvas(`${label}的像素图案`);
    card.append(canvas);
    const chips = document.createElement("ul");
    chips.className = "chips";
    chips.setAttribute("aria-label", "用到的颜色令牌");
    card.append(chips);
    host.append(card);

    const available = Math.max(120, card.clientWidth - 28);
    const scale = scaleToFit(clusterWidth(sample, LAYOUT), available, 1, 6);
    paint(canvas, t, [sample], scale);
    // 令牌清单只看图案本身：在一张没有背景的网格上单独画一遍，云和星就不会混进来。
    const bare = new PixelGrid(Math.max(1, clusterWidth(sample, LAYOUT)), LAYOUT.rows);
    paintClusters(bare, [sample], 0, LAYOUT, { night: t.shading.night });
    const used = rolesUsed(bare);
    const li = document.createElement("li");
    li.textContent = `${used.length} 色`;
    chips.append(li);
    for (const { px, count } of used) {
      const item = document.createElement("li");
      const sw = document.createElement("span");
      sw.className = "sw";
      sw.style.background = palette[px] ?? "#000";
      item.append(sw, `${ROLE_NAMES[px] ?? px} ×${count}`);
      chips.append(item);
    }
  });
}

// ---------- 颜色令牌 ----------

const COLOR_USE: Readonly<Record<ColorTokenKey, string>> = {
  sky: "天空主色，上半部的背景",
  skyLow: "地平线上两行的薄霭",
  grass: "草地主色，下半部的地面",
  grassLight: "受光的亮草、灌木的受光面",
  grassDark: "地平线、土壤线、灌木背光面、树篱",
  outline: "轮廓线、门、天线",
  "wall.light": "砖木墙受光面（左、上）、篱笆横杆",
  "wall.base": "砖木墙本色：排屋、工坊、哨站",
  "wall.shade": "砖木墙背光面（右）、花园的苗床",
  "roof.light": "屋顶受光面",
  "roof.base": "屋顶本色：陶土红",
  "roof.shade": "屋顶背光面、屋檐",
  window: "窗（白天）、排屋的门牌",
  windowLit: "点亮的窗、金饰、花朵",
  "stone.light": "石材受光面、城齿、喷泉石槽",
  "stone.base": "石材本色：宫殿、城堡、高塔、巨构、喷泉",
  "stone.shade": "石材背光面",
  accent: "最亮的点缀：塔尖信标、天线灯、云、星",
};

const PX_OF_KEY = new Map<ColorTokenKey, number>();
for (const [index, key] of Object.entries(PX_COLOR_KEY)) PX_OF_KEY.set(key, Number(index));

function ratio(color: string, grass: string): string {
  return contrast(hexToRgb(color), hexToRgb(grass)).toFixed(1);
}

function renderColors(): void {
  const body = byId("colors").querySelector("tbody");
  if (!body) return;
  const rows = COLOR_TOKEN_KEYS.map((key) => {
    const px = PX_OF_KEY.get(key) ?? 0;
    const day = colorOf(lightTokens.color, key);
    const night = colorOf(darkTokens.color, key);
    return (
      `<tr><td>${px.toString(16).toUpperCase()}</td>` +
      `<td><span class="sw" style="background:${day}"></span> ${day}</td><td class="num">${ratio(day, lightTokens.color.grass)}</td>` +
      `<td><span class="sw" style="background:${night}"></span> ${night}</td><td class="num">${ratio(night, darkTokens.color.grass)}</td>` +
      `<td><code>${key}</code></td><td>${COLOR_USE[key]}</td></tr>`
    );
  });
  body.innerHTML = rows.join("");
}

// ---------- 动效曲线 ----------

const CURVES: readonly EasingName[] = [
  "linear",
  "outQuad",
  "outCubic",
  "outBack",
  "inOutQuad",
  "stepEnd",
];
/** 每条曲线在日 / 夜下各用一个颜色令牌，保证在自己的背景上看得出。 */
const CURVE_COLOR: Readonly<Record<EasingName, readonly [ColorTokenKey, ColorTokenKey]>> = {
  linear: ["window", "stone.base"],
  outQuad: ["roof.light", "roof.light"],
  outCubic: ["roof.shade", "windowLit"],
  outBack: ["roof.base", "roof.shade"],
  inOutQuad: ["grassDark", "grassLight"],
  stepEnd: ["outline", "wall.light"],
};

const GROW_TARGET: readonly number[] = [5, 8, 4, 7, 9, 5, 8, 6];
const GROW_EASINGS: readonly EasingName[] = ["linear", "outCubic", "outBack"];
const GROW_PERIOD = 2400;
const GROW_SCALE = 3;
const growthCanvases = new Map<EasingName, HTMLCanvasElement>();
let growthVisible = false;
let growthFrame = 0;
const growthStart = performance.now();

function renderMotion(): void {
  const t = tokens();
  const m = t.motion;
  const step = (s: StepTokens) => `${s.duration} ms · ${s.easing}`;
  const body = byId("motion").querySelector("tbody");
  if (!body) return;
  const rows: readonly (readonly [string, string])[] = [
    ["grow · 新柱子长高到目标高度", step(m.grow)],
    ["rescale · 归一化基准变化时的高度过渡", step(m.rescale)],
    ["rescaleTier · 切换时间尺度时的地貌重塑", step(m.rescaleTier)],
    ["hover · 悬浮提亮 / 取消提亮", step(m.hover)],
    ["lockFlash · 点击锁定时的一次闪烁", step(m.lockFlash)],
    ["twinkle · 峰值闪烁", `${m.twinkle.period} ms · ${m.twinkle.frames} 帧`],
    ["scrollPixelsPerSecond · 向左滚动速度", `${m.scrollPixelsPerSecond} 逻辑像素 / 秒`],
    ["maxFrameRate · 动画帧率上限", `${m.maxFrameRate} fps（静止时不出帧）`],
  ];
  body.innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");
  drawCurves(t);
  drawLegend(t);
  buildGrowth(t);
}

function drawCurves(t: DesignTokens): void {
  const canvas = byId<HTMLCanvasElement>("curves");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const night = t.shading.night ? 1 : 0;
  const css = getComputedStyle(document.documentElement);
  ctx.fillStyle = css.getPropertyValue("--bg");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const x0 = 20;
  const w = canvas.width - x0 - 12;
  const y0 = canvas.height - 22;
  const h = y0 - 14;
  const toY = (v: number) => y0 - ((v + 0.08) / 1.24) * h;
  ctx.fillStyle = css.getPropertyValue("--line");
  ctx.fillRect(x0, y0, w, 1);
  ctx.fillRect(x0, toY(1), w, 1);
  for (const name of CURVES) {
    const key = CURVE_COLOR[name][night] ?? "outline";
    ctx.fillStyle = colorOf(t.color, key);
    const ease = easings[name];
    const size = name === "stepEnd" ? 4 : 3;
    for (let i = 0; i <= w; i += 2) {
      ctx.fillRect(x0 + i - 1, toY(ease(i / w)) - 1, size, size);
    }
  }
}

function drawLegend(t: DesignTokens): void {
  const night = t.shading.night ? 1 : 0;
  const list = byId("curve-legend");
  list.innerHTML = curvesHtml(t, night);
}

function curvesHtml(t: DesignTokens, night: number): string {
  return CURVES.map((name) => {
    const key = CURVE_COLOR[name][night] ?? "outline";
    return `<li><span class="sw" style="background:${colorOf(t.color, key)}"></span>${name}</li>`;
  }).join("");
}

function buildGrowth(t: DesignTokens): void {
  const host = byId("growth");
  host.replaceChildren();
  growthCanvases.clear();
  for (const name of GROW_EASINGS) {
    const figure = document.createElement("figure");
    const canvas = makeCanvas(`同一组数据按 ${name} 曲线长高的动画`);
    const caption = document.createElement("figcaption");
    caption.textContent = `${name} · ${t.motion.grow.duration} ms`;
    figure.append(canvas, caption);
    host.append(figure);
    growthCanvases.set(name, canvas);
  }
  drawGrowth(performance.now());
}

function drawGrowth(now: number): void {
  const t = tokens();
  const p = Math.min(1, ((now - growthStart) % GROW_PERIOD) / t.motion.grow.duration);
  for (const [name, canvas] of growthCanvases) {
    const eased = easings[name](p);
    const heights = GROW_TARGET.map((h) =>
      Math.max(0, Math.min(LAYOUT.maxRows, Math.round(h * eased))),
    );
    paint(canvas, t, [{ type: "workshop", heights }], GROW_SCALE);
  }
}

function growthTick(now: number): void {
  drawGrowth(now);
  growthFrame = growthVisible && !document.hidden ? requestAnimationFrame(growthTick) : 0;
}

/** 动画只在看得见的时候跑。 */
function syncGrowth(): void {
  if (reducedMotion || !growthVisible || document.hidden) {
    if (growthFrame) cancelAnimationFrame(growthFrame);
    growthFrame = 0;
    return;
  }
  if (!growthFrame) growthFrame = requestAnimationFrame(growthTick);
}

// ---------- 明暗规则 ----------

function renderShading(): void {
  const host = byId("shading");
  host.replaceChildren();
  const sample: readonly Cluster[] = [
    { type: "rowhouses", heights: [7, 7, 7, 7, 7] },
    { type: "tower", heights: [6, 6, 12, 6, 6] },
    { type: "palace", heights: [5, 8, 13, 8, 5] },
  ];
  const cases: readonly (readonly [DesignTokens, number, string])[] = [
    [lightTokens, 0, "日间"],
    [darkTokens, 0, "夜间"],
    [
      lightTokens,
      lightTokens.shading.hoverBrighten,
      `日间 + 悬浮提亮 ${Math.round(lightTokens.shading.hoverBrighten * 100)}%`,
    ],
    [
      darkTokens,
      darkTokens.shading.hoverBrighten,
      `夜间 + 悬浮提亮 ${Math.round(darkTokens.shading.hoverBrighten * 100)}%`,
    ],
  ];
  for (const [t, brighten, label] of cases) {
    const figure = document.createElement("figure");
    const canvas = makeCanvas(`${label}下的同一组建筑`);
    const caption = document.createElement("figcaption");
    caption.textContent = label;
    figure.append(canvas, caption);
    host.append(figure);
    paint(canvas, t, sample, 2, brighten);
  }
  byId("shading-tokens").innerHTML = [
    ["受光方向", "左上：左和上用受光色，右用背光色"],
    ["悬浮提亮（日）", `朝白色混合 ${Math.round(lightTokens.shading.hoverBrighten * 100)}%`],
    ["悬浮提亮（夜）", `朝白色混合 ${Math.round(darkTokens.shading.hoverBrighten * 100)}%`],
    ["夜景", "图案不变，窗色号换成暖光；巨构的窗按固定随机点亮一部分"],
    ["轮廓", "每个图案都有 1 格深色轮廓；夜景下轮廓色会沉进背景，结构色（篱笆等）不用它"],
  ]
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join("");
}

// ---------- 像素与版面 ----------

function renderLayout(): void {
  const t = tokens();
  const rows: readonly (readonly [string, string])[] = [
    ["pixel.scale", `1 个逻辑像素 = ${t.pixel.scale} 个 CSS 像素`],
    ["rows", `${LAYOUT.rows} 行，整条高 ${LAYOUT.rows * t.pixel.scale} CSS 像素`],
    [
      "groundRows",
      `地面占 ${LAYOUT.groundRows} 行（第 ${horizonRow(LAYOUT)}–${LAYOUT.soilRow} 行），上面 ${horizonRow(LAYOUT)} 行是天空`,
    ],
    ["soilRow", `第 ${LAYOUT.soilRow} 行是土壤线，建筑踩在它上面`],
    ["maxRows", `建筑最多 ${LAYOUT.maxRows} 行（含屋顶与尖顶）`],
    ["columnWidth", `一根时间柱宽 ${LAYOUT.columnWidth} 逻辑像素`],
    ["clusterGap", `群落之间空 ${LAYOUT.clusterGap} 根柱`],
    ["绘制单位", "色号网格（每格 0–18），上屏时按调色板换成颜色再整数倍放大"],
  ];
  byId("layout").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
}

// ---------- 装配 ----------

function renderAll(): void {
  const t = tokens();
  applyTheme(t);
  renderHero();
  renderTypes();
  renderColors();
  renderMotion();
  renderShading();
  renderLayout();
}

function readTheme(): ThemeName | undefined {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "light" || v === "dark" ? v : undefined;
  } catch {
    return undefined;
  }
}

function main(): void {
  const system: ThemeName = window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
  // 主题优先级：地址栏 ?theme=light|dark > 上次选择 > 系统偏好
  const param = new URLSearchParams(location.search).get("theme");
  const fromUrl: ThemeName | undefined = param === "light" || param === "dark" ? param : undefined;
  state.theme = fromUrl ?? readTheme() ?? system;
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
    radio.checked = radio.value === state.theme;
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      state.theme = radio.value === "dark" ? "dark" : "light";
      try {
        localStorage.setItem(STORAGE_KEY, state.theme);
      } catch {
        // 存不了就算了，只影响下次打开的默认值
      }
      renderAll();
    });
  }
  byId<HTMLSelectElement>("scale").addEventListener("change", (e) => {
    state.scale = Number((e.target as HTMLSelectElement).value) || 2;
    renderHero();
  });

  const hero = byId("hero");
  hero.addEventListener("pointerenter", () => renderHero(tokens().shading.hoverBrighten));
  hero.addEventListener("pointerleave", () => renderHero(0));

  let pending = 0;
  window.addEventListener("resize", () => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      renderHero();
      renderTypes();
    });
  });

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) growthVisible = entry.isIntersecting;
    syncGrowth();
  });
  observer.observe(byId("growth"));
  document.addEventListener("visibilitychange", syncGrowth);

  renderAll();
  syncGrowth();
}

main();

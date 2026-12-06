/**
 * 悬停读数：指到哪根柱子上，就显示那根柱子的数据。
 * 这里只负责"跟鼠标、定位、显隐"；框里画什么由 ColumnRenderer 决定 ——
 * 宿主换一个渲染函数就能把提示框换成自己的样式，组件不规定里面的内容。
 */
import { TERRAIN_LABELS, type TerrainType } from "../../src/core/terrain/painters.ts";

/** 指到的一根柱子。和怎么画无关：宿主拿它拼自己的提示框。 */
export interface ColumnTip {
  /** 数据流里的第几根柱子。 */
  index: number;
  /** 这根柱子代表的时间窗（ms，左闭右开）。 */
  at: number;
  end: number;
  /** 这段时间窗里的 token 数。 */
  value: number;
  /** 此刻画出来的行数（0 = 空地）。 */
  rows: number;
  /** 占视窗峰值的比例（0–1）。 */
  share: number;
  /** 所属群落的地貌类型；还没归入群落时是 undefined。 */
  type: TerrainType | undefined;
  /** 柱子左边缘在条里的逻辑像素 x。 */
  x: number;
}

/** 提示框的渲染函数：往 host 里填内容（每次移动都会调用）。 */
export type ColumnRenderer = (tip: ColumnTip, host: HTMLElement) => void;

const pad = (n: number): string => String(n).padStart(2, "0");
const tokens = (n: number): string => n.toLocaleString("en-US");

/** 演示的时钟从 0 起（刚打开时看到的历史柱子在 0 之前，记作 T-）。窗口不到一秒时带上十分之一秒。 */
const clock = (ms: number, fine: boolean): string => {
  const s = Math.abs(ms) / 1000;
  const body = `${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}${fine ? `.${Math.floor((s % 1) * 10)}` : ""}`;
  return `T${ms < 0 ? "-" : "+"}${body}`;
};

/** 默认渲染：时间窗、token 数、占峰值的比例、行数和地貌类型。 */
export function defaultColumnRenderer(tip: ColumnTip, host: HTMLElement): void {
  const fine = tip.end - tip.at < 1000;
  host.className = "col-tip";
  host.innerHTML = `
    <span class="col-tip-k">${clock(tip.at, fine)} – ${clock(tip.end, fine)}</span>
    <b>${tokens(tip.value)} tokens</b>
    <span>占视窗峰值 ${Math.round(tip.share * 100)}% · ${tip.rows} 行 · ${tip.rows === 0 ? "空地" : (TERRAIN_LABELS[tip.type ?? "shrub"] ?? "—")}</span>
  `;
}

/**
 * 自定义渲染的示例：换一种排法，加一根和峰值比的量条。
 * 宿主接组件时就是提供这样一个函数。
 */
export function customColumnRenderer(tip: ColumnTip, host: HTMLElement): void {
  host.className = "col-tip col-tip-custom";
  host.innerHTML = `
    <span class="col-tip-k">#${tip.index} · ${tip.rows === 0 ? "空地" : (TERRAIN_LABELS[tip.type ?? "shrub"] ?? "—")}</span>
    <span class="col-tip-row"><b>${tokens(tip.value)}</b><span class="col-tip-muted">tokens</span></span>
    <span class="col-tip-meter" aria-hidden="true"><i style="width:${Math.min(100, tip.share * 100).toFixed(1)}%"></i></span>
    <span class="col-tip-muted">是峰值的 ${(tip.share * 100).toFixed(0)}% · ${clock(tip.at, false)} 起</span>
  `;
}

export interface ColumnTipOptions {
  /** 鼠标的视口 x 对应哪根柱子；不在柱子上返回 undefined。 */
  locate: (clientX: number) => ColumnTip | undefined;
  render: ColumnRenderer;
  /** 悬停状态变化（undefined = 离开）。宿主用它暂停滚动、高亮那一列。 */
  onHover?: (tip: ColumnTip | undefined) => void;
}

/**
 * 给一条地貌条挂上悬停读数。提示框挂在条的父元素上（条自己会横向滚动，框不能被它裁掉），
 * 显示在条的上方、跟着鼠标左右走，贴边时自动往里收。返回卸载函数。
 */
export function attachColumnTip(host: HTMLElement, o: ColumnTipOptions): () => void {
  const box = host.parentElement;
  if (!box) throw new Error("attachColumnTip: the bar needs a parent element");
  const tip = document.createElement("div");
  tip.className = "col-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  box.append(tip);

  const show = (e: PointerEvent): void => {
    const found = o.locate(e.clientX);
    if (!found) {
      hide();
      return;
    }
    o.render(found, tip);
    tip.hidden = false;
    const frame = box.getBoundingClientRect();
    const bar = host.getBoundingClientRect();
    const half = tip.offsetWidth / 2 + 4;
    const left = Math.max(half, Math.min(frame.width - half, e.clientX - frame.left));
    tip.style.left = `${left}px`;
    tip.style.bottom = `${frame.bottom - bar.top + 8}px`;
    o.onHover?.(found);
  };
  const hide = (): void => {
    tip.hidden = true;
    o.onHover?.(undefined);
  };
  host.addEventListener("pointermove", show);
  host.addEventListener("pointerdown", show);
  host.addEventListener("pointerleave", hide);
  host.addEventListener("pointercancel", hide);
  return () => {
    host.removeEventListener("pointermove", show);
    host.removeEventListener("pointerdown", show);
    host.removeEventListener("pointerleave", hide);
    host.removeEventListener("pointercancel", hide);
    tip.remove();
  };
}

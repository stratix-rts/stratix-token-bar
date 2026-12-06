/**
 * 演示用的模拟数据源：按场景生成"每个时间窗里的 token 数"。
 * 只给演示页用 —— 组件本身没有数据源时就显示空草地，绝不造假数据。
 */

export type Scenario = "mixed" | "burst" | "steady" | "idle";

export const SCENARIOS: readonly Scenario[] = ["mixed", "burst", "steady", "idle"];

export const SCENARIO_LABELS: Readonly<Record<Scenario, string>> = {
  mixed: "混合：日常起伏",
  burst: "突发：尖峰密集",
  steady: "平稳：持续输出",
  idle: "空闲：几乎没有",
};

const BASE_MS = 250;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class TokenSim {
  private base: number;
  private burst = 0;
  private keep = 0.3;
  private swell = 0;
  private swellAmp = 0;
  private idleLeft = 0;

  constructor(
    readonly scenario: Scenario,
    private readonly rnd: () => number = Math.random,
  ) {
    this.base = scenario === "steady" ? 0.45 : scenario === "idle" ? 0.015 : 0.2;
  }

  /** 下一根柱子：时间窗 windowMs 里的 token 数。 */
  next(windowMs: number): number {
    const k = windowMs / BASE_MS;
    const seconds = windowMs / 1000;
    const r = this.rnd;
    const s = this.scenario;

    // 基线：缓慢随机游走
    if (s === "steady") {
      this.base = 0.45 + (r() - 0.5) * 0.06;
    } else if (s !== "idle") {
      this.base = clamp(
        this.base + (r() - 0.5) * 0.1,
        s === "burst" ? 0.03 : 0.08,
        s === "burst" ? 0.12 : 0.5,
      );
    }

    // 空闲段：整段没有流量
    let quiet = 1;
    if (s === "mixed") {
      if (this.idleLeft > 0) this.idleLeft -= windowMs;
      else if (r() < seconds * 0.07) this.idleLeft = 1500 + r() * 2500;
      if (this.idleLeft > 0) quiet = 0.06;
    }

    // 突发：尖峰立刻衰减；缓坡先堆几柱再落
    const burstRate = s === "burst" ? 0.9 : s === "mixed" ? 0.3 : s === "idle" ? 0.05 : 0;
    this.burst *= this.keep ** k;
    if (this.swell > 0) {
      this.burst += this.swellAmp * 0.35;
      this.swell -= 1;
      this.keep = 0.82;
    }
    if (r() < seconds * burstRate) {
      if (s === "idle") {
        this.burst += 0.2 + r() * 0.3;
        this.keep = 0.25;
      } else if (s === "burst" || r() < 0.55) {
        this.burst += (s === "burst" ? 0.8 : 0.9) + r() * (s === "burst" ? 1.6 : 1.3);
        this.keep = 0.3;
        this.swell = 0;
      } else {
        this.swell = 4;
        this.swellAmp = 0.6 + r() * 0.7;
        this.keep = 1;
      }
    }

    const activity = this.base * quiet + this.burst;
    if (activity < 0.02 && r() < 0.75) return 0;
    const expected = activity * 60 * k;
    return Math.max(0, Math.round(expected * (0.65 + 0.7 * r())));
  }
}

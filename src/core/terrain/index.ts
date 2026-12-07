export {
  type ClusterFeatures,
  classify,
  features,
  type HeightCurve,
  type HeightScale,
  isIsolated,
  type TwinPeaks,
  toRows,
  twinPeaks,
} from "./classify.ts";
export {
  type BackgroundOffsets,
  PAINTERS,
  type Painter,
  type PaintOptions,
  paintGrass,
  TERRAIN_LABELS,
  TERRAIN_TYPES,
  type TerrainType,
} from "./painters.ts";
export {
  LOW_MIN_ROWS,
  type ShapeOptions,
  shapeHeights,
  terrace,
} from "./shape.ts";
export { STYLE_COUNT, STYLE_NAMES, styleOfWindow } from "./styles.ts";

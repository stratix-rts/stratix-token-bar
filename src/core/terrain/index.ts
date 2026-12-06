export {
  type ClusterFeatures,
  classify,
  features,
  type HeightCurve,
  type HeightScale,
  toRows,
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
export { LOW_MIN_ROWS, type ShapeOptions, shapeHeights, terrace } from "./shape.ts";

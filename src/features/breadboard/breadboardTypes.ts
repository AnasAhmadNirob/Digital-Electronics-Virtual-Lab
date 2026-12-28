import type { Position } from "../../types/component";

export type BreadboardTerminalRow =
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j";

export type BreadboardRailSide = "top" | "bottom";
export type BreadboardRailPolarity = "pos" | "neg";
export type BreadboardRailSegmentation = "continuous" | "split-half";

export interface BreadboardConfig {
  id: string;
  name: string;
  columns: number;
  railSegmentation: BreadboardRailSegmentation;
  includeTopRail: boolean;
  includeBottomRail: boolean;
}

export interface BreadboardHole {
  /** Stable identifier: e.g. "T-10-e" or "R-top-pos-5". */
  id: string;
  /** Electrical strip ID connecting electrically common holes. */
  stripId: string;
  kind: "terminal" | "rail";
  col: number;
  row?: BreadboardTerminalRow;
  railSide?: BreadboardRailSide;
  polarity?: BreadboardRailPolarity;
  /** Logical SVG coordinate relative to breadboard origin (0, 0) center. */
  position: Position;
}

export interface BreadboardStrip {
  id: string;
  kind: "terminal" | "rail";
  label: string;
  holeIds: string[];
  col?: number;
  side?: "upper" | "lower";
  railSide?: BreadboardRailSide;
  polarity?: BreadboardRailPolarity;
  segmentIndex?: number;
}

export interface BreadboardJumper {
  id: string;
  fromHoleId: string;
  toHoleId: string;
  color?: string;
  label?: string;
}

export interface BreadboardComponentPlacement {
  componentId: string;
  /** "onboard" (plugged into breadboard holes, default) or "offboard" (benchtop beside board). */
  kind?: "onboard" | "offboard";
  /** Anchor column (1-indexed for onboard, 0 for offboard). */
  anchorCol: number;
  /** Anchor row for non-ravine onboard components, or "e"/"f" reference for DIP packages. */
  anchorRow?: BreadboardTerminalRow;
  /** Orientation: 0 = notch left / jack right, 180 = notch right / jack left. */
  orientation: 0 | 180;
  /** World-space center position when `kind === "offboard"`. */
  position?: Position;
  /** Explicit authoritative mapping from Pin.id -> occupied BreadboardHole.id (empty when offboard). */
  pinHoles: Record<string, string>;
}

/** Persistent breadboard physical layout metadata (kept separate from electrical Net/Pin objects). */
export interface BreadboardLayoutState {
  config: BreadboardConfig;
  jumpers: BreadboardJumper[];
  placements: Record<string, BreadboardComponentPlacement>;
}

export interface BreadboardTopology {
  config: BreadboardConfig;
  holes: BreadboardHole[];
  holeById: Map<string, BreadboardHole>;
  strips: BreadboardStrip[];
  stripById: Map<string, BreadboardStrip>;
  bounds: { width: number; height: number };
}

import type { Pin, PinDefinition } from "./pin";

export type EditorMode = "schematic" | "breadboard";

export type Rotation = 0 | 90 | 180 | 270;

export type ComponentCategoryId =
  | "power"
  | "inputs"
  | "gates"
  | "ttl-ics"
  | "flip-flops"
  | "registers-counters"
  | "outputs"
  | "passive"
  | "instruments";

export type PackageType =
  | "symbol"
  | "DIP-14"
  | "DIP-16"
  | "module"
  | "terminal"
  | "discrete"
  | "instrument";

export type MilestoneTag = "M2" | "M3" | "M4" | "M5" | "M7";

export interface ComponentCategoryMeta {
  id: ComponentCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface Position {
  x: number;
  y: number;
}

export interface EditorLayout {
  schematic: Position;
  breadboard: Position;
}

export interface ComponentDefinition {
  /** Registry key, e.g., "gate-and", "ttl-7408", "input-toggle". */
  type: string;
  /** Display name, e.g., "7408 Quad AND". */
  name: string;
  /** Compact code/model label, e.g., "SN7408N", "AND". */
  model: string;
  category: ComponentCategoryId;
  shortDescription: string;
  description: string;
  packageType: PackageType;
  symbolKey: string;
  pinDefinitions: readonly PinDefinition[];
  /** Number of independent internal gates/units inside a physical IC package. */
  internalUnits?: number;
  /** Planned milestone for active placement/simulation support. */
  plannedMilestone: MilestoneTag;
  /** Default editable property schema metadata for future milestones. */
  defaultProperties: Readonly<Record<string, string | number | boolean>>;
  /** Optional technical datasheet verification note. */
  datasheetNote?: string;
}

export interface CircuitComponent {
  id: string;
  type: string;
  name: string;
  position: Position;
  rotation: Rotation;
  pins: Pin[];
  properties: Record<string, string | number | boolean>;
  layout: EditorLayout;
}

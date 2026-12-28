import type { BreadboardLayoutState } from "../features/breadboard/breadboardTypes";
import type { CircuitComponent, EditorMode } from "./component";
import type { Net, Wire } from "./wire";

export interface ProjectSettings {
  gridSize: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showOriginGuides: boolean;
}

export interface CircuitProject {
  id: string;
  name: string;
  version: string;
  mode: EditorMode;
  components: CircuitComponent[];
  wires: Wire[];
  nets: Net[];
  settings: ProjectSettings;
  /** Physical breadboard layout metadata (kept separate from electrical Nets). */
  breadboard: BreadboardLayoutState;
  /** Unknown future fields preserved cleanly across JSON import/export round-trips. */
  extensions?: Record<string, unknown>;
}

/**
 * Clean serializable JSON format compatible with v1.0.0, v1.1.0, and v1.2.0
 * (extended safely with optional `nets` and `breadboard` physical layout metadata).
 */
export interface ExportedCircuitProject {
  id: string;
  name: string;
  version: string;
  mode: EditorMode;
  components: CircuitComponent[];
  wires: Wire[];
  nets?: Net[];
  breadboard?: BreadboardLayoutState;
  extensions?: Record<string, unknown>;
  settings: Pick<ProjectSettings, "gridSize" | "snapToGrid"> &
    Partial<Pick<ProjectSettings, "showGrid" | "showOriginGuides">>;
}

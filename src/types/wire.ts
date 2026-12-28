import type { LogicValue } from "./pin";
import type { Position } from "./component";

export interface PinReference {
  componentId: string;
  pinId: string;
}

export interface Wire {
  id: string;
  source: PinReference;
  target: PinReference;
  /** Associated electrical net ID derived by netModel. */
  netId?: string;
  /** Optional visual bend waypoints in world coordinates (separate from connectivity). */
  waypoints?: Position[];
  color?: string;
  label?: string;
}

export interface Net {
  id: string;
  name: string;
  pins: PinReference[];
  value: LogicValue;
  isPowerRail?: boolean;
  railType?: "VCC" | "GND";
}

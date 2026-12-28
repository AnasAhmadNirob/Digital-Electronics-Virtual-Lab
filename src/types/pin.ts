/**
 * Four-state digital logic representation.
 * 0 = Logic LOW, 1 = Logic HIGH, "X" = Unknown, "Z" = High Impedance.
 */
export type LogicValue = 0 | 1 | "X" | "Z";

export type PinDirection =
  | "input"
  | "output"
  | "bidirectional"
  | "power"
  | "ground"
  | "passive";

export interface PinDefinition {
  /** Physical pin number (1-indexed for DIP packages). */
  number: number;
  /** Datasheet signal name (e.g., "1A", "1Y", "VCC", "GND"). */
  name: string;
  direction: PinDirection;
  description: string;
  /** Active-low signal indicator (renders overbar notation). */
  activeLow?: boolean;
  /** Optional internal gate unit label (e.g., "Gate 1", "FF 1"). */
  unit?: string;
}

export interface Pin extends PinDefinition {
  id: string;
  componentId: string;
  netId: string | null;
  value: LogicValue;
}

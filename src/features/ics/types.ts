import type { LogicValue, PinDefinition, ValidationIssue } from "../../types";

export type IcClassification = "combinational" | "sequential";

export type IcUnitFunction =
  | "NAND"
  | "NOR"
  | "NOT"
  | "AND"
  | "OR"
  | "XOR"
  | "D_FF"
  | "JK_FF";

export interface IcInternalUnit {
  /** Stable unit key unique within the IC (e.g., "gate-1", "ff-1"). */
  id: string;
  /** Display label matching pin `unit` metadata (e.g., "Gate 1", "FF 1"). */
  label: string;
  role: "gate" | "flip-flop";
  fn: IcUnitFunction;
  inputPinNumbers: readonly number[];
  outputPinNumbers: readonly number[];
  controlPinNumbers?: readonly number[];
  clockPinNumber?: number;
  /** Concise logic equation or state transfer description. */
  expression: string;
}

export interface IcDatasheetReference {
  manufacturer: string;
  partVariant: string;
  family: string;
  /** Verified literature/document ID, or null if not yet confirmed. */
  documentId: string | null;
  sourceLabel: string;
  sourceUrl: string;
  supplyRangeVolts: string;
  tempRange: string;
  truthTableSummary: string;
  notes?: string;
}

/**
 * Authoritative single-source-of-truth definition for a physical TTL IC package.
 * Feeds ComponentRegistry, SVG rendering, Properties Inspector, validation, and simulation.
 */
export interface IcDefinition {
  /** Registry key (e.g., "ttl-7408"). */
  type: string;
  /** Standard numeric identifier (e.g., "7408"). */
  icNumber: string;
  displayName: string;
  shortDescription: string;
  description: string;
  classification: IcClassification;
  packageType: "DIP-14" | "DIP-16";
  pinCount: 14 | 16;
  vccPin: number;
  gndPin: number;
  pins: readonly PinDefinition[];
  units: readonly IcInternalUnit[];
  plannedMilestone: "M4" | "M5";
  defaultProperties: Readonly<Record<string, string | number | boolean>>;
  datasheet: IcDatasheetReference;
}

export interface IcPinStateInfo {
  pinNumber: number;
  pinId: string | null;
  name: string;
  direction: PinDefinition["direction"];
  activeLow: boolean;
  connected: boolean;
  netId: string | null;
  value: LogicValue | null;
}

export interface IcUnitStatus {
  unit: IcInternalUnit;
  connectedPinNumbers: number[];
  isConnected: boolean;
  isUnused: boolean;
  floatingInputPins: number[];
  unconnectedOutputPins: number[];
  hasFloatingInputs: boolean;
  inputStates: IcPinStateInfo[];
  controlStates: IcPinStateInfo[];
  outputStates: IcPinStateInfo[];
}

export interface IcPowerStatus {
  vccPin: number;
  gndPin: number;
  vccConnected: boolean;
  gndConnected: boolean;
  vccValue: LogicValue | null;
  gndValue: LogicValue | null;
  status: "ok" | "missing" | "invalid" | "unsimulated";
  issues: ValidationIssue[];
}

export interface IcAnalysis {
  definition: IcDefinition;
  power: IcPowerStatus;
  unitStates: IcUnitStatus[];
  activeUnitCount: number;
  unusedUnitCount: number;
  floatingInputCount: number;
  unconnectedOutputCount: number;
  pinToUnitMap: Record<number, IcInternalUnit>;
  unitToPinsMap: Record<string, number[]>;
  validationIssues: ValidationIssue[];
}

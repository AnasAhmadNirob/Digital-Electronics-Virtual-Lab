import type { LogicValue } from "./pin";

export type SimulationStatus = "uninitialized" | "idle" | "running" | "paused" | "stopped" | "error";

export type LogLevel = "sys" | "info" | "warn" | "error";

export interface SimulationLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  source: string;
  message: string;
}

export interface ValidationIssue {
  id: string;
  severity: "warning" | "error";
  code: string;
  message: string;
  componentId?: string;
  pinId?: string;
}

export interface SimulationEvent {
  id: string;
  timeMs: number;
  netId: string;
  previousValue: LogicValue;
  nextValue: LogicValue;
}

export interface SimulationState {
  status: SimulationStatus;
  timeMs: number;
  speedMultiplier: number;
  pinValues: Record<string, LogicValue>;
  netValues: Record<string, LogicValue>;
  validationIssues: ValidationIssue[];
}

export type BottomPanelTab = "console" | "signals" | "waveform" | "analyzer";

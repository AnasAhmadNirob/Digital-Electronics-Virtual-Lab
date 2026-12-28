import type { BreadboardLayoutState } from "../../breadboard/breadboardTypes";
import type {
  CircuitComponent,
  ComponentDefinition,
  LogicValue,
  Net,
  ValidationIssue,
  Wire,
} from "../../../types";

export type EngineRunStatus = "stable" | "error" | "unstable";

export interface CircuitSnapshot {
  components: readonly CircuitComponent[];
  wires: readonly Wire[];
  nets: readonly Net[];
  breadboard?: BreadboardLayoutState;
}

export interface SimulationConfig {
  /** Maximum propagation cycles before flagging a combinational loop. */
  maxIterations: number;
  /** Optional externally-driven pin values (used by the sequential engine for FF/clock/counter outputs). */
  externalDriverOverrides?: Readonly<Record<string, LogicValue>>;
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  maxIterations: 64,
};

/** Runtime-only external input state keyed by component ID (never saved into project JSON). */
export type ExternalInputMap = Readonly<Record<string, LogicValue>>;

export type LedVisualStatus = "on" | "off" | "unknown" | "high-z";

export interface LedEvaluation {
  status: LedVisualStatus;
  anodeValue: LogicValue;
  cathodeValue: LogicValue | null;
  returnPathValid: boolean;
}

export interface EvaluationState {
  cycle: number;
  /** Last driven output per component pin key (`${componentId}:${pinId}`). */
  driverValues: Record<string, LogicValue>;
}

export interface SimulationResult {
  status: EngineRunStatus;
  cycle: number;
  iterations: number;
  converged: boolean;
  loopDetected: boolean;
  /** Net ID -> resolved four-state logic value. */
  netValues: Record<string, LogicValue>;
  /** Pin key (`${componentId}:${pinId}`) -> resolved pin logic value. */
  pinValues: Record<string, LogicValue>;
  /** Component ID -> pin name -> output value. */
  componentOutputs: Record<string, Record<string, LogicValue>>;
  /** Net IDs experiencing active driver conflicts (0 vs 1). */
  conflictedNetIds: string[];
  /** Component ID -> evaluated LED state. */
  ledStates: Record<string, LedEvaluation>;
  /** Component ID -> evaluated Logic Probe reading. */
  probeValues: Record<string, LogicValue>;
  /** Component ID -> evaluated Switch / Source output value. */
  inputValues: Record<string, LogicValue>;
  /** Deterministic validation & simulation diagnostics. */
  diagnostics: ValidationIssue[];
  /** Internal driver snapshot enabling deterministic Step continuation. */
  internalState: EvaluationState;
}

export type DefinitionLookup = (type: string) => ComponentDefinition | undefined;

import type { LogicValue } from "../../types";
import type { SimulationTimeUs } from "../simulation/sequential/clockScheduler";

/** Monotonically ordered transition captured in the headless acquisition buffer. */
export interface AcquiredTransition {
  /** Strictly monotonic sequence index within the acquisition session. */
  seq: number;
  /** Exact integer virtual simulation timestamp in microseconds (µs). */
  timeUs: SimulationTimeUs;
  netId: string;
  netName: string;
  previousValue: LogicValue;
  nextValue: LogicValue;
}

export interface AcquisitionBufferState {
  capacity: number;
  items: AcquiredTransition[];
  totalReceived: number;
  droppedCount: number;
  overflowed: boolean;
  nextSeq: number;
  /** Earliest known logic state per net captured prior to buffer eviction. */
  initialValues: Record<string, LogicValue>;
  startTimeUs: SimulationTimeUs | null;
  latestTimeUs: SimulationTimeUs | null;
}

export interface ChannelConfig {
  netId: string;
  label: string;
  visible: boolean;
  color: string;
  busGroupId?: string;
}

export type BusDisplayFormat = "hex" | "bin" | "dec";

export interface BusGroup {
  id: string;
  name: string;
  /** Ordered MSB -> LSB for standard multi-bit bus notation. */
  memberNetIds: string[];
  format: BusDisplayFormat;
}

export interface AcquisitionSession {
  active: boolean;
  buffer: AcquisitionBufferState;
  channels: ChannelConfig[];
  busGroups: BusGroup[];
  /** Last observed value per net used to detect combinational steady-state changes. */
  lastObservedValues: Record<string, LogicValue>;
  /** Deduplication fingerprint of already-ingested sequential signalHistory items. */
  ingestedHistoryKeys: Record<string, true>;
  lastSnapshotTimeUs: SimulationTimeUs | null;
}

export interface TimeRange {
  startUs: SimulationTimeUs;
  endUs: SimulationTimeUs;
}

export interface WaveformSegment {
  startTimeUs: SimulationTimeUs;
  endTimeUs: SimulationTimeUs;
  value: LogicValue;
}

export interface WaveformBucket {
  startTimeUs: SimulationTimeUs;
  endTimeUs: SimulationTimeUs;
  entryValue: LogicValue;
  exitValue: LogicValue;
  /** True when at least one transition occurred inside this rendering bucket. */
  hasTransition: boolean;
  /** All distinct logic levels observed inside the bucket (preserves glitches/X/Z). */
  valuesSeen: LogicValue[];
}

export interface BusSegment {
  startTimeUs: SimulationTimeUs;
  endTimeUs: SimulationTimeUs;
  /** Bit string ordered MSB -> LSB, e.g. "1010" or "10X1". */
  bits: string;
  displayValue: string;
  hasUnknownOrHighZ: boolean;
}

export type ScopeTriggerEdge = "rising" | "falling";
export type ScopeCaptureMode = "run" | "single" | "stopped";
export type ScopeTriggerStatus =
  | "idle"
  | "armed"
  | "waiting-post"
  | "triggered"
  | "complete";

export interface ScopeConfig {
  mode: ScopeCaptureMode;
  /** Total horizontal capture window duration in integer microseconds (µs). */
  timebaseUs: SimulationTimeUs;
  triggerChannelNetId: string | null;
  triggerEdge: ScopeTriggerEdge;
  /** Percentage of `timebaseUs` reserved before the trigger event (0..100). */
  triggerPositionPercent: number;
  visibleNetIds: string[];
}

export interface ScopeState {
  status: ScopeTriggerStatus;
  config: ScopeConfig;
  triggerTimeUs: SimulationTimeUs | null;
  windowStartUs: SimulationTimeUs | null;
  windowEndUs: SimulationTimeUs | null;
  capturedTransitions: AcquiredTransition[];
  initialValues: Record<string, LogicValue>;
  /** Sequence number of the last transition scanned for triggers to prevent re-triggering on old data. */
  lastScannedSeq: number;
}

export interface TimeCursorState {
  cursorAUs: SimulationTimeUs | null;
  cursorBUs: SimulationTimeUs | null;
}

export type InstrumentKind = "waveform" | "oscilloscope" | "analyzer";
export type EdgeFilter = "all" | "rising" | "falling";

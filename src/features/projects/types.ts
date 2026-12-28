import type {
  BusGroup,
  ScopeConfig,
  TimeRange,
} from "../instruments/types";
import type { CircuitProject, EditorMode, ExportedCircuitProject } from "../../types";

/**
 * Lightweight, configuration-only instrument preset persisted optionally per project.
 * Strictly excludes live acquisition buffers, transition histories, event queues, and cursors.
 */
export interface ProjectInstrumentPreset {
  channels: Array<{
    netId: string;
    label: string;
    visible: boolean;
    color: string;
  }>;
  busGroups: BusGroup[];
  scope: Pick<
    ScopeConfig,
    | "timebaseUs"
    | "triggerChannelNetId"
    | "triggerEdge"
    | "triggerPositionPercent"
    | "visibleNetIds"
  >;
  viewRange: TimeRange;
}

/** Lightweight project index row stored separately from full circuit payloads. */
export interface ProjectMetadata {
  id: string;
  name: string;
  mode: EditorMode;
  schemaVersion: string;
  componentCount: number;
  wireCount: number;
  netCount: number;
  jumperCount: number;
  createdAt: string;
  updatedAt: string;
  hasInstrumentPreset: boolean;
}

/** Heavy payload stored in its own IndexedDB object store (`projects_data`). */
export interface ProjectPayloadRecord {
  id: string;
  schemaVersion: string;
  updatedAt: string;
  project: ExportedCircuitProject;
  instrumentPreset?: ProjectInstrumentPreset;
}

export interface LoadedProjectRecord {
  meta: ProjectMetadata;
  project: CircuitProject;
  instrumentPreset?: ProjectInstrumentPreset;
}

export type SaveStatus =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "error"
  | "unavailable";

export interface RecoveryMarker {
  projectId: string;
  name: string;
  timestamp: string;
  reason: "unsaved-changes" | "save-failed";
}

export type PersistenceErrorCode =
  | "UNAVAILABLE"
  | "QUOTA_EXCEEDED"
  | "TX_FAILED"
  | "CORRUPT_DATA"
  | "NOT_FOUND";

export type PersistenceResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: PersistenceErrorCode; error: string };

import type { LogicValue, Net } from "../../../types";
import type {
  SignalTransitionRecord,
  SimulationTimeUs,
} from "../../simulation/sequential/clockScheduler";
import type { AcquisitionSession } from "../types";
import {
  appendTransition,
  clearAcquisitionBuffer,
  createAcquisitionBuffer,
  DEFAULT_ACQUISITION_CAPACITY,
  seedInitialNetValues,
} from "./acquisitionBuffer";
import { syncChannelsWithNets } from "./channelManager";

export interface AcquisitionIngestInput {
  timeUs: SimulationTimeUs;
  nets: readonly Net[];
  netValues: Readonly<Record<string, LogicValue>>;
  signalHistory: readonly SignalTransitionRecord[];
}

const MAX_DEDUPE_KEYS = 4096;

function historyFingerprint(record: SignalTransitionRecord, occurrence: number): string {
  return `${record.timeUs}|${record.netId}|${record.previousValue}|${record.nextValue}|${occurrence}`;
}

/** Create a clean, React-free signal acquisition session. */
export function createAcquisitionSession(
  capacity: number = DEFAULT_ACQUISITION_CAPACITY,
): AcquisitionSession {
  return {
    active: true,
    buffer: createAcquisitionBuffer(capacity),
    channels: [],
    busGroups: [],
    lastObservedValues: {},
    ingestedHistoryKeys: {},
    lastSnapshotTimeUs: null,
  };
}

/** Clear captured transition history independently of the simulation runtime reset. */
export function clearAcquisitionSession(session: AcquisitionSession): AcquisitionSession {
  return {
    ...session,
    buffer: clearAcquisitionBuffer(session.buffer),
    lastObservedValues: {},
    ingestedHistoryKeys: {},
    lastSnapshotTimeUs: null,
  };
}

/**
 * Ingest net states and sequential transition records into the bounded acquisition buffer.
 * - Preserves exact integer virtual timestamps.
 * - Avoids duplicate ingestion of already-seen `signalHistory` entries.
 * - Captures steady-state combinational input changes (e.g., switch toggles) cleanly.
 * - Never mutates input nets, signalHistory, or CircuitProject data.
 */
export function ingestSimulationSnapshot(
  session: AcquisitionSession,
  input: AcquisitionIngestInput,
): AcquisitionSession {
  const channels = syncChannelsWithNets(session.channels, input.nets);
  const netNameById = new Map(input.nets.map((n) => [n.id, n.name]));

  if (!session.active) {
    return { ...session, channels };
  }

  let buffer = seedInitialNetValues(session.buffer, input.netValues, Math.round(input.timeUs));
  const lastObservedValues = { ...session.lastObservedValues };
  let ingestedHistoryKeys = session.ingestedHistoryKeys;

  // Reset dedupe map cleanly if simulation time moved backwards (e.g. simulation reset).
  const timeMovedBack =
    session.lastSnapshotTimeUs !== null && input.timeUs < session.lastSnapshotTimeUs;
  if (timeMovedBack) {
    ingestedHistoryKeys = {};
  }

  // Track duplicates within the same history array using per-event occurrence counts.
  const nextKeys: Record<string, true> = { ...ingestedHistoryKeys };
  const seenInBatch = new Map<string, number>();

  for (const record of input.signalHistory) {
    const baseKey = `${record.timeUs}|${record.netId}|${record.previousValue}|${record.nextValue}`;
    const occ = seenInBatch.get(baseKey) ?? 0;
    seenInBatch.set(baseKey, occ + 1);
    const key = historyFingerprint(record, occ);

    if (nextKeys[key]) continue;
    nextKeys[key] = true;

    const appended = appendTransition(buffer, {
      timeUs: record.timeUs,
      netId: record.netId,
      netName: record.netName ?? netNameById.get(record.netId) ?? record.netId,
      previousValue: record.previousValue,
      nextValue: record.nextValue,
    });
    buffer = appended.buffer;
    lastObservedValues[record.netId] = record.nextValue;
  }

  // Capture direct combinational changes (or changes emitted without a sequential history item).
  const integerTime = Math.round(input.timeUs);
  for (const [netId, value] of Object.entries(input.netValues)) {
    const prev = lastObservedValues[netId];
    if (prev !== undefined && prev !== value) {
      buffer = appendTransition(buffer, {
        timeUs: integerTime,
        netId,
        netName: netNameById.get(netId) ?? netId,
        previousValue: prev,
        nextValue: value,
      }).buffer;
    }
    lastObservedValues[netId] = value;
  }

  // Bound the dedupe dictionary cleanly to avoid unbounded growth in long sessions.
  const keyList = Object.keys(nextKeys);
  let boundedKeys = nextKeys;
  if (keyList.length > MAX_DEDUPE_KEYS) {
    boundedKeys = {};
    for (const k of keyList.slice(keyList.length - MAX_DEDUPE_KEYS / 2)) {
      boundedKeys[k] = true;
    }
  }

  return {
    ...session,
    buffer,
    channels,
    lastObservedValues,
    ingestedHistoryKeys: boundedKeys,
    lastSnapshotTimeUs: integerTime,
  };
}

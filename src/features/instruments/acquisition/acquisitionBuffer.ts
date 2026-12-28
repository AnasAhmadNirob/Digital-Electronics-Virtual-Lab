import type { LogicValue } from "../../../types";
import type { SimulationTimeUs } from "../../simulation/sequential/clockScheduler";
import type { AcquiredTransition, AcquisitionBufferState } from "../types";

export const DEFAULT_ACQUISITION_CAPACITY = 2048;
export const MIN_ACQUISITION_CAPACITY = 16;
export const MAX_ACQUISITION_CAPACITY = 50_000;

export function clampBufferCapacity(capacity: number): number {
  if (!Number.isFinite(capacity)) return DEFAULT_ACQUISITION_CAPACITY;
  return Math.max(
    MIN_ACQUISITION_CAPACITY,
    Math.min(MAX_ACQUISITION_CAPACITY, Math.round(capacity)),
  );
}

/** Create an empty bounded acquisition buffer with explicit overflow tracking. */
export function createAcquisitionBuffer(
  capacity: number = DEFAULT_ACQUISITION_CAPACITY,
): AcquisitionBufferState {
  return {
    capacity: clampBufferCapacity(capacity),
    items: [],
    totalReceived: 0,
    droppedCount: 0,
    overflowed: false,
    nextSeq: 1,
    initialValues: {},
    startTimeUs: null,
    latestTimeUs: null,
  };
}

/** Reset captured transitions and overflow flags without altering capacity or circuit state. */
export function clearAcquisitionBuffer(
  buffer: AcquisitionBufferState,
): AcquisitionBufferState {
  return createAcquisitionBuffer(buffer.capacity);
}

/** Resize buffer capacity, evicting oldest entries deterministically if shrunk. */
export function resizeAcquisitionBuffer(
  buffer: AcquisitionBufferState,
  nextCapacity: number,
): AcquisitionBufferState {
  const capacity = clampBufferCapacity(nextCapacity);
  if (buffer.items.length <= capacity) {
    return { ...buffer, capacity };
  }
  const evictCount = buffer.items.length - capacity;
  const evicted = buffer.items.slice(0, evictCount);
  const retained = buffer.items.slice(evictCount);
  const initialValues = { ...buffer.initialValues };
  for (const item of evicted) {
    initialValues[item.netId] = item.nextValue;
  }
  return {
    ...buffer,
    capacity,
    items: retained,
    droppedCount: buffer.droppedCount + evictCount,
    overflowed: true,
    initialValues,
    startTimeUs: retained.length > 0 ? retained[0].timeUs : buffer.startTimeUs,
  };
}

/** Seed baseline steady-state logic values for monitored nets prior to any transition. */
export function seedInitialNetValues(
  buffer: AcquisitionBufferState,
  netValues: Readonly<Record<string, LogicValue>>,
  timeUs: SimulationTimeUs,
): AcquisitionBufferState {
  const initialValues = { ...buffer.initialValues };
  let changed = false;
  for (const [netId, value] of Object.entries(netValues)) {
    if (initialValues[netId] === undefined) {
      initialValues[netId] = value;
      changed = true;
    }
  }
  const startTimeUs = buffer.startTimeUs === null ? timeUs : Math.min(buffer.startTimeUs, timeUs);
  const latestTimeUs = buffer.latestTimeUs === null ? timeUs : Math.max(buffer.latestTimeUs, timeUs);
  if (!changed && startTimeUs === buffer.startTimeUs && latestTimeUs === buffer.latestTimeUs) {
    return buffer;
  }
  return {
    ...buffer,
    initialValues,
    startTimeUs,
    latestTimeUs,
  };
}

export interface TransitionInput {
  timeUs: SimulationTimeUs;
  netId: string;
  netName?: string;
  previousValue: LogicValue;
  nextValue: LogicValue;
}

function compareAcquired(a: AcquiredTransition, b: AcquiredTransition): number {
  if (a.timeUs !== b.timeUs) return a.timeUs - b.timeUs;
  return a.seq - b.seq;
}

/**
 * Append a transition record while:
 * - Preserving exact integer virtual timestamps.
 * - Rejecting no-op transitions (`previousValue === nextValue`) and exact consecutive duplicates.
 * - Maintaining deterministic `(timeUs ASC, seq ASC)` order.
 * - Evicting oldest records explicitly when at capacity (`overflowed = true`, `droppedCount++`).
 */
export function appendTransition(
  buffer: AcquisitionBufferState,
  input: TransitionInput,
): { buffer: AcquisitionBufferState; inserted: boolean; record: AcquiredTransition | null } {
  if (input.previousValue === input.nextValue) {
    return { buffer, inserted: false, record: null };
  }

  // Reject exact duplicate back-to-back record for the same net & timestamp.
  for (let i = buffer.items.length - 1; i >= 0; i--) {
    const existing = buffer.items[i];
    if (existing.timeUs < input.timeUs) break;
    if (
      existing.timeUs === input.timeUs &&
      existing.netId === input.netId &&
      existing.previousValue === input.previousValue &&
      existing.nextValue === input.nextValue
    ) {
      return { buffer, inserted: false, record: null };
    }
  }

  const record: AcquiredTransition = {
    seq: buffer.nextSeq,
    timeUs: Math.round(input.timeUs),
    netId: input.netId,
    netName: input.netName ?? input.netId,
    previousValue: input.previousValue,
    nextValue: input.nextValue,
  };

  const initialValues = { ...buffer.initialValues };
  if (initialValues[record.netId] === undefined) {
    initialValues[record.netId] = record.previousValue;
  }

  let items = [...buffer.items, record];
  // Maintain deterministic order if an out-of-order timestamp arrives.
  if (buffer.items.length > 0 && buffer.items[buffer.items.length - 1].timeUs > record.timeUs) {
    items.sort(compareAcquired);
  }

  let droppedCount = buffer.droppedCount;
  let overflowed = buffer.overflowed;
  if (items.length > buffer.capacity) {
    const evictCount = items.length - buffer.capacity;
    const evicted = items.slice(0, evictCount);
    items = items.slice(evictCount);
    for (const old of evicted) {
      initialValues[old.netId] = old.nextValue;
    }
    droppedCount += evictCount;
    overflowed = true;
  }

  const startTimeUs =
    items.length > 0
      ? buffer.startTimeUs === null || overflowed
        ? items[0].timeUs
        : Math.min(buffer.startTimeUs, items[0].timeUs)
      : buffer.startTimeUs;
  const latestTimeUs =
    buffer.latestTimeUs === null ? record.timeUs : Math.max(buffer.latestTimeUs, record.timeUs);

  return {
    inserted: true,
    record,
    buffer: {
      ...buffer,
      items,
      totalReceived: buffer.totalReceived + 1,
      droppedCount,
      overflowed,
      nextSeq: buffer.nextSeq + 1,
      initialValues,
      startTimeUs,
      latestTimeUs,
    },
  };
}

/** Insert a batch of transitions deterministically in `(timeUs ASC, originalIndex ASC)` order. */
export function appendTransitions(
  buffer: AcquisitionBufferState,
  inputs: readonly TransitionInput[],
): AcquisitionBufferState {
  if (inputs.length === 0) return buffer;
  const ordered = inputs
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => a.item.timeUs - b.item.timeUs || a.idx - b.idx);

  let current = buffer;
  for (const entry of ordered) {
    current = appendTransition(current, entry.item).buffer;
  }
  return current;
}

/** Return transitions belonging to a single net, preserving deterministic buffer ordering. */
export function getNetTransitions(
  buffer: AcquisitionBufferState,
  netId: string,
): AcquiredTransition[] {
  return buffer.items.filter((item) => item.netId === netId);
}

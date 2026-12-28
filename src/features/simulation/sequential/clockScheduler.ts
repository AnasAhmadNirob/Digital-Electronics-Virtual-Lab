import type { LogicValue } from "../../../types";

/**
 * Virtual simulation time unit: integer microseconds (µs).
 * Using integer µs eliminates floating-point drift across clock periods.
 * Examples:
 *   1 Hz   -> 1,000,000 µs period (500,000 µs high / 500,000 µs low at 50% duty)
 *   1 kHz  ->     1,000 µs period
 *   1 MHz  ->         1 µs period (minimum supported half-period = 1 µs)
 */
export type SimulationTimeUs = number;

export type SimulationEventType =
  | "input-change"
  | "manual-pulse"
  | "clock-edge"
  | "state-update";

const EVENT_PRIORITY: Record<SimulationEventType, number> = {
  "input-change": 0,
  "manual-pulse": 1,
  "clock-edge": 2,
  "state-update": 3,
};

export interface ScheduledEvent {
  id: string;
  /** Strictly monotonic sequence counter providing deterministic tie-breaking. */
  seq: number;
  timeUs: SimulationTimeUs;
  type: SimulationEventType;
  componentId: string;
  nextValue?: LogicValue;
  description?: string;
}

export interface ClockGeneratorState {
  componentId: string;
  enabled: boolean;
  frequencyHz: number;
  dutyCyclePercent: number;
  initialLevel: 0 | 1;
  currentLevel: 0 | 1;
  halfHighUs: SimulationTimeUs;
  halfLowUs: SimulationTimeUs;
  nextEdgeTimeUs: SimulationTimeUs | null;
}

export interface SignalTransitionRecord {
  timeUs: SimulationTimeUs;
  netId: string;
  netName?: string;
  previousValue: LogicValue;
  nextValue: LogicValue;
}

/**
 * Compute integer high/low phase durations in microseconds for a clock generator.
 */
export function computeClockHalfPeriodsUs(
  frequencyHz: number,
  dutyCyclePercent: number,
): { halfHighUs: SimulationTimeUs; halfLowUs: SimulationTimeUs; periodUs: SimulationTimeUs } {
  const safeFreq = Math.max(0.01, Math.min(500_000, Number.isFinite(frequencyHz) ? frequencyHz : 1));
  const safeDuty = Math.max(1, Math.min(99, Number.isFinite(dutyCyclePercent) ? dutyCyclePercent : 50));
  const rawPeriodUs = Math.max(2, Math.round(1_000_000 / safeFreq));
  const halfHighUs = Math.max(1, Math.min(rawPeriodUs - 1, Math.round((rawPeriodUs * safeDuty) / 100)));
  const halfLowUs = Math.max(1, rawPeriodUs - halfHighUs);
  return { halfHighUs, halfLowUs, periodUs: halfHighUs + halfLowUs };
}

/** Initialize a deterministic clock generator state from component properties. */
export function createClockGeneratorState(
  componentId: string,
  options?: {
    enabled?: boolean;
    frequencyHz?: number;
    dutyCyclePercent?: number;
    initialLevel?: 0 | 1;
    startTimeUs?: SimulationTimeUs;
  },
): ClockGeneratorState {
  const frequencyHz = options?.frequencyHz ?? 1;
  const dutyCyclePercent = options?.dutyCyclePercent ?? 50;
  const initialLevel: 0 | 1 = options?.initialLevel === 1 ? 1 : 0;
  const enabled = options?.enabled ?? true;
  const startTimeUs = options?.startTimeUs ?? 0;
  const { halfHighUs, halfLowUs } = computeClockHalfPeriodsUs(frequencyHz, dutyCyclePercent);
  const firstPhase = initialLevel === 1 ? halfHighUs : halfLowUs;

  return {
    componentId,
    enabled,
    frequencyHz,
    dutyCyclePercent,
    initialLevel,
    currentLevel: initialLevel,
    halfHighUs,
    halfLowUs,
    nextEdgeTimeUs: enabled ? startTimeUs + firstPhase : null,
  };
}

/** Stable comparator: virtual time ASC, event priority ASC, insertion seq ASC. */
export function compareEvents(a: ScheduledEvent, b: ScheduledEvent): number {
  if (a.timeUs !== b.timeUs) return a.timeUs - b.timeUs;
  const pa = EVENT_PRIORITY[a.type];
  const pb = EVENT_PRIORITY[b.type];
  if (pa !== pb) return pa - pb;
  return a.seq - b.seq;
}

/** Insert an event into a sorted immutable queue. */
export function enqueueEvent(
  queue: readonly ScheduledEvent[],
  event: ScheduledEvent,
): ScheduledEvent[] {
  const next = [...queue, event];
  next.sort(compareEvents);
  return next;
}

/** Remove and return the earliest deterministic event from the queue. */
export function popNextEvent(queue: readonly ScheduledEvent[]): {
  event: ScheduledEvent | null;
  rest: ScheduledEvent[];
} {
  if (queue.length === 0) return { event: null, rest: [] };
  return { event: queue[0], rest: queue.slice(1) };
}

/** Format integer microseconds into a readable engineering time string. */
export function formatVirtualTime(timeUs: SimulationTimeUs): string {
  if (timeUs < 1_000) return `${timeUs} µs`;
  if (timeUs < 1_000_000) return `${(timeUs / 1_000).toFixed(2)} ms`;
  return `${(timeUs / 1_000_000).toFixed(3)} s`;
}

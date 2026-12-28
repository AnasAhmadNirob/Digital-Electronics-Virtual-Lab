import type { LogicValue } from "../../../types";
import type { SimulationTimeUs } from "../../simulation/sequential/clockScheduler";
import type {
  AcquiredTransition,
  AcquisitionBufferState,
  TimeRange,
  WaveformBucket,
  WaveformSegment,
} from "../types";

export const MIN_TIME_SPAN_US = 10;
export const DEFAULT_TIME_SPAN_US = 2_000;

/** Clamp/normalize a visible virtual-time range cleanly. */
export function normalizeTimeRange(range: TimeRange): TimeRange {
  const startUs = Math.round(range.startUs);
  const span = Math.max(MIN_TIME_SPAN_US, Math.round(range.endUs - range.startUs));
  return { startUs, endUs: startUs + span };
}

/** Compute an automatic fit range spanning all captured data with comfortable padding. */
export function computeFitTimeRange(
  buffer: AcquisitionBufferState,
  fallbackSpanUs: SimulationTimeUs = DEFAULT_TIME_SPAN_US,
): TimeRange {
  if (buffer.startTimeUs === null || buffer.latestTimeUs === null) {
    return { startUs: 0, endUs: Math.max(MIN_TIME_SPAN_US, fallbackSpanUs) };
  }
  const dataSpan = buffer.latestTimeUs - buffer.startTimeUs;
  if (dataSpan <= 0) {
    const startUs = Math.max(0, buffer.startTimeUs);
    return { startUs, endUs: startUs + Math.max(MIN_TIME_SPAN_US, fallbackSpanUs) };
  }
  const pad = Math.max(10, Math.round(dataSpan * 0.08));
  return {
    startUs: Math.max(0, buffer.startTimeUs - pad),
    endUs: buffer.latestTimeUs + pad,
  };
}

/**
 * Zoom a virtual-time range around an anchor timestamp.
 * `factor < 1` zooms in (smaller span); `factor > 1` zooms out (larger span).
 */
export function zoomTimeRange(
  range: TimeRange,
  factor: number,
  anchorUs?: SimulationTimeUs,
): TimeRange {
  const currentSpan = Math.max(MIN_TIME_SPAN_US, range.endUs - range.startUs);
  const nextSpan = Math.max(
    MIN_TIME_SPAN_US,
    Math.min(1_000_000_000, Math.round(currentSpan * factor)),
  );
  const anchor = anchorUs ?? (range.startUs + range.endUs) / 2;
  const ratio = currentSpan > 0 ? (anchor - range.startUs) / currentSpan : 0.5;
  const startUs = Math.round(anchor - ratio * nextSpan);
  return { startUs, endUs: startUs + nextSpan };
}

/** Shift a visible virtual-time range horizontally by `deltaUs`. */
export function panTimeRange(range: TimeRange, deltaUs: SimulationTimeUs): TimeRange {
  const span = Math.max(MIN_TIME_SPAN_US, range.endUs - range.startUs);
  const startUs = Math.round(range.startUs + deltaUs);
  return { startUs, endUs: startUs + span };
}

/** Compute exact virtual delta-time and digital event interval frequency between two cursors. */
export function computeCursorDelta(
  cursorAUs: SimulationTimeUs | null,
  cursorBUs: SimulationTimeUs | null,
): { deltaUs: SimulationTimeUs; absDeltaUs: SimulationTimeUs; edgeRateHz: number | null } | null {
  if (cursorAUs === null || cursorBUs === null) return null;
  const deltaUs = Math.round(cursorBUs - cursorAUs);
  const absDeltaUs = Math.abs(deltaUs);
  return {
    deltaUs,
    absDeltaUs,
    edgeRateHz: absDeltaUs > 0 ? 1_000_000 / absDeltaUs : null,
  };
}

/** Resolve exact logic state of a net at any given virtual timestamp. */
export function getLogicValueAtTime(
  transitions: readonly AcquiredTransition[],
  initialValue: LogicValue,
  timeUs: SimulationTimeUs,
): LogicValue {
  let value: LogicValue = initialValue;
  for (const t of transitions) {
    if (t.timeUs <= timeUs) {
      value = t.nextValue;
    } else {
      break;
    }
  }
  return value;
}

/**
 * Convert raw transition events for a single net into contiguous step-function segments
 * spanning `[rangeStartUs, rangeEndUs]`.
 */
export function buildChannelSegments(
  transitions: readonly AcquiredTransition[],
  initialValue: LogicValue,
  rangeStartUs: SimulationTimeUs,
  rangeEndUs: SimulationTimeUs,
): WaveformSegment[] {
  if (rangeEndUs <= rangeStartUs) return [];
  let currentValue: LogicValue = initialValue;
  const inside: AcquiredTransition[] = [];

  for (const t of transitions) {
    if (t.timeUs <= rangeStartUs) {
      currentValue = t.nextValue;
    } else if (t.timeUs < rangeEndUs) {
      inside.push(t);
    } else {
      break;
    }
  }

  const segments: WaveformSegment[] = [];
  let cursorUs = rangeStartUs;

  for (const t of inside) {
    if (t.timeUs > cursorUs) {
      segments.push({
        startTimeUs: cursorUs,
        endTimeUs: t.timeUs,
        value: currentValue,
      });
    }
    currentValue = t.nextValue;
    cursorUs = t.timeUs;
  }

  if (rangeEndUs > cursorUs) {
    segments.push({
      startTimeUs: cursorUs,
      endTimeUs: rangeEndUs,
      value: currentValue,
    });
  }

  return segments;
}

/**
 * Downsample step-function segments into at most `maxBuckets` buckets for rendering
 * long captures cleanly **without losing any transitions**.
 * Any bucket covering a transition marks `hasTransition = true` and records all values seen.
 */
export function downsampleSegmentsForWidth(
  segments: readonly WaveformSegment[],
  rangeStartUs: SimulationTimeUs,
  rangeEndUs: SimulationTimeUs,
  maxBuckets: number,
): WaveformBucket[] {
  if (segments.length === 0 || rangeEndUs <= rangeStartUs) return [];
  const bucketCount = Math.max(1, Math.min(Math.round(maxBuckets), 2000));
  const span = rangeEndUs - rangeStartUs;

  if (segments.length <= bucketCount) {
    return segments.map((seg, idx) => ({
      startTimeUs: seg.startTimeUs,
      endTimeUs: seg.endTimeUs,
      entryValue: seg.value,
      exitValue: seg.value,
      hasTransition: idx > 0 && segments[idx - 1].value !== seg.value,
      valuesSeen: [seg.value],
    }));
  }

  const bucketWidth = span / bucketCount;
  const buckets: WaveformBucket[] = [];
  let segIdx = 0;

  for (let b = 0; b < bucketCount; b++) {
    const bStart = rangeStartUs + b * bucketWidth;
    const bEnd = b === bucketCount - 1 ? rangeEndUs : rangeStartUs + (b + 1) * bucketWidth;

    while (segIdx < segments.length && segments[segIdx].endTimeUs <= bStart) {
      segIdx += 1;
    }
    if (segIdx >= segments.length) break;

    const valuesSeen: LogicValue[] = [];
    const seenSet = new Set<LogicValue>();
    const entryValue = segments[segIdx].value;
    let exitValue = entryValue;
    let transitionsInside = false;

    let scan = segIdx;
    while (scan < segments.length && segments[scan].startTimeUs < bEnd) {
      const val = segments[scan].value;
      if (!seenSet.has(val)) {
        seenSet.add(val);
        valuesSeen.push(val);
      }
      if (scan > segIdx && segments[scan].value !== segments[scan - 1].value) {
        transitionsInside = true;
      }
      exitValue = val;
      if (segments[scan].endTimeUs <= bEnd) {
        scan += 1;
      } else {
        break;
      }
    }

    const prevBucket = buckets[buckets.length - 1];
    const boundaryTransition = prevBucket !== undefined && prevBucket.exitValue !== entryValue;

    buckets.push({
      startTimeUs: Math.round(bStart),
      endTimeUs: Math.round(bEnd),
      entryValue,
      exitValue,
      hasTransition: transitionsInside || boundaryTransition,
      valuesSeen,
    });
  }

  return buckets;
}

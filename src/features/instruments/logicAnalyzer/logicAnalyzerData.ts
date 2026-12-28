import type { LogicValue } from "../../../types";
import type { SimulationTimeUs } from "../../simulation/sequential/clockScheduler";
import type {
  AcquiredTransition,
  AcquisitionBufferState,
  BusDisplayFormat,
  BusGroup,
  BusSegment,
  EdgeFilter,
} from "../types";
import { getNetTransitions } from "../acquisition/acquisitionBuffer";
import { matchesTriggerEdge } from "../oscilloscope/triggerEngine";
import { getLogicValueAtTime } from "../waveform/waveformData";

/** Format an MSB->LSB bit string (`0`, `1`, `X`, `Z`) without fabricating unknown bits. */
export function formatBusValue(bits: string, format: BusDisplayFormat): {
  displayValue: string;
  hasUnknownOrHighZ: boolean;
} {
  const hasUnknownOrHighZ = bits.includes("X") || bits.includes("Z");
  if (format === "bin") {
    return { displayValue: `0b${bits}`, hasUnknownOrHighZ };
  }
  if (hasUnknownOrHighZ) {
    const label = bits.includes("X") && bits.includes("Z") ? "X/Z" : bits.includes("X") ? "X" : "Z";
    return { displayValue: `${label} (${bits})`, hasUnknownOrHighZ: true };
  }
  const numeric = parseInt(bits, 2);
  if (format === "dec") {
    return { displayValue: String(numeric), hasUnknownOrHighZ: false };
  }
  const hexDigits = Math.max(1, Math.ceil(bits.length / 4));
  return {
    displayValue: `0x${numeric.toString(16).toUpperCase().padStart(hexDigits, "0")}`,
    hasUnknownOrHighZ: false,
  };
}

/**
 * Compute synchronized multi-bit bus spans across `[rangeStartUs, rangeEndUs]`.
 * Only transitions belonging to `group.memberNetIds` introduce bus boundaries.
 */
export function buildBusSegments(
  group: BusGroup,
  buffer: AcquisitionBufferState,
  rangeStartUs: SimulationTimeUs,
  rangeEndUs: SimulationTimeUs,
): BusSegment[] {
  if (group.memberNetIds.length === 0 || rangeEndUs <= rangeStartUs) return [];

  const memberTransitions = group.memberNetIds.map((netId) => ({
    netId,
    initial: (buffer.initialValues[netId] ?? "Z") as LogicValue,
    events: getNetTransitions(buffer, netId),
  }));

  const boundarySet = new Set<number>();
  for (const m of memberTransitions) {
    for (const evt of m.events) {
      if (evt.timeUs > rangeStartUs && evt.timeUs < rangeEndUs) {
        boundarySet.add(evt.timeUs);
      }
    }
  }
  const boundaries = [...boundarySet].sort((a, b) => a - b);
  const points = [rangeStartUs, ...boundaries, rangeEndUs];

  const segments: BusSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const segStart = points[i];
    const segEnd = points[i + 1];
    if (segEnd <= segStart) continue;

    const bits = memberTransitions
      .map((m) => String(getLogicValueAtTime(m.events, m.initial, segStart)))
      .join("");
    const formatted = formatBusValue(bits, group.format);

    const prev = segments[segments.length - 1];
    if (prev && prev.bits === bits) {
      prev.endTimeUs = segEnd;
    } else {
      segments.push({
        startTimeUs: segStart,
        endTimeUs: segEnd,
        bits,
        displayValue: formatted.displayValue,
        hasUnknownOrHighZ: formatted.hasUnknownOrHighZ,
      });
    }
  }

  return segments;
}

/** Collect observed transitions filtered by net visibility and rising/falling edge mode. */
export function collectAnalyzerEvents(
  buffer: AcquisitionBufferState,
  visibleNetIds: ReadonlySet<string>,
  edgeFilter: EdgeFilter = "all",
): AcquiredTransition[] {
  return buffer.items.filter((t) => {
    if (!visibleNetIds.has(t.netId)) return false;
    if (edgeFilter === "all") return true;
    return matchesTriggerEdge(t.previousValue, t.nextValue, edgeFilter);
  });
}
